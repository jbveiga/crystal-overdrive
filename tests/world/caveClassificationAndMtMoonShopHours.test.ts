import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  isCaveMap,
  isDuskBallCave,
  resolveWarpTransition,
} from '../../src/world/map/MapClassificationAndWarpRules';
import { isNpcActiveForStoryFlags, setNpcTimeOfDayProvider } from '../../src/world/npcs/npcStoryVisibility';
import { npcsByMap } from '../../src/world/npcData';
import { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import type { MapData, WarpEvent } from '../../src/types/game';
import type { TimeOfDay } from '../../src/core/GameClock';

const root = path.resolve(__dirname, '../..');
const toId = (name: string) =>
  name
    .replace(/([a-z])([A-Z0-9])/g, '$1_$2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();

// Original environment per map: data/maps/maps.asm `map Name, TILESET, ENVIRONMENT, ...`
const originalEnv = new Map<string, string>();
for (const line of fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/data__maps__maps.asm'), 'utf8').split('\n')) {
  const m = line.match(/^\s*map (\w+), \w+, (\w+),/);
  if (m) originalEnv.set(toId(m[1]), m[2]);
}
const ourMaps = fs
  .readdirSync(path.join(root, 'public/assets/data/maps'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace('.json', ''));

describe('cave classification follows the original CAVE environment', () => {
  const known = ourMaps.filter((id) => originalEnv.has(id));

  it('covers every map of ours that the original lists', () => {
    expect(known.length).toBeGreaterThan(300);
  });

  it.each(known)('%s', (id) => {
    const isCave = originalEnv.get(id) === 'CAVE';
    expect(isCaveMap(id)).toBe(isCave);
    expect(isDuskBallCave(id)).toBe(isCave);
  });

  it('the maps named in the task are not caves, and Mt. Mortar / Ilex Forest are', () => {
    for (const id of ['silver_cave_outside', 'silver_cave_poke_center', 'mount_moon_square', 'mount_moon_gift_shop', 'victory_road_gate']) {
      expect(isCaveMap(id), id).toBe(false);
    }
    for (const id of ['mount_mortar_1f_inside', 'mount_mortar_1f_outside', 'mount_mortar_2f_inside', 'mount_mortar_b1f', 'ilex_forest']) {
      expect(isCaveMap(id), id).toBe(true);
    }
  });

  it('warp sound: entering the Mt. Moon gift shop is a door, a cave map is a cave warp', () => {
    const map = (id: string): MapData => ({ id, width: 10, height: 10, warps: [] } as unknown as MapData);
    const warp = (target: string): WarpEvent => ({ x: 3, y: 5, targetMapId: target, targetX: 1, targetY: 1 } as WarpEvent);
    expect(resolveWarpTransition(warp('mount_moon_gift_shop'), map('mount_moon_square')).soundCue).not.toBe('CAVE_WARP');
    expect(resolveWarpTransition(warp('mount_moon'), map('route_3')).soundCue).toBe('CAVE_WARP');
    expect(resolveWarpTransition(warp('mount_mortar_1f_inside'), map('route_42')).soundCue).toBe('CAVE_WARP');
  });
});

describe('Mt. Moon gift shop people by time of day (MountMoonGiftShop.asm)', () => {
  afterAll(() => setNpcTimeOfDayProvider(null));
  // object_event time field: gramps1 / lass1 MORN, gramps2 / lass2 DAY
  const expected: Record<TimeOfDay, string[]> = {
    MORNING: ['mount_moon_gift_shop_gramps_0', 'mount_moon_gift_shop_lass_2'],
    DAY: ['mount_moon_gift_shop_gramps_1', 'mount_moon_gift_shop_lass_3'],
    NIGHT: [],
  };

  it.each(Object.keys(expected) as TimeOfDay[])('%s shows only the people for that period', (time) => {
    setNpcTimeOfDayProvider(() => time);
    const raw = npcsByMap['mount_moon_gift_shop'];
    expect(raw.length).toBe(4);
    const flags = new TrackedStoryFlagSet();
    const cache = new ActiveNpcCache();
    const active = cache.getActiveNpcs('mount_moon_gift_shop', raw, flags, isNpcActiveForStoryFlags);
    expect(active.map((n) => n.id).sort()).toEqual([...expected[time]].sort());
  });

  it('re-entering the map after the hour changes re-reads the time', () => {
    const flags = new TrackedStoryFlagSet();
    const cache = new ActiveNpcCache();
    const raw = npcsByMap['mount_moon_gift_shop'];
    setNpcTimeOfDayProvider(() => 'MORNING');
    expect(cache.getActiveNpcs('mount_moon_gift_shop', raw, flags, isNpcActiveForStoryFlags).length).toBe(2);
    setNpcTimeOfDayProvider(() => 'DAY');
    cache.invalidate('mount_moon_gift_shop'); // what resetMapNpcsToOrigin does on map entry
    const day = cache.getActiveNpcs('mount_moon_gift_shop', raw, flags, isNpcActiveForStoryFlags);
    expect(day.map((n) => n.id)).toContain('mount_moon_gift_shop_gramps_1');
    expect(day.map((n) => n.id)).not.toContain('mount_moon_gift_shop_gramps_0');
  });
});
