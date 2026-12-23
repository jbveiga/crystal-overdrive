import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import { resolve } from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { OverworldWarpAndMapTransitionController as Warps } from '../../src/world/OverworldWarpAndMapTransitionController';
import { prepareEscapeRope } from '../../src/world/escapeRope';
import { isDigEnvironment, isTownOrRoute } from '../../src/world/map/mapEnvironment';
import { resolveWarpTransition } from '../../src/world/map/MapClassificationAndWarpRules';
import { getDigWarp, setDigWarp } from '../../src/core/digWarp';
import { SaveManager } from '../../src/core/SaveManager';
import { BoxManager } from '../../src/world/BoxManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { MissionManager } from '../../src/world/MissionManager';
import type { MapData, WarpEvent } from '../../src/types/game';

const ROOT = resolve(__dirname, '../..');
const MAPS = new Map<string, MapData>(
  readdirSync(resolve(ROOT, 'public/assets/data/maps')).map((f) => {
    const map = JSON.parse(readFileSync(resolve(ROOT, 'public/assets/data/maps', f), 'utf8')) as MapData;
    return [map.id, map];
  })
);
/** Mount Moon Square and Tin Tower Roof never overwrite the way out. */
const isEntrance = (id: string) => isTownOrRoute(id) && id !== 'mount_moon_square' && id !== 'tin_tower_roof';

/** Every door or cave mouth that leads from a town or route straight into a cave or dungeon. */
const ENTRANCES = [...MAPS.values()]
  .filter((m) => isEntrance(m.id))
  .flatMap((m) =>
    m.warps
      .filter((w) => MAPS.has(w.targetMapId) && isDigEnvironment(w.targetMapId))
      .map((w) => [m.id, w.targetMapId, `${w.x},${w.y}`, w] as const)
  );

