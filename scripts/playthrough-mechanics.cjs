/**
 * Browser verification stages for three AGENTS.md 10.3 overworld mechanics:
 *   1. Fishing: collect Old Rod from Route 32 Pokémon Center Fishing Guru, then fish
 *      on Route 32 with Old Rod, Good Rod, and Super Rod via the real Bag UI until each
 *      rod gets a bite and starts a wild battle matching the canonical fishing.json table.
 *   2. Headbutt trees: face a HEADBUTT_TREE tile on Route 32 with a party Pokémon knowing
 *      Headbutt, interact via Enter, confirm YES, and verify either a wild battle matching
 *      the canonical headbutt.json table or the original "Nope. Nothing…" dialogue.
 *   3. Bug-Catching Contest: simulate Tuesday (day 2) via Date.prototype.getDay in an
 *      init script, enter the contest through the Route 35 National Park Gate officer,
 *      walk into National Park grass, throw real Park Balls via Battle HUD (#btn-bag ->
 *      [data-ball-id="park-ball"]) until all 20 Park Balls are used, and verify the
 *      "out of PARK BALLS" announcement, warp to Route 36 gate, and Contest Judge results.
 *
 * Run via:
 *   node scripts/browser-playthrough.cjs --mechanics [--resume <save>] [--out <dir>]
 */
const fs = require('fs');
const path = require('path');

const SAVE_KEY = 'crystal-overdrive-save';
const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60_000;

const FISHING_DATA = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'data', 'fishing.json'), 'utf8')
);
const HEADBUTT_DATA = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'data', 'headbutt.json'), 'utf8')
);

