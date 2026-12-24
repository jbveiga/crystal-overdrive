import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { getEncounterRateLabel } from '../../src/ui/start-menu/SettingsModalRenderer';

const root = path.resolve(__dirname, '../..');
const readJson = (p: string) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const TIMES = ['MORNING', 'DAY', 'NIGHT'] as const;
type Time = (typeof TIMES)[number];

/** The `db N percent` rates, read straight from the original tables. */
function originalRates(): Record<string, { grass?: Record<Time, number>; water?: number }> {
  const out: Record<string, { grass?: Record<Time, number>; water?: number }> = {};
  for (const kind of ['grass', 'water'] as const) {
    for (const region of ['johto', 'kanto']) {
      const src = fs.readFileSync(path.join(root, `scripts/pokecrystal_raw/data__wild__${region}_${kind}.asm`), 'utf8');
      for (const block of src.split(`def_${kind}_wildmons `).slice(1)) {
        const [name, rateLine] = block.split('\n').map((l) => l.trim());
        const p = [...rateLine.matchAll(/(\d+) percent/g)].map((m) => Number(m[1]));
        const entry = (out[name.toLowerCase()] ??= {});
        if (kind === 'water') entry.water = p[0];
        else entry.grass = { MORNING: p[0], DAY: p[1], NIGHT: p[2] };
      }
    }
  }
  return out;
}

const RATES = originalRates();
/** `percent` is `* $ff / 100`, and a battle starts when a random byte is below the result. */
const chance = (percent: number) => Math.floor((percent * 255) / 100) / 256;
const maps: any[] = fs
  .readdirSync(path.join(root, 'public/assets/data/maps'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => readJson(`public/assets/data/maps/${f}`));
const byId = new Map(maps.map((m) => [m.id, m]));

const STEPS = [['ArrowRight', 1, 0], ['ArrowLeft', -1, 0], ['ArrowDown', 0, 1], ['ArrowUp', 0, -1]] as const;

/**
 * One real key press and the real overworld ticker, with every random roll fixed to `roll`.
 * Returns the species of the battles started, or null when no tile pair of that type can be walked.
 */
function walkOneStep(
  mapId: string, tile: number, time: Time, roll: number,
  opts: { mode?: 'NORMAL' | 'RELAXED' | 'CLASSIC'; contest?: boolean } = {}
): string[] | null {
  const data = byId.get(mapId);
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < data.width && y < data.height ? data.collisionGrid[y * data.width + x] : -1;
  for (const [key, dx, dy] of STEPS) {
    for (let i = 0; i < data.collisionGrid.length; i++) {
      const x = i % data.width, y = Math.floor(i / data.width);
      if (at(x, y) !== tile || at(x + dx, y + dy) !== tile) continue;
      if (data.warps.some((w: any) => Math.abs(w.x - x) + Math.abs(w.y - y) < 3)) continue;
      const mm = new MapManager();
      mm.registerMap(data);
      mm.setCurrentMap(mapId);
      if (tile === 3) mm.setSurfEnabled(true);
      if (opts.mode) mm.setEncounterRateMode(opts.mode);
      const player = {
        id: 'player', x, y, gridX: x, gridY: y, renderX: x, renderY: y, targetX: x, targetY: y,
        direction: key.slice(5).toUpperCase(), isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
      };
      const met: string[] = [];
      const noop = () => {};
      const listeners: Record<string, ((e: unknown) => void)[]> = {};
      vi.stubGlobal('window', { addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] ??= []).push(fn) });
      const keys = new OverworldTouchAndKeyController({
        rootElement: { querySelector: () => null } as any, isDialogueOpen: () => false, isVisible: () => true,
      } as any);
      keys.initDOM();
      for (const fn of listeners.keydown) fn({ key, code: key, repeat: false, preventDefault: noop });
      const ctx = {
        getGameState: () => 'OVERWORLD', isCutsceneLocked: () => false, player, mapManager: mm,
        gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => time },
        overworldRenderer: { updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop, updatePlayerSprite: noop, updateNpcSprites: noop },
        overworldHUD: { getHeldDirection: () => keys.getHeldDirection(), consumePendingTouchTurnDirection: () => keys.consumePendingTouchTurnDirection(), setPlayerDirection: noop, isDialogueOpen: () => false, showToast: noop },
        getActiveMapNpcs: () => [], populateWorldNpcs: noop, handleMapTransition: noop, addPlayTimeDelta: noop,
        overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
        storyFlags: new Set<string>(['beasts_awakened', 'unown_awakened_kabuto']), itemfinderHUD: { isActive: () => false },
        dayCareManager: { onStepTaken: () => 1 }, playerParty: [{ speciesId: 'cyndaquil' }],
        seenSpecies: new Set<string>(), defeatedTrainers: new Set<string>(),
        roamingManager: { getActiveRoamerOnRoute: () => undefined }, inventory: { balls: {}, items: {} },
        bugContestManager: { state: { isActive: Boolean(opts.contest) } },
        triggerWildEncounter: (mon: { speciesId: string }) => { met.push(mon.speciesId); },
      };
      const random = vi.spyOn(Math, 'random').mockReturnValue(roll);
      const log = vi.spyOn(console, 'log').mockImplementation(noop);
      try {
        for (let n = 0; n < 8; n++) {
          OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
          if (n === 0) for (const fn of listeners.keyup ?? []) fn({ key, code: key, preventDefault: noop });
        }
      } finally {
        random.mockRestore();
        log.mockRestore();
        vi.unstubAllGlobals();
      }
      if (player.x === x && player.y === y) continue; // blocked by a one-sided wall
      return met;
    }
  }
  return null;
}

