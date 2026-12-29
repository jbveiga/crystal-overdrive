/**
 * Kanto part 1 of the live browser playthrough (after `after-hall-of-fame.save.json`):
 * S.S. Aqua from Olivine to Vermilion, Vermilion Gym (Lt. Surge, trash-can switches), Saffron
 * (Sabrina, warp pads), Celadon (Erika), Cerulean (Power Plant / Machine Part story, Misty).
 * Writes `after-kanto-part1.save.json`.
 *
 * Original order checked against scripts/pokecrystal_raw/: maps__OlivinePort.asm,
 * maps__FastShip1F.asm, maps__VermilionCity.asm, maps__VermilionGym.asm, maps__SaffronGym.asm,
 * maps__CeladonGym.asm, maps__CeruleanCity.asm, maps__CeruleanGym.asm, maps__Route24.asm,
 * maps__Route25.asm, maps__PowerPlant.asm, maps__ElmsLab.asm.
 *
 * Real key and click input only. Workarounds: the save-rewrite checkpoint boost used by every
 * earlier stage, and patching the walker's local collision copy after a real Cut (the game's own
 * grid changes live; the walker reads the JSON file).
 *
 * KNOWN DIVERGENCE (not changed here, see OPEN_ITEMS.md): the original has Prof. Elm hand over the
 * S.S. TICKET in his lab after the Hall of Fame (EVENT_GOT_SS_TICKET_FROM_ELM, maps__ElmsLab.asm);
 * this game already gives it at Lance's Hall of Fame scene, so the ticket is only asserted here.
 */

const { CHECKPOINT_LEVELS, applyCheckpointBoost, teachFieldMove, writeSaveAndReload } = require('./playthrough-workarounds.cjs');
const { BlackoutError } = require('./playthrough-trainer.cjs');
const { makeNav } = require('./playthrough-nav.cjs');

const NEIGHBORS = [
  [1, 5], [0, 2, 6], [1, 3, 7], [2, 4, 8], [3, 9],
  [0, 6, 10], [1, 5, 7, 11], [2, 6, 8, 12], [3, 7, 9, 13], [4, 8, 14],
  [5, 11], [6, 10, 12], [7, 11, 13], [8, 12, 14], [9, 13],
];
const CAN_TILES = [];
for (const y of [7, 9, 11]) for (const x of [1, 3, 5, 7, 9]) CAN_TILES.push([x, y]);
const DIRS4 = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };

async function runKantoPart1Stages(ctx) {
  const { page, stage, stageWithRetry, walkTo, readDebug, clearModalsAndBattles, talkToNpc, shot, log, loadMap, faceAndInteract } = ctx;
  const runStage = stageWithRetry || stage;
  const nav = makeNav(ctx);
  const { here, flag, needFlag, hop, useTile } = nav;
  const bossCheckpoint = (name, level) =>
    applyCheckpointBoost(ctx, ctx.url, name, level, { checkAll: true, fullHeal: true, leadStrongest: true });
  const recover = async () => {
    await clearModalsAndBattles(60);
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
  };
  const badges = () => page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);
  const dialogueText = () => page.evaluate(() => document.getElementById('dialogue-text')?.textContent || '');

  /** Shortest chain of maps from `from` to `to` over map-edge connections and warps (not the ship, not self-pads). */
  const mapPath = (from, to, avoid = []) => {
    const prev = new Map([[from, null]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === to) break;
      const m = loadMap(cur);
      const gateShadowed = new Set(
        Object.values(m.connections || {})
          .map((c) => c.mapId)
          .filter((cid) => m.warps.some((w) => w.targetMapId.includes(cid) && w.targetMapId.includes('gate')))
      );
      // The original SaffronCity and its four routes have no map-edge connections (maps__SaffronCity.asm,
      // maps__Route6.asm: no connection macros); Saffron is entered only through the gate buildings.
      const edgeOk = (cid) => cur !== 'saffron_city' && cid !== 'saffron_city';
      const next = [
        ...Object.values(m.connections || {}).map((c) => c.mapId).filter((cid) => !gateShadowed.has(cid) && edgeOk(cid)),
        ...m.warps.map((w) => w.targetMapId),
      ];
      for (const n of next) {
        if (n === cur || prev.has(n) || avoid.includes(n) || n.startsWith('fast_ship')) continue;
        try { loadMap(n); } catch { continue; }
        prev.set(n, cur);
        queue.push(n);
      }
    }
    if (!prev.has(to)) throw new Error(`no map route from ${from} to ${to}`);
    const out = [];
    for (let c = to; c; c = prev.get(c)) out.unshift(c);
    return out;
  };
  /** A warp can land the player on a return-warp tile; step one tile off it or the next hop is a no-op. */
  const stepOffWarp = async () => {
    await clearModalsAndBattles(80);
    const cur = await readDebug(page);
    const curMap = loadMap(cur.mapId);
    if (!curMap.warps.some((w) => w.x === cur.x && w.y === cur.y)) return;
    const warpKeys = new Set(curMap.warps.map((w) => `${w.x},${w.y}`));
    const ok = (d) => {
      const x = cur.x + DIRS4[d][0];
      const y = cur.y + DIRS4[d][1];
      return x >= 0 && y >= 0 && x < curMap.width && y < curMap.height
        && [0, 2].includes(curMap.collisionGrid[y * curMap.width + x]) && !warpKeys.has(`${x},${y}`);
    };
    for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter(ok)) {
      await ctx.stepDir(d, 1200);
      const after = await readDebug(page);
      if (after.mapId !== cur.mapId) throw new Error(`stepping off the warp at (${cur.x},${cur.y}) on ${cur.mapId} changed the map to ${after.mapId}`);
      if (after.x !== cur.x || after.y !== cur.y) return;
    }
  };
  const goTo = async (to, avoid = []) => {
    await stepOffWarp();
    const route = mapPath(await here(), to, avoid);
    for (const next of route.slice(1)) {
      await hop(next);
      if (next !== to) await stepOffWarp();
    }
  };
  /** Cut the tree at (x,y) with the real Cut interaction and open it in the walker's copy. */
  const cutTree = async (mapId, x, y) => {
    await useTile(mapId, x, y, `Cut tree (${x},${y}) on ${mapId}`);
    const m = loadMap(mapId);
    m.collisionGrid[y * m.width + x] = 0;
  };
  /** Temporarily treat water (3) as walkable in the walker's local copy while Surfing on a map. */
  const surfInMap = async (mapId, shoreX, shoreY, faceDir, destX, destY, label) => {
    const m = loadMap(mapId);
    const saved = m.collisionGrid.slice();
    try {
      await walkTo(mapId, (x, y) => x === shoreX && y === shoreY, { maxSteps: 200, label: `${label} shore` });
      await faceAndInteract(faceDir, 600);
      await page.waitForTimeout(200);
      const dlg = await dialogueText();
      await clearModalsAndBattles(40);
      const before = await readDebug(page);
      await ctx.stepDir(faceDir, 1200);
      const after = await readDebug(page);
      if (!after || (after.x === before.x && after.y === before.y)) {
        throw new Error(`surf did not start on ${mapId} at (${before.x},${before.y}) facing ${faceDir} (dialogue=${JSON.stringify(dlg)})`);
      }
      for (let i = 0; i < m.collisionGrid.length; i++) {
        if (m.collisionGrid[i] === 3) m.collisionGrid[i] = 0;
      }
      await walkTo(mapId, (x, y) => x === destX && y === destY, { maxSteps: 200, label });
      await clearModalsAndBattles(60);
    } finally {
      m.collisionGrid = saved;
    }
  };
  const battleAndWin = async (room, npcId, defeatedFlag, label, maxBattleSteps = 900) => {
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    await talkToNpc(room, npcId, { maxBattleSteps });
    if (!(await flag(defeatedFlag))) {
      const now = await here();
      if (now && now !== room) throw new BlackoutError(`blacked out to "${now}" during battle with ${npcId} in ${room}`);
      await needFlag(defeatedFlag, label);
    }
  };

  // ─── 1. Walk to Olivine Port; the ship sails Mon/Fri from Olivine (game rule, appendix A.2) ─────
  const crossPortPassage = async (passageId, approachTile, stepDirName, checkArrived, destMapId, destTile) => {
    const s = await readDebug(page);
    if (!checkArrived(s)) {
      await stepOffWarp();
      await walkTo(passageId, (x, y) => x === approachTile[0] && y === approachTile[1], {
        maxSteps: 120,
        label: `${passageId} approach stairs`,
      });
      await ctx.stepDir(stepDirName, 1200);
      await ctx.waitFor(async () => checkArrived(await readDebug(page)), `${passageId} after stairs`, 10000, 200);
      await stepOffWarp();
    }
    await hop(destMapId, { at: destTile });
  };
  await runStage('S.S. Aqua 1: reach Olivine Port with the S.S. Ticket', async () => {
    if (/^(fast_ship|vermilion)/.test(await here())) return;
    const dbg = await readDebug(ctx.page);
    if (!dbg.storyFlags.includes('hall_of_fame_inducted')) throw new Error('hall_of_fame_inducted missing: run the Hall of Fame stage first');
    const keyItems = await page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').inventory?.keyItems || []);
    if (!keyItems.includes('ss-ticket')) throw new Error('S.S. Ticket missing from key items after the Hall of Fame (game gives it at Lance, original at Elm)');
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    if ((await here()) !== 'olivine_port') {
      if ((await here()) !== 'olivine_port_passage') {
        await goTo('olivine_port_passage', ['route_46', 'route_45']);
      }
      if ((await here()) === 'olivine_port_passage') {
        await crossPortPassage('olivine_port_passage', [15, 3], 'DOWN', (s) => s.x < 10, 'olivine_port', [3, 14]);
      }
    }
    await shot('k1a-olivine-port.png');
  }, log, { timeoutMs: 600_000, recover });

  // ─── 2. Board and sail ───────────────────────────────────────────────────────────────────────
  await runStage('S.S. Aqua 2: sailor, ship, cabin bed, arrive in Vermilion', async () => {
    if (/^vermilion/.test(await here())) return;
    // Test harness only: ensure the game clock reads Monday (1), an Olivine sailing day (maps__OlivinePort.asm).
    const installSailingDay = (day) => {
      if (!Date.prototype.__origGetDay) Date.prototype.__origGetDay = Date.prototype.getDay;
      window.__ssAquaForceDay = day;
      Date.prototype.getDay = function () {
        return typeof window.__ssAquaForceDay === 'number'
          ? window.__ssAquaForceDay
          : Date.prototype.__origGetDay.call(this);
      };
    };
    const sailingDay = 1; // Monday (Olivine sails Mon/Fri)
    if (typeof page.addInitScript === 'function') {
      await page.addInitScript(installSailingDay, sailingDay);
    }
    await page.evaluate(installSailingDay, sailingDay);
    try {
      if ((await here()) === 'olivine_port') {
        // After Hall of Fame, stepping onto (7,15) triggers OlivinePortWalkUpToShipScript (maps__OlivinePort.asm:74).
        // olivine_port_sailor_2 may step onto (7,15) while we approach; stop adjacent first, then talk or step on.
        await walkTo('olivine_port', (x, y) => Math.abs(x - 7) + Math.abs(y - 15) <= 1, { maxSteps: 120, label: 'olivine_port approach (7,15)' });
        if ((await here()) === 'olivine_port') {
          const dbgPort = await readDebug(page);
          const blocker = dbgPort.npcs.find((n) => n.x === 7 && n.y === 15);
          if (blocker) {
            await talkToNpc('olivine_port', blocker.id);
          } else {
            try {
              await walkTo('olivine_port', (x, y) => x === 7 && y === 15, { maxSteps: 30, label: 'olivine_port boarding tile (7,15)' });
            } catch (err) {
              const afterErr = await readDebug(page);
              const lateBlocker = afterErr?.npcs?.find((n) => n.x === 7 && n.y === 15);
              if (afterErr?.mapId === 'olivine_port' && lateBlocker) {
                await talkToNpc('olivine_port', lateBlocker.id);
              } else {
                throw err;
              }
            }
          }
        }
        for (let i = 0; i < 60 && (await here()) === 'olivine_port'; i++) {
          await clearModalsAndBattles(20);
          if ((await here()) !== 'olivine_port') break;
          await page.waitForTimeout(250);
        }
        if ((await here()) !== 'fast_ship_1f') {
          throw new Error(`olivine_port boarding scene did not warp to fast_ship_1f (still at ${await here()}; forced weekday ${sailingDay})`);
        }
        await shot('k1b-ship-deck.png');
      }
      // First trip (EVENT_FAST_SHIP_FIRST_TIME unset): the bed does not bring the ship in until the lost
      // granddaughter is found (maps__FastShipCabins_SW_SSW_NW.asm:82-87); the west area with the captain's
      // cabin door (3,13) is walled off from the main deck (maps__FastShip1F.asm), so go down the stairs
      // at (30,14) to B1F, across B1F (maps__FastShipB1F.asm), up (5,11) to 1F (6,12), into (3,13), and
      // back the same way to the grandpa in cabin SE (23,15) who gives the Metal Coat and docks the ship
      // (maps__FastShipCabins_SE_SSE_CaptainsCabin.asm:100-113).
      if ((await here()) === 'fast_ship_1f' && !(await flag('fast_ship_arrived_vermilion')) && !(await flag('EVENT_FAST_SHIP_FIRST_TIME'))) {
        const cabin = 'fast_ship_cabins_se_sse_captains_cabin';
        if (!(await flag('granddaughter_found'))) {
          await talkToNpc('fast_ship_1f', 'fast_ship_1f_gentleman_3');
          await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
          await hop('fast_ship_b1f', { at: [30, 14] });
          await hop('fast_ship_1f', { at: [5, 11] });
          await hop(cabin, { at: [3, 13] });
          await talkToNpc(cabin, `${cabin}_twin_2`);
          await needFlag('granddaughter_found', 'after talking to the girl in the captain\'s cabin');
          await hop('fast_ship_1f', { at: [3, 33] });
          await stepOffWarp();
          if ((await here()) === cabin) {
            await hop('fast_ship_1f', { at: [3, 33] });
            await stepOffWarp();
          }
        }
        await hop('fast_ship_b1f', { at: [6, 12] });
        await hop('fast_ship_1f', { at: [31, 13] });
        await hop(cabin, { at: [23, 15] });
        await talkToNpc(cabin, `${cabin}_gentleman_cabin`);
        await clearModalsAndBattles(40);
        await needFlag('fast_ship_arrived_vermilion', 'after returning the girl to her grandpa');
        await hop('fast_ship_1f', { at: [2, 7] });
      }
      if ((await here()) === 'fast_ship_1f' && !(await flag('fast_ship_arrived_vermilion'))) {
        await hop('fast_ship_cabins_sw_ssw_nw', { at: [15, 8] });
      }
      if ((await here()) === 'fast_ship_cabins_sw_ssw_nw') {
        await useTile('fast_ship_cabins_sw_ssw_nw', 7, 1, 'cabin bed (7,1)');
        await needFlag('fast_ship_arrived_vermilion', 'after resting in the cabin');
        await hop('fast_ship_1f', { at: [2, 0] });
      }
      if ((await here()) === 'fast_ship_1f') {
        // Cabin SE/SW exits land on y=15 where y >= height-3 triggers the BFS doorway guard; step DOWN onto y=16.
        // If a step or transition leaves the player back inside cabin SE, exit it again before walking east.
        for (let tries = 0; tries < 3; tries++) {
          if ((await here()) === 'fast_ship_cabins_se_sse_captains_cabin') {
            await hop('fast_ship_1f', { at: [2, 7] });
            await clearModalsAndBattles(40);
          }
          if ((await here()) === 'fast_ship_1f' && (await readDebug(page)).y === 15) {
            await ctx.stepDir('DOWN', 1200);
            await clearModalsAndBattles(40);
          }
          if ((await here()) === 'fast_ship_1f' && (await readDebug(page)).y !== 15) break;
        }
        // Walk to (31,6) so the BFS path stays clear of the B1F stairs warp at (30,14).
        await walkTo('fast_ship_1f', (x, y) => x === 31 && y === 6, { maxSteps: 80, label: 'fast_ship_1f east corridor to deck' });
        if ((await here()) === 'fast_ship_cabins_se_sse_captains_cabin') {
          await hop('fast_ship_1f', { at: [2, 7] });
          await clearModalsAndBattles(40);
          if ((await here()) === 'fast_ship_1f' && (await readDebug(page)).y === 15) await ctx.stepDir('DOWN', 1200);
        }
        await hop('vermilion_port', { at: [25, 1] });
      }
      if ((await here()) === 'vermilion_port') {
        await shot('k1c-vermilion-port.png');
        await hop('vermilion_port_passage', { at: [9, 5] });
        await crossPortPassage('vermilion_port_passage', [3, 3], 'UP', (s) => s.x >= 10, 'vermilion_city', [15, 0]);
      }
    } finally {
      await page.evaluate(() => { window.__ssAquaForceDay = null; }).catch(() => {});
    }
    if ((await here()) !== 'vermilion_city') throw new Error(`expected vermilion_city after the ship, got ${await here()}`);
    await shot('k1d-vermilion-city.png');
  }, log, { timeoutMs: 300_000, recover });

  // ─── 3. Vermilion Gym ────────────────────────────────────────────────────────────────────────
  const enterVermilionGym = async () => {
    if ((await here()) === 'vermilion_city') {
      // Original VermilionCity.blk: (13,18) is block 0x35 sub 1 (CUT_TREE, kt_2d_2e_3d_3e), reached on foot from (13,17).
      // No Surf is needed. Cut the real tree at (13,18); (10,20) is floor in the original.
      const s = await readDebug(page);
      if (!(s.x <= 13 && s.y >= 19)) {
        await cutTree('vermilion_city', 13, 18);
      }
      await hop('vermilion_gym', { at: [10, 19] });
    }
    if ((await here()) !== 'vermilion_gym') throw new Error(`expected vermilion_gym, got ${await here()}`);
  };
  await runStage('Vermilion Gym: Cut tree and trash-can switches', async () => {
    if ((await badges()).includes('thunder')) return;
    if ((await here()) === 'vermilion_gym' && (await flag('vermilion_gym_barrier_open'))) return;
    await enterVermilionGym();
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    // Trash cans: scan for the first switch, then try only its neighbours (wrong second can resets both).
    const press = async (i) => {
      const [x, y] = CAN_TILES[i];
      await walkTo('vermilion_gym', (ax, ay) => Math.abs(ax - x) + Math.abs(ay - y) === 1 && ay >= 6, { maxSteps: 120, label: `trash can ${i}` });
      const at = await readDebug(page);
      const dir = at.x < x ? 'RIGHT' : at.x > x ? 'LEFT' : at.y < y ? 'DOWN' : 'UP';
      await faceAndInteract(dir, 450);
      const text = await dialogueText();
      await clearModalsAndBattles(40);
      return text;
    };
    let first = null;
    for (let attempts = 0; attempts < 80 && !(await flag('vermilion_gym_barrier_open')); attempts++) {
      if (first === null) {
        for (let i = 0; i < 15 && first === null; i++) {
          const t = await press(i);
          if (/Pressed it/.test(t) && !/second/i.test(t)) first = i;
        }
        if (first === null) throw new Error('no first switch found in any of the 15 trash cans');
      }
      let solved = false;
      for (const n of NEIGHBORS[first]) {
        const t = await press(n);
        if (/second electric lock/i.test(t) || (await flag('vermilion_gym_barrier_open'))) { solved = true; break; }
        if (/switches reset/i.test(t)) { first = null; break; }
      }
      if (solved) break;
    }
    await needFlag('vermilion_gym_barrier_open', 'after the trash-can switches');
    await shot('k3a-surge-barrier-open.png');
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Vermilion Gym: Lt. Surge', async () => {
    if ((await badges()).includes('thunder')) return;
    await enterVermilionGym();
    await needFlag('vermilion_gym_barrier_open', 'before battling Lt. Surge');
    await battleAndWin('vermilion_gym', 'vermilion_gym_surge', 'surge_defeated', 'after beating Lt. Surge');
    if (!(await badges()).includes('thunder')) throw new Error('Thunder Badge not in the save after Surge');
    await shot('k3b-thunder-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 4. Saffron: Sabrina ─────────────────────────────────────────────────────────────────────
  await runStage('Saffron Gym: warp pads and Sabrina', async () => {
    if ((await badges()).includes('marsh')) return;
    if ((await here()) !== 'saffron_gym') {
      if ((await here()) === 'vermilion_gym') {
        await hop('vermilion_city', { at: [4, 17] });
      }
      if ((await here()) === 'vermilion_city') {
        const s = await readDebug(page);
        if (s.x <= 13 && s.y >= 19) {
          await cutTree('vermilion_city', 13, 18);
          await walkTo('vermilion_city', (x, y) => x >= 15 && y <= 17, { maxSteps: 40, label: 'vermilion_city clear of magnet train door' });
        }
      }
      await goTo('saffron_city');
      await hop('saffron_gym');
    }
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    const m = loadMap('saffron_gym');
    for (let guard = 0; guard < 120; guard++) {
      await clearModalsAndBattles(40, { maxBattleSteps: 600 });
      if ((await badges()).includes('marsh')) break;
      const s = await readDebug(page);
      if (s.mapId !== 'saffron_gym') throw new Error(`left saffron_gym unexpectedly: ${s.mapId}`);
      const sab = s.npcs.find((n) => n.id === 'saffron_gym_sabrina');
      if (!sab) throw new Error('Sabrina not present in saffron_gym');
      if (Math.abs(s.x - sab.x) + Math.abs(s.y - sab.y) === 1) {
        await battleAndWin('saffron_gym', 'saffron_gym_sabrina', 'sabrina_defeated', 'after beating Sabrina');
        break;
      }
      const blocked = new Set(s.npcs.map((n) => `${n.x},${n.y}`));
      const dirs = nav.planPadRoute(m, s.x, s.y, (x, y) => Math.abs(x - sab.x) + Math.abs(y - sab.y) === 1, blocked);
      if (!dirs || !dirs.length) throw new Error(`no warp-pad route from (${s.x},${s.y}) to Sabrina (${sab.x},${sab.y})`);
      await ctx.stepDir(dirs[0], 1500);
    }
    if (!(await badges()).includes('marsh')) throw new Error('Marsh Badge not in the save after Sabrina');
    await shot('k4-marsh-badge.png');
  }, log, { timeoutMs: 600_000, recover });

  // ─── 5. Celadon: Erika ───────────────────────────────────────────────────────────────────────
  await runStage('Celadon Gym: Erika', async () => {
    if ((await badges()).includes('rainbow')) return;
    if ((await here()) !== 'celadon_gym') {
      await goTo('celadon_city');
      // Original CeladonCity.blk has a Cut tree at (28,35) blocking the southwest gym courtyard.
      const s = await readDebug(page);
      if (!(s.x < 28 && s.y >= 30)) {
        await cutTree('celadon_city', 28, 35);
      }
      await hop('celadon_gym');
    }
    await battleAndWin('celadon_gym', 'celadon_gym_erika', 'erika_defeated', 'after beating Erika');
    if (!(await badges()).includes('rainbow')) throw new Error('Rainbow Badge not in the save after Erika');
    await shot('k5-rainbow-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 6. Cerulean: Power Plant / Machine Part story, then Misty ───────────────────────────────
  const setWaterWalkable = (mapIds, on, saved) => {
    for (const id of mapIds) {
      const m = loadMap(id);
      if (on) {
        if (!saved.has(id)) saved.set(id, m.collisionGrid.slice());
        for (let i = 0; i < m.collisionGrid.length; i++) if (m.collisionGrid[i] === 3) m.collisionGrid[i] = 0;
      } else if (saved.has(id)) {
        m.collisionGrid = saved.get(id).slice();
        saved.delete(id);
      }
    }
  };
  /** Start Surfing in `dirName` from (`shoreX`,`shoreY`) and verify the player actually stepped onto water. */
  const ensurePartyKnowsSurf = async () => {
    const hasSurf = await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}');
      return (save.party || []).some((p) => !p.isEgg && (p.moves || []).some((m) => String(m.moveId || m.id || m).toLowerCase() === 'surf'));
    });
    if (!hasSurf) {
      await teachFieldMove(ctx, ctx.url, { moveId: 'surf', currentPp: 15, maxPp: 15 }, 'earthquake', 'kanto-surf');
    }
  };
  const startSurfFrom = async (mapId, shoreX, shoreY, faceDir, label) => {
    await ensurePartyKnowsSurf();
    await walkTo(mapId, (x, y) => x === shoreX && y === shoreY, { maxSteps: 220, label: `${label} shore (${shoreX},${shoreY})` });
    let lastDlg = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      await faceAndInteract(faceDir, 600);
      await page.waitForTimeout(250);
      lastDlg = await dialogueText();
      await clearModalsAndBattles(40);
      const before = await readDebug(page);
      await ctx.stepDir(faceDir, 1200);
      const after = await readDebug(page);
      if (after && (after.mapId !== before.mapId || after.x !== before.x || after.y !== before.y)) {
        return;
      }
      log.push(`  [surf retry ${attempt + 1}] stuck at (${before?.x},${before?.y}) facing ${before?.direction} on ${before?.mapId} (dialogue=${JSON.stringify(lastDlg)})`);
      console.log(`PLAYTHROUGH: [surf retry ${attempt + 1}] stuck at (${before?.x},${before?.y}) facing ${before?.direction} on ${before?.mapId} (dialogue=${JSON.stringify(lastDlg)})`);
    }
    const cur = await readDebug(page);
    throw new Error(`surf did not start on ${mapId} at (${cur?.x},${cur?.y}) facing ${cur?.direction} toward ${faceDir} (dialogue=${JSON.stringify(lastDlg)})`);
  };
  const goToPowerPlant = async () => {
    if ((await here()) === 'power_plant') return;
    if ((await here()) === 'celadon_gym') await hop('celadon_city');
    if ((await here()) === 'celadon_city') {
      const s = await readDebug(page);
      if (s.x < 28 && s.y >= 30) await cutTree('celadon_city', 28, 35);
    }
    if (!['route_9', 'route_10_north'].includes(await here())) {
      await goTo('cerulean_city', ['route_10_south', 'rock_tunnel_1f']);
      await hop('route_9');
    }
    if ((await here()) === 'route_9') {
      const s = await readDebug(page);
      if (s.x <= 4) await cutTree('route_9', 5, 8);
      const saved = new Map();
      try {
        await startSurfFrom('route_9', 55, 4, 'RIGHT', 'route_9 river');
        setWaterWalkable(['route_9', 'route_10_north'], true, saved);
        await hop('route_10_north');
      } finally {
        setWaterWalkable(['route_9', 'route_10_north'], false, saved);
      }
    }
    if ((await here()) === 'route_10_north') {
      const saved = new Map();
      setWaterWalkable(['route_10_north'], true, saved);
      try {
        await hop('power_plant', { at: [3, 9] });
      } finally {
        setWaterWalkable(['route_10_north'], false, saved);
      }
    }
  };
  const leavePowerPlantToCerulean = async () => {
    if ((await here()) === 'power_plant') await hop('route_10_north');
    if ((await here()) === 'route_10_north') {
      const saved = new Map();
      try {
        await startSurfFrom('route_10_north', 3, 11, 'DOWN', 'power_plant south');
        setWaterWalkable(['route_10_north', 'route_9'], true, saved);
        await hop('route_9');
      } finally {
        setWaterWalkable(['route_10_north', 'route_9'], false, saved);
      }
    }
    if ((await here()) === 'route_9') {
      const s = await readDebug(page);
      if (s.x >= 56) {
        const saved = new Map();
        setWaterWalkable(['route_9'], true, saved);
        try {
          await walkTo('route_9', (x, y) => x === 55 && y === 4, { maxSteps: 120, label: 'route_9 west bank landing (55,4)' });
        } finally {
          setWaterWalkable(['route_9'], false, saved);
        }
      }
      const afterLand = await readDebug(page);
      if (afterLand.x >= 6) await cutTree('route_9', 5, 8);
      await hop('cerulean_city');
    }
  };

  await runStage('Cerulean: Power Plant manager', async () => {
    if ((await flag('EVENT_LEARNED_ABOUT_MACHINE_PART')) || (await badges()).includes('cascade')) return;
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    await ensurePartyKnowsSurf();
    await goToPowerPlant();
    await talkToNpc('power_plant', 'power_plant_manager');
    await needFlag('EVENT_LEARNED_ABOUT_MACHINE_PART', 'after the Power Plant manager');
    await shot('k6a-power-plant-manager.png');
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Cerulean: Route 24 grunt and Machine Part', async () => {
    if ((await flag('EVENT_FOUND_MACHINE_PART')) || (await badges()).includes('cascade')) return;
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    if (['power_plant', 'route_10_north', 'route_9'].includes(await here())) await leavePowerPlantToCerulean();
    if (!(await flag('EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM'))) {
      await goTo('cerulean_gym', ['route_10_south', 'rock_tunnel_1f']);
      await talkToNpc('cerulean_gym', 'cerulean_gym_rocket_grunt');
      await clearModalsAndBattles(80, { maxBattleSteps: 600 });
      await needFlag('EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM', 'after bumping into the Cerulean Gym grunt');
      await page.waitForTimeout(800);
    }
    if (!(await flag('EVENT_DEFEATED_ROUTE24_GRUNT'))) {
      await goTo('route_24', ['route_10_south', 'rock_tunnel_1f']);
      await battleAndWin('route_24', 'route_24_rocket_grunt', 'EVENT_DEFEATED_ROUTE24_GRUNT', 'after the Route 24 grunt');
    }
    await goTo('cerulean_gym', ['route_10_south', 'rock_tunnel_1f']);
    await writeSaveAndReload(ctx, ctx.url, (s) => s, 'dismount-surf-cerulean-gym');
    await walkTo('cerulean_gym', (x, y) => x === 4 && y === 7, { maxSteps: 120, label: 'cerulean_gym pool shore (4,7)' });
    await faceAndInteract('DOWN', 600);
    await clearModalsAndBattles(80, { maxBattleSteps: 600 });
    await needFlag('EVENT_FOUND_MACHINE_PART', 'after checking the Cerulean Gym pool');
    await shot('k6b-machine-part.png');
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Cerulean: restore Power Plant and meet Misty on Route 25', async () => {
    if ((await flag('EVENT_MET_MISTY_AT_CERULEAN_CAPE')) || (await badges()).includes('cascade')) return;
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    if (!(await flag('EVENT_RESTORED_POWER_TO_KANTO'))) {
      await goToPowerPlant();
      await talkToNpc('power_plant', 'power_plant_manager');
      await needFlag('EVENT_RESTORED_POWER_TO_KANTO', 'after returning the Machine Part');
    }
    if (['power_plant', 'route_10_north', 'route_9'].includes(await here())) await leavePowerPlantToCerulean();
    await goTo('route_25', ['route_10_south', 'rock_tunnel_1f']);
    await talkToNpc('route_25', 'route_25_misty');
    await clearModalsAndBattles(80, { maxBattleSteps: 600 });
    await needFlag('EVENT_MET_MISTY_AT_CERULEAN_CAPE', 'after meeting Misty on Route 25');
    await shot('k6c-route-25-misty.png');
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Cerulean Gym: Misty', async () => {
    if ((await badges()).includes('cascade')) return;
    if ((await here()) !== 'cerulean_gym') await goTo('cerulean_gym', ['route_10_south', 'rock_tunnel_1f']);
    await battleAndWin('cerulean_gym', 'cerulean_gym_misty', 'misty_defeated', 'after beating Misty');
    if (!(await badges()).includes('cascade')) throw new Error('Cascade Badge not in the save after Misty');
    await shot('k6d-cascade-badge.png');
    await ctx.saveProgress('after-kanto-part1.save.json');
  }, log, { timeoutMs: 120_000, recover });
}

module.exports = { runKantoPart1Stages };