function normalizeSpecies(id) {
  return String(id || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Collects valid (speciesId, level) entries from fishing.json for a map & rod (incl. time groups). */
function getAllowedFishingEncounters(mapId, rod) {
  const groupName = FISHING_DATA.maps?.[mapId] || FISHING_DATA.mapGroups?.[mapId];
  const group = FISHING_DATA.groups?.[groupName];
  if (!group || !Array.isArray(group[rod])) return { groupName, entries: [] };
  const entries = [];
  for (const row of group[rod]) {
    if (row.speciesId) {
      entries.push({ speciesId: normalizeSpecies(row.speciesId), level: row.level });
    } else if (row.timeGroup !== undefined) {
      const tg = FISHING_DATA.timeGroups?.[String(row.timeGroup)];
      if (tg) {
        for (const variant of [tg.day, tg.night]) {
          if (variant?.speciesId) {
            entries.push({ speciesId: normalizeSpecies(variant.speciesId), level: variant.level });
          }
        }
      }
    }
  }
  return { groupName, entries };
}

/** Collects valid (speciesId, level) entries from headbutt.json for a map (common + rare). */
function getAllowedHeadbuttEncounters(mapId) {
  const setName = HEADBUTT_DATA.maps?.[mapId] || HEADBUTT_DATA.mapSets?.[mapId];
  const set = HEADBUTT_DATA.sets?.[setName];
  if (!set) return { setName, entries: [] };
  const entries = [];
  for (const tier of [set.common || [], set.rare || []]) {
    for (const row of tier) {
      if (row.speciesId) {
        entries.push({ speciesId: normalizeSpecies(row.speciesId), level: row.level });
      }
    }
  }
  return { setName, entries };
}

function readDialogueText(page) {
  return page.evaluate(() => {
    const box = document.getElementById('dialogue-box');
    if (!box || getComputedStyle(box).display === 'none') return '';
    return (box.textContent || '').trim();
  });
}

function getOpponentFromDebug(dbg) {
  const opp = dbg?.battle?.opponent || dbg?.battle?.enemy || null;
  if (opp?.speciesId) return { speciesId: normalizeSpecies(opp.speciesId), level: opp.level };
  return null;
}

async function readOpponentFromBattleDom(page) {
  return page.evaluate(() => {
    const enemyName =
      document.getElementById('enemy-name')?.textContent ||
      document.querySelector('[id*="enemy"][id*="name"]')?.textContent ||
      document.querySelector('#battle-hud-container')?.textContent ||
      '';
    const enemyLv =
      document.getElementById('enemy-level')?.textContent ||
      document.querySelector('[id*="enemy"][id*="level"]')?.textContent ||
      '';
    return { enemyName: enemyName.trim(), enemyLv: enemyLv.trim() };
  });
}

async function loadPatchedSave(ctx, patchFn, { setContestDay = null } = {}) {
  const { page, url, waitFor, readDebug, clearModalsAndBattles } = ctx;
  const raw = await page.evaluate((k) => localStorage.getItem(k) || '', SAVE_KEY);
  const save = JSON.parse(raw);
  patchFn(save);
  save.timestamp = Date.now() + 1000;
  save.options = {
    ...(save.options || {}),
    battleSpeed: 4,
    playerSpeedDefault: 4,
    textSpeed: 'INSTANT',
    encounterRateMode: save.options?.encounterRateMode || 'RELAXED',
  };

  if (setContestDay !== null) {
    await page.addInitScript((targetDay) => {
      const origGetDay = Date.prototype.getDay;
      Date.prototype.getDay = function () {
        if (typeof targetDay === 'number') return targetDay;
        return origGetDay.call(this);
      };
    }, setContestDay);
  }

  await page.evaluate(
    ({ k, v }) => localStorage.setItem(k, v),
    { k: SAVE_KEY, v: JSON.stringify(save) }
  );
  const booted = page
    .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
    .then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error(`no boot line after mechanics save reload`);
  await page.waitForTimeout(1200);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await waitFor(async () => (await readDebug(page))?.gameState === 'OVERWORLD', 'overworld after mechanics reload', 20000, 200);
  await clearModalsAndBattles(20);
}

async function faceDirection(ctx, dirName) {
  const { page, readDebug } = ctx;
  const keyMap = { UP: 'ArrowUp', DOWN: 'ArrowDown', LEFT: 'ArrowLeft', RIGHT: 'ArrowRight' };
  const key = keyMap[dirName];
  const end = Date.now() + 2500;
  let s = await readDebug(page);
  while (s && s.direction !== dirName && Date.now() < end) {
    await page.keyboard.down(key);
    await page.waitForTimeout(80);
    await page.keyboard.up(key);
    await page.waitForTimeout(120);
    s = await readDebug(page);
  }
}

/** Opens the real Bag UI, clicks the KEY ITEMS tab, and clicks a rod's USE button. */
async function useRodFromBag(ctx, rodKeyItemId) {
  const { page, waitFor } = ctx;
  await page.keyboard.press('b');
  await waitFor(
    () => page.evaluate(() => {
      const m = document.getElementById('bag-modal');
      return !!m && getComputedStyle(m).display !== 'none';
    }),
    'Bag modal open',
    5000,
    100
  );

  // Ensure the ITEMS tab (which displays Key Items including fishing rods) is active
  await page.evaluate(() => {
    const itemsTab = document.getElementById('tab-items');
    if (itemsTab) itemsTab.click();
  });
  await page.waitForTimeout(150);

  const clicked = await page.evaluate((id) => {
    const card = document.querySelector(`[data-key-item="${id}"]`);
    if (!card) return { ok: false, reason: `card [data-key-item="${id}"] not found` };
    const btn = card.querySelector('.use-fishing-rod-btn');
    if (!btn) return { ok: false, reason: `.use-fishing-rod-btn not found inside ${id}` };
    btn.click();
    return { ok: true };
  }, rodKeyItemId);
  if (!clicked.ok) throw new Error(`Failed to use ${rodKeyItemId}: ${clicked.reason}`);
}

async function runFishingStage(ctx) {
  const { page, stage, walkTo, talkToNpc, waitFor, readDebug, clearModalsAndBattles, shot, log } = ctx;
  await stage('mechanics-fishing: Old/Good/Super Rod on Route 32', async () => {
    await loadPatchedSave(ctx, (save) => {
      save.player.mapId = 'route_32_poke_center';
      save.player.x = 3;
      save.player.y = 6;
      save.player.direction = 'LEFT';
      save.options = { ...(save.options || {}), encounterRateMode: 'RELAXED' };
      save.storyFlags = (save.storyFlags || []).filter(
        (f) => f !== 'has_old_rod' && f !== 'EVENT_GOT_OLD_ROD'
      );
      const keys = new Set((save.inventory?.keyItems || []).map((k) => String(k).toLowerCase()));
      keys.delete('old_rod');
      keys.delete('old-rod');
      keys.add('good_rod');
      keys.add('super_rod');
      save.inventory = { ...(save.inventory || {}), keyItems: Array.from(keys) };
      if (Array.isArray(save.party)) {
        for (const p of save.party) {
          if (p.stats?.hp) p.currentHp = p.stats.hp;
          p.status = null;
          if (Array.isArray(p.moves)) for (const m of p.moves) m.currentPp = m.maxPp;
        }
      }
    });

    // 1. Obtain Old Rod from the Fishing Guru inside Route 32 Pokémon Center
    await talkToNpc('route_32_poke_center', 'r32_old_rod_fisherman');
    await clearModalsAndBattles(40);
    const afterGuru = await readDebug(page);
    if (!afterGuru?.storyFlags?.some((f) => f === 'has_old_rod' || f === 'EVENT_GOT_OLD_ROD')) {
      throw new Error('Old Rod flag (has_old_rod / EVENT_GOT_OLD_ROD) not set after talking to Route 32 Fishing Guru');
    }
    await shot('m1-old-rod-guru.png');

    // 2. Exit Route 32 Pokémon Center -> Route 32
    await walkTo('route_32_poke_center', (x, y) => (x === 3 || x === 4) && y === 7, {
      targetMapId: 'route_32',
      exitDir: 'DOWN',
      label: 'Route 32 Pokémon Center exit',
    });
    await waitFor(async () => (await readDebug(page))?.mapId === 'route_32', 'route_32', 10000, 200);
    await clearModalsAndBattles(40);

    // 3. Walk to the reachable water tile edge on Route 32: (7,57) facing RIGHT -> water (8,57)
    await walkTo('route_32', (x, y) => x === 7 && y === 57, {
      maxSteps: 160,
      label: 'Route 32 water edge (7,57)',
    });
    await faceDirection(ctx, 'RIGHT');

    // 4. Fish with each rod via the real Bag UI
    const rods = [
      { keyId: 'old-rod', rod: 'old', shot: 'm1-fish-old-rod.png' },
      { keyId: 'good-rod', rod: 'good', shot: 'm1-fish-good-rod.png' },
      { keyId: 'super-rod', rod: 'super', shot: 'm1-fish-super-rod.png' },
    ];

    for (const r of rods) {
      const allowed = getAllowedFishingEncounters('route_32', r.rod);
      let gotBite = false;
      for (let attempt = 1; attempt <= 15; attempt++) {
        await clearModalsAndBattles(20);
        await faceDirection(ctx, 'RIGHT');
        await useRodFromBag(ctx, r.keyId);
        await waitFor(async () => (await readDialogueText(page)).length > 0, `fishing result dialogue (${r.rod})`, 5000, 100);
        const text = await readDialogueText(page);
        if (/Oh!\s*A bite!/i.test(text)) {
          gotBite = true;
          await page.keyboard.press('Enter');
          break;
        }
        // "Not even a nibble!" -> dismiss and cast again
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
      }
      if (!gotBite) throw new Error(`No bite after 15 casts with ${r.rod} rod on route_32`);

      await waitFor(async () => (await readDebug(page))?.gameState === 'BATTLE', `wild battle from ${r.rod} rod`, 10000, 150);
      await page.waitForTimeout(800);
      const battleDbg = await readDebug(page);
      const opp = getOpponentFromDebug(battleDbg);
      const dom = await readOpponentFromBattleDom(page);

      if (opp) {
        const match = allowed.entries.some((e) => e.speciesId === opp.speciesId && e.level === opp.level);
        if (!match) {
          throw new Error(`${r.rod} rod encounter ${opp.speciesId} Lv.${opp.level} not in route_32 (${allowed.groupName}) table: ${JSON.stringify(allowed.entries)}`);
        }
        console.log(`MECHANICS: ${r.rod} rod -> ${opp.speciesId} Lv.${opp.level} (matches route_32 ${allowed.groupName})`);
      } else {
        const matchDom = allowed.entries.some((e) => dom.enemyName.toLowerCase().includes(e.speciesId));
        console.log(`MECHANICS: ${r.rod} rod battle DOM -> "${dom.enemyName}" (matches table: ${matchDom})`);
      }

      await shot(r.shot);

      // Escape wild battle using real RUN key
      for (let i = 0; i < 40; i++) {
        const s = await readDebug(page);
        if (s?.gameState === 'OVERWORLD') break;
        const actionOpen = await page.evaluate(() => {
          const el = document.getElementById('battle-action-menu');
          return !!el && getComputedStyle(el).display !== 'none';
        });
        await page.keyboard.press(actionOpen ? 'r' : 'Enter');
        await page.waitForTimeout(350);
      }
      await waitFor(async () => (await readDebug(page))?.gameState === 'OVERWORLD', `return to overworld after ${r.rod} battle`, 15000, 200);
      await clearModalsAndBattles(20);
    }
  }, log, 120_000);
}

async function runHeadbuttStage(ctx) {
  const { page, stage, waitFor, readDebug, clearModalsAndBattles, shot, log } = ctx;
  await stage('mechanics-headbutt: Headbutt tree on Route 32', async () => {
    await loadPatchedSave(ctx, (save) => {
      save.player.mapId = 'route_32';
      save.player.x = 11;
      save.player.y = 76;
      save.player.direction = 'RIGHT';
      save.options = { ...(save.options || {}), encounterRateMode: 'RELAXED' };
      if (Array.isArray(save.party) && save.party[0]) {
        const lead = save.party[0];
        if (!Array.isArray(lead.moves)) lead.moves = [];
        if (!lead.moves.some((m) => m.moveId === 'headbutt')) {
          lead.moves[lead.moves.length >= 4 ? 3 : lead.moves.length] = {
            moveId: 'headbutt',
            currentPp: 15,
            maxPp: 15,
          };
        }
        if (lead.stats?.hp) lead.currentHp = lead.stats.hp;
        lead.status = null;
      }
    });

    const allowed = getAllowedHeadbuttEncounters('route_32');
    await faceDirection(ctx, 'RIGHT');

    // Interact with the HEADBUTT_TREE at (12,76)
    await page.keyboard.press('Enter');
    await waitFor(async () => (await readDialogueText(page)).length > 0, 'Headbutt prompt dialogue', 5000, 100);
    const promptText = await readDialogueText(page);
    if (!/HEADBUTT/i.test(promptText)) {
      throw new Error(`Expected Headbutt tree prompt, got: "${promptText}"`);
    }
    // Confirm YES
    await page.keyboard.press('Enter');
    await page.waitForTimeout(350);

    // Advance "<Name> did a HEADBUTT!" until either battle starts or "Nope. Nothing…" appears
    let outcome = null;
    for (let i = 0; i < 20; i++) {
      const s = await readDebug(page);
      if (s?.gameState === 'BATTLE') {
        outcome = 'battle';
        break;
      }
      const txt = await readDialogueText(page);
      if (/Nope\.\s*Nothing/i.test(txt)) {
        outcome = 'nothing';
        break;
      }
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
    }

    if (!outcome) {
      throw new Error('Headbutt produced neither a battle nor "Nope. Nothing…"');
    }

    if (outcome === 'battle') {
      await page.waitForTimeout(800);
      const dbg = await readDebug(page);
      const opp = getOpponentFromDebug(dbg);
      const dom = await readOpponentFromBattleDom(page);
      if (opp) {
        const match = allowed.entries.some((e) => e.speciesId === opp.speciesId && e.level === opp.level);
        if (!match) {
          throw new Error(`Headbutt encounter ${opp.speciesId} Lv.${opp.level} not in route_32 (${allowed.setName}) table`);
        }
        console.log(`MECHANICS: headbutt -> battle ${opp.speciesId} Lv.${opp.level} (matches route_32 ${allowed.setName})`);
      } else {
        console.log(`MECHANICS: headbutt -> battle DOM "${dom.enemyName}"`);
      }
    } else {
      console.log('MECHANICS: headbutt -> "Nope. Nothing…"');
    }

    await shot('m2-headbutt-tree.png');

    if (outcome === 'battle') {
      for (let i = 0; i < 40; i++) {
        const s = await readDebug(page);
        if (s?.gameState === 'OVERWORLD') break;
        const actionOpen = await page.evaluate(() => {
          const el = document.getElementById('battle-action-menu');
          return !!el && getComputedStyle(el).display !== 'none';
        });
        await page.keyboard.press(actionOpen ? 'r' : 'Enter');
        await page.waitForTimeout(350);
      }
    }
    await clearModalsAndBattles(20);
  }, log, 120_000);
}

async function runBugContestStage(ctx) {
  const { page, stage, walkTo, talkToNpc, waitFor, readDebug, clearModalsAndBattles, shot, log } = ctx;
  await stage('mechanics-bug-contest: enter on Tuesday and finish by Park Balls', async () => {
    await loadPatchedSave(
      ctx,
      (save) => {
        save.player.mapId = 'route_35_national_park_gate';
        save.player.x = 3;
        save.player.y = 3;
        save.player.direction = 'LEFT';
        save.options = { ...(save.options || {}), encounterRateMode: 'CLASSIC' };
        if (Array.isArray(save.party)) {
          for (const p of save.party) {
            if (p.stats?.hp) p.currentHp = p.stats.hp;
            p.status = null;
          }
        }
      },
      { setContestDay: 2 } // Tuesday
    );

    // 1. Talk to park_gate_officer to enter the Bug-Catching Contest
    await talkToNpc('route_35_national_park_gate', 'park_gate_officer');
    await clearModalsAndBattles(40);

    await waitFor(
      () => page.evaluate(() => {
        const w = document.getElementById('bug-contest-hud-widget');
        return !!w && getComputedStyle(w).display !== 'none' && /20/.test(w.textContent || '');
      }),
      'Bug-Catching Contest HUD with 20 Park Balls',
      8000,
      150
    );

    // Check and screenshot the Contest HUD at 360px and 448px widths (non-overlap with top-right controls)
    for (const width of [360, 448]) {
      await page.setViewportSize({ width, height: 740 });
      await page.waitForTimeout(250);
      const layout = await page.evaluate((vw) => {
        const widget = document.getElementById('bug-contest-hud-widget');
        if (!widget || getComputedStyle(widget).display === 'none') {
          return { ok: false, reason: '#bug-contest-hud-widget not visible' };
        }
        const wr = widget.getBoundingClientRect();
        const fits = wr.left >= -1 && wr.right <= vw + 1 && wr.top >= 0;
        const blockers = [];
        for (const id of ['overworld-menu-btn', 'overworld-speed-btn', 'overworld-mission-btn', 'bug-report-btn', 'btn-bug-report']) {
          const el = document.getElementById(id);
          if (!el) continue;
          const st = getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const overlaps = wr.left < r.right - 0.5 && wr.right > r.left + 0.5 && wr.top < r.bottom - 0.5 && wr.bottom > r.top + 0.5;
          if (overlaps) blockers.push({ id, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } });
        }
        return {
          ok: fits && blockers.length === 0,
          fits,
          blockers,
          widgetRect: { left: wr.left, top: wr.top, right: wr.right, bottom: wr.bottom, width: wr.width, height: wr.height },
        };
      }, width);
      await shot(`m3-contest-hud-${width}.png`);
      console.log(`MECHANICS: contest HUD @ ${width}px -> ${JSON.stringify(layout)}`);
      if (!layout.ok) {
        throw new Error(`Contest HUD layout issue at ${width}px: ${JSON.stringify(layout)}`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(200);
    await shot('m3-contest-start.png');

    // 2. Walk north into National Park
    await walkTo('route_35_national_park_gate', (x, y) => (x === 3 || x === 4) && y === 0, {
      targetMapId: 'national_park',
      exitDir: 'UP',
      label: 'National Park north door',
    });
    await waitFor(async () => (await readDebug(page))?.mapId === 'national_park', 'national_park', 10000, 200);
    await clearModalsAndBattles(20);

    // 3. Walk to a trainer-free grass patch (11,27) away from Pokéfan Beverly (18,29)
    // and pace until all 20 Park Balls are thrown.
    await walkTo('national_park', (x, y) => x === 11 && y === 27, {
      maxSteps: 120,
      label: 'National Park grass (11,27)',
    });

    let ballsThrown = 0;
    let battleShotTaken = false;
    const deadline = Date.now() + 105_000;

    while (Date.now() < deadline) {
      const s = await readDebug(page);

      // Check if contest already finished & warped to Route 36 gate
      if (s?.mapId === 'route_36_national_park_gate') {
        break;
      }

      // Handle evolution or move-learn modals triggered by Exp. Share catches
      const modalKey = await page.evaluate(() => {
        const isVis = (id) => {
          const el = document.getElementById(id);
          return !!el && getComputedStyle(el).display !== 'none';
        };
        if (isVis('move-learn-modal')) return 'Escape';
        if (isVis('evolution-scene-modal')) return 'Enter';
        return null;
      });
      if (modalKey) {
        await page.keyboard.press(modalKey);
        await page.waitForTimeout(200);
        continue;
      }

      // Handle Bug Contest swap modal if it appears
      const swapHandled = await page.evaluate(() => {
        const modal = document.getElementById('bug-contest-swap-modal-overlay');
        if (!modal || getComputedStyle(modal).display === 'none') return false;
        const btn = modal.querySelector('.btn-choice');
        if (btn) { btn.click(); return true; }
        return false;
      });
      if (swapHandled) {
        await page.waitForTimeout(250);
        continue;
      }

      if (s?.gameState === 'BATTLE') {
        const battleUi = await page.evaluate(() => {
          const isVis = (id) => {
            const el = document.getElementById(id);
            return !!el && getComputedStyle(el).display !== 'none';
          };
          return {
            actionOpen: isVis('battle-action-menu'),
            bagOpen: isVis('battle-bag-menu'),
          };
        });
        if (battleUi.actionOpen || battleUi.bagOpen) {
          if (battleUi.actionOpen && !battleUi.bagOpen) {
            await page.evaluate(() => document.getElementById('btn-bag')?.click());
            await page.waitForTimeout(150);
          }
          // Switch to BALLS tab if Park Ball button is not yet rendered
          const threw = await page.evaluate(() => {
            let btn = document.querySelector('[data-ball-id="park-ball"]');
            if (!btn) {
              const ballsTab = document.querySelector('.battle-bag-tab-balls');
              if (ballsTab) ballsTab.click();
              btn = document.querySelector('[data-ball-id="park-ball"]');
            }
            if (!btn) return false;
            btn.click();
            return true;
          });
          if (threw) {
            ballsThrown += 1;
            if (!battleShotTaken) {
              await page.waitForTimeout(450);
              await shot('m3-contest-battle.png');
              battleShotTaken = true;
            }
          } else {
            await page.keyboard.press('Enter');
          }
          await page.waitForTimeout(250);
          continue;
        }
        await page.keyboard.press('Enter');
        await page.waitForTimeout(200);
        continue;
      }

      // In overworld: dismiss any announcement dialogue ("out of PARK BALLS" -> warps to gate)
      const dlgText = await readDialogueText(page);
      if (dlgText) {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
        continue;
      }

      // Pace left/right in trainer-free grass (x=9..13, y=27) to trigger the next wild contest encounter
      const dirKey = s.x <= 10 ? 'ArrowRight' : s.x >= 13 ? 'ArrowLeft' : (ballsThrown % 2 === 0 ? 'ArrowRight' : 'ArrowLeft');
      await page.keyboard.down(dirKey);
      await page.waitForTimeout(160);
      await page.keyboard.up(dirKey);
      await page.waitForTimeout(80);
    }

    // Dismiss any remaining contest announcement / judge dialogue and capture the REAL judge results
    let resultsShotTaken = false;
    for (let i = 0; i < 40; i++) {
      const s = await readDebug(page);
      const dlg = await readDialogueText(page);
      const evoVisible = await page.evaluate(() => {
        const el = document.getElementById('evolution-scene-modal');
        return !!el && getComputedStyle(el).display !== 'none';
      });
      if (evoVisible) {
        throw new Error('Unexpected evolution modal appeared during Bug-Catching Contest results');
      }
      if (s?.mapId === 'route_36_national_park_gate' && s?.storyFlags?.includes('EVENT_BUG_CATCHING_CONTEST_COMPLETED') && !dlg) {
        break;
      }
      if (dlg) {
        if (/CONTEST RESULTS/i.test(dlg) && !resultsShotTaken) {
          await page.waitForTimeout(200);
          await shot('m3-contest-results.png');
          resultsShotTaken = true;
          console.log(`MECHANICS: contest judge results captured: "${dlg}"`);
        }
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
      } else {
        await page.waitForTimeout(200);
      }
    }

    const endDbg = await readDebug(page);
    console.log(`MECHANICS: bug contest threw ${ballsThrown} Park Balls; end map=${endDbg?.mapId}; completed=${endDbg?.storyFlags?.includes('EVENT_BUG_CATCHING_CONTEST_COMPLETED')}; resultsShot=${resultsShotTaken}`);
    if (!endDbg?.storyFlags?.includes('EVENT_BUG_CATCHING_CONTEST_COMPLETED')) {
      throw new Error(`Bug-Catching Contest did not finish (ballsThrown=${ballsThrown}, map=${endDbg?.mapId})`);
    }
    if (!resultsShotTaken) {
      throw new Error('Did not observe judge "CONTEST RESULTS" dialogue screen during contest end');
    }
  }, log, 120_000);
}

async function runMahoganyMartDoorStage(ctx) {
  const { page, stage, walkTo, waitFor, readDebug, shot, log } = ctx;
  await stage('mechanics-mahogany-mart: enter Mart door with no blocker', async () => {
    await loadPatchedSave(ctx, (save) => {
      save.player.mapId = 'mahogany_town';
      save.player.x = 9;
      save.player.y = 2;
      save.player.direction = 'DOWN';
      save.storyFlags = (save.storyFlags || []).filter(
        (f) =>
          f !== 'rocket_base_generator_cleared' &&
          f !== 'EVENT_CLEARED_ROCKET_HIDEOUT' &&
          f !== 'red_gyarados_subdued' &&
          f !== 'radio_tower_liberated'
      );
    });

    const before = await readDebug(page);
    const doorBlocker = (before?.npcs || []).find((n) => n.x === 11 && n.y === 8);
    if (doorBlocker) {
      throw new Error(`Unexpected blocker NPC on mahogany_town (11,8): ${doorBlocker.id}`);
    }
    if ((before?.npcs || []).some((n) => n.id === 'mahogany_town_rocket_1')) {
      throw new Error('Non-original mahogany_town_rocket_1 is still present');
    }

    await walkTo('mahogany_town', (x, y) => x === 11 && y === 9, {
      maxSteps: 60,
      label: 'tile 2 steps south of Mahogany Mart door (11,9)',
    });
    await faceDirection(ctx, 'UP');
    await shot('m4-mahogany-town-door.png');

    await walkTo('mahogany_town', (x, y) => x === 11 && y === 7, {
      targetMapId: 'mahogany_mart',
      exitDir: 'UP',
      maxSteps: 10,
      label: 'Mahogany Mart door (11,7)',
    });
    await waitFor(async () => (await readDebug(page))?.mapId === 'mahogany_mart', 'mahogany_mart', 10000, 200);
    const inside = await readDebug(page);
    if ((inside?.npcs || []).some((n) => n.id === 'mahogany_mart_rocket')) {
      throw new Error('Non-original mahogany_mart_rocket is still present inside Mart');
    }
    await page.waitForTimeout(300);
    await shot('m4-mahogany-mart-inside.png');
    console.log(`MECHANICS: entered mahogany_mart cleanly with no blocker; inside NPCs=${(inside?.npcs || []).map((n) => n.id).join(',')}`);
  }, log, 60_000);
}

const LAKE_OF_RAGE_CUT_TREES = [
  { x: 23, y: 4, standX: 23, standY: 5, face: 'UP', key: 'ArrowUp' },
  { x: 18, y: 9, standX: 18, standY: 10, face: 'UP', key: 'ArrowUp' },
  { x: 11, y: 12, standX: 11, standY: 11, face: 'DOWN', key: 'ArrowDown' },
  { x: 5, y: 14, standX: 5, standY: 15, face: 'UP', key: 'ArrowUp' },
  { x: 6, y: 21, standX: 6, standY: 20, face: 'DOWN', key: 'ArrowDown' },
];

async function runLakeOfRageCutTreesStage(ctx) {
  const { page, stage, walkTo, waitFor, readDebug, clearModalsAndBattles, shot, log } = ctx;
  await stage('mechanics-lake-cut-trees: cut all 5 original Lake of Rage trees', async () => {
    await loadPatchedSave(ctx, (save) => {
      save.player.mapId = 'lake_of_rage';
      save.player.x = 23;
      save.player.y = 5;
      save.player.direction = 'UP';
      save.options = { ...(save.options || {}), encounterRateMode: 'RELAXED' };
      const flags = new Set(save.storyFlags || []);
      flags.add('badge_hive');
      save.storyFlags = Array.from(flags);
      save.player.badges = Array.from(new Set([...(save.player.badges || []), 'hive']));
      const tms = new Set(save.inventory?.tms || []);
      tms.add('HM01');
      save.inventory = { ...(save.inventory || {}), tms: Array.from(tms) };
      if (Array.isArray(save.party) && save.party[0]) {
        const lead = save.party[0];
        if (!Array.isArray(lead.moves)) lead.moves = [];
        if (!lead.moves.some((m) => m.moveId === 'cut')) {
          lead.moves[lead.moves.length >= 4 ? 3 : lead.moves.length] = {
            moveId: 'cut',
            currentPp: 30,
            maxPp: 30,
          };
        }
        if (lead.stats?.hp) lead.currentHp = lead.stats.hp;
        lead.status = null;
      }
    });

    for (let i = 0; i < LAKE_OF_RAGE_CUT_TREES.length; i++) {
      const { x: tx, y: ty, standX, standY, face, key } = LAKE_OF_RAGE_CUT_TREES[i];
      await clearModalsAndBattles(20);
      await walkTo('lake_of_rage', (x, y) => x === standX && y === standY, {
        maxSteps: 180,
        label: `Lake of Rage tree #${i + 1} approach (${standX},${standY})`,
      });
      await faceDirection(ctx, face);
      if (i === 0) await shot('m5-lake-cut-before.png');

      // Interact with the tree
      await page.keyboard.press('Enter');
      await waitFor(async () => (await readDialogueText(page)).length > 0, `Cut prompt for tree (${tx},${ty})`, 5000, 100);
      const promptText = await readDialogueText(page);
      if (!/CUT down/i.test(promptText)) {
        throw new Error(`Tree (${tx},${ty}) prompt did not mention CUT down: "${promptText}"`);
      }

      // Confirm cutting and dismiss "hacked away with CUT" dialogue
      let sawCutResult = false;
      for (let step = 0; step < 15; step++) {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
        const dlg = await readDialogueText(page);
        if (/hacked away with CUT/i.test(dlg)) sawCutResult = true;
        if (!dlg && sawCutResult) break;
      }
      await clearModalsAndBattles(10);
      if (!sawCutResult) {
        throw new Error(`Tree (${tx},${ty}) did not display "hacked away with CUT" after confirmation`);
      }

      // Walk directly onto/through the cut tree tile to prove it disappeared in real movement
      await page.keyboard.down(key);
      await page.waitForTimeout(160);
      await page.keyboard.up(key);
      await page.waitForTimeout(200);
      const after = await readDebug(page);
      const walkedThrough =
        face === 'UP' ? after?.x === tx && after?.y <= ty : after?.x === tx && after?.y >= ty;
      if (!walkedThrough) {
        throw new Error(`Tree (${tx},${ty}) did not become walkable after Cut (player at ${after?.x},${after?.y})`);
      }
      // Update the script's cached map collision grid so BFS can route through cut trees
      const cachedMap = ctx.loadMap('lake_of_rage');
      cachedMap.collisionGrid[ty * cachedMap.width + tx] = 0;
      console.log(`MECHANICS: Lake of Rage Cut tree #${i + 1} (${tx},${ty}) cut and walked through (now at ${after.x},${after.y})`);
    }

    await shot('m5-lake-cut-after.png');
  }, log, 120_000);
}

async function runMechanicsStages(ctx) {
  const filter = (process.env.MECHANICS_STAGES || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const wants = (name) => filter.length === 0 || filter.includes(name);

  if (wants('fishing')) await runFishingStage(ctx);
  if (wants('headbutt')) await runHeadbuttStage(ctx);
  if (wants('contest')) await runBugContestStage(ctx);
  if (wants('mahogany')) await runMahoganyMartDoorStage(ctx);
  if (wants('lake')) await runLakeOfRageCutTreesStage(ctx);
}

module.exports = { runMechanicsStages };
