/**
 * Stages 55+ of the live browser playthrough: after Pryce's Glacier Badge, return from Mahogany
 * through Mt. Mortar/Route 42/Ecruteak/Route 37-35 to Goldenrod City, complete the Radio Tower
 * takeover (disguise, 1F guard, 2F Rival, 5F fake Director Petrel for Basement Key, Underground
 * Rival + switch room 3-2-1 + real Director for Card Key, 3F Card Key shutter, 4F Proton, 3F
 * Ariana & Archer for Clear Bell), return east over Route 42 and Route 44 into Ice Path (HM07
 * Waterfall, B1F Strength boulders, B2F/B3F floors), reach Blackthorn City, push the Blackthorn
 * Gym 2F boulders to bridge the lava, defeat Clair, Surf through Dragon's Den to the Dragon
 * Shrine Elder for the Rising Badge & TM24, and write `after-clair.save.json`.
 *
 * Original story order verified against scripts/pokecrystal_raw/:
 *   maps__RadioTower1F.asm..5F.asm, maps__GoldenrodUnderground.asm,
 *   maps__GoldenrodUndergroundSwitchRoomEntrances.asm, maps__GoldenrodUndergroundWarehouse.asm,
 *   maps__Route44.asm, maps__IcePath1F.asm..B3F.asm, maps__BlackthornCity.asm,
 *   maps__BlackthornGym1F.asm..2F.asm, maps__DragonsDen1F.asm..B1F.asm, maps__DragonShrine.asm.
 *
 * Loaded by scripts/browser-playthrough.cjs. Real key and click input only; the only workarounds
 * are the save-rewrite checkpoint boost used by every earlier stage, mirroring door/bridge state
 * changes in the walker's local collision copy after the game sets the corresponding flag, and
 * treating water as walkable in the walker's local copy while Surfing.
 */

const { CHECKPOINT_LEVELS, teachFieldMove } = require('./playthrough-workarounds.cjs');

/** Exact 11 shutter doors from maps__GoldenrodUndergroundSwitchRoomEntrances.asm. */
const UNDERGROUND_DOORS = {
  1: [16, 6], 2: [10, 6], 3: [2, 6], 4: [2, 10], 5: [10, 10], 6: [16, 10],
  7: [12, 8], 8: [6, 8], 9: [12, 12], 10: [6, 12], 11: [18, 12],
};

/** Exact 3 bridges from maps__BlackthornGym1F.asm (src/world/blackthornGymBridges.ts). */
const BLACKTHORN_BRIDGES = {
  1: [[9, 2], [8, 3], [9, 3]],
  2: [[3, 4], [2, 5]],
  3: [[9, 6], [8, 7], [9, 7]],
};

