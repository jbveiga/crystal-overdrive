/**
 * Browser playthrough: drives the built game from the title screen with real key events.
 * Serves dist/ with `vite preview` on a free port, opens headless Chrome, then walks the stages
 * in order using a BFS tile walker backed by window.__crystalDebug() and the map JSON files.
 * Each milestone writes a screenshot to test-results/playthrough/. Any page error fails the run,
 * and the run stops at the first stage it cannot pass, with a message naming that stage.
 *
 * Playthrough-only workarounds (in scripts/playthrough-workarounds.cjs; never in shipped game code):
 *   - After choosing the starter and before each major badge/boss checkpoint, rewrites the game's
 *     real SaveData JSON in localStorage (`crystal-overdrive-save`) to boost/heal the party and set
 *     fast options (4x speed, INSTANT text, RELAXED encounters), reloads, and presses CONTINUE.
 *   - Runs from confirmed wild battles using the real RUN command (`r`); falls back to fighting if
 *     escape fails or in trainer battles (where the boosted party finishes fights in 1-2 turns).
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
const { runWhitneyToMortyStages } = require('./playthrough-whitney-to-morty.cjs');
const { runMortyToJasmineStages } = require('./playthrough-morty-to-jasmine.cjs');
const { runJasmineToPryceStages } = require('./playthrough-jasmine-to-pryce.cjs');
const { runPryceToClairStages } = require('./playthrough-pryce-to-clair.cjs');
const { runClairToLeagueStages, runKantoToRedStages } = require('./playthrough-clair-to-red.cjs');
const { runMechanicsStages } = require('./playthrough-mechanics.cjs');
const {
  BlackoutError,
  selectBestMoveIndex,
  isBlackoutMap,
  healAtPokecenter,
  runStageWithRetry,
  recoverCherrygroveRival,
} = require('./playthrough-trainer.cjs');
const {
  CHECKPOINT_LEVELS,
  isWildBattle,
  applyCheckpointBoost,
} = require('./playthrough-workarounds.cjs');
const {
  STAGE_HARD_TIMEOUT_MS,
  WALK_HARD_TIMEOUT_MS,
  DIRS,
  findPath,
  wouldTriggerDisallowedWarp,
  createKeyTracker,
  formatDiagnostics,
  checkDeadline,
  runWithHardTimeout,
  collectVisibleOpenUiIds,
} = require('./playthrough-diagnostics.cjs');

const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60000;
const STAGE_TIMEOUT_MS = 60000;
const PLAYER_NAME = 'ASH';
const ROOT = arg('--root', path.resolve(__dirname, '..'));
const RESUME_SAVE = arg('--resume', null);
const MECHANICS_ONLY = process.argv.includes('--mechanics');
const PERF_ONLY = process.argv.includes('--perf');
const OUT = arg('--out', path.join(ROOT, 'test-results', 'playthrough'));
const MAPS_DIR = path.join(ROOT, 'public', 'assets', 'data', 'maps');

const mapCache = new Map();
function loadMap(mapId) {
  if (mapCache.has(mapId)) return mapCache.get(mapId);
  const file = path.join(MAPS_DIR, `${mapId}.json`);
  if (!fs.existsSync(file)) throw new Error(`map JSON not found: ${file}`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  mapCache.set(mapId, data);
  return data;
}

const itemData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'data', 'overworld_items.json'), 'utf8'));
/** Solid objects the BFS must route around: uncollected item balls (per the game's own save) and fruit trees. */
function solidObjectTiles(mapId, collected) {
  const out = [];
  for (const b of itemData.itemBalls) if (b.mapId === mapId && !collected.has(b.eventFlag)) out.push(`${b.x},${b.y}`);
  for (const t of itemData.fruitTrees) if (t.mapId === mapId) out.push(`${t.x},${t.y}`);
  return out;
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
let activeStageDeadline = null;
const keyTracker = createKeyTracker();

async function readDebug(page) {
  return page.evaluate(() => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null));
}

