/**
 * The Mt. Moon rival battle (maps/MountMoon.asm) and the Monday-night Clefairy dance
 * (maps/MountMoonSquare.asm), driven by the real warp transition, real arrow keys through
 * the overworld tick, real dialogue clicks and the real map data.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, WarpEvent } from '../../src/types/game';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getRivalTeamSpecs, type PlayerStarter } from '../../src/battle/RivalTeams';
import { triggerMountMoonRival, handleClefairyDanceStep } from '../../src/world/MountMoonCutscenes';
import { OverworldWarpAndMapTransitionController as Warps } from '../../src/world/OverworldWarpAndMapTransitionController';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { MapManager } from '../../src/world/MapManager';
import { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { clearAllBrokenRocks, isRockBroken, markRockBroken } from '../../src/world/brokenRocks';
import { GameClock } from '../../src/core/GameClock';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(root, `public/assets/data/maps/${id}.json`), 'utf8'));

const MONDAY = new Date(2026, 11, 28, 20, 0, 0);
const STONE = 'EVENT_MOUNT_MOON_SQUARE_HIDDEN_MOON_STONE';
const DANCE_SPOT = { x: 7, y: 11 };

let doc: MockDocument;
let listeners: Record<string, Array<(e: unknown) => void>>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MONDAY);
  clearAllBrokenRocks();
  const env = installMockDomGlobals();
  doc = env.doc;
  resetDefaultContainers(doc);
});

afterEach(() => {
  clearAllBrokenRocks();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function world(mapId: string, x: number, y: number) {
  const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedToggle: () => {} });
  hud.setTextSpeed('INSTANT');

  listeners = {};
  const previousWindow = globalThis.window;
  globalThis.window = {
    addEventListener: (type: string, fn: (e: unknown) => void) => void (listeners[type] ??= []).push(fn),
    removeEventListener: () => {},
  } as unknown as typeof globalThis.window;
  const keys = new OverworldTouchAndKeyController({
    rootElement: { querySelector: () => null } as unknown as HTMLElement,
    isDialogueOpen: () => hud.isDialogueOpen(),
    isVisible: () => true,
  });
  keys.initDOM();
  globalThis.window = previousWindow;

  const mapManager = new MapManager();
  for (const id of ['route_3', 'route_4', 'mount_moon', 'mount_moon_square']) mapManager.registerMap(loadMap(id));
  mapManager.setCurrentMap(mapId);
  const npcsByMap = createNpcsByMap();
  const storyFlags = new TrackedStoryFlagSet();
  const cache = new ActiveNpcCache();
  const people = (id: string) => cache.getActiveNpcs(id, npcsByMap[id] ?? [], storyFlags, isNpcActiveForStoryFlags);
  const player = {
    id: 'player', x, y, gridX: x, gridY: y, renderX: x, renderY: y, targetX: x, targetY: y,
    direction: 'DOWN', isMoving: false, progress: 0, speed: 4, spriteType: 'gold', isPlayer: true,
  } as any;
  const gameClock = new GameClock(1);
  const items = new OverworldItemManager();
  const battle = vi.fn();
  const save = vi.fn();
  const lock = { on: false };
  const setCutsceneLocked = (v: boolean) => void (lock.on = v);
  const noop = () => {};
  const audioManager = { playMapBgm: noop, playBattleBgm: vi.fn() };
  const overworldRenderer = {
    showExclamationBubble: noop, updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop,
    updatePlayerSprite: noop, updateNpcSprites: noop, renderMap: noop,
    playDoorwayFade: async (cb: () => Promise<void>) => cb(), ensureMapTilesLoaded: async () => {},
    evictDistantTileTextures: noop, renderOverworldItems: noop,
  };
  const overworldHUD = {
    getHeldDirection: () => keys.getHeldDirection(), consumePendingTouchTurnDirection: () => null,
    setPlayerDirection: noop, isDialogueOpen: () => hud.isDialogueOpen(), showToast: noop,
    openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    updateRouteName: noop, showRoamerAlert: noop, hideRoamerAlert: noop,
  };
  const cutsceneCtx = () => ({
    player, storyFlags, defeatedTrainers: new Set<string>(), playerParty: party, rivalName: 'SILVER', playerName: 'GOLD',
    audioManager, overworldRenderer, overworldHUD, npcsByMap, gameClock, setCutsceneLocked,
    triggerBattle: battle, saveCurrentGame: save,
  }) as any;
  const party = [PokemonFactory.create('cyndaquil', 50, ['ember'])];
  const ctx = {
    getGameState: () => 'OVERWORLD', isCutsceneLocked: () => lock.on, setCutsceneLocked,
    player, mapManager, npcsByMap, storyFlags, saveCurrentGame: save, playerName: 'GOLD', playerParty: party, gameClock,
    overworldRenderer, overworldHUD, overworldItemManager: items,
    getActiveMapNpcs: people, populateWorldNpcs: noop, handleMapTransition: noop, addPlayTimeDelta: noop,
    itemfinderHUD: { isActive: () => false }, dayCareManager: { onStepTaken: () => 1 },
    seenSpecies: new Set<string>(), defeatedTrainers: new Set<string>(),
    roamingManager: { getActiveRoamerOnRoute: () => undefined }, bugContestManager: { state: { isActive: false } },
    missionManager: { registerMapEntry: noop }, activeNpcCache: cache, audioManager, visitedMaps: new Set<string>(),
    inventory: { badges: [], items: {}, keyItems: [] }, lookupMap: (id: string) => mapManager.getMap(id),
    executeWarpTransition: noop, setLastVisitedPokecenter: noop, detectChosenStarterSpecies: () => undefined,
    triggerAzaleaRivalAmbush: noop, triggerMountMoonRival: () => void triggerMountMoonRival(cutsceneCtx()),
  } as any;

  const key = (type: 'keydown' | 'keyup', code: string) =>
    listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: noop }));
  const step = (code: 'ArrowUp' | 'ArrowDown') => {
    // Already facing that way, so the press is a step and not a turn.
    player.direction = code === 'ArrowUp' ? 'UP' : 'DOWN';
    key('keydown', code);
    OverworldTickerCoordinator.updateOverworldTick(0.01, ctx);
    key('keyup', code);
    for (let i = 0; i < 20 && player.isMoving; i++) OverworldTickerCoordinator.updateOverworldTick(0.1, ctx);
  };
  const wait = () => vi.advanceTimersByTimeAsync(30_000);
  /** Clicks through the open dialogue, returning the pages shown. */
  const read = () => {
    const pages: string[] = [];
    for (let i = 0; i < 60 && hud.isDialogueOpen(); i++) {
      const text = (doc.getElementById('dialogue-text') as any).innerText as string;
      if (pages[pages.length - 1] !== text) pages.push(text);
      doc.getElementById('dialogue-box')!.click();
    }
    return pages;
  };
  const enter = async (warp: WarpEvent) => {
    player.x = warp.x;
    player.y = warp.y;
    await Warps.executeWarpTransition(ctx, warp);
    await wait();
  };
  const person = (map: string, id: string) => people(map).find((n) => n.id === id);
  return { ctx, hud, mapManager, player, storyFlags, party, items, battle, save, lock, gameClock, step, wait, read, enter, people, person };
}

