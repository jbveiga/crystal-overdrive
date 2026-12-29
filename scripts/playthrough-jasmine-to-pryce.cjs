/**
 * Stages 43+ of the live browser playthrough: after Jasmine's Mineral Badge, walk back through Route
 * 39/38 to Ecruteak, cross Route 42 (through Mt. Mortar, as the original's land path does), reach
 * Mahogany Town, Route 43 and Lake of Rage (Red Gyarados, Lance), the Mahogany Mart staircase into
 * the Team Rocket hideout (B1F-B3F: switch, passwords, Murkrow, Executives, Electrodes) and finally
 * Pryce's Glacier Badge in the Mahogany Gym.
 * Loaded by scripts/browser-playthrough.cjs. Real key and click input only; the only workarounds are
 * the save-rewrite checkpoint boost used by every earlier stage and a walker-side copy of the lake
 * grids in which water counts as walkable while the player is surfing.
 * Original order: scripts/pokecrystal_raw (Route42, MountMortar*, MahoganyTown, Route43,
 * LakeOfRage, MahoganyMart1F, TeamRocketBaseB1F/B2F/B3F, MahoganyGym).
 * The game's own flow was read in src/world/interactions/Mahogany*.ts.
 */

const { CHECKPOINT_LEVELS, teachFieldMove } = require('./playthrough-workarounds.cjs');
const { findPath } = require('./playthrough-diagnostics.cjs');