async function runPryceToClairStages(ctx) {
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
  const savedTms = () => page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').inventory?.tms || []);
  const recover = async () => { await clearModalsAndBattles(60); };
  const T = { timeoutMs: 120_000, recover };
  const here = async () => (await readDebug(page)).mapId;

  const DIR_EDGE = {
    NORTH: { dir: 'UP', on: (m, x, y) => y === 0, along: 'x' },
    SOUTH: { dir: 'DOWN', on: (m, x, y) => y === m.height - 1, along: 'x' },
    WEST: { dir: 'LEFT', on: (m, x) => x === 0, along: 'y' },
    EAST: { dir: 'RIGHT', on: (m, x) => x === m.width - 1, along: 'y' },
  };
  const DIR_VEC = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
  const OPP = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

  const warpExitDir = (m, w) => {
    const warpKeys = new Set(m.warps.map((o) => `${o.x},${o.y}`));
    const open = Object.entries(DIR_VEC).filter(([, [dx, dy]]) => {
      const x = w.x + dx;
      const y = w.y + dy;
      if (x < 0 || y < 0 || x >= m.width || y >= m.height || warpKeys.has(`${x},${y}`)) return false;
      const c = m.collisionGrid[y * m.width + x];
      return c === 0 || c === 2;
    }).map(([d]) => d);
    if (open.length === 1) return OPP[open[0]];
    const closed = ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter((d) => !open.includes(d));
    if (open.length > 1 && closed.length) return closed[0];
    return w.x === 0 ? 'LEFT' : w.x === m.width - 1 ? 'RIGHT' : w.y === m.height - 1 ? 'DOWN' : 'UP';
  };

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
        const n = (e.along === 'x' ? x : y) - c.offset;
        return n >= 0 && n < (e.along === 'x' ? other.width : other.height);
      }, { targetMapId: to, exitDir: e.dir, maxSteps, label: name });
    }
    await waitFor(async () => (await here()) === to, to, 10000, 200);
    await clearModalsAndBattles(60);
  };

  const follow = async (maps) => {
    const start = await here();
    const at = maps.findIndex((s) => (Array.isArray(s) ? s[0] : s) === start);
    if (at < 0) throw new Error(`current map ${start} is not on the route ${maps.map((s) => (Array.isArray(s) ? s[0] : s)).join(' > ')}`);
    for (let i = at + 1; i < maps.length; i++) {
      const s = maps[i];
      await hop(Array.isArray(s) ? s[0] : s, { at: Array.isArray(s) ? s[1] : null });
    }
  };

  /** Walk next to tile (x,y) on `mapId`, face it, press Enter, and answer YES if a choice box opens. */
  const useTile = async (mapId, x, y, label, { acceptChoice = false } = {}) => {
    const m = loadMap(mapId);
    const open = (ax, ay) => ax >= 0 && ay >= 0 && ax < m.width && ay < m.height && [0, 2].includes(m.collisionGrid[ay * m.width + ax]);
    await walkTo(mapId, (ax, ay) => Math.abs(ax - x) + Math.abs(ay - y) === 1 && open(ax, ay), { maxSteps: 250, label });
    const at = await readDebug(page);
    const dir = at.x < x ? 'RIGHT' : at.x > x ? 'LEFT' : at.y < y ? 'DOWN' : 'UP';
    await faceAndInteract(dir, 400);
    if (acceptChoice) {
      for (let i = 0; i < 20; i++) {
        const hasChoice = await page.evaluate(() => {
          const el = document.getElementById('dialogue-choice-box');
          return !!el && getComputedStyle(el).display !== 'none';
        });
        if (hasChoice) {
          await page.click('#dialogue-choice-yes');
          await page.waitForTimeout(400);
          break;
        }
        const dbg = await readDebug(page);
        if (dbg && dbg.gameState === 'OVERWORLD' && !dbg.isAnyModalOpen) break;
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
      }
    }
    await clearModalsAndBattles(80, { maxBattleSteps: 600 });
  };

  const setOpenDoorsInCopy = (mapId, openDoorIds) => {
    const m = loadMap(mapId);
    for (let id = 1; id <= 11; id++) {
      const [dx, dy] = UNDERGROUND_DOORS[id];
      const v = openDoorIds.includes(id) ? 0 : 1;
      for (let oy = 0; oy < 2; oy++) {
        for (let ox = 0; ox < 2; ox++) m.collisionGrid[(dy + oy) * m.width + dx + ox] = v;
      }
    }
  };

  const syncSwitchDoorsFromFlags = async () => {
    const flags = (await readDebug(page))?.storyFlags || [];
    const open = [];
    for (let id = 1; id <= 11; id++) if (flags.includes(`EVENT_DOOR_${id}_OPEN`)) open.push(id);
    setOpenDoorsInCopy('goldenrod_underground_switch_room_entrances', open);
    return open;
  };

  const openRadioShutterCopy = () => {
    const m = loadMap('radio_tower_3f');
    for (let y = 3; y <= 5; y++) m.collisionGrid[y * m.width + 15] = 0;
  };

  const syncBlackthornBridgesFromFlags = async () => {
    const flags = (await readDebug(page))?.storyFlags || [];
    const m = loadMap('blackthorn_gym_1f');
    for (const [b, cells] of Object.entries(BLACKTHORN_BRIDGES)) {
      if (flags.includes(`EVENT_BOULDER_IN_BLACKTHORN_GYM_${b}`)) {
        for (const [x, y] of cells) m.collisionGrid[y * m.width + x] = 0;
      }
    }
  };

  // ── Surf helpers (same approach as playthrough-jasmine-to-pryce.cjs) ──────────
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

  /** Activate Strength on the current map by talking to a boulder and confirming YES. */
  const activateStrength = async (mapId, boulderId) => {
    if (await flag('BIKEFLAGS_STRENGTH_ACTIVE')) return;
    const dbg = await readDebug(page);
    const b = dbg?.npcs?.find((n) => n.id === boulderId);
    if (!b) throw new Error(`boulder ${boulderId} not present on ${mapId}`);
    await useTile(mapId, b.x, b.y, `activate Strength on ${boulderId}`, { acceptChoice: true });
    await needFlag('BIKEFLAGS_STRENGTH_ACTIVE', `after activating Strength on ${boulderId}`);
  };

  /** Push a boulder step-by-step in the given directions by walking into it from behind. */
  const pushBoulder = async (mapId, boulderId, dirs) => {
    await activateStrength(mapId, boulderId);
    for (const dir of dirs) {
      const dbg = await readDebug(page);
      const b = dbg?.npcs?.find((n) => n.id === boulderId);
      if (!b) return; // Boulder already fell into its hole.
      const [dx, dy] = DIR_VEC[dir];
      const standX = b.x - dx;
      const standY = b.y - dy;
      await walkTo(mapId, (x, y) => x === standX && y === standY, {
        maxSteps: 120,
        label: `behind ${boulderId} (${standX},${standY}) to push ${dir}`,
      });
      await ctx.stepDir(dir, 1800);
      await clearModalsAndBattles(60);
    }
  };

  // ── Route helpers between Mahogany Town and Goldenrod City ──────────────────
  const mahoganyToGoldenrod = async () => {
    const start = await here();
    if (start === 'mahogany_gym') await hop('mahogany_town');
    if ((await here()) === 'mahogany_town') await hop('route_42');
    // East side of Route 42 -> Mt. Mortar 1F outside (37,33) -> inside (29,47) -> outside (11,21) -> west Route 42
    if ((await here()) === 'route_42' && (await readDebug(page)).x >= 35) {
      await hop('mount_mortar_1f_outside', { at: [46, 7] });
      await hop('mount_mortar_1f_inside', { at: [29, 21] });
      await hop('mount_mortar_1f_outside', { at: [11, 47] });
      await hop('route_42', { at: [3, 33] });
    }
    if (['route_42', 'route_42_ecruteak_gate', 'ecruteak_city', 'route_37', 'route_36', 'route_36_national_park_gate', 'national_park', 'route_35_national_park_gate', 'route_35', 'route_35_goldenrod_gate'].includes(await here())) {
      await follow([
        'route_42', 'route_42_ecruteak_gate', 'ecruteak_city',
        'route_37', 'route_36', 'route_36_national_park_gate', 'national_park',
        'route_35_national_park_gate', 'route_35', 'route_35_goldenrod_gate', 'goldenrod_city',
      ]);
    }
  };

  const goldenrodToMahogany = async () => {
    if ((await here()) === 'radio_tower_5f') await hop('radio_tower_4f', { at: [12, 0] });
    if ((await here()) === 'radio_tower_4f') await hop('radio_tower_3f', { at: [17, 0] });
    if ((await here()) === 'radio_tower_3f') await hop('radio_tower_2f', { at: [0, 0] });
    if ((await here()) === 'radio_tower_2f') await hop('radio_tower_1f', { at: [15, 0] });
    if ((await here()) === 'radio_tower_1f') await hop('goldenrod_city');
    if (['goldenrod_city', 'route_35_goldenrod_gate', 'route_35', 'route_35_national_park_gate', 'national_park', 'route_36_national_park_gate', 'route_36', 'route_37', 'ecruteak_city', 'route_42_ecruteak_gate', 'route_42'].includes(await here())) {
      await follow([
        'goldenrod_city', 'route_35_goldenrod_gate', 'route_35',
        'route_35_national_park_gate', 'national_park', 'route_36_national_park_gate', 'route_36',
        'route_37', 'ecruteak_city', 'route_42_ecruteak_gate', 'route_42',
      ]);
    }
    if ((await here()) === 'route_42' && (await readDebug(page)).x < 14) {
      await hop('mount_mortar_1f_outside', { at: [10, 5] });
      await hop('mount_mortar_1f_inside', { at: [11, 21] });
      await hop('mount_mortar_1f_outside', { at: [29, 47] });
      await hop('route_42', { at: [37, 33] });
    }
    if ((await here()) === 'route_42') await hop('mahogany_town');
  };

  const radioCleared = () => flag('radio_tower_liberated');

  // ─── Stage 55: Return to Goldenrod City ─────────────────────────────────────
  await runStage('Goldenrod City: return from Mahogany via Mt. Mortar and Ecruteak', async () => {
    await teachFieldMove(ctx, ctx.url, { moveId: 'surf', currentPp: 15, maxPp: 15 }, 'earthquake', 'resume-surf');
    await teachFieldMove(ctx, ctx.url, { moveId: 'strength', currentPp: 15, maxPp: 15 }, 'thunderpunch', 'resume-strength');
    if (await radioCleared()) return;
    if (/^(radio_tower_|goldenrod_underground|goldenrod_city)/.test(await here())) return;
    await ctx.checkpoint('glacier_badge', CHECKPOINT_LEVELS.glacier_badge);
    await mahoganyToGoldenrod();
    await shot('55-goldenrod-takeover.png');
  }, log, { timeoutMs: 360_000, recover });

  // ─── Stage 56: Disguise + Radio Tower 1F guard + 2F Rival + 5F Petrel ───────
  await runStage('Radio Tower infiltration: disguise, bluff 1F guard, beat Rival on 2F and Petrel on 5F', async () => {
    if ((await radioCleared()) || (await flag('fake_director_defeated'))) return;
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    if (!(await flag('rocket_disguise_worn')) && !(await flag('rocket_guard_bluffed'))) {
      if ((await here()) === 'goldenrod_city') await hop('goldenrod_underground', { at: [9, 5] });
      await talkToNpc('goldenrod_underground', 'rocket_disguise_operative');
      await needFlag('rocket_disguise_worn', 'after getting the Rocket disguise');
      await hop('goldenrod_city', { at: [3, 2] });
    }
    if ((await here()) === 'goldenrod_city') await hop('radio_tower_1f', { at: [5, 15] });
    if (!(await flag('rocket_guard_bluffed'))) {
      await talkToNpc('radio_tower_1f', 'radio_tower_1f_guard');
      await needFlag('rocket_guard_bluffed', 'after bluffing the 1F guard');
    }
    await hop('radio_tower_2f', { at: [15, 0] });
    // Note: rival_radio_2f was removed per original maps__RadioTower2F.asm;
    // the Goldenrod Rival battle is in goldenrod_underground_switch_room_entrances.
    await hop('radio_tower_3f', { at: [0, 0] });
    await hop('radio_tower_4f', { at: [7, 0] });
    await hop('radio_tower_5f', { at: [0, 0] });
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    await talkToNpc('radio_tower_5f', 'petrel_radio_5f', { maxBattleSteps: 600 });
    await needFlag('fake_director_defeated', 'after defeating Fake Director Petrel');
    await needFlag('has_basement_key', 'after defeating Fake Director Petrel');
    await shot('56b-petrel-basement-key.png');
    await ctx.saveProgress('after-pryce-wip-petrel.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 57: Underground switch room + Warehouse (Card Key) ──────────────
  await runStage('Goldenrod Underground: defeat Rival, flip switches 3-2-1, rescue real Director for Card Key', async () => {
    if ((await radioCleared()) || (await flag('card_key_obtained'))) return;
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    if ((await here()) === 'radio_tower_5f') await hop('radio_tower_4f', { at: [0, 0] });
    if ((await here()) === 'radio_tower_4f') await hop('radio_tower_3f', { at: [9, 0] });
    if ((await here()) === 'radio_tower_3f') await hop('radio_tower_2f', { at: [0, 0] });
    if ((await here()) === 'radio_tower_2f') await hop('radio_tower_1f', { at: [15, 0] });
    if ((await here()) === 'radio_tower_1f') await hop('goldenrod_city');
    if ((await here()) === 'goldenrod_city') await hop('goldenrod_underground', { at: [9, 5] });
    if ((await here()) === 'goldenrod_underground') await hop('goldenrod_underground_switch_room_entrances', { at: [18, 6] });

    if ((await here()) === 'goldenrod_underground_switch_room_entrances') {
      await syncSwitchDoorsFromFlags();
      // Classic Crystal solution: press SWITCH 3 -> SWITCH 2 -> SWITCH 1 (opens doors 3, 5, 6, 8, 9, 11).
      if (!(await flag('SWITCH_3_ON'))) {
        await useTile('goldenrod_underground_switch_room_entrances', 2, 1, 'SWITCH 3', { acceptChoice: true });
        await syncSwitchDoorsFromFlags();
      }
      if (!(await flag('SWITCH_2_ON'))) {
        await useTile('goldenrod_underground_switch_room_entrances', 10, 1, 'SWITCH 2', { acceptChoice: true });
        await syncSwitchDoorsFromFlags();
      }
      if (!(await flag('SWITCH_1_ON'))) {
        await useTile('goldenrod_underground_switch_room_entrances', 16, 1, 'SWITCH 1', { acceptChoice: true });
        await syncSwitchDoorsFromFlags();
      }
      await shot('57a-underground-switches.png');
      await hop('goldenrod_underground_warehouse', { at: [22, 10] });
    }
    await talkToNpc('goldenrod_underground_warehouse', 'real_director_warehouse');
    await needFlag('card_key_obtained', 'after rescuing the real Director');
    await needFlag('has_card_key', 'after rescuing the real Director');
    await shot('57b-card-key.png');
    await ctx.saveProgress('after-pryce-wip-cardkey.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 58: Radio Tower 3F shutter, Proton, Ariana, Archer -> Clear Bell ─
  await runStage('Radio Tower liberation: open 3F shutter, beat Proton/Ariana/Archer and receive Clear Bell', async () => {
    if (await radioCleared()) return;
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    if ((await here()) === 'goldenrod_underground_warehouse') {
      await hop('goldenrod_underground_switch_room_entrances', { at: [2, 12] });
      await syncSwitchDoorsFromFlags();
    }
    if ((await here()) === 'goldenrod_underground_switch_room_entrances') {
      await hop('goldenrod_underground', { at: [23, 3] });
    }
    if ((await here()) === 'goldenrod_underground') await hop('goldenrod_city', { at: [3, 2] });
    if ((await here()) === 'goldenrod_city') await hop('radio_tower_1f', { at: [5, 15] });
    if ((await here()) === 'radio_tower_1f') await hop('radio_tower_2f', { at: [15, 0] });
    if ((await here()) === 'radio_tower_2f') await hop('radio_tower_3f', { at: [0, 0] });

    if (!(await flag('EVENT_USED_CARD_KEY'))) {
      await useTile('radio_tower_3f', 14, 2, 'Radio Tower 3F Card Key slot (14,2)');
      await needFlag('EVENT_USED_CARD_KEY', 'after using the Card Key');
    }
    openRadioShutterCopy();
    // East wing path verified against maps__RadioTower3F..5F.asm:
    // 3F (17,0) -> 4F (17,1) [Proton at (14,1)] -> 4F (12,0) -> 5F (12,1) [Ariana at (17,2), Archer at (13,5)].
    await hop('radio_tower_4f', { at: [17, 0] });
    if (!(await flag('radio_tower_proton_defeated'))) {
      const proton = (await readDebug(page))?.npcs?.find((n) => n.id === 'executive_proton_radio_4f');
      if (proton) {
        await talkToNpc('radio_tower_4f', 'executive_proton_radio_4f', { maxBattleSteps: 600 });
        await needFlag('radio_tower_proton_defeated', 'after defeating Executive Proton on 4F');
      }
    }
    await hop('radio_tower_5f', { at: [12, 0] });
    if (!(await flag('ariana_defeated'))) {
      await talkToNpc('radio_tower_5f', 'executive_ariana_radio_3f', { maxBattleSteps: 600 });
      await needFlag('ariana_defeated', 'after defeating Executive Ariana');
      await shot('58a-ariana-radio.png');
    }
    await talkToNpc('radio_tower_5f', 'archer_radio_3f', { maxBattleSteps: 600 });
    await needFlag('radio_tower_liberated', 'after defeating Executive Archer');
    await needFlag('has_clear_bell', 'after liberating the Radio Tower');
    await shot('58b-clear-bell.png');
    await ctx.saveProgress('after-pryce-wip-radio-tower.save.json');
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 59: Return east -> Route 44 -> Ice Path 1F (HM07 Waterfall) ─────
  await runStage('Route 44 and Ice Path 1F: return east, cross Route 44 and collect HM07 Waterfall', async () => {
    if (/^(ice_path_b|blackthorn_|dragons_den|dragon_shrine)/.test(await here())) return;
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    if (!/^(mahogany_town|route_44|ice_path_1f)/.test(await here())) {
      await goldenrodToMahogany();
    }
    if ((await here()) === 'mahogany_town') await hop('route_44');
    await shot('59a-route-44.png');
    if ((await here()) === 'route_44') await hop('ice_path_1f', { at: [56, 7] });
    if (!(await flag('EVENT_GOT_HM07_WATERFALL'))) {
      await useTile('ice_path_1f', 31, 7, 'HM07 Waterfall item ball (31,7)');
      await needFlag('EVENT_GOT_HM07_WATERFALL', 'after picking up HM07 Waterfall');
    }
    await shot('59b-ice-path-hm07.png');
  }, log, { timeoutMs: 360_000, recover });

  // ─── Stage 60: Ice Path B1F..B3F -> Blackthorn City ────────────────────────
  await runStage('Ice Path: descend all floors with boulders and exit to Blackthorn City', async () => {
    if (/^(blackthorn_|dragons_den|dragon_shrine)/.test(await here())) return;
    if ((await here()) === 'ice_path_1f' && (await readDebug(page)).y < 18) await hop('ice_path_b1f', { at: [37, 5] });
    if ((await here()) === 'ice_path_b1f' && (await readDebug(page)).y < 17) {
      await shot('60a-ice-path-b1f.png');
      await hop('ice_path_b2f_mahogany_side', { at: [17, 3] });
    }
    if ((await here()) === 'ice_path_b2f_mahogany_side') await hop('ice_path_b3f', { at: [9, 11] });
    if ((await here()) === 'ice_path_b3f') await hop('ice_path_b2f_blackthorn_side', { at: [15, 5] });
    if ((await here()) === 'ice_path_b2f_blackthorn_side') await hop('ice_path_b1f', { at: [3, 15] });
    if ((await here()) === 'ice_path_b1f') await hop('ice_path_1f', { at: [5, 25] });
    await hop('blackthorn_city', { at: [36, 27] });
    await shot('60b-blackthorn-city.png');
    await ctx.saveProgress('after-pryce-wip-blackthorn.save.json');
  }, log, { timeoutMs: 300_000, recover });

  // ─── Stage 61: Blackthorn Gym 2F boulders + Clair battle ───────────────────
  await runStage('Blackthorn Gym: push 2F boulders to lay lava bridges and defeat Clair', async () => {
    if (await flag('clair_defeated')) return;
    await ctx.checkpoint('rising_badge', CHECKPOINT_LEVELS.rising_badge);
    if ((await here()) === 'blackthorn_city') await hop('blackthorn_gym_1f', { at: [18, 11] });
    await syncBlackthornBridgesFromFlags();
    if (!(await flag('EVENT_BOULDER_IN_BLACKTHORN_GYM_1')) || !(await flag('EVENT_BOULDER_IN_BLACKTHORN_GYM_3'))) {
      if ((await here()) === 'blackthorn_gym_1f') await hop('blackthorn_gym_2f', { at: [1, 7] });
      // Verified boulder order from maps__BlackthornGym2F.asm:
      // boulder_6 (8,14) clears behind boulder_3; boulder_3 fills hole (8,7);
      // boulder_5 (6,1) clears behind boulder_1; boulder_1 fills hole (8,3).
      if (!(await flag('EVENT_BOULDER_IN_BLACKTHORN_GYM_3'))) {
        await pushBoulder('blackthorn_gym_2f', 'blackthorn_gym_2f_boulder_6', ['DOWN', 'DOWN', 'DOWN']);
        await pushBoulder('blackthorn_gym_2f', 'blackthorn_gym_2f_boulder_3', ['UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'UP', 'RIGHT', 'RIGHT']);
        await needFlag('EVENT_BOULDER_IN_BLACKTHORN_GYM_3', 'after dropping boulder 3 into hole (8,7)');
      }
      if (!(await flag('EVENT_BOULDER_IN_BLACKTHORN_GYM_1'))) {
        await pushBoulder('blackthorn_gym_2f', 'blackthorn_gym_2f_boulder_5', ['RIGHT', 'RIGHT', 'RIGHT']);
        await pushBoulder('blackthorn_gym_2f', 'blackthorn_gym_2f_boulder_1', ['DOWN']);
        await needFlag('EVENT_BOULDER_IN_BLACKTHORN_GYM_1', 'after dropping boulder 1 into hole (8,3)');
      }
      await shot('61a-blackthorn-gym-2f.png');
      if ((await here()) === 'blackthorn_gym_2f') await hop('blackthorn_gym_1f', { at: [7, 9] });
    }
    await syncBlackthornBridgesFromFlags();
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    await talkToNpc('blackthorn_gym_1f', 'blackthorn_gym_1f_clair_0', { maxBattleSteps: 800 });
    await clearModalsAndBattles(160, { maxBattleSteps: 800 });
    await needFlag('clair_defeated', 'after battling Clair');
    await shot('61b-clair-defeated.png');
    await hop('blackthorn_gym_2f', { at: [7, 9] });
    await hop('blackthorn_gym_1f', { at: [1, 7] });
    await hop('blackthorn_city');
    await ctx.saveProgress('after-pryce-wip-clair.save.json');
  }, log, { timeoutMs: 360_000, recover });

  // ─── Stage 62: Dragon's Den + Dragon Shrine -> Rising Badge & TM24 ─────────
  await runStage("Dragon's Den and Shrine: Surf to the Elder, earn the Rising Badge and TM24", async () => {
    if ((await savedBadges()).includes('rising')) return;
    // Classic mode: a party Pokémon must know Whirlpool (HM06 is already in the bag via the Rocket Hideout).
    await teachFieldMove(ctx, ctx.url, { moveId: 'whirlpool', currentPp: 15, maxPp: 15 }, 'return', 'resume-whirlpool');
    await ctx.checkpoint('elite_four', CHECKPOINT_LEVELS.elite_four);
    if ((await here()) === 'blackthorn_gym_1f') {
      await syncBlackthornBridgesFromFlags();
      await hop('blackthorn_gym_2f', { at: [7, 9] });
      await hop('blackthorn_gym_1f', { at: [1, 7] });
      await hop('blackthorn_city');
    }
    if ((await here()) === 'blackthorn_city') {
      await startSurf('blackthorn_city', 'UP', (x, y) => y === 12 && x >= 22 && x <= 25, 'Blackthorn City gym moat shore');
      setWaterWalkable(['blackthorn_city'], true);
      try {
        await hop('dragons_den_1f', { at: [20, 1] });
      } finally {
        setWaterWalkable(['blackthorn_city'], false);
      }
    }
    if ((await here()) === 'dragons_den_1f') {
      if ((await readDebug(page)).y <= 6) {
        await walkTo('dragons_den_1f', (x, y) => (x === 3 && y === 3) || y > 6, { maxSteps: 60, label: 'dragons_den_1f ladder (3,3)' });
        if ((await readDebug(page))?.y <= 6) await ctx.stepDir('UP', 1200);
        await waitFor(async () => (await readDebug(page))?.y > 6, 'dragons_den_1f lower room', 10000, 200);
        await clearModalsAndBattles(40);
      }
      await hop('dragons_den_b1f', { at: [5, 15] });
    }
    if ((await here()) === 'dragons_den_b1f') {
      await shot('62a-dragons-den.png');
      await startSurf('dragons_den_b1f', 'DOWN', (x, y) => y === 5 && x >= 22 && x <= 29, "Dragon's Den north shore");
      setWaterWalkable(['dragons_den_b1f'], true);
      const den = loadMap('dragons_den_b1f');
      const wpIdx = 20 * den.width + 10;
      try {
        if (!(await flag('whirlpool_cleared_10_20'))) {
          await walkTo('dragons_den_b1f', (x, y) => x === 10 && y === 19, { maxSteps: 80, label: "Dragon's Den whirlpool (10,20)" });
          await faceAndInteract('DOWN', 600);
          await clearModalsAndBattles(20);
          await needFlag('whirlpool_cleared_10_20', "after calming the Dragon's Den whirlpool");
        }
        den.collisionGrid[wpIdx] = 0;
        await hop('dragon_shrine', { at: [19, 29] });
      } finally {
        setWaterWalkable(['dragons_den_b1f'], false);
      }
    }
    const elderNpc = (await readDebug(page))?.npcs?.find((n) => /elder/i.test(n.id));
    if (!elderNpc) throw new Error('Dragon Master Elder NPC not found on dragon_shrine');
    await talkToNpc('dragon_shrine', elderNpc.id);
    await clearModalsAndBattles(120);
    await needFlag('has_rising_badge', 'after the Dragon Elder trial');
    if (!(await savedBadges()).includes('rising')) throw new Error('Rising Badge missing from save');
    if (!(await savedTms()).includes('TM24')) throw new Error('TM24 DragonBreath missing from save');
    await shot('62b-rising-badge.png');
    await ctx.saveProgress('after-clair.save.json');
  }, log, { timeoutMs: 240_000, recover });

  void T;
}

module.exports = { runPryceToClairStages };