async function waitFor(predicate, label, timeout = STAGE_TIMEOUT_MS, interval = 250) {
  const ownEnd = Date.now() + timeout;
  const end = activeStageDeadline ? Math.min(ownEnd, activeStageDeadline) : ownEnd;
  while (Date.now() < end) {
    checkDeadline(activeStageDeadline, `waitFor(${label})`);
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, interval));
  }
  checkDeadline(activeStageDeadline, `waitFor(${label})`);
  throw new Error(`timed out after ${timeout / 1000} s waiting for ${label}`);
}

async function reportStageFailure(name, err, started, log) {
  let detail = err.message;
  if (currentPage) {
    const dbg = await readDebug(currentPage).catch(() => null);
    if (dbg) {
      // Ids of actually visible modal/menu/battle elements (skip descendants of display:none ancestors)
      dbg.openUi = await currentPage.evaluate(collectVisibleOpenUiIds).catch(() => []);
    }
    detail += ` ${formatDiagnostics(dbg, keyTracker.getRecent())}`;
    await currentPage.screenshot({ path: path.join(OUT, `fail-${log.length + 1}.png`) }).catch(() => {});
  }
  log.push({ name, ok: false, ms: Date.now() - started, error: detail });
  console.log(`PLAYTHROUGH: STOP at "${name}": ${detail}`);
}

