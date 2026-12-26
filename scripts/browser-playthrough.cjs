/**
 * Browser playthrough: drives the built game from the title screen with real key events.
 * Serves dist/ with `vite preview` on a free port, opens headless Chrome, then walks the stages
 * in order using a BFS tile walker backed by window.__crystalDebug() and the map JSON files.
 * Each milestone writes a screenshot to test-results/playthrough/. Any page error fails the run,
 * and the run stops at the first stage it cannot pass, with a message naming that stage.
 *
 * usage: node scripts/browser-playthrough.cjs [--root <project-dir>] [--out <dir>]
 * CHROME_PATH selects a browser binary; otherwise the installed Google Chrome is used.
 * Run `npm run build` first.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { chromium } = require('playwright-core');
const { runFalknerToWhitneyStages } = require('./playthrough-falkner-to-whitney.cjs');

const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60000;
const STAGE_TIMEOUT_MS = 60000;
const PLAYER_NAME = 'ASH';
const ROOT = arg('--root', path.resolve(__dirname, '..'));
const OUT = arg('--out', path.join(ROOT, 'test-results', 'playthrough'));
const MAPS_DIR = path.join(ROOT, 'public', 'assets', 'data', 'maps');

const DIRS = {
  UP: { dx: 0, dy: -1, key: 'ArrowUp' },
  DOWN: { dx: 0, dy: 1, key: 'ArrowDown' },
  LEFT: { dx: -1, dy: 0, key: 'ArrowLeft' },
  RIGHT: { dx: 1, dy: 0, key: 'ArrowRight' },
};

const mapCache = new Map();
function loadMap(mapId) {
  if (mapCache.has(mapId)) return mapCache.get(mapId);
  const file = path.join(MAPS_DIR, `${mapId}.json`);
  if (!fs.existsSync(file)) throw new Error(`map JSON not found: ${file}`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  mapCache.set(mapId, data);
  return data;
}

function isWalkable(col) {
  return col === 0 || col === 2;
}

function canJumpLedge(dir, col) {
  if (dir === 'DOWN') return col === 4 || col === 8 || col === 9;
  if (dir === 'UP') return col === 5;
  if (dir === 'LEFT') return col === 6 || col === 8;
  if (dir === 'RIGHT') return col === 7 || col === 9;
  return false;
}

/**
 * Shortest-path Dijkstra on a map's collisionGrid.
 * Prefers non-grass walkable tiles (cost 1) over grass tiles (cost 15) to reduce wild battles.
 * Returns an array of direction strings ('UP' | 'DOWN' | 'LEFT' | 'RIGHT'), or null if unreachable.
 */
function findPath(map, startX, startY, goalFn, blockedSet, { allowWarpKeys = null } = {}) {
  const { width, height, collisionGrid, warps = [] } = map;
  const warpSet = new Set(warps.map((w) => `${w.x},${w.y}`));
  const startKey = `${startX},${startY}`;
  if (goalFn(startX, startY)) return [];

  const queue = [{ x: startX, y: startY, cost: 0, path: [] }];
  const bestCost = new Map([[startKey, 0]]);

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > (bestCost.get(`${cur.x},${cur.y}`) ?? Infinity)) continue;
    if (goalFn(cur.x, cur.y)) return cur.path;

    for (const [dirName, { dx, dy }] of Object.entries(DIRS)) {
      let nx = cur.x + dx;
      let ny = cur.y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      let col = collisionGrid[ny * width + nx];
      if (!isWalkable(col)) {
        if (canJumpLedge(dirName, col)) {
          const lx = cur.x + dx * 2;
          const ly = cur.y + dy * 2;
          if (lx < 0 || lx >= width || ly < 0 || ly >= height) continue;
          const landCol = collisionGrid[ly * width + lx];
          if (!isWalkable(landCol)) continue;
          nx = lx;
          ny = ly;
          col = landCol;
        } else {
          continue;
        }
      }

      const key = `${nx},${ny}`;
      if (blockedSet && blockedSet.has(key) && !goalFn(nx, ny)) continue;
      if (warpSet.has(key) && !goalFn(nx, ny) && !(allowWarpKeys && allowWarpKeys.has(key))) continue;

      const stepCost = col === 2 ? 15 : 1;
      const nextCost = cur.cost + stepCost;
      if (nextCost >= (bestCost.get(key) ?? Infinity)) continue;
      bestCost.set(key, nextCost);
      queue.push({ x: nx, y: ny, cost: nextCost, path: cur.path.concat(dirName) });
    }
  }
  return null;
}

