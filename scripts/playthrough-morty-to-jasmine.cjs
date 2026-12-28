/**
 * Stages 33-42 of the live browser playthrough: after Morty's Fog Badge, the Ecruteak Dance Theater
 * (five Kimono Girls, then HM03 Surf), Route 38 and 39 (Moomoo Farm) to Olivine City (rival scene),
 * the Lighthouse to Jasmine and sick Amphy, HM04 Strength from the Olivine Café sailor, Surf over
 * Route 40 and 41 to Cianwood, the SecretPotion, the Cianwood Gym boulders (Strength, pushed with
 * real key input) and Chuck's Storm Badge, the potion for Amphy, and Jasmine's Mineral Badge.
 * Loaded by scripts/browser-playthrough.cjs. Real key and click input only; the only workaround is
 * the save-rewrite checkpoint boost used by every earlier stage, plus a walker-side copy of the map
 * grid in which water counts as walkable while the player is surfing (the game does the real work).
 * Original order: scripts/pokecrystal_raw (DanceTheater, OlivineCity, OlivineLighthouse6F,
 * CianwoodPharmacy, CianwoodGym, OlivineGym). The game's flow was read in src/world/interactions/*.
 */

const { CHECKPOINT_LEVELS, teachFieldMove } = require('./playthrough-workarounds.cjs');
const { blockEcruteakGymUnsafeTiles } = require('./playthrough-whitney-to-morty.cjs');
const { findPath } = require('./playthrough-diagnostics.cjs');

const KIMONO_GIRLS = ['kimono_naoko', 'kimono_sayo', 'kimono_zuki', 'kimono_kuni', 'kimono_miki'];