/** The RIVAL2 parties of data/trainers/parties.asm, in trainer constant order. */
function rival2Parties() {
  const text = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/data__trainers__parties.asm'), 'utf8');
  return text.split('Rival2Group:')[1].split('; RIVAL2 (').slice(1, 4).map((block) =>
    block.split('db -1')[0].split('\n').flatMap((line) => {
      const m = line.match(/^\s*db (\d+), ([A-Z_0-9]+),\s*(.+)$/);
      if (!m) return [];
      const id = (s: string) => (s.trim() === 'PSYCHIC_M' ? 'psychic' : s.trim().replace(/_/g, '').toLowerCase());
      return [{ speciesId: id(m[2]), level: Number(m[1]), moves: m[3].split(',').map(id) }];
    }),
  );
}

const entrances = ['route_3', 'route_4'].flatMap((id) =>
  loadMap(id).warps.filter((w) => w.targetMapId === 'mount_moon').map((warp) => ({ from: id, warp })),
);
/** RIVAL2_1_CHIKORITA, _CYNDAQUIL, _TOTODILE, and the player's starter that loads each. */
const STARTERS: Array<{ player: PlayerStarter; party: number }> = [
  { player: 'totodile', party: 0 },
  { player: 'chikorita', party: 1 },
  { player: 'cyndaquil', party: 2 },
];