function arg(name, fallback) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? path.resolve(process.argv[at + 1]) : fallback;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

class StageFailure extends Error {}
let currentPage = null;

async function readDebug(page) {
  return page.evaluate(() => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null));
}

async function waitFor(predicate, label, timeout = STAGE_TIMEOUT_MS, interval = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`timed out after ${timeout / 1000} s waiting for ${label}`);
}

/** Runs the stage body; prints the result and rethrows failures with the stage name. */
async function stage(name, body, log) {
  const started = Date.now();
  try {
    await body();
    log.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PLAYTHROUGH: PASS ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (err) {
    let detail = err.message;
    if (currentPage) {
      const dbg = await readDebug(currentPage).catch(() => null);
      if (dbg) {
        detail += ` [state=${dbg.gameState} map=${dbg.mapId} pos=(${dbg.x},${dbg.y}) dir=${dbg.direction} modal=${dbg.isAnyModalOpen} locked=${dbg.isCutsceneLocked} party=${dbg.partyCount} flags=${dbg.storyFlags.join(',')}]`;
      }
      await currentPage.screenshot({ path: path.join(OUT, `fail-${log.length + 1}.png`) }).catch(() => {});
    }
    log.push({ name, ok: false, ms: Date.now() - started, error: detail });
    console.log(`PLAYTHROUGH: STOP at "${name}": ${detail}`);
    throw new StageFailure(name);
  }
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('no dist/index.html: run `npm run build` first');
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));

  const port = await freePort();
  const { preview } = await import('vite');
  const server = await preview({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), preview: { port, strictPort: true, host: '127.0.0.1' } });
  const url = server.resolvedUrls.local[0];

  const started = Date.now();
  const log = [];
  const pageErrors = [];
  let browser;
  let failedAt = null;
  try {
    browser = await chromium.launch({
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    currentPage = page;
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const shot = (file) => page.screenshot({ path: path.join(OUT, file) });
    const press = async (key, wait = 400) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(wait);
    };
    const titleVisible = () => page.evaluate(() => {
      const el = document.getElementById('title-build-tag');
      return !!el && el.offsetParent !== null;
    });
    const introVisible = () => page.evaluate(() => {
      const el = document.getElementById('intro-sequence-root');
      return !!el && getComputedStyle(el).display !== 'none';
    });
    const locationLabel = () => page.evaluate(() => document.getElementById('overworld-hud-container')?.textContent || '');

    const isUiBlocking = () => page.evaluate(() => {
      for (const id of ['dialogue-box', 'starter-choice-modal', 'rival-naming-modal', 'move-learn-modal', 'evolution-scene-modal']) {
        const el = document.getElementById(id);
        if (el && getComputedStyle(el).display !== 'none') return true;
      }
      return false;
    });

    const getBattleMenuState = () => page.evaluate(() => {
      const isVisible = (id) => {
        const el = document.getElementById(id);
        return !!el && getComputedStyle(el).display !== 'none';
      };
      const moveButtons = Array.from(document.querySelectorAll('#battle-fight-menu button'));
      let bestMoveIdx = 0;
      for (let i = 0; i < Math.min(4, moveButtons.length); i++) {
        const txt = moveButtons[i].textContent || '';
        // Prefer the first move slot that does not clearly show 0/ PP remaining
        if (!/\b0\s*\//.test(txt)) {
          bestMoveIdx = i;
          break;
        }
      }
      return {
        actionOpen: isVisible('battle-action-menu'),
        fightOpen: isVisible('battle-fight-menu'),
        partyOpen: isVisible('battle-party-menu'),
        moveLearnOpen: isVisible('move-learn-modal'),
        evoOpen: isVisible('evolution-scene-modal'),
        bestMoveKey: String(bestMoveIdx + 1),
      };
    });

    const handleForcedSwitch = async () => {
      // Focus the first healthy, non-active, non-egg Pokémon button and press Enter
      const focused = await page.evaluate(() => {
        const menu = document.getElementById('battle-party-menu');
        if (!menu) return false;
        const buttons = Array.from(menu.querySelectorAll('button'));
        for (const btn of buttons) {
          const text = btn.textContent || '';
          if (text.includes('(OUT)') || text.includes('🥚 EGG') || text.includes('BACK')) continue;
          if (/HP\s+0\s*\//.test(text)) continue;
          btn.focus();
          return true;
        }
        return false;
      });
      if (focused) {
        await press('Enter', 400);
        return true;
      }
      return false;
    };

    const fightBattleToEnd = async (maxSteps = 500) => {
      for (let i = 0; i < maxSteps; i++) {
        const s = await readDebug(page);
        if (!s) return;
        const menu = await getBattleMenuState();
        if (menu.moveLearnOpen) {
          await press('Escape', 400);
          continue;
        }
        if (menu.evoOpen) {
          await press('Enter', 450);
          continue;
        }
        if (s.gameState !== 'BATTLE' && !menu.actionOpen && !menu.fightOpen && !menu.partyOpen) {
          return;
        }
        if (menu.partyOpen) {
          const switched = await handleForcedSwitch();
          if (!switched) await press('Enter', 350);
        } else if (menu.fightOpen) {
          await press(menu.bestMoveKey, 450);
        } else if (menu.actionOpen) {
          await press('f', 300);
        } else {
          await press('Enter', 350);
        }
      }
    };

    const clearModalsAndBattles = async (maxSteps = 120, { maxBattleSteps = 500 } = {}) => {
      for (let i = 0; i < maxSteps; i++) {
        const s = await readDebug(page);
        if (!s) return;
        const rivalOpen = await page.evaluate(() => {
          const m = document.getElementById('rival-naming-modal');
          return !!m && getComputedStyle(m).display !== 'none';
        });
        if (rivalOpen) {
          await page.evaluate(() => document.getElementById('rival-confirm-btn')?.click());
          await page.waitForTimeout(450);
          continue;
        }
        const menu = await getBattleMenuState();
        if (menu.moveLearnOpen) {
          await press('Escape', 400);
          continue;
        }
        if (menu.evoOpen) {
          await press('Enter', 450);
          continue;
        }
        if (s.gameState === 'BATTLE') {
          await fightBattleToEnd(maxBattleSteps);
          continue;
        }
        const blocking = await isUiBlocking();
        if (s.gameState === 'OVERWORLD' && !s.isAnyModalOpen && !s.isCutsceneLocked && !s.isMoving && !blocking) return;
        if (s.isAnyModalOpen || s.isCutsceneLocked || blocking) {
          await press('Enter', 350);
        } else {
          await page.waitForTimeout(150);
        }
      }
    };

    const waitIdle = async (timeout = 5000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const s = await readDebug(page);
        if (s && !s.isMoving) return s;
        await page.waitForTimeout(80);
      }
      return readDebug(page);
    };

    /**
     * Holds the arrow key for one step (until x, y, or mapId changes, or timeout).
     * Returns true if the player moved or changed map.
     */
    const stepDir = async (dirName, timeoutMs = 1200) => {
      const before = await readDebug(page);
      if (!before) throw new Error('window.__crystalDebug() returned null');
      const key = DIRS[dirName].key;
      await page.keyboard.down(key);
      const end = Date.now() + timeoutMs;
      let changed = false;
      try {
        while (Date.now() < end) {
          await page.waitForTimeout(20);
          const now = await readDebug(page);
          if (!now) continue;
          if (now.isMoving || now.mapId !== before.mapId || now.x !== before.x || now.y !== before.y) {
            changed = true;
            break;
          }
          if (now.isAnyModalOpen || now.isCutsceneLocked || now.gameState === 'BATTLE') {
            break;
          }
        }
      } finally {
        await page.keyboard.up(key);
      }
      await waitIdle(2000);
      return changed;
    };

    /**
     * Walks on the current map until `goalFn(x, y)` is true or map changes to `targetMapId`.
     */
    const walkTo = async (mapId, goalFn, { targetMapId = null, maxSteps = 200, label = 'target', allowWarpKeys = null, exitDir = null } = {}) => {
      let stuckCount = 0;
      for (let step = 0; step < maxSteps; step++) {
        await clearModalsAndBattles(40);
        const s = await readDebug(page);
        if (!s) throw new Error('missing debug hook');
        if (targetMapId && s.mapId === targetMapId) return s;
        if (s.mapId !== mapId) {
          if (targetMapId) {
            throw new Error(`unexpectedly warped to "${s.mapId}" while walking on "${mapId}" toward "${targetMapId}" (${label})`);
          }
          return s;
        }
        if (goalFn(s.x, s.y)) {
          if (exitDir && targetMapId) {
            await stepDir(exitDir, 1200);
            await waitIdle(1500);
            const after = await readDebug(page);
            if (after && after.mapId === targetMapId) return after;
            // Some doors require a second brief press if the first only turned the player
            await stepDir(exitDir, 1200);
            return waitIdle(1500);
          }
          return s;
        }

        const map = loadMap(mapId);
        const blocked = new Set(s.npcs.map((n) => `${n.x},${n.y}`));
        const pathDirs = findPath(map, s.x, s.y, goalFn, blocked, { allowWarpKeys });
        if (!pathDirs || pathDirs.length === 0) {
          throw new Error(`no BFS path on ${mapId} from (${s.x},${s.y}) to ${label} (blocked NPCs: ${Array.from(blocked).join(' ')})`);
        }
        const nextDir = pathDirs[0];
        const moved = await stepDir(nextDir);
        const postStep = await readDebug(page);
        if (postStep && (postStep.gameState === 'BATTLE' || postStep.isAnyModalOpen || postStep.isCutsceneLocked)) {
          await clearModalsAndBattles(120);
          stuckCount = 0;
          continue;
        }
        if (!moved) {
          stuckCount += 1;
          await clearModalsAndBattles(40);
          if (stuckCount >= 6) {
            const after = await readDebug(page);
            throw new Error(`stuck trying to step ${nextDir} on ${mapId} from (${s.x},${s.y}) toward ${label}; now at (${after?.x},${after?.y}) map=${after?.mapId}`);
          }
        } else {
          stuckCount = 0;
        }
      }
      throw new Error(`exceeded ${maxSteps} steps walking on ${mapId} toward ${label}`);
    };

    const faceAndInteract = async (dirName, pauseMs = 500) => {
      await clearModalsAndBattles(20);
      const key = DIRS[dirName].key;
      const end = Date.now() + 2000;
      let s = await readDebug(page);
      while (s && s.direction !== dirName && Date.now() < end) {
        await page.keyboard.down(key);
        await page.waitForTimeout(100);
        await page.keyboard.up(key);
        await page.waitForTimeout(100);
        s = await readDebug(page);
      }
      await page.waitForTimeout(150);
      await press('Enter', pauseMs);
    };

    const talkToNpc = async (mapId, npcId, { maxBattleSteps = 500 } = {}) => {
      await clearModalsAndBattles(80, { maxBattleSteps });
      const s = await readDebug(page);
      const target = s?.npcs?.find((n) => n.id === npcId);
      if (!target) throw new Error(`NPC "${npcId}" not present on ${mapId}`);
      await walkTo(mapId, (x, y) => Math.abs(x - target.x) + Math.abs(y - target.y) === 1, {
        maxSteps: 120,
        label: `adjacent to NPC ${npcId} (${target.x},${target.y})`,
      });
      const at = await readDebug(page);
      const dir =
        at.x < target.x ? 'RIGHT' :
        at.x > target.x ? 'LEFT' :
        at.y < target.y ? 'DOWN' : 'UP';
      await faceAndInteract(dir, 500);
      await clearModalsAndBattles(120, { maxBattleSteps });
    };

    // ─── Stage 1: Boot ───────────────────────────────────────────────────────
    await stage('boot: game reports a completed boot', async () => {
      const booted = page
        .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
        .then(() => true, () => false);
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (!(await booted)) throw new Error(`no boot line within ${BOOT_TIMEOUT_MS / 1000} s`);
      await page.waitForTimeout(1500);
      const dbg = await readDebug(page);
      if (!dbg) throw new Error('window.__crystalDebug hook not available after boot');
      await shot('01-title.png');
      if (!(await titleVisible())) throw new Error('title screen not visible after boot');
    }, log);

    // ─── Stage 2: Title ──────────────────────────────────────────────────────
    await stage('title: New Game starts the intro', async () => {
      await press('Enter', 1000);
      await press('Enter', 1200);
      await waitFor(introVisible, 'the Professor Oak intro to appear');
      await shot('02-intro-start.png');
    }, log);

    // ─── Stage 3: Intro ──────────────────────────────────────────────────────
    await stage('intro: welcome, Pokémon reveal, gender, name, clock, shrink warp', async () => {
      const dialogueHas = (text) => page.evaluate((t) => (document.getElementById('intro-sequence-root')?.textContent || '').includes(t), text);
      for (let i = 0; i < 6; i++) await press('Enter', 500);
      await waitFor(() => dialogueHas('Are you a BOY?'), 'the gender question', 10000, 200);
      await press('Enter', 500);
      await waitFor(() => dialogueHas("Let's begin with your name"), 'the name prompt', 10000, 200);
      for (const ch of PLAYER_NAME) await press(ch, 150);
      await press('Enter', 500);
      await waitFor(() => dialogueHas('Pokégear clock'), 'the clock setup', 10000, 200);
      await press('Enter', 500);
      await waitFor(() => dialogueHas('are you ready'), 'the final intro line', 10000, 200);
      await press('Enter', 1000);
      await waitFor(async () => !(await introVisible()), 'the intro to close');
      await shot('03-intro-complete.png');
    }, log);

    // ─── Stage 4: Bedroom ────────────────────────────────────────────────────
    await stage('bedroom: the overworld is drawn after the intro', async () => {
      await page.waitForTimeout(1500);
      if (await introVisible()) throw new Error('intro still visible');
      const s = await readDebug(page);
      if (!s || s.mapId !== 'players_house_2f') throw new Error(`expected players_house_2f, got ${s?.mapId}`);
      await shot('04-bedroom.png');
    }, log);

    // ─── Stage 5: Stairs to Player's House 1F ────────────────────────────────
    await stage('house: walk to the stairs and go down to Player\'s House', async () => {
      await walkTo('players_house_2f', (x, y) => x === 7 && y === 0, {
        targetMapId: 'players_house_1f',
        exitDir: 'UP',
        label: 'bedroom stairs (7,0)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'players_house_1f', 'players_house_1f', 10000, 200);
      await clearModalsAndBattles(30);
      await waitFor(async () => /player.s house/i.test(await locationLabel()), 'location label "Player\'s House"', 10000, 200);
      await shot('05-players-house.png');
    }, log);

    // ─── Stage 6: Leave Player's House -> New Bark Town ──────────────────────
    await stage('New Bark Town: leave the house by the front door', async () => {
      await walkTo('players_house_1f', (x, y) => (x === 6 || x === 7) && y === 7, {
        targetMapId: 'new_bark_town',
        exitDir: 'DOWN',
        label: 'front door mat (6,7 or 7,7)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
      await clearModalsAndBattles(30);
      await waitFor(async () => /new bark town/i.test(await locationLabel()), 'location label "New Bark Town"', 10000, 200);
      await shot('06-new-bark-town.png');
    }, log);

    // ─── Stage 7: Enter Professor Elm's Lab ──────────────────────────────────
    await stage('Professor Elm\'s lab: enter Elm\'s lab', async () => {
      await walkTo('new_bark_town', (x, y) => x === 6 && y === 3, {
        targetMapId: 'elms_lab',
        exitDir: 'UP',
        label: 'Elm\'s lab door (6,3)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'elms_lab', 'elms_lab', 10000, 200);
      await clearModalsAndBattles(30);
      await shot('07-elms-lab.png');
    }, log);

    // ─── Stage 8: Choose Starter (Cyndaquil at 6,3) ──────────────────────────
    await stage('starter chosen (Elm\'s lab): pick Cyndaquil', async () => {
      await walkTo('elms_lab', (x, y) => x === 6 && y === 4, { label: 'in front of Cyndaquil ball (6,4)' });
      await faceAndInteract('UP', 600);
      // The starter choice modal is rendered as #starter-choice-modal with #starter-confirm-yes
      await waitFor(async () => {
        const s = await readDebug(page);
        if (s && s.partyCount > 0) return true;
        return page.evaluate(() => {
          const m = document.getElementById('starter-choice-modal');
          return !!m && getComputedStyle(m).display !== 'none';
        });
      }, '#starter-choice-modal or party > 0', 10000, 200);
      for (let i = 0; i < 25; i++) {
        const s = await readDebug(page);
        const modalOpen = await page.evaluate(() => {
          const m = document.getElementById('starter-choice-modal');
          return !!m && getComputedStyle(m).display !== 'none';
        });
        if (s && s.partyCount > 0 && !modalOpen && !s.isAnyModalOpen && !s.isCutsceneLocked) break;
        if (modalOpen) {
          await page.evaluate(() => document.getElementById('starter-confirm-yes')?.click());
          await page.waitForTimeout(500);
        } else {
          await press('Enter', 400);
        }
      }
      const s = await readDebug(page);
      if (!s || s.partyCount < 1) throw new Error(`partyCount is ${s?.partyCount ?? 'null'} after interacting with Cyndaquil ball`);
      await clearModalsAndBattles(20);
      await shot('08-starter-chosen.png');
    }, log);

    // ─── Stage 9: Leave Elm's Lab -> Route 29 ────────────────────────────────
    await stage('Route 29: leave Elm\'s lab and walk west onto Route 29', async () => {
      await walkTo('elms_lab', (x, y) => (x === 4 || x === 5) && y === 11, {
        targetMapId: 'new_bark_town',
        exitDir: 'DOWN',
        label: 'Elm\'s lab exit (4,11 or 5,11)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
      await clearModalsAndBattles(40);
      // Walk to the west edge (x === 0) of New Bark Town, then step left into Route 29
      await walkTo('new_bark_town', (x) => x === 0, {
        targetMapId: 'route_29',
        exitDir: 'LEFT',
        label: 'New Bark Town west edge (x=0)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_29', 'route_29', 10000, 200);
      await clearModalsAndBattles(40);
      await shot('09-route-29.png');
    }, log);

    // ─── Stage 10: Cross Route 29 -> Cherrygrove City ────────────────────────
    await stage('Cherrygrove City: cross Route 29 west into Cherrygrove City', async () => {
      await walkTo('route_29', (x) => x === 0, {
        targetMapId: 'cherrygrove_city',
        exitDir: 'LEFT',
        maxSteps: 220,
        label: 'Route 29 west edge (x=0)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
      await clearModalsAndBattles(40);
      await shot('10-cherrygrove-city.png');
    }, log);

    // ─── Stage 11: Leave Cherrygrove City -> Route 30 ────────────────────────
    await stage('Route 30: walk north out of Cherrygrove City onto Route 30', async () => {
      await walkTo('cherrygrove_city', (_x, y) => y === 0, {
        targetMapId: 'route_30',
        exitDir: 'UP',
        maxSteps: 200,
        label: 'Cherrygrove City north edge (y=0)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_30', 'route_30', 10000, 200);
      await clearModalsAndBattles(40);
      await shot('11-route-30.png');
    }, log);

    // ─── Stage 12: Route 30 east fork -> Mr. Pokémon's House (Mystery Egg) ──
    await stage('Mr. Pokémon\'s House: take Route 30 east fork and get the Mystery Egg', async () => {
      await walkTo('route_30', (x, y) => x === 17 && y === 5, {
        targetMapId: 'mr_pokemons_house',
        exitDir: 'UP',
        maxSteps: 220,
        label: 'Mr. Pokémon\'s House door (17,5)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'mr_pokemons_house', 'mr_pokemons_house', 10000, 200);
      await clearModalsAndBattles(40);
      await talkToNpc('mr_pokemons_house', 'mr_pokemon_npc');
      const s = await readDebug(page);
      if (!s || !s.storyFlags.includes('HAS_MYSTERY_EGG')) {
        throw new Error('HAS_MYSTERY_EGG not set after talking to Mr. Pokémon');
      }
      await shot('12-mr-pokemon-egg.png');
    }, log);

    // ─── Stage 13: Return to Elm's Lab (Rival 1 + Police + Deliver Egg) ─────
    await stage('Elm\'s Lab (Egg delivered): return via Cherrygrove rival battle and deliver the Egg', async () => {
      await walkTo('mr_pokemons_house', (x, y) => (x === 2 || x === 3) && y === 7, {
        targetMapId: 'route_30',
        exitDir: 'DOWN',
        label: 'Mr. Pokémon\'s House exit',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_30', 'route_30', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('route_30', (_x, y) => y === 53, {
        targetMapId: 'cherrygrove_city',
        exitDir: 'DOWN',
        maxSteps: 250,
        label: 'Route 30 south edge (y=53)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('cherrygrove_city', (x) => x === 39, {
        targetMapId: 'route_29',
        exitDir: 'RIGHT',
        maxSteps: 220,
        label: 'Cherrygrove east edge (x=39)',
      });
      await clearModalsAndBattles(200);
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_29', 'route_29', 15000, 200);
      await walkTo('route_29', (x) => x === 59, {
        targetMapId: 'new_bark_town',
        exitDir: 'RIGHT',
        maxSteps: 260,
        label: 'Route 29 east edge (x=59)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('new_bark_town', (x, y) => x === 6 && y === 3, {
        targetMapId: 'elms_lab',
        exitDir: 'UP',
        label: 'Elm\'s lab door (6,3)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'elms_lab', 'elms_lab', 10000, 200);
      await clearModalsAndBattles(40);
      const before = await readDebug(page);
      if (before?.npcs?.some((n) => n.id === 'lab_police_officer')) {
        await talkToNpc('elms_lab', 'lab_police_officer');
      }
      await talkToNpc('elms_lab', 'elm_npc');
      const after = await readDebug(page);
      if (!after || !after.storyFlags.includes('EVENT_GAVE_MYSTERY_EGG_TO_ELM')) {
        throw new Error('EVENT_GAVE_MYSTERY_EGG_TO_ELM not set after delivering the Mystery Egg to Elm');
      }
      await shot('13-egg-delivered.png');
    }, log);

    // ─── Stage 14: Cross Route 30 west fork -> Route 31 ──────────────────────
    await stage('Route 31: return north past the cleared Route 30 west fork onto Route 31', async () => {
      await walkTo('elms_lab', (x, y) => (x === 4 || x === 5) && y === 11, {
        targetMapId: 'new_bark_town',
        exitDir: 'DOWN',
        label: 'Elm\'s lab exit (4,11 or 5,11)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('new_bark_town', (x) => x === 0, { targetMapId: 'route_29', exitDir: 'LEFT', label: 'New Bark west edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_29', 'route_29', 10000, 200);
      await walkTo('route_29', (x) => x === 0, { targetMapId: 'cherrygrove_city', exitDir: 'LEFT', maxSteps: 260, label: 'Route 29 west edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
      await walkTo('cherrygrove_city', (_x, y) => y === 0, { targetMapId: 'route_30', exitDir: 'UP', maxSteps: 200, label: 'Cherrygrove north edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_30', 'route_30', 10000, 200);
      await walkTo('route_30', (_x, y) => y === 0, {
        targetMapId: 'route_31',
        exitDir: 'UP',
        maxSteps: 260,
        label: 'Route 30 north edge (y=0)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_31', 'route_31', 10000, 200);
      await clearModalsAndBattles(80);
      await shot('14-route-31.png');
    }, log);

    // ─── Stage 15: Cross Route 31 -> Violet Gate -> Violet City ──────────────
    await stage('Violet City: cross Route 31 west through the gate into Violet City', async () => {
      await walkTo('route_31', (x, y) => x === 4 && (y === 6 || y === 7), {
        targetMapId: 'route_31_violet_gate',
        exitDir: 'LEFT',
        maxSteps: 220,
        label: 'Route 31 Violet gate (4,6 or 4,7)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_31_violet_gate', 'route_31_violet_gate', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('route_31_violet_gate', (x, y) => x === 0 && (y === 4 || y === 5), {
        targetMapId: 'violet_city',
        exitDir: 'LEFT',
        maxSteps: 60,
        label: 'Violet gate west exit (0,4 or 0,5)',
      });
      await waitFor(async () => (await readDebug(page))?.mapId === 'violet_city', 'violet_city', 10000, 200);
      await clearModalsAndBattles(40);
      await shot('15-violet-city.png');
    }, log);

    // ─── Stage 16: Sprout Tower (Elder Li) ───────────────────────────────────
    await stage('Sprout Tower: climb to 3F, battle Elder Li, and return to Violet City', async () => {
      await walkTo('violet_city', (x, y) => x === 23 && y === 5, { targetMapId: 'sprout_tower_1f', exitDir: 'UP', maxSteps: 220, label: 'Sprout Tower door (23,5)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_1f', 'sprout_tower_1f', 10000, 200);
      await walkTo('sprout_tower_1f', (x, y) => x === 6 && y === 4, { targetMapId: 'sprout_tower_2f', exitDir: 'UP', maxSteps: 120, label: '1F stairs (6,4)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_2f', 'sprout_tower_2f', 10000, 200);
      await walkTo('sprout_tower_2f', (x, y) => x === 17 && y === 3, { targetMapId: 'sprout_tower_1f', exitDir: 'UP', maxSteps: 120, label: '2F stairs (17,3)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_1f', 'sprout_tower_1f', 10000, 200);
      await walkTo('sprout_tower_1f', (x, y) => x === 2 && y === 6, { targetMapId: 'sprout_tower_2f', exitDir: 'UP', maxSteps: 120, label: '1F stairs (2,6)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_2f', 'sprout_tower_2f', 10000, 200);
      await walkTo('sprout_tower_2f', (x, y) => x === 10 && y === 14, { targetMapId: 'sprout_tower_3f', exitDir: 'DOWN', maxSteps: 120, label: '2F stairs to 3F (10,14)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_3f', 'sprout_tower_3f', 10000, 200);
      await talkToNpc('sprout_tower_3f', 'elder_li', { maxBattleSteps: 300 });
      await shot('16-sprout-tower-3f.png');
      await walkTo('sprout_tower_3f', (x, y) => x === 10 && y === 14, { targetMapId: 'sprout_tower_2f', exitDir: 'DOWN', maxSteps: 120, label: '3F exit (10,14)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_2f', 'sprout_tower_2f', 10000, 200);
      await walkTo('sprout_tower_2f', (x, y) => x === 2 && y === 6, { targetMapId: 'sprout_tower_1f', exitDir: 'DOWN', maxSteps: 120, label: '2F exit (2,6)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_1f', 'sprout_tower_1f', 10000, 200);
      await walkTo('sprout_tower_1f', (x, y) => x === 17 && y === 3, { targetMapId: 'sprout_tower_2f', exitDir: 'UP', maxSteps: 120, label: '1F stairs (17,3)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_2f', 'sprout_tower_2f', 10000, 200);
      await walkTo('sprout_tower_2f', (x, y) => x === 6 && y === 4, { targetMapId: 'sprout_tower_1f', exitDir: 'UP', maxSteps: 120, label: '2F stairs (6,4)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'sprout_tower_1f', 'sprout_tower_1f', 10000, 200);
      await walkTo('sprout_tower_1f', (x, y) => (x === 9 || x === 10) && y === 15, { targetMapId: 'violet_city', exitDir: 'DOWN', maxSteps: 120, label: 'Sprout Tower exit' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'violet_city', 'violet_city', 10000, 200);
    }, log);

    // ─── Stage 17: Violet Gym (Falkner / Zephyr Badge) ───────────────────────
    await stage('Zephyr Badge: enter Violet Gym and defeat Falkner', async () => {
      await walkTo('violet_city', (x, y) => x === 18 && y === 17, { targetMapId: 'violet_gym', exitDir: 'UP', maxSteps: 220, label: 'Violet Gym door (18,17)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'violet_gym', 'violet_gym', 10000, 200);
      await talkToNpc('violet_gym', 'falkner', { maxBattleSteps: 360 });
      const after = await readDebug(page);
      if (!after || !after.storyFlags.includes('falkner_defeated')) {
        throw new Error('falkner_defeated not set after battling Falkner');
      }
      await shot('17-zephyr-badge.png');
    }, log);

    await runFalknerToWhitneyStages({ page, stage, walkTo, waitFor, readDebug, clearModalsAndBattles, talkToNpc, faceAndInteract, shot, log });
  } catch (err) {
    if (!(err instanceof StageFailure)) console.log(`PLAYTHROUGH: unexpected error: ${err.stack || err.message}`);
    failedAt = err instanceof StageFailure ? err.message : 'unexpected error';
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close().catch(() => {});
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const last = [...log].reverse().find((s) => s.ok);
    console.log(`PLAYTHROUGH: last stage passed: ${last ? last.name : '(none)'}`);
    console.log(`PLAYTHROUGH: total time ${seconds} s; screenshots in ${path.relative(ROOT, OUT)}`);
    if (pageErrors.length) {
      console.log(`PLAYTHROUGH: page errors (${pageErrors.length}):`);
      for (const e of pageErrors) console.log(`  - ${e}`);
    } else {
      console.log('PLAYTHROUGH: no page errors');
    }
    if (failedAt || pageErrors.length) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