/** Runs the stage body with a hard timeout; prints diagnostics and saves a screenshot on failure. */
async function stage(name, body, log, timeoutMs = STAGE_HARD_TIMEOUT_MS) {
  const started = Date.now();
  const prevDeadline = activeStageDeadline;
  activeStageDeadline = started + timeoutMs;
  keyTracker.reset();
  try {
    await runWithHardTimeout(`stage "${name}"`, body, timeoutMs);
    log.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PLAYTHROUGH: PASS ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (err) {
    await reportStageFailure(name, err, started, log);
    throw new StageFailure(name);
  } finally {
    activeStageDeadline = prevDeadline;
  }
}

/** Runs a stage with blackout recovery: retries once after a blackout, stops on the second. */
async function stageWithRetry(name, body, log, { timeoutMs = STAGE_HARD_TIMEOUT_MS, recover } = {}) {
  const prevDeadline = activeStageDeadline;
  keyTracker.reset();
  try {
    await runStageWithRetry({
      name,
      body: () => runWithHardTimeout(`stage "${name}"`, body, timeoutMs),
      log,
      timeoutMs,
      recover,
      onStart: (ms) => { activeStageDeadline = Date.now() + ms; },
      onFail: reportStageFailure,
      StageFailureClass: StageFailure,
    });
  } finally {
    activeStageDeadline = prevDeadline;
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
      checkDeadline(activeStageDeadline, `press(${key})`);
      keyTracker.record(key);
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

    const readStateAndUi = async () => {
      const raw = await page.evaluate(() => {
        const isVisible = (id) => {
          const el = document.getElementById(id);
          return !!el && getComputedStyle(el).display !== 'none';
        };
        const dbg = typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null;
        const buttons = isVisible('battle-fight-menu')
          ? Array.from(document.querySelectorAll('#battle-fight-menu button')).map((btn) => ({
            text: btn.textContent || '',
            ariaDisabled: btn.getAttribute('aria-disabled') === 'true',
          }))
          : [];
        const rivalOpen = isVisible('rival-naming-modal');
        const dialogueOpen = isVisible('dialogue-box');
        const starterOpen = isVisible('starter-choice-modal');
        const moveLearnOpen = isVisible('move-learn-modal');
        const evoOpen = isVisible('evolution-scene-modal');
        return {
          dbg,
          rivalOpen,
          blocking: dialogueOpen || starterOpen || rivalOpen || moveLearnOpen || evoOpen,
          menu: {
            actionOpen: isVisible('battle-action-menu'),
            fightOpen: isVisible('battle-fight-menu'),
            partyOpen: isVisible('battle-party-menu'),
            moveLearnOpen,
            evoOpen,
            buttons,
          },
        };
      });
      if (raw.menu.buttons.length > 0) {
        raw.menu.bestMoveKey = String(selectBestMoveIndex(raw.menu.buttons) + 1);
      } else {
        raw.menu.bestMoveKey = '1';
      }
      return raw;
    };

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
        await press('Enter', 180);
        return true;
      }
      return false;
    };

    const fightBattleToEnd = async (maxSteps = 500, deadlineMs = activeStageDeadline) => {
      let runAttempts = 0;
      for (let i = 0; i < maxSteps; i++) {
        checkDeadline(deadlineMs, 'fightBattleToEnd');
        const { dbg: s, menu } = await readStateAndUi();
        if (!s) return;
        if (menu.moveLearnOpen) {
          await press('Escape', 150);
          continue;
        }
        if (menu.evoOpen) {
          await press('Enter', 200);
          continue;
        }
        if (s.gameState !== 'BATTLE' && !menu.actionOpen && !menu.fightOpen && !menu.partyOpen) return;
        if (menu.partyOpen) { if (!(await handleForcedSwitch())) await press('Enter', 150); }
        else if (menu.fightOpen) await press(menu.bestMoveKey, 160);
        else if (menu.actionOpen) {
          if (runAttempts < 2 && isWildBattle(s)) { runAttempts += 1; await press('r', 160); }
          else await press('f', 120);
        } else await press('Enter', 140);
      }
    };

    const clearModalsAndBattles = async (maxSteps = 120, { maxBattleSteps = 500, deadlineMs = activeStageDeadline } = {}) => {
      for (let i = 0; i < maxSteps; i++) {
        checkDeadline(deadlineMs, 'clearModalsAndBattles');
        const { dbg: s, rivalOpen, blocking, menu } = await readStateAndUi();
        if (!s) return;
        if (rivalOpen) {
          await page.evaluate(() => document.getElementById('rival-confirm-btn')?.click());
          await page.waitForTimeout(250);
          continue;
        }
        if (menu.moveLearnOpen) {
          await press('Escape', 150);
          continue;
        }
        if (menu.evoOpen) {
          await press('Enter', 200);
          continue;
        }
        if (s.gameState === 'BATTLE') {
          await fightBattleToEnd(maxBattleSteps, deadlineMs);
          continue;
        }
        if (s.gameState === 'OVERWORLD' && !s.isAnyModalOpen && !s.isCutsceneLocked && !s.isMoving && !blocking) return;
        if (s.isAnyModalOpen || s.isCutsceneLocked || blocking) {
          await press('Enter', 140);
        } else {
          await page.waitForTimeout(80);
        }
      }
    };

    const waitIdle = async (timeout = 5000, deadlineMs = activeStageDeadline) => {
      const ownEnd = Date.now() + timeout;
      const end = deadlineMs ? Math.min(ownEnd, deadlineMs) : ownEnd;
      const remaining = Math.max(0, end - Date.now());
      checkDeadline(deadlineMs, 'waitIdle');
      return page.evaluate((maxMs) => new Promise((resolve) => {
        const stopAt = performance.now() + maxMs;
        const read = () => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null);
        const tick = () => {
          const s = read();
          if (!s || !s.isMoving || performance.now() >= stopAt) {
            resolve(s);
            return;
          }
          requestAnimationFrame(tick);
        };
        tick();
      }), remaining);
    };

    const stepDir = async (dirName, timeoutMs = 1200, deadlineMs = activeStageDeadline) => {
      checkDeadline(deadlineMs, `stepDir(${dirName})`);
      const before = await readDebug(page);
      if (!before) throw new Error('window.__crystalDebug() returned null');
      const key = DIRS[dirName].key;
      keyTracker.record(key);
      await page.keyboard.down(key);
      const ownEnd = Date.now() + timeoutMs;
      const end = deadlineMs ? Math.min(ownEnd, deadlineMs) : ownEnd;
      const remaining = Math.max(0, end - Date.now());
      let changed = false;
      try {
        changed = await page.evaluate(({ bMap, bX, bY, maxMs }) => new Promise((resolve) => {
          const stopAt = performance.now() + maxMs;
          const read = () => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null);
          const tick = () => {
            const now = read();
            if (now) {
              if (now.isMoving || now.mapId !== bMap || now.x !== bX || now.y !== bY) {
                resolve(true);
                return;
              }
              if (now.isAnyModalOpen || now.isCutsceneLocked || now.gameState === 'BATTLE') {
                resolve(false);
                return;
              }
            }
            if (performance.now() >= stopAt) {
              resolve(false);
              return;
            }
            requestAnimationFrame(tick);
          };
          tick();
        }), { bMap: before.mapId, bX: before.x, bY: before.y, maxMs: remaining });
      } finally {
        await page.keyboard.up(key);
      }
      await waitIdle(2000, deadlineMs);
      return changed;
    };

    /** Hold a direction key continuously across `count` straight non-ledge, non-warp tiles. */
    const runStraight = async (dirName, count, before, timeoutMs = 4000, deadlineMs = activeStageDeadline) => {
      if (count <= 1) {
        const ok = await stepDir(dirName, 1200, deadlineMs);
        return ok ? 'done' : 'stuck';
      }
      checkDeadline(deadlineMs, `runStraight(${dirName}x${count})`);
      const d = DIRS[dirName];
      const key = d.key;
      const endX = before.x + d.dx * count;
      const endY = before.y + d.dy * count;
      const prevX = endX - d.dx;
      const prevY = endY - d.dy;
      const ownEnd = Date.now() + timeoutMs;
      const end = deadlineMs ? Math.min(ownEnd, deadlineMs) : ownEnd;
      const remaining = Math.max(0, end - Date.now());
      keyTracker.record(`${key}x${count}`);
      await page.keyboard.down(key);
      let status = 'stuck';
      try {
        status = await page.evaluate(({ bMap, bX, bY, dx, dy, endX, endY, prevX, prevY, maxMs }) => new Promise((resolve) => {
          const startedAt = performance.now();
          const stopAt = startedAt + maxMs;
          let lastX = bX;
          let lastY = bY;
          let lastMoving = false;
          let lastProgressAt = startedAt;
          const read = () => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null);
          const tick = () => {
            const now = read();
            const t = performance.now();
            if (now) {
              if (now.mapId !== bMap) { resolve('warp'); return; }
              if (now.gameState !== 'OVERWORLD' || now.isAnyModalOpen || now.isCutsceneLocked) { resolve('interrupt'); return; }
              if (now.x === endX && now.y === endY) { resolve('done'); return; }
              if (now.x === prevX && now.y === prevY && now.isMoving) { resolve('done'); return; }
              // Guard against overshooting or unexpected deviation along the perpendicular axis.
              const proj = (now.x - bX) * dx + (now.y - bY) * dy;
              const perp = (now.x - bX) * dy + (now.y - bY) * dx;
              const targetProj = (endX - bX) * dx + (endY - bY) * dy;
              if (perp !== 0 || proj < 0 || proj >= targetProj) { resolve('done'); return; }
              if (now.x !== lastX || now.y !== lastY || now.isMoving !== lastMoving) {
                lastX = now.x;
                lastY = now.y;
                lastMoving = now.isMoving;
                lastProgressAt = t;
              } else if (!now.isMoving && t - lastProgressAt >= 450) {
                resolve(now.x === bX && now.y === bY ? 'stuck' : 'done');
                return;
              }
            }
            if (t >= stopAt) {
              resolve(lastX === bX && lastY === bY ? 'stuck' : 'done');
              return;
            }
            requestAnimationFrame(tick);
          };
          tick();
        }), { bMap: before.mapId, bX: before.x, bY: before.y, dx: d.dx, dy: d.dy, endX, endY, prevX, prevY, maxMs: remaining });
      } finally {
        await page.keyboard.up(key);
      }
      await waitIdle(2000, deadlineMs);
      return status;
    };

    const countStraightSteps = (map, sx, sy, pathDirs, blocked, allowWarpKeys, goalFn) => {
      if (!pathDirs || pathDirs.length === 0) return 0;
      const dir = pathDirs[0];
      const d = DIRS[dir];
      const warpSet = new Set((map.warps || []).map((w) => `${w.x},${w.y}`));
      let cx = sx;
      let cy = sy;
      let count = 0;
      for (let i = 0; i < pathDirs.length && pathDirs[i] === dir; i++) {
        const nx = cx + d.dx;
        const ny = cy + d.dy;
        if (nx < 0 || nx >= map.width || ny < 0 || ny >= map.height) break;
        const col = map.collisionGrid[ny * map.width + nx];
        // Ledges jump 2 tiles; let single stepDir handle them safely.
        if (col !== 0 && col !== 2) break;
        const key = `${nx},${ny}`;
        if (blocked.has(key)) break;
        if (i > 0 && (warpSet.has(key) || (allowWarpKeys && allowWarpKeys.has(key)))) break;
        if (i === 0 && wouldTriggerDisallowedWarp(map, cx, cy, dir, goalFn, allowWarpKeys)) break;
        count += 1;
        cx = nx;
        cy = ny;
        if (goalFn(cx, cy) || warpSet.has(key)) break;
      }
      return count;
    };

    const walkTo = async (mapId, goalFn, { targetMapId = null, maxSteps = 200, label = 'target', allowWarpKeys = null, exitDir = null, walkTimeoutMs = WALK_HARD_TIMEOUT_MS } = {}) => {
      const walkDeadline = activeStageDeadline ? Math.min(Date.now() + walkTimeoutMs, activeStageDeadline) : Date.now() + walkTimeoutMs;
      let stuckCount = 0;
      let noPathRetries = 0;
      const learnedBlocked = new Set(); // tiles a real step bounced off (objects the lists above do not know about)
      let collected = null;
      const refreshCollected = async () => {
        collected = new Set(await page.evaluate(() => {
          try { return JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').collectedItems || []; } catch { return []; }
        }));
      };
      for (let step = 0; step < maxSteps; step++) {
        checkDeadline(walkDeadline, `walkTo(${mapId} -> ${label})`);
        let { dbg: s, blocking } = await readStateAndUi();
        if (!s) throw new Error('missing debug hook');
        if (s.gameState !== 'OVERWORLD' || s.isAnyModalOpen || s.isCutsceneLocked || s.isMoving || blocking) {
          await clearModalsAndBattles(40, { deadlineMs: walkDeadline });
          collected = null;
          ({ dbg: s } = await readStateAndUi());
          if (!s) throw new Error('missing debug hook');
        }
        if (targetMapId && s.mapId === targetMapId) return s;
        if (s.mapId !== mapId) {
          if (targetMapId) {
            if (isBlackoutMap(s.mapId, mapId, targetMapId)) {
              throw new BlackoutError(`blacked out to "${s.mapId}" while walking on "${mapId}" toward "${targetMapId}" (${label})`);
            }
            throw new Error(`unexpectedly warped to "${s.mapId}" while walking on "${mapId}" toward "${targetMapId}" (${label})`);
          }
          return s;
        }
        if (goalFn(s.x, s.y)) {
          if (exitDir && targetMapId) {
            await stepDir(exitDir, 1200, walkDeadline);
            await waitIdle(1500, walkDeadline);
            const after = await readDebug(page);
            if (after && after.mapId === targetMapId) return after;
            await stepDir(exitDir, 1200, walkDeadline);
            return waitIdle(1500, walkDeadline);
          }
          return s;
        }

        const map = loadMap(mapId);
        const blocked = new Set(s.npcs.map((n) => `${n.x},${n.y}`));
        if (!collected) await refreshCollected();
        for (const t of solidObjectTiles(mapId, collected)) blocked.add(t);
        for (const t of learnedBlocked) blocked.add(t);
        const pathDirs = findPath(map, s.x, s.y, goalFn, blocked, { allowWarpKeys });
        if (!pathDirs || pathDirs.length === 0) {
          if (learnedBlocked.size > 0) {
            // Learned tiles are guesses from bounced steps (a trainer's sight line or a moving NPC can cause one);
            // if they leave no way through, forget them before giving up (FastShip1F: the only access tile of a cabin door).
            learnedBlocked.clear();
            noPathRetries = 0;
            continue;
          }
          if (noPathRetries < 5) {
            noPathRetries += 1;
            await page.waitForTimeout(450);
            continue;
          }
          throw new Error(`no BFS path on ${mapId} from (${s.x},${s.y}) to ${label} (blocked NPCs: ${Array.from(blocked).join(' ')})`);
        }
        noPathRetries = 0;
        const nextDir = pathDirs[0];
        if (wouldTriggerDisallowedWarp(map, s.x, s.y, nextDir, goalFn, allowWarpKeys)) {
          throw new Error(`refusing step ${nextDir} on ${mapId} from (${s.x},${s.y}) toward ${label}: would trigger disallowed warp`);
        }
        const runLen = Math.max(1, countStraightSteps(map, s.x, s.y, pathDirs, blocked, allowWarpKeys, goalFn));
        const runTimeout = Math.max(1500, 600 + runLen * 400);
        const status = await runStraight(nextDir, runLen, s, runTimeout, walkDeadline);
        if (status === 'interrupt') {
          await clearModalsAndBattles(120, { deadlineMs: walkDeadline });
          collected = null;
          stuckCount = 0;
          continue;
        }
        const postStep = await readDebug(page);
        if (postStep && (postStep.gameState === 'BATTLE' || postStep.isAnyModalOpen || postStep.isCutsceneLocked)) {
          await clearModalsAndBattles(120, { deadlineMs: walkDeadline });
          collected = null;
          stuckCount = 0;
          continue;
        }
        if (status === 'stuck') {
          stuckCount += 1;
          await clearModalsAndBattles(40, { deadlineMs: walkDeadline });
          collected = null;
          if (stuckCount === 2) {
            // Two failed steps in a row: something solid is there. Remember it and re-plan around it.
            learnedBlocked.add(`${s.x + (nextDir === 'LEFT' ? -1 : nextDir === 'RIGHT' ? 1 : 0)},${s.y + (nextDir === 'UP' ? -1 : nextDir === 'DOWN' ? 1 : 0)}`);
            noPathRetries = 0;
          }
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
        checkDeadline(activeStageDeadline, `faceAndInteract(${dirName})`);
        keyTracker.record(key);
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

    const playCtx = {
      page, stage, stageWithRetry, walkTo, waitFor, readDebug, clearModalsAndBattles,
      talkToNpc, faceAndInteract, stepDir, loadMap, shot, log, url, outDir: OUT, saveProgress: (file) => saveProgress(file),
      checkpoint: (name, level) => applyCheckpointBoost(playCtx, url, name, level),
    };

    /** Dev shortcut: keep the game's own save (localStorage) so later stages can be run alone. */
    const saveProgress = async (file) => {
      fs.writeFileSync(path.join(OUT, file), await page.evaluate((k) => localStorage.getItem(k) || '', 'crystal-overdrive-save'));
    };

    if (RESUME_SAVE) {
      const saved = fs.readFileSync(RESUME_SAVE, 'utf8');
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.evaluate(({ k, v }) => localStorage.setItem(k, v), { k: 'crystal-overdrive-save', v: saved });
      const booted = page.waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS }).then(() => true, () => false);
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (!(await booted)) throw new Error('no boot line after resume reload');
      await page.waitForTimeout(1500);
      await press('Enter', 900);
      await press('Enter', 1200);
      await waitFor(async () => (await readDebug(page))?.gameState === 'OVERWORLD', 'overworld after resume', 20000, 200);
      await clearModalsAndBattles(20);
      if (MECHANICS_ONLY) {
        await runMechanicsStages(playCtx);
        return;
      }
      if (PERF_ONLY) {
        const { runPerfStages } = require('./playthrough-perf.cjs');
        await runPerfStages(playCtx);
        return;
      }
      // A save written after Morty (after-morty.save.json) skips the Whitney-to-Morty stages;
      // after-jasmine.save.json skips Morty-to-Jasmine too; after-pryce.save.json skips Jasmine-to-Pryce too.
      const resumeName = path.basename(RESUME_SAVE);
      const fromMorty = resumeName.startsWith('after-morty');
      const fromJasmine = resumeName.startsWith('after-jasmine');
      const fromLeague = resumeName.startsWith('after-league') || resumeName.startsWith('after-hall-of-fame') || resumeName.startsWith('after-kanto') || resumeName.startsWith('after-cinnabar') || resumeName.startsWith('after-route-28') || resumeName.startsWith('after-silver-cave') || resumeName.startsWith('after-red');
      const fromClair = fromLeague || resumeName.startsWith('after-clair');
      const fromPryce = fromClair || resumeName.startsWith('after-pryce');
      playCtx.skipKantoPart1 = resumeName.startsWith('after-kanto-part1') || resumeName.startsWith('after-kanto-part2') || resumeName.startsWith('after-cinnabar') || resumeName.startsWith('after-route-28') || resumeName.startsWith('after-silver-cave') || resumeName.startsWith('after-red');
      if (!fromMorty && !fromJasmine && !fromPryce) {
        await runWhitneyToMortyStages(playCtx);
        await saveProgress('after-morty.save.json');
      }
      if (!fromJasmine && !fromPryce) {
        await runMortyToJasmineStages(playCtx);
        await saveProgress('after-jasmine.save.json');
      }
      if (!fromPryce) {
        await runJasmineToPryceStages(playCtx);
        await saveProgress('after-pryce.save.json');
      }
      if (!fromClair) {
        await runPryceToClairStages(playCtx);
        await saveProgress('after-clair.save.json');
      }
      if (!fromLeague) {
        await runClairToLeagueStages(playCtx);
        await saveProgress('after-hall-of-fame.save.json');
      }
      await runKantoToRedStages(playCtx);
      return;
    }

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
      await walkTo('new_bark_town', (x, y) => x === 6 && y === 3, { targetMapId: 'elms_lab', exitDir: 'UP', label: 'Elm\'s lab door (6,3)' });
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
      await playCtx.checkpoint('post_starter', CHECKPOINT_LEVELS.post_starter);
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
    await stageWithRetry('Elm\'s Lab (Egg delivered): return via Cherrygrove rival battle and deliver the Egg', async () => {
      let s = await readDebug(page);
      if (s?.mapId === 'mr_pokemons_house') {
        await walkTo('mr_pokemons_house', (x, y) => (x === 2 || x === 3) && y === 7, { targetMapId: 'route_30', exitDir: 'DOWN', label: 'Mr. Pokémon\'s House exit' });
        await waitFor(async () => (await readDebug(page))?.mapId === 'route_30', 'route_30', 10000, 200);
        await clearModalsAndBattles(40);
      }
      s = await readDebug(page);
      if (s?.mapId === 'route_30') {
        await playCtx.checkpoint('post_starter', CHECKPOINT_LEVELS.post_starter);
      }
      s = await readDebug(page);
      if (s?.mapId === 'route_30') {
        await walkTo('route_30', (_x, y) => y === 53, { targetMapId: 'cherrygrove_city', exitDir: 'DOWN', maxSteps: 250, label: 'Route 30 south edge (y=53)' });
        await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
        await clearModalsAndBattles(40);
      }
      s = await readDebug(page);
      if (s?.mapId === 'cherrygrove_city') {
        await healAtPokecenter(playCtx, 'cherrygrove_city');
        await walkTo('cherrygrove_city', (x) => x === 39, { targetMapId: 'route_29', exitDir: 'RIGHT', maxSteps: 220, label: 'Cherrygrove east edge (x=39)' });
        await clearModalsAndBattles(200);
        await waitFor(async () => (await readDebug(page))?.mapId === 'route_29', 'route_29', 15000, 200);
      }
      await walkTo('route_29', (x) => x === 59, { targetMapId: 'new_bark_town', exitDir: 'RIGHT', maxSteps: 260, label: 'Route 29 east edge (x=59)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
      await clearModalsAndBattles(40);
      await walkTo('new_bark_town', (x, y) => x === 6 && y === 3, { targetMapId: 'elms_lab', exitDir: 'UP', label: 'Elm\'s lab door (6,3)' });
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
    }, log, { timeoutMs: 240_000, recover: () => recoverCherrygroveRival(playCtx) });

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
    await stageWithRetry('Sprout Tower: climb to 3F, battle Elder Li, and return to Violet City', async () => {
      await playCtx.checkpoint('zephyr_badge', CHECKPOINT_LEVELS.zephyr_badge);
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
    }, log, { timeoutMs: 240_000, recover: async () => { await clearModalsAndBattles(60); await healAtPokecenter(playCtx, 'violet_city'); } });

    // ─── Stage 17: Violet Gym (Falkner / Zephyr Badge) ───────────────────────
    await stageWithRetry('Zephyr Badge: enter Violet Gym and defeat Falkner', async () => {
      await playCtx.checkpoint('zephyr_badge', CHECKPOINT_LEVELS.zephyr_badge);
      await walkTo('violet_city', (x, y) => x === 18 && y === 17, { targetMapId: 'violet_gym', exitDir: 'UP', maxSteps: 220, label: 'Violet Gym door (18,17)' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'violet_gym', 'violet_gym', 10000, 200);
      await talkToNpc('violet_gym', 'falkner', { maxBattleSteps: 360 });
      const after = await readDebug(page);
      if (!after || !after.storyFlags.includes('falkner_defeated')) {
        throw new Error('falkner_defeated not set after battling Falkner');
      }
      await shot('17-zephyr-badge.png');
    }, log, { timeoutMs: 240_000, recover: async () => { await clearModalsAndBattles(60); await healAtPokecenter(playCtx, 'violet_city'); } });

    await runFalknerToWhitneyStages(playCtx);
    // Dev shortcut: keep the save at Whitney so later stages can be run alone (--resume <file>).
    fs.writeFileSync(path.join(OUT, 'after-whitney.save.json'), await page.evaluate((k) => localStorage.getItem(k) || '', 'crystal-overdrive-save'));
    await runWhitneyToMortyStages(playCtx);
    await saveProgress('after-morty.save.json');
    await runMortyToJasmineStages(playCtx);
    await saveProgress('after-jasmine.save.json');
    await runJasmineToPryceStages(playCtx);
    await saveProgress('after-pryce.save.json');
    await runPryceToClairStages(playCtx);
    await saveProgress('after-clair.save.json');
    await runClairToLeagueStages(playCtx);
    await saveProgress('after-hall-of-fame.save.json');
    await runKantoToRedStages(playCtx);
    await saveProgress('after-red.save.json');
  } catch (err) {
    if (!(err instanceof StageFailure)) console.log(`PLAYTHROUGH: unexpected error: ${err.stack || err.message}`);
    failedAt = err instanceof StageFailure ? err.message : 'unexpected error';
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close().catch(() => {});
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    for (const s of log) console.log(`PLAYTHROUGH: stage ${s.ok ? 'ok  ' : 'FAIL'} ${(s.ms / 1000).toFixed(1).padStart(6)} s  ${s.name}${s.ms > 120000 ? '  (OVER 120 s)' : ''}`);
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
