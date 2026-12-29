/**
 * Mt. Silver & Red stages of the live browser playthrough (after `after-kanto-part2.save.json`):
 *   1. Route 28 (Pallet Town -> Route 1 -> Viridian City -> Route 22 -> Victory Road Gate ->
 *      Route 28 -> Mt. Silver outside). Writes `after-route-28.save.json`.
 *   2. Mt. Silver caves (Silver Cave Outside -> Room 1 -> Room 2 -> Summit / Room 3).
 *      Writes `after-silver-cave.save.json`.
 *   3. Trainer Red (checkpoint Lv. 100 before battle, defeat `silver_cave_room_3_red_0`).
 *      Writes `after-red.save.json`.
 *
 * Original positions and warps verified against scripts/pokecrystal_raw/:
 *   - maps__VictoryRoadGate.asm (west warps (1,7)/(2,7) -> Route 28 (33,5))
 *   - maps__Route28.asm (west edge -> Silver Cave Outside)
 *   - maps__SilverCaveOutside.asm (cave entrance (18,11) -> Room 1 (9,33))
 *   - maps__SilverCaveRoom1.asm (exit (15,1) -> Room 2 (17,31))
 *   - maps__SilverCaveRoom2.asm (summit warp (11,5) -> Room 3 (9,33))
 *   - maps__SilverCaveRoom3.asm (Red at (9,10), EVENT_RED_IN_MT_SILVER)
 *
 * Real key and click input only. Workaround: save-rewrite checkpoint boost (`CHECKPOINT_LEVELS.red`).
 */

const { CHECKPOINT_LEVELS, applyCheckpointBoost } = require('./playthrough-workarounds.cjs');
const { BlackoutError } = require('./playthrough-trainer.cjs');
const { makeNav } = require('./playthrough-nav.cjs');

const DIRS4 = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };

async function runMtSilverAndRedStages(ctx) {
  const { page, stage, stageWithRetry, readDebug, clearModalsAndBattles, talkToNpc, shot, log, loadMap } = ctx;
  const runStage = stageWithRetry || stage;
  const nav = makeNav(ctx);
  const { here, flag, needFlag, hop } = nav;

  const redCheckpoint = () =>
    applyCheckpointBoost(ctx, ctx.url, 'red', CHECKPOINT_LEVELS.red, {
      checkAll: true,
      fullHeal: true,
      leadStrongest: true,
    });
  const recover = async () => {
    await clearModalsAndBattles(60);
    await redCheckpoint();
  };

  /** A warp can land on a return-warp tile; step one tile off it or the next hop is a no-op. */
  const stepOffWarp = async () => {
    await clearModalsAndBattles(80);
    const cur = await readDebug(page);
    if (!cur) return;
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
      if (after.mapId !== cur.mapId) {
        throw new Error(`stepping off the warp at (${cur.x},${cur.y}) on ${cur.mapId} changed the map to ${after.mapId}`);
      }
      if (after.x !== cur.x || after.y !== cur.y) return;
    }
  };

  // ─── 1. Route 28 -> Mt. Silver outside ──────────────────────────────────────────────────────
  await runStage('Mt. Silver: Route 28', async () => {
    if (await flag('red_defeated')) return;
    if (['silver_cave_outside', 'silver_cave_room_1', 'silver_cave_room_2', 'silver_cave_room_3'].includes(await here())) return;
    if (!(await flag('mt_silver_cleared'))) {
      throw new Error('mt_silver_cleared flag missing before Route 28 (complete Oak permit stage first)');
    }
    if ((await here()) === 'oaks_lab') {
      await hop('pallet_town');
      await stepOffWarp();
    }
    if ((await here()) === 'pallet_town') await hop('route_1');
    if ((await here()) === 'route_1') await hop('viridian_city');
    if ((await here()) === 'viridian_city') await hop('route_22');
    if ((await here()) === 'route_22') {
      await hop('victory_road_gate');
      await stepOffWarp();
    }
    if ((await here()) === 'victory_road_gate') {
      await hop('route_28');
      await stepOffWarp();
    }
    if ((await here()) === 'route_28') await hop('silver_cave_outside');
    if ((await here()) !== 'silver_cave_outside') {
      throw new Error(`expected silver_cave_outside, got ${await here()}`);
    }
    await shot('ms-1-silver-cave-outside.png');
    await ctx.saveProgress('after-route-28.save.json');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 2. Mt. Silver caves -> Summit (Silver Cave Room 3) ─────────────────────────────────────
  await runStage('Mt. Silver: caves to summit', async () => {
    if (await flag('red_defeated')) return;
    if ((await here()) === 'silver_cave_room_3') return;
    if ((await here()) === 'silver_cave_outside') {
      await hop('silver_cave_room_1', { at: [18, 11] });
      await stepOffWarp();
    }
    if ((await here()) === 'silver_cave_room_1') {
      await hop('silver_cave_room_2', { at: [15, 1] });
      await stepOffWarp();
    }
    if ((await here()) === 'silver_cave_room_2') {
      await hop('silver_cave_room_3', { at: [11, 5] });
      await stepOffWarp();
    }
    if ((await here()) !== 'silver_cave_room_3') {
      throw new Error(`expected silver_cave_room_3, got ${await here()}`);
    }
    await shot('ms-2-silver-cave-summit.png');
    await ctx.saveProgress('after-silver-cave.save.json');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 3. Summit: Defeat Trainer Red ──────────────────────────────────────────────────────────
  await runStage('Mt. Silver: defeat Red', async () => {
    if (await flag('red_defeated')) return;
    if ((await here()) !== 'silver_cave_room_3') {
      throw new Error(`expected silver_cave_room_3, got ${await here()}`);
    }
    await redCheckpoint();
    await talkToNpc('silver_cave_room_3', 'silver_cave_room_3_red_0', { maxBattleSteps: 1200 });
    await clearModalsAndBattles(120);
    if (!(await flag('red_defeated'))) {
      const now = await here();
      if (now && now !== 'silver_cave_room_3') {
        throw new BlackoutError(`blacked out to "${now}" during battle with Red`);
      }
      await needFlag('red_defeated', 'after defeating Red on Mt. Silver summit');
    }
    await shot('ms-3-red-defeated.png');
    await ctx.saveProgress('after-red.save.json');
  }, log, { timeoutMs: 120_000, recover });
}

module.exports = { runMtSilverAndRedStages };