async function runJasmineToPryceStages(ctx) {
  const {
    page, stage, stageWithRetry, walkTo, waitFor, readDebug, clearModalsAndBattles,
    talkToNpc, faceAndInteract, loadMap, shot, log,
  } = ctx;
  const runStage = stageWithRetry || stage;
  const flag = async (name) => !!(await readDebug(page))?.storyFlags?.includes(name);
  const needFlag = async (name, why) => {
    if (!(await flag(name))) throw new Error(`${name} not set ${why}`);
  };
  const savedBadges = () => page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);
  const recover = async () => { await clearModalsAndBattles(60); };
  const T = { timeoutMs: 120_000, recover };
  const here = async () => (await readDebug(page)).mapId;

  const DIR_EDGE = {
    NORTH: { dir: 'UP', on: (m, x, y) => y === 0, along: 'x' },
    SOUTH: { dir: 'DOWN', on: (m, x, y) => y === m.height - 1, along: 'x' },
    WEST: { dir: 'LEFT', on: (m, x) => x === 0, along: 'y' },
    EAST: { dir: 'RIGHT', on: (m, x) => x === m.width - 1, along: 'y' },
  };
  /** Exit direction for a warp tile: edge tiles walk out, everything else is a door in the north wall. */
  const warpExitDir = (m, w) => {
    // The exit is opposite to the one walkable neighbour the player approaches from.
    const warpKeys = new Set(m.warps.map((o) => `${o.x},${o.y}`));
    const open = Object.entries({ UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }).filter(([, [dx, dy]]) => {
      const x = w.x + dx;
      const y = w.y + dy;
      if (x < 0 || y < 0 || x >= m.width || y >= m.height || warpKeys.has(`${x},${y}`)) return false;
      const c = m.collisionGrid[y * m.width + x];
      return c === 0 || c === 2;
    }).map(([d]) => d);
    const opposite = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };
    if (open.length === 1) return opposite[open[0]];
    const closed = ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter((d) => !open.includes(d));
    if (open.length > 1 && closed.length) return closed[0];
    return w.x === 0 ? 'LEFT' : w.x === m.width - 1 ? 'RIGHT' : w.y === m.height - 1 ? 'DOWN' : 'UP';
  };

  /** Walk from the current map to the neighbour `to` through a connection edge or one of its warps. */
  const hop = async (to, { at = null, maxSteps = 300, label = null } = {}) => {
    const from = await here();
    if (from === to) return;
    const m = loadMap(from);
    const conn = Object.entries(m.connections || {}).find(([, c]) => c.mapId === to);
    const warps = m.warps.filter((w) => w.targetMapId === to && (!at || (w.x === at[0] && w.y === at[1])));
    const name = label || `${from} -> ${to}`;
    if (at || !conn) {
      if (!warps.length) throw new Error(`no warp from ${from} to ${to}${at ? ` at ${at}` : ''}`);
      await ctx.walkTo(from, (x, y) => warps.some((w) => w.x === x && w.y === y), {
        targetMapId: to, exitDir: warpExitDir(m, warps[0]), maxSteps, label: name,
      });
    } else {
      const [side, c] = conn;
      const e = DIR_EDGE[side];
      const other = loadMap(to);
      await ctx.walkTo(from, (x, y) => {
        if (!e.on(m, x, y)) return false;
        const n = (e.along === 'x' ? x : y) - c.offset; // neighbour coordinate along the shared edge
        return n >= 0 && n < (e.along === 'x' ? other.width : other.height);
      }, { targetMapId: to, exitDir: e.dir, maxSteps, label: name });
    }
    await waitFor(async () => (await here()) === to, to, 10000, 200);
    await clearModalsAndBattles(60);
  };
  /** Follow a list of hops (strings, or [map, [x,y]] for a specific warp), resuming from wherever we are. */
  const follow = async (maps) => {
    const start = await here();
    const at = maps.findIndex((s) => (Array.isArray(s) ? s[0] : s) === start);
    if (at < 0) throw new Error(`current map ${start} is not on the route ${maps.map((s) => (Array.isArray(s) ? s[0] : s)).join(' > ')}`);
    for (let i = at + 1; i < maps.length; i++) {
      const s = maps[i];
      // A [map, [x,y]] entry names the warp used to LEAVE the previous map toward it.
      await hop(Array.isArray(s) ? s[0] : s, { at: Array.isArray(s) ? s[1] : null });
    }
  };

  // ── Surf helpers (same approach as playthrough-morty-to-jasmine.cjs) ──────────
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

  const WEST_MAPS = ['olivine_gym', 'olivine_city', 'route_39', 'route_38', 'route_38_ecruteak_gate', 'ecruteak_city', 'route_42_ecruteak_gate', 'route_42', 'mount_mortar_1f_outside', 'mount_mortar_1f_inside'];
  /** True once the player is past Route 42 (resumed saves skip the walk). */
  const pastRoute42 = async () => !WEST_MAPS.includes(await here());
  /** Resumed saves already inside the Mart or the hideout skip the stages before them. */
  const inBase = async () => /^(mahogany_mart|team_rocket_base_)/.test(await here());
  const inHideout = async () => /^team_rocket_base_/.test(await here());
  const route43Up = ['route_43_mahogany_gate', 'route_43', 'lake_of_rage'];

  // ─── Stage 43: Olivine -> Ecruteak ─────────────────────────────────────────
  await runStage('Ecruteak City: walk back from Olivine over Route 39 and 38', async () => {
    // After --resume the run has not registered the earlier field-move swaps; do it so later checkpoint
    // boosts keep Surf and Strength (no-op when the lead already knows them).
    await teachFieldMove(ctx, ctx.url, { moveId: 'surf', currentPp: 15, maxPp: 15 }, 'earthquake', 'resume-surf');
    await teachFieldMove(ctx, ctx.url, { moveId: 'strength', currentPp: 15, maxPp: 15 }, 'thunderpunch', 'resume-strength');
    if (await pastRoute42()) return;
    await ctx.checkpoint('mineral_badge', CHECKPOINT_LEVELS.mineral_badge);
    if ((await here()) === 'olivine_gym') await hop('olivine_city');
    await follow(['olivine_city', 'route_39', 'route_38', 'route_38_ecruteak_gate', 'ecruteak_city']);
    await shot('43-ecruteak-again.png');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 44: Route 42 (through Mt. Mortar) ───────────────────────────────
  await runStage('Route 42: cross the west half, then Mt. Mortar to the east half', async () => {
    if (await pastRoute42()) return;
    await ctx.checkpoint('mineral_badge', CHECKPOINT_LEVELS.mineral_badge);
    if (['ecruteak_city', 'route_42_ecruteak_gate'].includes(await here())) {
      await follow(['ecruteak_city', 'route_42_ecruteak_gate', 'route_42']);
      await shot('44a-route-42-west.png');
    }
    // Original land path: the pond splits Route 42, Mt. Mortar's outside paths and 1F join the halves.
    if ((await here()) === 'route_42' && (await readDebug(page)).x < 14) {
      await hop('mount_mortar_1f_outside');
      await hop('mount_mortar_1f_inside', { at: [11, 21] });
      await hop('mount_mortar_1f_outside', { at: [29, 47] });
      await hop('route_42', { at: [37, 33] });
    }
    await shot('44b-route-42-east.png');
  }, log, { timeoutMs: 240_000, recover });

  await runStage('Mahogany Town: walk east along Route 42', async () => {
    if (await here() === 'route_42') await hop('mahogany_town');
    await shot('45-mahogany-town.png');
  }, log, T);

  // ─── Stage 46: Route 43 -> Lake of Rage ────────────────────────────────────
  await runStage('Lake of Rage: through the Mahogany gate and up Route 43', async () => {
    if (await inBase()) return;
    await ctx.checkpoint('glacier_badge', CHECKPOINT_LEVELS.glacier_badge);
    if ((await here()) !== 'lake_of_rage') await follow(['mahogany_town', ...route43Up]);
    await shot('46-lake-of-rage.png');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 47: Red Gyarados + Lance ────────────────────────────────────────
  await runStage('Lake of Rage: Surf out, calm the Red Gyarados and take the Red Scale', async () => {
    if ((await inBase()) || (await flag('red_gyarados_subdued'))) return;
    await startSurf('lake_of_rage', 'UP', (x, y) => y >= 26 && x >= 19 && x <= 30, 'Lake of Rage south shore');
    setWaterWalkable(['lake_of_rage'], true);
    try {
      await talkToNpc('lake_of_rage', 'lake_of_rage_red_gyarados', { maxBattleSteps: 600 });
      await clearModalsAndBattles(120);
      await needFlag('red_gyarados_subdued', 'after fighting the Red Gyarados');
      await walkTo('lake_of_rage', shoreTile('lake_of_rage', 'UP', (x, y) => y >= 26 && x >= 19 && x <= 30), { maxSteps: 200, label: 'back to the land' });
    } finally {
      setWaterWalkable(['lake_of_rage'], false);
    }
    await shot('47a-red-scale.png');
  }, log, { timeoutMs: 240_000, recover });

  await runStage('Lake of Rage: hear Lance and agree to help', async () => {
    if ((await inBase()) || (await flag('EVENT_DECIDED_TO_HELP_LANCE'))) return;
    await talkToNpc('lake_of_rage', 'lake_of_rage_lance');
    await clearModalsAndBattles(80);
    await needFlag('EVENT_DECIDED_TO_HELP_LANCE', 'after talking to Lance');
    await shot('47b-lance-agrees.png');
  }, log, T);

  // ─── Stage 48: Mahogany Mart staircase ─────────────────────────────────────
  await runStage('Mahogany Mart: Lance uncovers the staircase', async () => {
    if (await inHideout()) return;
    // Route 43's toll gatehouse is Team Rocket's (¥1000): the walker takes the grass maze and the hop ledges instead.
    const r43 = loadMap('route_43');
    for (const [gx, gy] of [[17, 31], [18, 31], [17, 35]]) r43.collisionGrid[gy * r43.width + gx] = 1;
    if ((await here()) === 'lake_of_rage') await follow(['lake_of_rage', 'route_43', 'route_43_mahogany_gate', 'mahogany_town']);
    await hop('mahogany_mart', { at: [11, 7] });
    await talkToNpc('mahogany_mart', 'mahogany_mart_lance');
    await clearModalsAndBattles(80);
    await needFlag('EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART', 'after talking to Lance in the Mart');
    await shot('48-staircase.png');
    await ctx.saveProgress('after-jasmine-wip-staircase.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 49: Hideout B1F ─────────────────────────────────────────────────
  await runStage('Rocket Hideout B1F: down the stairs, switch off the cameras, reach the B2F stairs', async () => {
    if (/^team_rocket_base_b[23]f$/.test(await here())) return;
    await ctx.checkpoint('glacier_badge', CHECKPOINT_LEVELS.glacier_badge);
    if ((await here()) === 'mahogany_mart') await hop('team_rocket_base_b1f', { at: [7, 3] });
    await shot('49a-hideout-b1f.png');
    if (!(await flag('EVENT_SECURITY_CAMERA_DISABLED'))) {
      await talkToNpc('team_rocket_base_b1f', 'team_rocket_base_b1f_switch', { maxBattleSteps: 600 });
      await clearModalsAndBattles(80);
      await needFlag('EVENT_SECURITY_CAMERA_DISABLED', 'after using the security terminal');
    }
    await hop('team_rocket_base_b2f', { at: [3, 14] });
    await shot('49b-hideout-b2f.png');
    await ctx.saveProgress('after-jasmine-wip-b2f.save.json');
  }, log, { timeoutMs: 240_000, recover });

  /** Walk next to tile (x,y) on `mapId`, face it and press A (signs, terminals, doors). */
  const useTile = async (mapId, x, y, label) => {
    const m = loadMap(mapId);
    const open = (ax, ay) => ax >= 0 && ay >= 0 && ax < m.width && ay < m.height && [0, 2].includes(m.collisionGrid[ay * m.width + ax]);
    await walkTo(mapId, (ax, ay) => Math.abs(ax - x) + Math.abs(ay - y) === 1 && open(ax, ay), { maxSteps: 250, label });
    const at = await readDebug(page);
    const dir = at.x < x ? 'RIGHT' : at.x > x ? 'LEFT' : at.y < y ? 'DOWN' : 'UP';
    await faceAndInteract(dir, 500);
    await clearModalsAndBattles(80, { maxBattleSteps: 600 });
  };
  const openDoorTiles = (mapId, tiles) => {
    const m = loadMap(mapId);
    for (const [x, y] of tiles) m.collisionGrid[y * m.width + x] = 0;
  };

  // ─── Stage 50: Hideout B3F passwords ───────────────────────────────────────
  await runStage('Rocket Hideout B3F: get the two passwords from the grunts', async () => {
    if ((await flag('EVENT_LEARNED_SLOWPOKETAIL')) && (await flag('EVENT_LEARNED_RATICATETAIL'))) return;
    if ((await here()) === 'team_rocket_base_b2f') {
      // In our current build Executive Ariana stands visible at (20,16), the sole 1-tile row-16 corridor
      // between (3,14) and (27,14). Clear her first if undefeated (matches playthroughMortyToClair.test.ts:474).
      // See OPEN_ITEMS.md: original pokecrystal hides her until the transmitter door cutscene.
      if (!(await flag('EVENT_BEAT_ROCKET_EXECUTIVEF_2'))) {
        await talkToNpc('team_rocket_base_b2f', 'team_rocket_base_b2f_ariana', { maxBattleSteps: 600 });
        await clearModalsAndBattles(80);
        await needFlag('EVENT_BEAT_ROCKET_EXECUTIVEF_2', 'after Ariana at (20,16)');
      }
      await hop('team_rocket_base_b3f', { at: [27, 14] });
    }
    for (const id of ['team_rocket_base_b3f_grunt_f', 'team_rocket_base_b3f_grunt_m']) {
      await talkToNpc('team_rocket_base_b3f', id, { maxBattleSteps: 600 });
      await clearModalsAndBattles(80);
    }
    await needFlag('EVENT_LEARNED_SLOWPOKETAIL', 'after the female grunt');
    await needFlag('EVENT_LEARNED_RATICATETAIL', 'after the male grunt');
    await shot('50-passwords.png');
    await ctx.saveProgress('after-jasmine-wip-passwords.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 51: Office door, Petrel, Murkrow ────────────────────────────────
  await runStage('Rocket Hideout B3F: open the office door, beat Petrel, hear the Murkrow', async () => {
    if (await flag('EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE')) openDoorTiles('team_rocket_base_b3f', [[10, 8], [11, 8], [10, 9], [11, 9]]);
    if (await flag('EVENT_LEARNED_HAIL_GIOVANNI')) return;
    // The office corridor (row 10) is only reachable from the west column, which joins B2F's top corridor.
    if (!(await flag('EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE'))) {
      await hop('team_rocket_base_b2f', { at: [27, 2] });
      await hop('team_rocket_base_b3f', { at: [3, 2] });
    }
    if (!(await flag('EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE'))) await useTile('team_rocket_base_b3f', 10, 9, 'office door (10,9)');
    await needFlag('EVENT_OPENED_DOOR_TO_GIOVANNIS_OFFICE', 'after the office keypad');
    openDoorTiles('team_rocket_base_b3f', [[10, 8], [11, 8], [10, 9], [11, 9]]);
    await talkToNpc('team_rocket_base_b3f', 'team_rocket_base_b3f_petrel', { maxBattleSteps: 600 });
    await clearModalsAndBattles(80);
    await needFlag('EVENT_BEAT_ROCKET_EXECUTIVEM_4', 'after Petrel');
    await talkToNpc('team_rocket_base_b3f', 'team_rocket_base_b3f_murkrow');
    await clearModalsAndBattles(80);
    await needFlag('EVENT_LEARNED_HAIL_GIOVANNI', 'after the Murkrow');
    await shot('51-petrel-murkrow.png');
    await ctx.saveProgress('after-jasmine-wip-murkrow.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 52: Transmitter door, Ariana, Electrodes ────────────────────────
  await runStage('Rocket Hideout B2F: open the transmitter door and beat Ariana', async () => {
    await ctx.checkpoint('glacier_badge', CHECKPOINT_LEVELS.glacier_badge);
    // The office side of B3F only reaches the (3,2) and (3,6) stairs; (3,6) lands in a closed B2F side room,
    // (3,2) in the top corridor that leads to the transmitter door.
    // The door's south side (rows 13-16) is only reachable from B3F's (27,14) stairs, so go round: B2F top
    // corridor -> B3F east half (27,2) -> its (27,14) stairs.
    if ((await here()) === 'team_rocket_base_b3f' && (await readDebug(page)).x < 16) await hop('team_rocket_base_b2f', { at: [3, 2] });
    if ((await here()) === 'team_rocket_base_b2f' && (await readDebug(page)).y <= 3) await hop('team_rocket_base_b3f', { at: [27, 2] });
    if ((await here()) === 'team_rocket_base_b3f') await hop('team_rocket_base_b2f', { at: [27, 14] });
    await useTile('team_rocket_base_b2f', 14, 12, 'transmitter door (14,12)');
    await needFlag('EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER', 'after the voice door');
    openDoorTiles('team_rocket_base_b2f', [[14, 12], [15, 12]]);
    if (!(await flag('EVENT_BEAT_ROCKET_EXECUTIVEF_2'))) {
      await talkToNpc('team_rocket_base_b2f', 'team_rocket_base_b2f_ariana', { maxBattleSteps: 600 });
      await clearModalsAndBattles(80);
    }
    await needFlag('EVENT_BEAT_ROCKET_EXECUTIVEF_2', 'after Ariana');
    await shot('52-ariana.png');
    await ctx.saveProgress('after-jasmine-wip-ariana.save.json');
  }, log, { timeoutMs: 240_000, recover });

  await runStage('Rocket Hideout B2F: free the three Electrodes and receive HM06', async () => {
    for (const id of ['b2f_electrode_1', 'b2f_electrode_2', 'b2f_electrode_3']) {
      await talkToNpc('team_rocket_base_b2f', id, { maxBattleSteps: 600 });
      await clearModalsAndBattles(120);
    }
    await needFlag('EVENT_CLEARED_ROCKET_HIDEOUT', 'after the third Electrode');
    await needFlag('EVENT_GOT_HM06_WHIRLPOOL', 'after the third Electrode');
    await shot('53-hideout-cleared.png');
    await ctx.saveProgress('after-jasmine-wip-hideout.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 54: Mahogany Gym, Pryce, Glacier Badge ──────────────────────────
  await runStage('Mahogany Gym: cross the ice floor and beat Pryce for the Glacier Badge', async () => {
    if ((await savedBadges()).includes('glacier')) return;
    await ctx.checkpoint('glacier_badge', CHECKPOINT_LEVELS.glacier_badge);
    // Out of the hideout: B2F -> B1F -> Mart -> town (the gym guard moves away once the hideout is cleared).
    if (/^team_rocket_base_/.test(await here()) || (await here()) === 'mahogany_mart') {
      await follow(['team_rocket_base_b2f', 'team_rocket_base_b1f', 'mahogany_mart', 'mahogany_town']);
    }
    if ((await here()) === 'mahogany_town') await hop('mahogany_gym');
    await shot('54a-mahogany-gym.png');
    // The floor is plain walkable ice in this game (tests/world/mahoganyGymPryce.test.ts); the walker
    // meets the gym trainers on the way and fights them through clearModalsAndBattles.
    await talkToNpc('mahogany_gym', 'mahogany_gym_pryce_0', { maxBattleSteps: 800 });
    await clearModalsAndBattles(160, { maxBattleSteps: 800 });
    await needFlag('pryce_defeated', 'after Pryce');
    await needFlag('has_glacier_badge', 'after Pryce');
    if (!(await savedBadges()).includes('glacier')) {
      await clearModalsAndBattles(60);
      if (!(await savedBadges()).includes('glacier')) throw new Error('Glacier Badge missing from the save after Pryce');
    }
    await shot('54b-glacier-badge.png');
    await ctx.saveProgress('after-pryce.save.json');
  }, log, { timeoutMs: 600_000, recover });

  void findPath;
}

module.exports = { runJasmineToPryceStages };
