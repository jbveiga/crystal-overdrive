import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';

const root = path.resolve(__dirname, '../..');
const VALID = new Set(['MORNING', 'DAY', 'NIGHT', 'ANY']);
/** Allowed departures from the original tables (none at present). */
const KNOWN_EXTRAS: Record<string, string[]> = {};

function canon(): Record<string, Record<string, Set<string>>> {
  const out: Record<string, Record<string, Set<string>>> = {};
  for (const f of ['data__wild__johto_grass.asm', 'data__wild__kanto_grass.asm']) {
    let cur = '', tod = '';
    for (const l of fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', f), 'utf8').split('\n')) {
      const m = l.match(/^\s*def_grass_wildmons (\w+)/);
      if (m) { cur = m[1].toLowerCase(); out[cur] = { morn: new Set(), day: new Set(), nite: new Set() }; continue; }
      const t = l.match(/^\s*; (morn|day|nite)\s*$/);
      if (t) { tod = t[1]; continue; }
      const s = l.match(/^\s*db (\d+), (\w+)\s*$/);
      if (s && cur && tod) out[cur][tod].add(s[2].toLowerCase().replace(/_/g, ''));
    }
  }
  return out;
}

describe('Wild encounter tables: time-of-day values and canonical species', () => {
  const dir = path.join(root, 'public/assets/data/maps');
  const maps = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

  it('every grass encounter uses a time-of-day value the engine understands (no silent "ALL")', () => {
    const bad: string[] = [];
    for (const m of maps) for (const e of m.grassEncounters ?? []) if (e.timeOfDay && !VALID.has(e.timeOfDay)) bad.push(`${m.id}:${e.timeOfDay}`);
    expect([...new Set(bad)]).toEqual([]);
  });

  it('per-time-of-day species match the original tables (except documented extras)', () => {
    const c = canon();
    const diffs: string[] = [];
    for (const m of maps) {
      const want = c[m.id];
      if (!want || !(m.grassEncounters ?? []).length) continue;
      for (const [t, k] of [['morn', 'MORNING'], ['day', 'DAY'], ['nite', 'NIGHT']] as const) {
        const got = new Set<string>(
          m.grassEncounters.filter((e: any) => [k, 'ANY', undefined].includes(e.timeOfDay)).map((e: any) => e.speciesId.replace(/[-_]/g, ''))
        );
        const extras = [...got].filter((s) => !want[t].has(s) && !(KNOWN_EXTRAS[m.id] ?? []).includes(s));
        const missing = [...want[t]].filter((s) => !got.has(s));
        if (extras.length || missing.length) diffs.push(`${m.id} ${t}: +${extras} -${missing}`);
      }
    }
    expect(diffs).toEqual([]);
  });
});

function canonWater(mapId: string): string[] {
  const src = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/data__wild__johto_water.asm'), 'utf8');
  const block = src.split(/def_water_wildmons /).find((b) => b.split(/\s/)[0] === mapId.toUpperCase());
  const body = block?.split('end_water_wildmons')[0] ?? '';
  return [...new Set([...body.matchAll(/db \d+, ([A-Z_]+)/g)].map((m) => m[1].toLowerCase()))].sort();
}

describe('Removed extra wild Pokémon: what a player can actually meet', () => {
  const ids = ['burned_tower_b1f', 'union_cave_b2f', 'route_40', 'route_41'];
  const times = [['morn', 'MORNING'], ['day', 'DAY'], ['nite', 'NIGHT']] as const;
  const cases = ids.flatMap((id) => times.map(([asm, engine]) => [id, asm, engine] as const));

  it.each(cases)('%s %s: stepping and surfing only yield the original species', (id, asm, engine) => {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps', `${id}.json`), 'utf8'));
    const mm = new MapManager();
    mm.registerMap(data);
    mm.setCurrentMap(id);
    for (const tile of [0, 2, 3]) {
      if (!data.collisionGrid.includes(tile)) continue;
      const met = new Set<string>();
      for (let i = 0; i < 200; i++) {
        // rolls in order: encounter chance, table slot, level
        const rolls = [0, i / 200, 0];
        const hit = mm.rollWildEncounter(tile, undefined, () => rolls.shift() ?? 0, engine);
        if (hit) met.add(hit.speciesId);
      }
      const want = tile === 3 ? canonWater(id) : [...(canon()[id]?.[asm] ?? [])].sort();
      if (tile !== 3 && id.startsWith('route_')) expect(want).toEqual([]);
      expect([...met].sort(), `tile ${tile}`).toEqual(want);
    }
    if (id.startsWith('route_')) expect(canonWater(id).length).toBeGreaterThan(0);
  });
});