function world(startId: string) {
  let current = MAPS.get(startId)!;
  const player = { x: 0, y: 0, targetX: 0, targetY: 0, renderX: 0, renderY: 0, direction: 'DOWN', isMoving: false, progress: 0 };
  const save = vi.fn();
  const ctx: any = {
    mapManager: {
      getCurrentMap: () => current,
      setCurrentMap: (id: string) => (current = MAPS.get(id)!),
      getMap: (id: string) => MAPS.get(id),
      resolveWarpTransition: (w: WarpEvent) => resolveWarpTransition(w, current, MAPS.get(w.targetMapId)),
      ensureZoneAndConnectionsLoaded: async (id: string) => MAPS.get(id),
      evictDistantMaps: () => {},
      getProtectedMapIds: () => [],
    },
    overworldRenderer: {
      playDoorwayFade: async (mid: () => Promise<void>) => mid(),
      ensureMapTilesLoaded: async () => {},
      renderMap: () => {},
      evictDistantTileTextures: () => {},
      renderOverworldItems: () => {},
    },
    overworldHUD: { updateRouteName: () => {}, showRoamerAlert: () => {}, hideRoamerAlert: () => {}, showToast: vi.fn(), openDialogue: () => {} },
    overworldItemManager: { getActiveItemBalls: () => [], getFruitTreesForMap: () => [], getHarvestedTreeIds: () => [] },
    missionManager: { registerMapEntry: () => {} },
    activeNpcCache: { invalidate: () => {}, evictMapsNotIn: () => {} },
    audioManager: { playMapBgm: () => {} },
    // Opens the story gates in front of Slowpoke Well, Tin Tower and Victory Road.
    storyFlags: new Set<string>(['EVENT_KURT_LEFT_FOR_WELL', 'radio_tower_liberated', 'has_rising_badge', 'victory_road_rival_defeated']),
    visitedMaps: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    npcsByMap: {},
    inventory: { badges: [], items: {}, keyItems: [] },
    playerParty: [],
    playerName: 'GOLD',
    player,
    isCutsceneLocked: () => false,
    setCutsceneLocked: () => {},
    setLastVisitedPokecenter: () => {},
    detectChosenStarterSpecies: () => undefined,
    triggerAzaleaRivalAmbush: () => {},
    saveCurrentGame: save,
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  /** Steps onto a door on the current map. */
  const walk = async (warp: WarpEvent) => {
    player.x = warp.x;
    player.y = warp.y;
    await Warps.executeWarpTransition(ctx, warp);
    await settle();
    expect(current.id).toBe(warp.targetMapId);
  };
  return { ctx, player, save, walk, settle, map: () => current, goTo: (id: string) => (current = MAPS.get(id)!) };
}

/** Opens the real Bag and clicks the rope's Use button. */
async function useRope(w: ReturnType<typeof world>, key = 'escape_rope') {
  resetDefaultContainers(mockDoc);
  const inventory: BagInventory = { balls: {}, items: { [key]: 2 } as any, berries: {}, tms: [], money: 0, badges: [] };
  const ui = new BagAndMartUI('modal-container', inventory, []);
  ui.fieldHooks = { onUseEscapeRope: () => prepareEscapeRope(w.ctx) };
  ui.open('ITEMS');
  (mockDoc.querySelector('#bag-content') as MockElement).querySelector('.use-field-btn')!.click();
  await w.settle();
  return { ui, left: (inventory.items as any)[key] as number };
}

/** Where walking back out of the entrance really puts the player. */
async function exitLanding(from: string, warp: WarpEvent) {
  const w = world(warp.targetMapId);
  const exits = MAPS.get(warp.targetMapId)!.warps.filter((e) => e.targetMapId === from);
  await w.walk(exits.find((e) => e.targetX === warp.x && e.targetY === warp.y) ?? exits[0]);
  return [w.player.x, w.player.y];
}

describe('environment table matches the original data/maps/maps.asm', () => {
  const asm = readFileSync(resolve(ROOT, 'scripts/pokecrystal_raw/data__maps__maps.asm'), 'utf8');
  const rows = [...asm.matchAll(/^\tmap (\w+), \w+, (\w+),/gm)].map((m) => [m[1].toLowerCase(), m[2]]);

  it('has the same cave/dungeon and town/route maps', () => {
    expect(rows.length).toBeGreaterThan(350);
    for (const [name, env] of rows) {
      expect([name, isDigEnvironment(name)]).toEqual([name, env === 'CAVE' || env === 'DUNGEON']);
      expect([name, isTownOrRoute(name)]).toEqual([name, env === 'TOWN' || env === 'ROUTE']);
    }
  });
});

describe('Escape Rope from the Bag', () => {
  it('has entrances to test', () => {
    expect(ENTRANCES.length).toBeGreaterThan(20);
  });

  it.each(ENTRANCES)('%s -> %s (%s): returns to that entrance', async (from, to, _at, warp) => {
    setDigWarp(null);
    const w = world(from);
    await w.walk(warp);
    const bag = await useRope(w);
    expect(w.map().id).toBe(from);
    expect([w.player.x, w.player.y]).toEqual(await exitLanding(from, warp));
    expect([0, 2]).toContain(w.map().collisionGrid[w.player.y * w.map().width + w.player.x]);
    expect(bag.left).toBe(1);
    expect(bag.ui.isOpen()).toBe(false);
    expect(w.save).toHaveBeenCalled();
    expect(w.ctx.overworldHUD.showToast).toHaveBeenCalledWith('GOLD used an ESCAPE ROPE!');
  });

  it('Ilex Forest, entered through the Azalea gate, leads back to Azalea Town', async () => {
    setDigWarp(null);
    const w = world('azalea_town');
    const gate = w.map().warps.find((x) => x.targetMapId === 'ilex_forest_azalea_gate')!;
    await w.walk(gate);
    await w.walk(w.map().warps.find((x) => x.targetMapId === 'ilex_forest')!);
    await useRope(w, 'escape-rope');
    expect(w.map().id).toBe('azalea_town');
  });

  /** Caves reached through a gate or building: town/route -> indoor -> cave or dungeon. */
  const THROUGH = [...MAPS.values()]
    .filter((m) => isEntrance(m.id))
    .flatMap((m) =>
      m.warps
        .filter((w) => MAPS.has(w.targetMapId) && !isDigEnvironment(w.targetMapId) && !isTownOrRoute(w.targetMapId))
        .flatMap((door) =>
          MAPS.get(door.targetMapId)!
            .warps.filter((w) => MAPS.has(w.targetMapId) && isDigEnvironment(w.targetMapId))
            .map((inner) => [m.id, door.targetMapId, inner.targetMapId, door, inner] as const)
        )
    );

  it('covers the gate entrances', () => {
    expect(THROUGH.map(([from, , to]) => `${from}>${to}`)).toContain('azalea_town>ilex_forest');
  });

  it.each(THROUGH)('%s -> %s -> %s: returns to the outside door', async (from, _via, _to, door, inner) => {
    setDigWarp(null);
    const w = world(from);
    w.ctx.storyFlags.add('EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART');
    w.ctx.storyFlags.add('azalea_rival_defeated');
    await w.walk(door);
    await w.walk(inner);
    await useRope(w);
    expect(w.map().id).toBe(from);
    expect([0, 2]).toContain(w.map().collisionGrid[w.player.y * w.map().width + w.player.x]);
  });

  it('keeps the entrance across save and load', () => {
    const entrance = { mapId: 'route_32', x: 6, y: 80, direction: 'DOWN' as const };
    setDigWarp(entrance);
    const none = () => [];
    const snapshot = SaveManager.createSaveSnapshot({
      playTimeSeconds: 1, playerName: 'GOLD', playerGender: 'BOY', rivalName: 'SILVER',
      player: { x: 3, y: 3, direction: 'DOWN' }, mapId: 'union_cave_1f',
      gameClock: { playerSpeed: 1, battleSpeed: 1 } as any,
      inventory: { balls: {}, items: {}, berries: {}, tms: [], money: 0, badges: [] } as any,
      playerParty: [], boxManager: new BoxManager(), roamingManager: { getAllRoamers: none } as any,
      defeatedTrainers: new Set(), visitedMaps: new Set(), storyFlags: new Set(), seenSpecies: new Set(),
      caughtSpecies: new Set(),
      overworldItemManager: {
        getCollectedFlags: none, getHarvestedTreeIds: none, getFruitTreePicksRecord: () => ({}),
      } as any,
      gameOptions: {} as any, missionManager: new MissionManager(),
      dayCareManager: undefined, kurtCraftingManager: undefined, bugContestManager: undefined,
    } as any);
    const stored = JSON.parse(JSON.stringify(snapshot));
    expect(stored.digWarp).toEqual(entrance);

    setDigWarp(null);
    SaveManager.hydrateGameState(stored, {
      playTimeSeconds: { val: 0 }, playerName: { val: '' }, playerGender: { val: 'BOY' }, rivalName: { val: '' },
      playerParty: [], playerBox: [], boxManager: new BoxManager(), gameOptions: {} as any,
      inventory: { balls: {}, items: {}, berries: {}, tms: [], money: 0, badges: [] } as any,
      defeatedTrainers: new Set(), visitedMaps: new Set(), storyFlags: new Set(), seenSpecies: new Set(),
      caughtSpecies: new Set(),
      overworldItemManager: new OverworldItemManager(), gameClock: { playerSpeed: 1, battleSpeed: 1 } as any,
      roamingManager: new RoamingManager(), missionManager: new MissionManager(),
    } as any);
    expect(getDigWarp()).toEqual(entrance);
  });

  const CAVES = [...MAPS.keys()].filter(isDigEnvironment);

  it.each(CAVES)('works in %s', async (id) => {
    setDigWarp({ mapId: 'route_32', x: 6, y: 80, direction: 'DOWN' });
    const w = world(id);
    const bag = await useRope(w);
    expect(w.map().id).toBe('route_32');
    expect(bag.left).toBe(1);
  });

  it.each([...MAPS.keys()].filter((id) => !isDigEnvironment(id)))('is refused and kept in %s', async (id) => {
    setDigWarp({ mapId: 'route_32', x: 6, y: 80, direction: 'DOWN' });
    const w = world(id);
    const bag = await useRope(w);
    expect(w.map().id).toBe(id);
    expect(bag.left).toBe(2);
    expect(bag.ui.isOpen()).toBe(true);
  });

  it('is refused in a cave when no entrance is remembered (older saves)', async () => {
    setDigWarp(undefined);
    const w = world('union_cave_1f');
    const bag = await useRope(w);
    expect(w.map().id).toBe('union_cave_1f');
    expect(bag.left).toBe(2);
  });

  it('keeps the entrance through deeper floors', async () => {
    setDigWarp(null);
    const [from, , , warp] = ENTRANCES.find(([f, t]) => f === 'route_32' && t === 'union_cave_1f')!;
    const w = world(from);
    await w.walk(warp);
    const saved = getDigWarp();
    await w.walk(w.map().warps.find((x) => x.targetMapId === 'union_cave_b1f')!);
    expect(getDigWarp()).toEqual(saved);
  });
});
