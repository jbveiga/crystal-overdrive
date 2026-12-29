/**
 * Stages 63+ of the live browser playthrough: after the Rising Badge (after-clair.save.json),
 * leave Dragon's Den, go Blackthorn > Route 45 > Route 46 > Route 29 > New Bark Town, Surf east
 * over the sea onto Route 27 > Route 26 > Victory Road Gate (8 Johto badges checked by the game),
 * through Victory Road (Rival Silver) to Route 23 and the Indigo Plateau, beat Will, Koga, Bruno,
 * Karen, Champion Lance, enter the Hall of Fame (writes `after-hall-of-fame.save.json`).
 *
 * The Kanto half (eight Kanto badges, Oak's permit, Mt. Silver, Red) is split into
 * `runKantoToRedStages` below. It is a route skeleton from the original map graph and has NOT been
 * run to completion (see OPEN_ITEMS.md); each Kanto stage stops with a clear error when its
 * original prerequisite is not met.
 *
 * Original order verified against scripts/pokecrystal_raw/: maps__Route26.asm, maps__Route27.asm,
 * maps__VictoryRoadGate.asm, maps__VictoryRoad.asm, maps__IndigoPlateauPokecenter1F.asm,
 * maps__WillsRoom.asm, maps__KogasRoom.asm, maps__BrunosRoom.asm, maps__KarensRoom.asm,
 * maps__LancesRoom.asm, maps__HallOfFame.asm.
 *
 * Real key and click input only; the only workarounds are the save-rewrite checkpoint boost used by
 * every earlier stage and treating water as walkable in the walker's local collision copy while
 * Surfing (same as the Dragon's Den stage).
 */

const { CHECKPOINT_LEVELS, applyCheckpointBoost } = require('./playthrough-workarounds.cjs');
const { BlackoutError } = require('./playthrough-trainer.cjs');
const { makeNav } = require('./playthrough-nav.cjs');
const { runKantoPart1Stages } = require('./playthrough-kanto-part1.cjs');
const { runKantoPart2Stages } = require('./playthrough-kanto-part2.cjs');

const DIR_VEC = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };

function makeSurf(ctx, nav) {
  const { walkTo, faceAndInteract, clearModalsAndBattles, readDebug, page, loadMap } = ctx;
  const originals = new Map();
  const setWaterWalkable = (mapIds, on) => {
    for (const id of mapIds) {
      const map = loadMap(id);
      if (on) {
        if (!originals.has(id)) originals.set(id, map.collisionGrid.slice());
        for (let i = 0; i < map.collisionGrid.length; i++) if (map.collisionGrid[i] === 3) map.collisionGrid[i] = 0;
      } else if (originals.has(id)) {
        map.collisionGrid = originals.get(id).slice();
        originals.delete(id);
      }
    }
  };
  const shoreTile = (mapId, dir, accept) => {
    const map = loadMap(mapId);
    const d = DIR_VEC[dir];
    const grid = originals.get(mapId) || map.collisionGrid;
    return (x, y) => {
      if (grid[y * map.width + x] !== 0) return false;
      const wx = x + d[0];
      const wy = y + d[1];
      if (wx < 0 || wy < 0 || wx >= map.width || wy >= map.height) return false;
      return grid[wy * map.width + wx] === 3 && (!accept || accept(x, y));
    };
  };
  const startSurf = async (mapId, dir, accept, label) => {
    await walkTo(mapId, shoreTile(mapId, dir, accept), { maxSteps: 200, label });
    await faceAndInteract(dir, 600);
    await clearModalsAndBattles(40);
    const before = await readDebug(page);
    await ctx.stepDir(dir, 1200);
    const after = await readDebug(page);
    if (!after || (after.x === before.x && after.y === before.y)) {
      throw new Error(`surf did not start on ${mapId} at (${before.x},${before.y}) facing ${dir} (${label})`);
    }
  };
  void nav;
  return { setWaterWalkable, startSurf };
}