/** A roll just under `p` starts exactly one battle; a roll of `p` or just over starts none. */
function expectChance(mapId: string, tile: number, time: Time, p: number, opts = {}) {
  expect(walkOneStep(mapId, tile, time, p - 1e-6, opts)).toHaveLength(1);
  expect(walkOneStep(mapId, tile, time, p, opts)).toEqual([]);
}

describe('Original wild encounter rates: data', () => {
  it('every map with original rates carries exactly them, and every encounter table has a rate', () => {
    expect(Object.keys(RATES).filter((id) => !byId.has(id))).toEqual([]);
    for (const m of maps) {
      expect(m.encounterRates, m.id).toEqual(RATES[m.id]);
      if (m.grassEncounters?.length) expect(m.encounterRates?.grass, m.id).toBeDefined();
      if (m.waterEncounters?.length) expect(m.encounterRates?.water, m.id).toBeDefined();
    }
  });

  it('the bundle the game loads has the same rates as the map files', () => {
    const bundle: any[] = readJson('public/assets/data/world_maps.json');
    expect(bundle).toHaveLength(maps.length);
    for (const m of bundle) expect(m.encounterRates, m.id).toEqual(byId.get(m.id).encounterRates);
  });
});

describe('Original wild encounter rates: walking and surfing with real key presses', () => {
  const grass = Object.keys(RATES).filter((id) => RATES[id].grass);
  const water = Object.keys(RATES).filter((id) => RATES[id].water !== undefined);
  const landTile = (id: string) => (MapManager.canTriggerWildEncounter(id, 0) ? 0 : 2);

  it.each(grass)('grass / cave floor of %s uses its morning, day and night rate', (id) => {
    for (const time of TIMES) expectChance(id, landTile(id), time, chance(RATES[id].grass![time]));
  });

  it.each(water)('water of %s uses its single rate at every time of day', (id) => {
    for (const time of TIMES) expectChance(id, 3, time, chance(RATES[id].water!));
  });

  it('the Bug Contest uses its own 20 percent in National Park', () => {
    for (const time of TIMES) expectChance('national_park', 2, time, chance(20), { contest: true });
  });

  it.each([
    ['route_29', 2, 'RELAXED', 0.04 / 0.0625],
    ['route_29', 2, 'CLASSIC', 0.1 / 0.0625],
    ['dark_cave_violet_entrance', 0, 'RELAXED', 0.025 / 0.04],
    ['dark_cave_violet_entrance', 0, 'CLASSIC', 0.0625 / 0.04],
  ] as const)('%s in %s mode scales the original rate', (id, tile, mode, factor) => {
    expectChance(id, tile, 'DAY', chance(RATES[id].grass!.DAY) * factor, { mode });
  });

  it('the setting no longer promises a fixed percentage', () => {
    expect((['RELAXED', 'NORMAL', 'CLASSIC'] as const).map(getEncounterRateLabel).join(' ')).not.toContain('%');
  });
});