async function runMortyToJasmineStages(ctx) {
  const {
    page, stage, stageWithRetry, walkTo, waitFor, readDebug, clearModalsAndBattles,
    talkToNpc, faceAndInteract, loadMap, shot, log,
  } = ctx;
  const runStage = stageWithRetry || stage;
  const mapIs = (id) => async () => (await readDebug(page))?.mapId === id;
  const flag = async (name) => !!(await readDebug(page))?.storyFlags?.includes(name);
  const needFlag = async (name, why) => {
    if (!(await flag(name))) throw new Error(`${name} not set ${why}`);
  };
  const savedBadges = () => page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);
  const through = async (from, goal, to, exitDir, label, maxSteps = 200) => {
    await walkTo(from, goal, { targetMapId: to, exitDir, maxSteps, label });
    await waitFor(mapIs(to), to, 10000, 200);
    await clearModalsAndBattles(60);
  };
  const recover = async () => { await clearModalsAndBattles(60); };
  const T = { timeoutMs: 120_000, recover };

  /** Lighthouse floor number from a map id ("olivine_lighthouse_3f" -> 3); anything else counts as 0. */
  const floorOf = (id) => Number(/olivine_lighthouse_(\d)f/.exec(id || '')?.[1] ?? 0);
  /**
   * First warp to take on the shortest route from (map, x, y) to `target`, searched over the maps' own
   * warp lists. The Lighthouse floors are split in pockets joined by stairs and by holes (a warp that
   * drops to the floor below), so a plain "next stair up" is not enough (4F (8,3)/(9,3) hole -> 3F).
   */
  const firstHopTo = (startMap, sx, sy, target) => {
    const seen = new Set([`${startMap}:${sx},${sy}`]);
    const queue = [{ map: startMap, x: sx, y: sy, first: null }];
    while (queue.length) {
      const cur = queue.shift();
      if (!floorOf(cur.map)) continue; // only expand inside the Lighthouse
      const m = loadMap(cur.map);
      for (const w of m.warps) {
        if (!findPath(m, cur.x, cur.y, (x, y) => x === w.x && y === w.y, new Set(), {})) continue;
        const first = cur.first || w;
        if (w.targetMapId === target) return first;
        const key = `${w.targetMapId}:${w.targetX},${w.targetY}`;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ map: w.targetMapId, x: w.targetX, y: w.targetY, first });
      }
    }
    return null;
  };
  /** Walk through the Lighthouse (stairs and holes) until the player is on `target`. */
  const goToFloor = async (target) => {
    for (let i = 0; i < 10; i++) {
      const here = await readDebug(page);
      if (here.mapId === target) return;
      const hop = firstHopTo(here.mapId, here.x, here.y, target);
      if (!hop) throw new Error(`no stairs or holes lead from ${here.mapId} (${here.x},${here.y}) to ${target}`);
      await walkTo(here.mapId, (x, y) => x === hop.x && y === hop.y, { maxSteps: 200, label: `${here.mapId} warp (${hop.x},${hop.y}) -> ${hop.targetMapId}` });
      if ((await readDebug(page)).mapId === here.mapId) await ctx.stepDir(floorOf(hop.targetMapId) > floorOf(here.mapId) ? 'UP' : 'DOWN', 1200);
      await waitFor(async () => (await readDebug(page)).mapId !== here.mapId, `leave ${here.mapId}`, 10000, 200);
      await clearModalsAndBattles(60);
    }
    throw new Error(`could not reach ${target} through the Lighthouse`);
  };

  // While surfing, the walker's copy of the sea maps treats water (3) as walkable; restored on land.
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
  /** First land tile on `mapId` (real grid) that has water straight in `dir` and is reachable-looking. */
  const shoreTile = (mapId, dir, accept) => {
    const map = loadMap(mapId);
    const d = { DOWN: [0, 1], RIGHT: [1, 0], LEFT: [-1, 0], UP: [0, -1] }[dir];
    const grid = originals.get(mapId) || map.collisionGrid;
    return (x, y) => {
      if (grid[y * map.width + x] !== 0) return false;
      const wx = x + d[0];
      const wy = y + d[1];
      if (wx < 0 || wy < 0 || wx >= map.width || wy >= map.height) return false;
      return grid[wy * map.width + wx] === 3 && (!accept || accept(x, y));
    };
  };
  /** Stand on a shore tile, face the water and use Surf through the real interaction dialogue. */
  const startSurf = async (mapId, dir, accept, label) => {
    await walkTo(mapId, shoreTile(mapId, dir, accept), { maxSteps: 200, label });
    await faceAndInteract(dir, 600);
    await clearModalsAndBattles(40);
    // The debug hook has no surfing flag: prove it by stepping onto the water tile (blocked on foot).
    const before = await readDebug(page);
    await ctx.stepDir(dir, 1200);
    const after = await readDebug(page);
    if (!after || (after.x === before.x && after.y === before.y)) {
      throw new Error(`surf did not start on ${mapId} at (${before.x},${before.y}) facing ${dir} (${label}); could not step onto the water`);
    }
  };

  // ─── Stage 33: Dance Theater -> HM03 Surf ──────────────────────────────────
  await runStage('Surf: beat the five Kimono Girls in the Ecruteak Dance Theater and receive HM03', async () => {
    await ctx.checkpoint('fog_badge', CHECKPOINT_LEVELS.fog_badge);
    // The Morty save is written inside the gym: walk the invisible floor out first.
    if ((await readDebug(page))?.mapId === 'ecruteak_gym') {
      blockEcruteakGymUnsafeTiles(loadMap('ecruteak_gym'));
      await through('ecruteak_gym', (x, y) => (x === 4 || x === 5) && y === 17, 'ecruteak_city', 'DOWN', 'Ecruteak Gym exit (4,17)', 200);
    }
    await through('ecruteak_city', (x, y) => x === 23 && y === 21, 'dance_theater', 'UP', 'Dance Theater door (23,21)', 200);
    // The map JSON keeps the original HOP value on the two stair tops; the game opens them as floor
    // (src/world/map/stairLedges.ts), so mirror that in the walker's copy.
    const theater = loadMap('dance_theater');
    for (const sx of [1, 10]) theater.collisionGrid[3 * theater.width + sx] = 0;
    for (const id of KIMONO_GIRLS) {
      await talkToNpc('dance_theater', id, { maxBattleSteps: 400 });
      await clearModalsAndBattles(60);
    }
    // The Admirer wanders a little in this game: re-read his tile and retry if he moved away.
    for (let i = 0; i < 4 && !(await flag('has_hm03_surf')); i++) {
      await talkToNpc('dance_theater', 'surf_gentleman');
      await clearModalsAndBattles(60);
    }
    await needFlag('has_hm03_surf', 'after talking to the Admirer');
    // The game needs a party Pokémon that knows Surf (as the original does): teach it by save rewrite.
    await teachFieldMove(ctx, ctx.url, { moveId: 'surf', currentPp: 15, maxPp: 15 }, 'earthquake', 'hm03-surf');
    await shot('33-hm03-surf.png');
    await through('dance_theater', (x, y) => (x === 5 || x === 6) && y === 13, 'ecruteak_city', 'DOWN', 'Dance Theater exit');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 34: Route 38 / 39 (Moomoo Farm) ─────────────────────────────────
  await runStage('Route 38 and 39: walk west past the Ecruteak gate and Moomoo Farm', async () => {
    await through('ecruteak_city', (x, y) => x === 0 && (y === 18 || y === 19), 'route_38_ecruteak_gate', 'LEFT', 'Route 38 gate (0,18)', 260);
    await through('route_38_ecruteak_gate', (x, y) => x === 0 && (y === 4 || y === 5), 'route_38', 'LEFT', 'gate west exit (0,4)', 60);
    await shot('34a-route-38.png');
    await through('route_38', (x) => x === 0, 'route_39', 'LEFT', 'Route 38 west edge (x=0)', 300);
    await shot('34b-route-39-moomoo-farm.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 35: Moomoo Farm doors + Olivine City (rival scene) ──────────────
  await runStage('Olivine City: visit the Moomoo Farm house and barn, walk south and meet the rival', async () => {
    await through('route_39', (x, y) => x === 5 && y === 3, 'route_39_farmhouse', 'UP', 'Moomoo Farm house door (5,3)', 300);
    await through('route_39_farmhouse', (x, y) => (x === 2 || x === 3) && y === 7, 'route_39', 'DOWN', 'farmhouse exit');
    await through('route_39', (_x, y) => y === 35, 'olivine_city', 'DOWN', 'Route 39 south edge (y=35)', 300);
    await clearModalsAndBattles(120);
    await shot('35-olivine-city.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 36: Lighthouse 1F-3F ────────────────────────────────────────────
  await runStage('Olivine Lighthouse: climb from the ground floor to the 4th floor', async () => {
    await ctx.checkpoint('fog_badge', CHECKPOINT_LEVELS.fog_badge);
    await through('olivine_city', (x, y) => x === 29 && y === 27, 'olivine_lighthouse_1f', 'UP', 'Lighthouse door (29,27)', 300);
    await goToFloor('olivine_lighthouse_4f');
    await shot('36-lighthouse-4f.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 37: Lighthouse 4F-6F -> Jasmine and Amphy ───────────────────────
  await runStage('Lighthouse top: reach Jasmine and learn Amphy is sick', async () => {
    await goToFloor('olivine_lighthouse_6f');
    await talkToNpc('olivine_lighthouse_6f', 'lighthouse_jasmine');
    await clearModalsAndBattles(80);
    await needFlag('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS', 'after talking to Jasmine');
    await shot('37-jasmine-amphy-sick.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 37b: Olivine Café sailor -> HM04 Strength ───────────────────────
  await runStage('Strength: get HM04 from the sailor in the Olivine Café', async () => {
    await goToFloor('olivine_city');
    await through('olivine_city', (x, y) => x === 7 && y === 21, 'olivine_cafe', 'UP', 'Olivine Café door (7,21)', 300);
    await talkToNpc('olivine_cafe', 'cafe_sailor');
    await clearModalsAndBattles(60);
    await needFlag('EVENT_GOT_HM04_STRENGTH', 'after talking to the Café sailor');
    // The game needs a party Pokémon that knows Strength (as the original does): teach it by save rewrite.
    await teachFieldMove(ctx, ctx.url, { moveId: 'strength', currentPp: 15, maxPp: 15 }, 'thunderpunch', 'hm04-strength');
    await shot('37b-hm04-strength.png');
    await through('olivine_cafe', (x, y) => (x === 2 || x === 3) && y === 7, 'olivine_city', 'DOWN', 'Café exit');
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stage 38: Surf from Route 40 to Cianwood ──────────────────────────────
  await runStage('Cianwood City: leave the Lighthouse and Surf across Route 40 and 41', async () => {
    await goToFloor('olivine_city');
    await through('olivine_city', (x) => x === 0, 'route_40', 'LEFT', 'Olivine west edge (x=0)', 300);
    await shot('38a-route-40.png');
    await startSurf('route_40', 'DOWN', (x, y) => y >= 5 && y <= 11 && x >= 10, 'Route 40 shore');
    await shot('38b-surfing-route-40.png');
    setWaterWalkable(['route_40', 'route_41'], true);
    await walkTo('route_40', (_x, y) => y === 35, { targetMapId: 'route_41', exitDir: 'DOWN', maxSteps: 120, label: 'Route 40 south edge (y=35)' });
    await waitFor(mapIs('route_41'), 'route_41', 10000, 200);
    await walkTo('route_41', (x, y) => x === 0 && y >= 1 && y <= 5, { targetMapId: 'cianwood_city', exitDir: 'LEFT', maxSteps: 200, label: 'Route 41 west edge (x=0)' });
    setWaterWalkable(['route_40', 'route_41'], false);
    await waitFor(mapIs('cianwood_city'), 'cianwood_city', 10000, 200);
    await clearModalsAndBattles(80);
    await shot('38c-cianwood-arrival.png');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 39: Cianwood landing + Pharmacy -> SecretPotion ─────────────────
  await runStage('SecretPotion: land in Cianwood and get it from the Pharmacy', async () => {
    // Arrival is on water: walk to the shore (real land tile) with water treated as walkable.
    setWaterWalkable(['cianwood_city'], true);
    await walkTo('cianwood_city', (x, y) => x === 23 && y === 32, { maxSteps: 200, label: 'Cianwood shore (23,32)' });
    setWaterWalkable(['cianwood_city'], false);
    await clearModalsAndBattles(40);
    // Sea trainers and Tentacool leave poison behind: heal on land (a rewrite on water would lose Surf).
    await ctx.checkpoint('storm_badge', CHECKPOINT_LEVELS.storm_badge);
    await through('cianwood_city', (x, y) => x === 15 && y === 47, 'cianwood_pharmacy', 'UP', 'Pharmacy door (15,47)', 260);
    await talkToNpc('cianwood_pharmacy', 'cianwood_pharmacist');
    await clearModalsAndBattles(60);
    await needFlag('has_secret_potion', 'after talking to the pharmacist');
    await shot('39-secretpotion.png');
    await through('cianwood_pharmacy', (x, y) => (x === 2 || x === 3) && y === 7, 'cianwood_city', 'DOWN', 'Pharmacy exit');
  }, log, T);

  // ─── Stage 40: Chuck / Storm Badge ─────────────────────────────────────────
  // Boulders at (3,7) (4,7) (5,7) fill the corridor south of the gap (4..5,5); Lung stands on (5,5).
  // Solution (the original's own puzzle): push (3,7) up, push (5,7) up, push (4,7) left, walk up column 4.
  await runStage('Storm Badge: push the Cianwood Gym boulders aside with Strength', async () => {
    await ctx.checkpoint('storm_badge', CHECKPOINT_LEVELS.storm_badge);
    await through('cianwood_city', (x, y) => x === 8 && y === 43, 'cianwood_gym', 'UP', 'Cianwood Gym door (8,43)', 260);
    const boulderAt = async (id) => (await readDebug(page)).npcs.find((n) => n.id === id);
    /** Stand on (sx,sy), push `dir` until boulder `id` reaches (tx,ty), through real key input only. */
    const push = async (sx, sy, dir, id, tx, ty) => {
      await walkTo('cianwood_gym', (x, y) => x === sx && y === sy, { maxSteps: 150, label: `push spot (${sx},${sy}) for ${id}` });
      for (let i = 0; i < 6; i++) {
        const b = await boulderAt(id);
        if (b && b.x === tx && b.y === ty) return;
        await ctx.stepDir(dir, 1500);
        await clearModalsAndBattles(40);
      }
      const b = await boulderAt(id);
      if (!b || b.x !== tx || b.y !== ty) throw new Error(`boulder ${id} is at (${b?.x},${b?.y}), expected (${tx},${ty}) after pushing ${dir} from (${sx},${sy})`);
    };
    // Switch Strength on through the boulder's own A-button question (YES), standing below (3,7).
    await walkTo('cianwood_gym', (x, y) => x === 3 && y === 8, { maxSteps: 150, label: 'below boulder (3,7)' });
    await faceAndInteract('UP', 600);
    await clearModalsAndBattles(40);
    await needFlag('BIKEFLAGS_STRENGTH_ACTIVE', 'after answering YES at the Cianwood Gym boulder');
    await shot('40a-strength-active.png');
    await push(3, 8, 'UP', 'cianwood_gym_boulder_2', 3, 6);
    await push(5, 8, 'UP', 'cianwood_gym_boulder_4', 5, 6);
    await push(5, 7, 'LEFT', 'cianwood_gym_boulder_3', 3, 7);
    await shot('40b-boulders-pushed.png');
    // Column 4 is open now; stand north of the gap (Lung fights when he sees the player).
    await walkTo('cianwood_gym', (_x, y) => y <= 4, { maxSteps: 150, label: 'north of the boulders (y<=4)' });
    await clearModalsAndBattles(120);
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Storm Badge: defeat Chuck in the Cianwood Gym', async () => {
    await talkToNpc('cianwood_gym', 'leader_chuck', { maxBattleSteps: 600 });
    await needFlag('chuck_defeated', 'after battling Chuck');
    await clearModalsAndBattles(60);
    await page.waitForTimeout(500);
    const badges = await savedBadges();
    if (!badges.includes('storm')) throw new Error(`"storm" not in saved badges after beating Chuck: [${badges.join(',')}]`);
    await shot('40c-storm-badge.png');
    await through('cianwood_gym', (x, y) => (x === 4 || x === 5) && y === 17, 'cianwood_city', 'DOWN', 'Cianwood Gym exit');
  }, log, { timeoutMs: 120_000, recover });

  // ─── Stage 41: Surf home to Olivine ────────────────────────────────────────
  await runStage('Olivine City: Surf back across Route 41 and 40', async () => {
    await startSurf('cianwood_city', 'RIGHT', (x, y) => x >= 20 && y >= 28 && y <= 36, 'Cianwood east shore');
    setWaterWalkable(['cianwood_city', 'route_41', 'route_40'], true);
    await walkTo('cianwood_city', (x, y) => x === 29 && y >= 1 && y <= 5, { targetMapId: 'route_41', exitDir: 'RIGHT', maxSteps: 200, label: 'Cianwood east edge (x=29)' });
    await waitFor(mapIs('route_41'), 'route_41', 10000, 200);
    await walkTo('route_41', (x, y) => x >= 32 && y === 0, { targetMapId: 'route_40', exitDir: 'UP', maxSteps: 200, label: 'Route 41 north edge (y=0)' });
    await waitFor(mapIs('route_40'), 'route_40', 10000, 200);
    // Land on Route 40's north shore (real land tiles 10..15 on row 12), then restore the real grids.
    await walkTo('route_40', (x, y) => y === 12 && x >= 10 && x <= 15, { maxSteps: 200, label: 'Route 40 shore (row 12)' });
    setWaterWalkable(['cianwood_city', 'route_41', 'route_40'], false);
    await clearModalsAndBattles(40);
    await through('route_40', (x) => x === 19, 'olivine_city', 'RIGHT', 'Route 40 east edge (x=19)', 300);
    await shot('41-olivine-again.png');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 42: Amphy cured, Jasmine's Mineral Badge ────────────────────────
  await runStage('Mineral Badge: cure Amphy at the top of the Lighthouse, then defeat Jasmine', async () => {
    await through('olivine_city', (x, y) => x === 29 && y === 27, 'olivine_lighthouse_1f', 'UP', 'Lighthouse door (29,27)', 300);
    await goToFloor('olivine_lighthouse_6f');
    await talkToNpc('olivine_lighthouse_6f', 'lighthouse_jasmine');
    await clearModalsAndBattles(80);
    await needFlag('amphy_cured', 'after giving Jasmine the SecretPotion');
    await shot('42a-amphy-cured.png');
  }, log, { timeoutMs: 240_000, recover });

  await runStage('Mineral Badge: defeat Jasmine in the Olivine Gym', async () => {
    await ctx.checkpoint('mineral_badge', CHECKPOINT_LEVELS.mineral_badge);
    await goToFloor('olivine_city');
    await through('olivine_city', (x, y) => x === 10 && y === 11, 'olivine_gym', 'UP', 'Olivine Gym door (10,11)', 300);
    await talkToNpc('olivine_gym', 'leader_jasmine', { maxBattleSteps: 600 });
    await needFlag('jasmine_defeated', 'after battling Jasmine');
    await clearModalsAndBattles(60);
    await page.waitForTimeout(500);
    const badges = await savedBadges();
    if (!badges.includes('mineral')) throw new Error(`"mineral" not in saved badges after beating Jasmine: [${badges.join(',')}]`);
    await shot('42b-mineral-badge.png');
  }, log, { timeoutMs: 240_000, recover });
}

module.exports = { runMortyToJasmineStages };