async function runClairToLeagueStages(ctx) {
  const { page, stage, stageWithRetry, walkTo, readDebug, clearModalsAndBattles, talkToNpc, shot, log, loadMap } = ctx;
  const runStage = stageWithRetry || stage;
  const nav = makeNav(ctx);
  const { here, flag, needFlag, hop } = nav;
  const { setWaterWalkable, startSurf } = makeSurf(ctx, nav);
  const bossCheckpoint = (name, level) =>
    applyCheckpointBoost(ctx, ctx.url, name, level, {
      checkAll: true,
      fullHeal: true,
      leadStrongest: true,
    });
  const recover = async () => {
    await clearModalsAndBattles(60);
    await bossCheckpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
  };
  const battleAndWin = async (room, npcId, defeatedFlag, label, maxBattleSteps) => {
    await bossCheckpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    await talkToNpc(room, npcId, { maxBattleSteps });
    if (!(await flag(defeatedFlag))) {
      const now = await here();
      if (now && now !== room) {
        throw new BlackoutError(`blacked out to "${now}" during battle with ${npcId} in ${room}`);
      }
      await needFlag(defeatedFlag, label);
    }
  };
  const savedBadges = () => page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);

  // ─── Stage 63: Dragon Shrine -> Blackthorn -> Route 45/46/29 -> New Bark Town ───────────────
  await runStage('Leave Dragon\'s Den: Blackthorn, Route 45, Route 46, Route 29 to New Bark Town', async () => {
    if (!(await savedBadges()).includes('rising')) throw new Error('Rising Badge missing: run the Dragon Shrine stage first');
    if (/^(route_27|route_26|victory_road|route_23|indigo_|wills_|kogas_|brunos_|karens_|lances_|hall_of_fame)/.test(await here())) return;
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if (['dragon_shrine', 'dragons_den_b1f', 'dragons_den_1f'].includes(await here())) {
      // Dragon's Den is crossed by Surf: treat the moat/den water as walkable in the walker's copy only.
      setWaterWalkable(['dragons_den_b1f', 'dragons_den_1f', 'blackthorn_city'], true);
      try {
        // The cleared whirlpool (flag whirlpool_cleared_10_20) is open water in the game; mirror it in the copy.
        const den = loadMap('dragons_den_b1f');
        den.collisionGrid[20 * den.width + 10] = 0;
        if ((await here()) === 'dragon_shrine') await hop('dragons_den_b1f', { at: [4, 9] });
        if ((await here()) === 'dragons_den_b1f') {
          // Back across the water: Surf from the shore tile beside the cleared whirlpool channel.
          await startSurf('dragons_den_b1f', 'LEFT', (x, y) => x === 14 && y === 31, "Dragon's Den return shore");
        }
        if ((await here()) === 'dragons_den_b1f') await hop('dragons_den_1f', { at: [20, 3] });
        if ((await here()) === 'dragons_den_1f') {
          // Lower room -> ladder (5,13) -> upper room -> exit (3,5).
          if ((await readDebug(page)).y > 6) {
            // Stepping on the ladder warp (5,13) lands in the upper room; the walker reports that as a miss.
            await walkTo('dragons_den_1f', (x, y) => x === 5 && y === 13, { maxSteps: 80, label: "Dragon's Den 1F ladder (5,13)" }).catch(() => {});
            if ((await readDebug(page)).y > 6) await ctx.stepDir('UP', 1200);
          }
          await hop('blackthorn_city', { at: [3, 5] });
        }
        if ((await here()) === 'blackthorn_city') await hop('route_45');
      } finally {
        setWaterWalkable(['dragons_den_b1f', 'dragons_den_1f', 'blackthorn_city'], false);
      }
    }
    if ((await here()) === 'blackthorn_city') await hop('route_45');
    if ((await here()) === 'route_45') await shot('63a-route-45.png');
    if ((await here()) === 'route_45') await hop('route_46');
    // Route 46's south edge is solid trees (original .blk rows 16-17); the way to Route 29 is the gate at (7,33)/(8,33).
    if ((await here()) === 'route_46') await hop('route_29_route_46_gate');
    if ((await here()) === 'route_29_route_46_gate') await hop('route_29');
    if ((await here()) === 'route_29') await hop('new_bark_town');
    await shot('63b-new-bark-town.png');
  }, log, { timeoutMs: 420_000, recover });

  // ─── Stage 64: Surf New Bark Town -> Route 27 west -> Tohjo Falls -> Route 27 east ───────────
  await runStage('Route 27 west and Tohjo Falls: surf from New Bark Town through Tohjo Falls', async () => {
    if (/^(route_26|victory_road|route_23|indigo_|wills_|kogas_|brunos_|karens_|lances_|hall_of_fame)/.test(await here())) return;
    if ((await here()) === 'route_27' && (await readDebug(page)).x >= 35) return;
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'new_bark_town') {
      await startSurf('new_bark_town', 'RIGHT', (x, y) => x >= 16 && y >= 6 && y <= 9, 'New Bark Town east shore');
      setWaterWalkable(['new_bark_town', 'route_27'], true);
      try {
        await hop('route_27');
      } finally {
        setWaterWalkable(['new_bark_town', 'route_27'], false);
      }
    }
    if ((await here()) === 'route_27' && (await readDebug(page)).x < 30) {
      await shot('64a-route-27-west.png');
      setWaterWalkable(['route_27'], true);
      try {
        // West Route 27 is separated from East Route 27 by one-way ledges (< at 30,8; v at 31..35,9).
        // The canonical way east goes through Tohjo Falls: enter west cave (26,5), exit east cave (36,6).
        await hop('tohjo_falls', { at: [26, 5] });
      } finally {
        setWaterWalkable(['route_27'], false);
      }
    }
    if ((await here()) === 'tohjo_falls') {
      await shot('64b-tohjo-falls.png');
      const d = await readDebug(page);
      if (d.x < 16) {
        await startSurf('tohjo_falls', 'LEFT', (x, y) => x === 10 && (y === 14 || y === 15), 'Tohjo Falls west shore');
      }
      setWaterWalkable(['tohjo_falls'], true);
      try {
        await hop('route_27', { at: [25, 15] });
      } finally {
        setWaterWalkable(['tohjo_falls'], false);
      }
      await shot('64c-route-27-east.png');
    }
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stage 65: Route 27 east -> Route 26 ───────────────────────────────────────────────────
  await runStage('Route 27 east: surf east channel and cross into Route 26', async () => {
    if (/^(route_26|victory_road|route_23|indigo_|wills_|kogas_|brunos_|karens_|lances_|hall_of_fame)/.test(await here())) return;
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'route_27') {
      if ((await readDebug(page)).x < 46) {
        await startSurf('route_27', 'RIGHT', (x, y) => x === 39 && (y === 6 || y === 7), 'Route 27 east-side channel shore');
        setWaterWalkable(['route_27'], true);
        try {
          await walkTo('route_27', (x, y) => x === 46 && (y === 4 || y === 5), { maxSteps: 80, label: 'Route 27 east landing (46,4-5)' });
        } finally {
          setWaterWalkable(['route_27'], false);
        }
      }
      await hop('route_26');
    }
    await shot('65a-route-26.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stage 65b: Route 26 -> Victory Road Gate ──────────────────────────────────────────────
  await runStage('Route 26: walk north to the Victory Road Gate', async () => {
    if (/^(victory_road|route_23|indigo_|wills_|kogas_|brunos_|karens_|lances_|hall_of_fame)/.test(await here())) return;
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'route_26_heal_house' || (await here()) === 'day_of_week_siblings_house') {
      await hop('route_26', { at: [2, 7] });
    }
    if ((await here()) === 'route_26') {
      await hop('victory_road_gate', { at: [7, 5] });
      await shot('65b-victory-road-gate.png');
      await ctx.saveProgress('after-route-26-tmp.save.json');
    }
    if ((await here()) !== 'victory_road_gate') {
      throw new Error(`expected victory_road_gate at end of Route 26 stage, got ${await here()}`);
    }
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stage 66: Victory Road Gate (8-badge check) + Victory Road + Rival Silver -> Indigo ───
  await runStage('Victory Road: pass the 8-badge gate, beat Silver, reach the Indigo Plateau', async () => {
    if (/^(indigo_|wills_|kogas_|brunos_|karens_|lances_|hall_of_fame)/.test(await here())) return;
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'victory_road_gate') {
      if (!(await savedBadges()).includes('rising')) throw new Error('Rising Badge missing at Victory Road Gate');
      await hop('victory_road', { at: [9, 0] });
    }
    if ((await here()) === 'victory_road') {
      const where = async () => { const p = await readDebug(page); return `${p.mapId} (${p.x},${p.y})`; };
      let d = await readDebug(page);
      // The gate warp lands on Victory Road's southern return warp (9,67); one real UP step moves off it so the
      // walker's first step can never re-trigger the warp back to the gate (the earlier "bounce" to (9,0)).
      if (d.x === 9 && d.y === 67) {
        await ctx.stepDir('UP', 1200);
        d = await readDebug(page);
        if (d.mapId !== 'victory_road') throw new Error(`bounced back to ${await where()} when leaving the Victory Road entrance warp`);
      }
      // Original warps (maps__VictoryRoad.asm): (1,49) lands (1,35); (13,31) lands (13,17); exit (13,5) -> Route 23.
      // A walk onto a warp tile may be reported as a miss by the walker because the map changes under it, so check the map.
      const climb = async (below, wx, wy, label) => {
        if (d.mapId === 'victory_road' && d.y > below) {
          await walkTo('victory_road', (x, y) => x === wx && y === wy, { maxSteps: 160, label }).catch((e) => console.log(`${label}: ${e.message}`));
          await clearModalsAndBattles(40);
          d = await readDebug(page);
          if (d.mapId !== 'victory_road') throw new Error(`left victory_road unexpectedly after ${label}: now at ${await where()}`);
        }
      };
      await climb(41, 1, 49, 'Victory Road 1F warp (1,49)');
      await climb(23, 13, 31, 'Victory Road 2F warp (13,31)');
      // 3F (13,17) -> Rival Silver chokepoint at (12..14,8) -> exit warp (13,5)
      if (!(await flag('victory_road_rival_defeated'))) {
        await battleAndWin('victory_road', 'victory_road_rival', 'victory_road_rival_defeated', 'after beating Rival Silver in Victory Road', 800);
        await shot('66a-silver-victory-road.png');
      }
      await hop('route_23', { at: [13, 5] });
    }
    if ((await here()) === 'route_23') await hop('indigo_plateau_poke_center');
    if ((await here()) !== 'indigo_plateau_poke_center') {
      throw new Error(`expected indigo_plateau_poke_center at end of Victory Road stage, got ${await here()}`);
    }
    await shot('66b-indigo-plateau.png');
    await ctx.saveProgress('after-victory-road.save.json');
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stages 67–70: Elite Four (Will, Koga, Bruno, Karen) ───────────────────────────────────
  const eliteFour = [
    ['67', 'Will', 'wills_room', 'e4_will', 'will_defeated', 'indigo_plateau_poke_center', [14, 3]],
    ['68', 'Koga', 'kogas_room', 'e4_koga', 'koga_defeated', 'wills_room', [4, 2]],
    ['69', 'Bruno', 'brunos_room', 'e4_bruno', 'bruno_defeated', 'kogas_room', [4, 2]],
    ['70', 'Karen', 'karens_room', 'e4_karen', 'karen_defeated', 'brunos_room', [4, 2]],
  ];
  for (const [num, name, room, npc, defeated, prevRoom, warpAt] of eliteFour) {
    await runStage(`Elite Four: ${name}`, async () => {
      if (await flag(defeated)) return;
      await bossCheckpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
      if ((await here()) === prevRoom) await hop(room, { at: warpAt });
      await battleAndWin(room, npc, defeated, `after beating ${npc}`, 900);
      await shot(`${num}-${npc}.png`);
    }, log, { timeoutMs: 120_000, recover });
  }

  // ─── Stage 71: Champion Lance + Hall of Fame ────────────────────────────────────────────────
  await runStage('Champion Lance and the Hall of Fame', async () => {
    if (await flag('hall_of_fame_inducted')) return;
    await bossCheckpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'karens_room') await hop('lances_room', { at: [4, 2] });
    if (!(await flag('champion_defeated'))) {
      await battleAndWin('lances_room', 'champion_lance', 'champion_defeated', 'after beating Champion Lance', 1200);
      await shot('71a-lance-defeated.png');
    }
    await hop('hall_of_fame', { at: [4, 1] });
    await talkToNpc('hall_of_fame', 'hall_of_fame_lance', { maxBattleSteps: 200 });
    await clearModalsAndBattles(200);
    await needFlag('hall_of_fame_inducted', 'after the Hall of Fame ceremony');
    // Original Continue after Hall of Fame spawns home in New Bark Town (intro_menu.asm: SPAWN_NEW_BARK).
    const homeEnd = Date.now() + 20_000;
    while ((await here()) !== 'new_bark_town' && Date.now() < homeEnd) {
      await clearModalsAndBattles(40);
      await new Promise((r) => setTimeout(r, 250));
    }
    if ((await here()) !== 'new_bark_town') {
      throw new Error(`expected new_bark_town after Hall of Fame induction, got ${await here()}`);
    }
    await shot('71b-hall-of-fame.png');
    await ctx.saveProgress('after-hall-of-fame.save.json');
  }, log, { timeoutMs: 120_000, recover });
}

/**
 * Kanto: eight badges and Red. NOT yet run (see OPEN_ITEMS.md). The game gates Mt. Silver on the
 * eight Kanto badges plus Oak's permit (src/world/interactions/VictoryRoadGateInteractions.ts).
 */
async function runKantoToRedStages(ctx) {
  const { stage, stageWithRetry, log, clearModalsAndBattles } = ctx;
  const runStage = stageWithRetry || stage;
  const recover = async () => {
    await clearModalsAndBattles(60);
    await applyCheckpointBoost(ctx, ctx.url, 'red', CHECKPOINT_LEVELS.red, {
      checkAll: true,
      fullHeal: true,
      leadStrongest: true,
    });
  };
  if (!ctx.skipKantoPart1) await runKantoPart1Stages(ctx);
  await runKantoPart2Stages(ctx);
  await runStage('Red: not automated yet', async () => {
    const badges = await ctx.page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);
    const kanto = ['boulder', 'cascade', 'thunder', 'rainbow', 'soul', 'marsh', 'volcano', 'earth'];
    if (!kanto.every((b) => badges.includes(b))) {
      throw new Error(`Kanto stages incomplete; missing Kanto badges: ${kanto.filter((b) => !badges.includes(b)).join(', ')}`);
    }
    throw new Error('Mt. Silver / Red stage is not automated yet');
  }, log, { timeoutMs: 30_000, recover });
}

module.exports = { runClairToLeagueStages, runKantoToRedStages };