describe('Removed extra wild Pokémon: walking and surfing on the real overworld ticker', () => {
  const places = [['route_40', 3], ['route_41', 3], ['burned_tower_b1f', 0], ['union_cave_b2f', 0]] as const;
  const cases = places.flatMap(([id, tile]) =>
    ([['morn', 'MORNING'], ['day', 'DAY'], ['nite', 'NIGHT']] as const).map(([asm, engine]) => [id, tile, asm, engine] as const));

  it.each(cases)('%s (tile %i) %s: pressing ArrowRight for one step starts an original wild battle', (id, tile, asm, engine) => {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps', `${id}.json`), 'utf8'));
    const mm = new MapManager();
    mm.registerMap(data);
    mm.setCurrentMap(id);
    if (tile === 3) mm.setSurfEnabled(true);
    // a pair of side-by-side tiles of the wanted type, away from any warp
    const at = data.collisionGrid.findIndex((t: number, i: number) =>
      t === tile && data.collisionGrid[i + 1] === tile && (i % data.width) < data.width - 1 &&
      !data.warps.some((w: any) => w.y === Math.floor(i / data.width) && Math.abs(w.x - (i % data.width)) < 3));
    const x = at % data.width, y = Math.floor(at / data.width);
    const player = {
      id: 'player', x, y, gridX: x, gridY: y, renderX: x, renderY: y, targetX: x, targetY: y,
      direction: 'RIGHT', isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
    };
    const met: string[] = [];
    const noop = () => {};
    // the game's real keyboard controller, fed real keydown events
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn) });
    const keys = new OverworldTouchAndKeyController({
      rootElement: { querySelector: () => null } as any, isDialogueOpen: () => false, isVisible: () => true,
    } as any);
    keys.initDOM();
    for (const fn of listeners.keydown) fn({ key: 'ArrowRight', code: 'ArrowRight', repeat: false, preventDefault: noop });
    const ctx = {
      getGameState: () => 'OVERWORLD', isCutsceneLocked: () => false, player, mapManager: mm,
      gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => engine },
      overworldRenderer: { updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop, updatePlayerSprite: noop, updateNpcSprites: noop },
      overworldHUD: { getHeldDirection: () => keys.getHeldDirection(), consumePendingTouchTurnDirection: () => keys.consumePendingTouchTurnDirection(), setPlayerDirection: noop, isDialogueOpen: () => false, showToast: noop },
      getActiveMapNpcs: () => [], populateWorldNpcs: noop, handleMapTransition: noop, addPlayTimeDelta: noop,
      overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
      storyFlags: new Set<string>(['beasts_awakened']), itemfinderHUD: { isActive: () => false },
      dayCareManager: { onStepTaken: () => 1 }, playerParty: [{ speciesId: 'cyndaquil' }],
      seenSpecies: new Set<string>(), defeatedTrainers: new Set<string>(),
      roamingManager: { getActiveRoamerOnRoute: () => undefined }, inventory: { balls: {}, items: {} },
      bugContestManager: { state: { isActive: false } },
      triggerWildEncounter: (mon: { speciesId: string }) => { met.push(mon.speciesId); },
    };
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      for (let i = 0; i < 40 && met.length === 0; i++) OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
    } finally {
      random.mockRestore();
      vi.unstubAllGlobals();
    }
    const want = tile === 3 ? canonWater(id) : [...(canon()[id]?.[asm] ?? [])];
    expect(met).toHaveLength(1);
    expect(want).toContain(met[0]);
  });
});
