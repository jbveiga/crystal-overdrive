/**
 * The three original swarms, driven as the player meets them: after-battle talk, a map
 * transition that makes the phone ring, then a step in the grass or a rod cast from the Bag.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { GameClock } from '../../src/core/GameClock';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MapManager } from '../../src/world/MapManager';
import { MissionManager } from '../../src/world/MissionManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { ActiveNpcCache } from '../../src/world/ActiveNpcCache';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { handleFishingRodUse } from '../../src/world/interactions/FishingInteractions';
import { getNpcsForMap } from '../../src/world/npcData';
import { pickPokegearCall } from '../../src/world/PokegearCalls';
import { FISHING_DATA, pickFishingEntry, rollFishing, type FishingRod } from '../../src/world/fishingData';
import { GRASS_SWARMS, SWARM_CALLERS, swarmFlag } from '../../src/world/swarms';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const MONDAY = new Date(2026, 11, 21, 12, 0, 0);
const TUESDAY = new Date(2026, 11, 22, 12, 0, 0);
const TIMES = ['MORNING', 'DAY', 'NIGHT'] as const;
const WEIGHTS = [30, 30, 20, 10, 5, 4, 1];

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps', `${id}.json`), 'utf8'));

/** data/wild/swarm_grass.asm as { mapId: { rate, slots per time of day } }. */
function parseOriginalSwarms() {
  const text = fs.readFileSync(path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__swarm_grass.asm'), 'utf8');
  return text
    .split(/^\s*map_id /m)
    .slice(1)
    .map((block) => ({
      mapId: block.split('\n')[0].trim().toLowerCase(),
      rates: [...block.split('\n')[1].matchAll(/(\d+) percent/g)].map((m) => Number(m[1])),
      slots: [...block.matchAll(/^\s*db (\d+), ([A-Z_]+)/gm)].map((m) => ({
        level: Number(m[1]),
        speciesId: m[2].toLowerCase().replace(/_/g, ''),
      })),
    }));
}

function clockAt(time: 'MORNING' | 'DAY' | 'NIGHT'): GameClock {
  const clock = new GameClock();
  clock.setSimulatedHour({ MORNING: 6, DAY: 12, NIGHT: 22 }[time]);
  return clock;
}

function mapManagerFor(...ids: string[]): MapManager {
  const manager = new MapManager();
  for (const id of ids) manager.registerMap(loadMap(id));
  manager.ensureZoneAndConnectionsLoaded = async (id: string) => manager.getMap(id);
  manager.setCurrentMap(ids[0]);
  return manager;
}

describe('Original swarms (Dunsparce, Yanma, Qwilfish)', () => {
  const router = createDefaultNpcInteractionRouter();
  let doc: MockDocument;
  let keyListeners: Function[];
  let hud: OverworldHUD;
  let flags: Set<string>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(MONDAY);
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {} });
    hud.setTextSpeed('INSTANT');
    flags = new Set();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** Clicks through the open dialogue box and returns every page shown. */
  function readDialogue(): string {
    const pages: string[] = [];
    for (let i = 0; i < 20 && hud.isDialogueOpen(); i++) {
      pages.push(doc.getElementById('dialogue-text')!.innerText);
      doc.getElementById('dialogue-box')!.click();
    }
    return pages.join(' ');
  }

  function talk(mapId: string, npcId: string, defeated: boolean) {
    const npc = getNpcsForMap(mapId, flags).find((n) => n.id === npcId)!;
    expect(npc, `${npcId} on ${mapId}`).toBeDefined();
    const triggerBattle = vi.fn(async () => {});
    const map = loadMap(mapId);
    const player = { id: 'player', x: npc.x, y: npc.y + 1, direction: 'UP', isMoving: false };
    let handled = false;
    const ctx = {
      playerName: 'GOLD',
      playerParty: [PokemonFactory.create('totodile', 20)],
      inventory: { money: 0, items: {}, balls: {}, keyItems: [], tms: [] },
      storyFlags: flags,
      defeatedTrainers: new Set(defeated ? [npc.trainerId!] : []),
      player,
      npcsByMap: {},
      openDialogue: (p: string[], s?: string, done?: () => void) => hud.openDialogue(p, s, done),
      showToast: () => {},
      saveCurrentGame: () => {},
      triggerBattle,
      buildTrainerTeamInstances: () => [PokemonFactory.create('rattata', 3)],
      handleTrainerDefeatRewards: () => {},
      getOppositeDirection: () => 'DOWN',
      audioManager: { playBattleBgm: () => {}, restoreOverworldBgm: () => {}, playMapBgm: () => {} },
      overworldRenderer: {},
      overworldHUD: hud,
    } as never;
    // The A key (Z), facing the trainer from the tile below, as in play.
    const before = keyListeners.length;
    const controller = new OverworldTouchAndKeyController({
      rootElement: {} as HTMLElement,
      isVisible: () => true,
      isDialogueOpen: () => false,
      advanceDialogue: () => {},
      onInteract: () => {
        handled = router.dispatch({ ...npc }, map, ctx);
      },
    } as never);
    (controller as unknown as { setupControls(): void }).setupControls();
    for (const listener of keyListeners.slice(before)) {
      listener({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} });
    }
    return { handled, battle: () => triggerBattle };
  }

  /** Walks through a door into `to`, as the game does, so the phone may ring on arrival. */
  async function warp(from: string, to: string): Promise<void> {
    const mapManager = mapManagerFor(from, to);
    const renderer = new Proxy({} as Record<string, unknown>, {
      get: (_t, key) =>
        key === 'playDoorwayFade' ? async (cb: () => Promise<void>) => cb() : () => {},
    });
    await OverworldWarpAndMapTransitionController.executeWarpTransition(
      {
        mapManager,
        storyFlags: flags,
        player: { id: 'player', x: 1, y: 1, direction: 'DOWN', isMoving: false, progress: 0 },
        setCutsceneLocked: () => {},
        overworldHUD: hud,
        inventory: { badges: [], keyItems: [] },
        visitedMaps: new Set<string>(),
        missionManager: new MissionManager(),
        overworldItemManager: new OverworldItemManager(),
        roamingManager: new RoamingManager(),
        activeNpcCache: new ActiveNpcCache(),
        npcsByMap: {},
        defeatedTrainers: new Set<string>(),
        lookupMap: (id: string) => mapManager.getMap(id),
        getActiveMapNpcs: () => [],
        overworldRenderer: renderer,
        audioManager: { playMapBgm: () => {} },
        eventBus: { emit: () => {} },
        playerParty: [],
        playerName: 'KRIS',
        saveCurrentGame: () => {},
        setLastVisitedPokecenter: () => {},
      } as never,
      { x: 1, y: 1, targetMapId: to, targetX: 3, targetY: 3 }
    );
    // The arrival work (and the ring) runs after the fade promise, which the warp does not return.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /** One finished step onto (x, y) through the real overworld ticker; returns the wild encounter. */
  function step(mapManager: MapManager, tileType: number, time: (typeof TIMES)[number], rolls: number[]) {
    const map = mapManager.getCurrentMap()!;
    const i = map.collisionGrid.indexOf(tileType as never);
    const x = i % map.width;
    const y = Math.floor(i / map.width);
    const triggerWildEncounter = vi.fn();
    Object.assign(mapManager, { graceStepsRemaining: 0, stepsSinceGraceEnd: 20 });
    const queue = [...rolls];
    // Only the encounter roll gets the chosen numbers; the ticker's other arguments are untouched.
    const roll = mapManager.rollWildEncounter.bind(mapManager);
    const spy = vi
      .spyOn(mapManager, 'rollWildEncounter')
      .mockImplementation((t, roamer, _rng, when, contest, tag, story) =>
        roll(t, roamer, () => queue.shift() ?? 0.5, when, contest, tag, story)
      );
    const ctx = new Proxy(
      {
        getGameState: () => 'OVERWORLD',
        isCutsceneLocked: () => false,
        player: {
          id: 'player', x, y, targetX: x, targetY: y, startX: x, startY: y, direction: 'DOWN',
          isMoving: true, progress: 0.99, stepParity: false, moveSpeed: 4, isPlayer: true,
        } as unknown as GridEntity,
        mapManager,
        storyFlags: flags,
        visitedMaps: new Set<string>([map.id]),
        defeatedTrainers: new Set<string>(),
        seenSpecies: new Set<string>(),
        playerParty: [PokemonFactory.create('totodile', 20)] as PokemonInstance[],
        gameClock: clockAt(time),
        bugContestManager: undefined,
        addPlayTimeDelta: () => {},
        overworldHUD: hud,
        roamingManager: { getActiveRoamerOnRoute: () => undefined },
        itemfinderHUD: { isActive: () => false },
        overworldRenderer: new Proxy({}, { get: () => () => {} }),
        overworldItemManager: { getActiveItemBalls: () => [], getHarvestedFruitTreeIds: () => new Set() },
        dayCareManager: { onStepTaken: () => {} },
        getActiveMapNpcs: () => [],
        populateWorldNpcs: () => [],
        triggerWildEncounter,
      } as Record<string, unknown>,
      { get: (t, k: string) => (k in t ? t[k] : () => false) }
    );
    OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as never);
    spy.mockRestore();
    const wild = triggerWildEncounter.mock.calls[0]?.[0] as PokemonInstance | undefined;
    return wild ? `${wild.speciesId}:${wild.level}` : null;
  }

  /** The species:level found by each of the seven slot probabilities. */
  const sevenSlots = (manager: MapManager, tile: number, time: (typeof TIMES)[number]) =>
    WEIGHTS.map((w, i) => {
      const before = WEIGHTS.slice(0, i).reduce((a, b) => a + b, 0);
      return step(manager, tile, time, [0, (before + w / 2) / 100, 0]);
    });

  it('matches data/wild/swarm_grass.asm (rates, levels, species, all times of day)', () => {
    const original = parseOriginalSwarms();
    expect(GRASS_SWARMS.map((s) => s.mapId)).toEqual(original.map((o) => o.mapId));
    for (const [n, swarm] of GRASS_SWARMS.entries()) {
      expect(TIMES.map((t) => swarm.rates[t])).toEqual(original[n].rates);
      expect(swarm.slots.map((s) => ({ level: s.minLevel, speciesId: s.speciesId }))).toEqual(original[n].slots);
      expect(swarm.slots.every((s) => s.minLevel === s.maxLevel)).toBe(true);
    }
    expect(SWARM_CALLERS.map((c) => c.swarm)).toEqual(['DUNSPARCE', 'YANMA', 'QWILFISH']);
  });

  it.each(SWARM_CALLERS.map((c) => [c.swarm, c] as const))(
    '%s: battle, register, phone rings, map text, over the next day',
    async (swarm, caller) => {
      const fight = talk(caller.mapId, caller.npcId, false);
      expect(fight.handled).toBe(true);
      readDialogue();
      expect(fight.battle()).toHaveBeenCalled();
      expect(flags.has(caller.phoneFlag)).toBe(false);

      expect(talk(caller.mapId, caller.npcId, true).handled).toBe(true);
      expect(readDialogue()).toContain('registered');
      expect(flags.has(caller.phoneFlag)).toBe(true);

      // Never rings from the caller's own map.
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await warp('azalea_town', caller.mapId);
      expect(hud.isDialogueOpen()).toBe(false);

      await warp(caller.mapId, 'azalea_town');
      const heard = readDialogue();
      expect(heard).toContain('POKéGEAR is ringing');
      expect(heard).toContain(swarm);
      // Anthony and Ralph use the player's name; Arnie's line has none.
      if (swarm !== 'YANMA') expect(heard).toContain('KRIS');
      expect(flags.has(swarmFlag(swarm, MONDAY))).toBe(true);

      // Already swarming: no second call.
      await warp(caller.mapId, 'azalea_town');
      expect(hud.isDialogueOpen()).toBe(false);
      vi.mocked(Math.random).mockRestore();

      expect(talk(caller.mapId, caller.npcId, true).handled).toBe(true);
      expect(readDialogue()).toContain(caller.swarmTalkPages[0].slice(0, 30));

      vi.setSystemTime(TUESDAY);
      talk(caller.mapId, caller.npcId, true);
      expect(readDialogue()).not.toContain(caller.swarmTalkPages[0].slice(0, 30));
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await warp(caller.mapId, 'azalea_town');
      expect(readDialogue()).toContain(swarm);
      expect([...flags].filter((f) => f.startsWith(`ENGINE_${swarm}_SWARM`))).toEqual([swarmFlag(swarm, TUESDAY)]);
    }
  );

  it.each([
    ['DUNSPARCE', 'dark_cave_violet_entrance', 0],
    ['YANMA', 'route_35', 2],
  ] as const)('%s: steps on %s meet the swarm table today only', (swarm, mapId, tile) => {
    const manager = mapManagerFor(mapId);
    const original = parseOriginalSwarms().find((o) => o.mapId === mapId)!;
    const normal = TIMES.map((t) => sevenSlots(manager, tile, t));
    // The originals' normal and swarm rates are equal, so give the map another to tell them apart.
    manager.getCurrentMap()!.encounterRates!.grass = { MORNING: 1, DAY: 1, NIGHT: 1 };
    flags.add(swarmFlag(swarm));
    for (const [t, time] of TIMES.entries()) {
      const expected = original.slots.slice(t * 7, t * 7 + 7).map((s) => `${s.speciesId}:${s.level}`);
      expect(sevenSlots(manager, tile, time), time).toEqual(expected);
      expect(normal[t]).not.toEqual(expected);
    }
    // The swarm entry's own rate applies: a roll just above it finds nothing.
    const rate = Math.floor((original.rates[0] * 255) / 100) / 256;
    expect(step(manager, tile, 'DAY', [rate + 0.001])).toBeNull();
    expect(step(manager, tile, 'DAY', [rate - 0.001, 0, 0])).not.toBeNull();

    vi.setSystemTime(TUESDAY);
    expect(TIMES.map((t) => sevenSlots(manager, tile, t))).toEqual(normal);
  });

  it('leaves Dark Cave water as it was (swarm_water.asm is empty)', () => {
    const manager = mapManagerFor('dark_cave_violet_entrance');
    const before = step(manager, 3, 'DAY', [0, 0, 0]);
    flags.add(swarmFlag('DUNSPARCE'));
    expect(step(manager, 3, 'DAY', [0, 0, 0])).toBe(before);
    expect(before).not.toContain('dunsparce');
  });

  it.each(['old', 'good', 'super'] as FishingRod[])(
    'QWILFISH: the %s rod cast from the Bag on Route 32 uses the swarm table today only',
    (rod) => {
      const inventory: BagInventory = {
        money: 0, badges: [], balls: {}, items: {}, keyItems: [`${rod}_rod`], tms: [], berries: {},
      };
      const water: MapData = { ...loadMap('route_32'), width: 1, height: 2, collisionGrid: [3, 0] as never };
      const bag = new BagAndMartUI('modal-container', inventory, [PokemonFactory.create('totodile', 20)]);
      const hooked: string[] = [];
      let tableRoll = 0;
      bag.setOnUseFishingRod((used) => {
        const rolls = [0, tableRoll / 256];
        const random = vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
        handleFishingRodUse(
          used,
          {
            player: { x: 0, y: 1, direction: 'UP' },
            currentMap: water,
            storyFlags: flags,
            getTimeOfDay: () => 'DAY',
            openDialogue: (p, s, done) => hud.openDialogue(p, s, done),
            triggerBattle: async (mon) => void hooked.push(`${mon.speciesId}:${mon.level}`),
          },
          { waitMs: 0 }
        );
        random.mockRestore();
      });
      const cast = () => {
        hooked.length = 0;
        bag.open('ITEMS');
        (doc.getElementById('bag-modal')!.querySelectorAll('.use-fishing-rod-btn')[0] as unknown as HTMLElement).click();
        readDialogue();
        return hooked[0];
      };
      const table = (group: string) =>
        FISHING_DATA.groups[group][rod].map((entry) => {
          const got = pickFishingEntry([entry], 0, 'DAY')!;
          return `${got.speciesId}:${got.level}`;
        });
      const castAll = (group: string) =>
        FISHING_DATA.groups[group][rod].map((entry) => {
          tableRoll = entry.upTo;
          return cast();
        });

      expect(castAll('qwilfish')).toEqual(table('qwilfish'));
      flags.add(swarmFlag('QWILFISH'));
      expect(castAll('qwilfish_swarm')).toEqual(table('qwilfish_swarm'));
      expect(table('qwilfish_swarm')).not.toEqual(table('qwilfish'));
      vi.setSystemTime(TUESDAY);
      expect(castAll('qwilfish')).toEqual(table('qwilfish'));
    }
  );

  it('changes no other fishing map', () => {
    for (const mapId of Object.keys(FISHING_DATA.maps)) {
      if (mapId === 'route_32') continue;
      for (const rod of ['old', 'good', 'super'] as FishingRod[]) {
        for (const roll of [0, 100, 200, 255]) {
          expect(rollFishing(mapId, rod, roll, 'DAY', 0, true), mapId).toEqual(rollFishing(mapId, rod, roll, 'DAY', 0));
        }
      }
    }
  });

  it('starts a swarm on one call in five, and only for registered numbers', () => {
    const call = (roll: number) => {
      const rolls = [0, 0, roll];
      return pickPokegearCall({ storyFlags: flags, rng: () => rolls.shift()! });
    };
    expect(call(0)).toBeNull();
    flags.add('PHONE_HIKER_ANTHONY');
    expect(call(0.2)).toBeNull();
    expect(call(0.19)?.flag).toBe(swarmFlag('DUNSPARCE'));
  });
});