describe('Mt. Moon rival (maps/MountMoon.asm)', () => {
  it('has both outside entrances', () => {
    expect(entrances.map((e) => e.from)).toEqual(['route_3', 'route_4']);
  });

  it.each(STARTERS)('fields the original party against $player', ({ player, party }) => {
    expect(getRivalTeamSpecs('mt_moon', player)).toEqual(rival2Parties()[party]);
  });

  const variants = entrances.flatMap((e) => STARTERS.map((s) => ({ ...e, ...s })));

  it.each(variants)('from $from against $player: loses, meets him again, wins, never again', async ({ from, warp, player, party }) => {
    const w = world(from, warp.x, warp.y);
    w.storyFlags.add(`starter_${player}`);
    w.party.length = 0;
    const rivalHere = () => w.person('mount_moon', 'mount_moon_rival_cutscene');

    const meet = async () => {
      await w.enter(warp);
      expect(w.lock.on).toBe(true);
      expect(rivalHere()).toMatchObject({ x: 4, y: 3, spriteType: 'silver' });
      expect(w.player.direction).toBe('RIGHT');
      expect(w.read().join(' ')).toContain("GOLD, now we'll show you!");
      const [first, opts] = w.battle.mock.lastCall!;
      expect(opts.isTrainer).toBe(true);
      expect(opts.trainerTeam[0]).toBe(first);
      expect(opts.trainerTeam.map((p: any) => [p.speciesId, p.level])).toEqual(
        rival2Parties()[party].map((p) => [p.speciesId, p.level]),
      );
      return opts;
    };

    const lost = await meet();
    lost.onBattleEnd({ winner: 'ENEMY' });
    expect(w.lock.on).toBe(false);
    expect(rivalHere()).toBeUndefined();
    expect(w.storyFlags.has('EVENT_BEAT_RIVAL_IN_MT_MOON')).toBe(false);
    expect(w.hud.isDialogueOpen()).toBe(false);

    w.mapManager.setCurrentMap(from);
    const won = await meet();
    won.onBattleEnd({ winner: 'PLAYER' });
    won.onVictory();
    expect(w.read().join(' ')).toContain('You won, fair and square.');
    await w.wait();
    expect(rivalHere()).toBeUndefined();
    expect(w.lock.on).toBe(false);
    expect(w.storyFlags.has('EVENT_BEAT_RIVAL_IN_MT_MOON')).toBe(true);
    expect(w.save).toHaveBeenCalled();

    w.mapManager.setCurrentMap(from);
    await w.enter(warp);
    expect(w.lock.on).toBe(false);
    expect(w.hud.isDialogueOpen()).toBe(false);
    expect(w.battle).toHaveBeenCalledTimes(2);
  });

  it('is wired into the game transition context', () => {
    const main = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
    expect(main).toContain('triggerMountMoonRival: () => SC.triggerMountMoonRival(cc())');
  });
});

describe('Mt. Moon Square Clefairy dance (maps/MountMoonSquare.asm)', () => {
  const times = [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [2, 5, 12, 20].map((hour) => ({ day, hour })));

  it.each(times)('day $day at $hour:00: dances only on Monday nights', async ({ day, hour }) => {
    const w = world('mount_moon_square', 7, 12);
    w.gameClock.setSimulatedDayOfWeek(day);
    w.gameClock.setSimulatedHour(hour);
    w.step('ArrowUp');
    expect(w.lock.on).toBe(day === 1 && (hour === 2 || hour === 20));
    await w.wait();
    expect(w.lock.on).toBe(false);
  });

  it('plays the whole dance: two Clefairies, the player steps up, they flee, the Moon Stone can be found', async () => {
    const w = world('mount_moon_square', 7, 12);
    w.gameClock.setSimulatedDayOfWeek(1);
    w.gameClock.setSimulatedHour(20);
    // The stone was taken in an earlier week and the rock smashed earlier this visit.
    w.items.collectItem(STONE);
    w.storyFlags.add(STONE);
    markRockBroken('mount_moon_square_rock_1');
    const fairies = () => w.people('mount_moon_square').filter((n) => n.id.includes('_fairy_'));
    expect(fairies()).toHaveLength(0);

    w.step('ArrowUp');
    expect({ x: w.player.x, y: w.player.y }).toEqual(DANCE_SPOT);
    expect(fairies().map((f) => f.spriteType)).toEqual(['miltank', 'miltank']);
    const trail = new Set<string>();
    for (let i = 0; i < 600 && w.lock.on; i++) {
      await vi.advanceTimersByTimeAsync(20);
      const [first] = fairies();
      if (first) trail.add(`${first.x},${first.y}`);
    }
    // The corners of ClefairyDanceStep1-5, then the flight: its last tile (14,9) is left as it is reached.
    for (const corner of ['6,9', '8,9', '8,6', '6,6', '13,9']) expect(trail).toContain(corner);
    expect(w.lock.on).toBe(false);
    expect({ x: w.player.x, y: w.player.y }).toEqual({ x: 7, y: 10 });
    expect(fairies()).toHaveLength(0);
    expect(w.save).toHaveBeenCalled();
    expect(isRockBroken('mount_moon_square_rock_1')).toBe(false);
    expect(w.storyFlags.has(STONE)).toBe(false);

    // The A press on the stone's tile (7,7).
    const given: string[] = [];
    const press = {
      overworldItemManager: w.items, storyFlags: w.storyFlags, player: w.player,
      addOverworldItemToInventory: (id: string) => given.push(id), isItemfinderActive: () => false,
      openDialogue: () => {}, showToast: () => {}, saveCurrentGame: () => {},
    } as any;
    handleOverworldItemsAndHMObstacles(press, w.mapManager.getCurrentMap()!, 7, 7);
    expect(given).toEqual(['moon_stone']);

    // Once a day: stepping on the spot again does nothing until the next Monday.
    const again = () => handleClefairyDanceStep(DANCE_SPOT, w.mapManager.getCurrentMap(), w.ctx);
    expect(again()).toBe(false);
    vi.setSystemTime(new Date(2027, 0, 4, 20, 0, 0));
    expect(again()).toBe(true);
    await w.wait();
    expect(w.lock.on).toBe(false);
  });
});
