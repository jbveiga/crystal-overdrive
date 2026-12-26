import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData, PokemonInstance } from '../../src/types/game';
import { GameClock } from '../../src/core/GameClock';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { DayCareManager } from '../../src/world/DayCareManager';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { MOVE_TUTOR_OUTSIDE_FLAG } from '../../src/world/interactions/MoveDeleterAndTutorInteractions';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));

const GOLDENROD_CITY = readMap('goldenrod_city');
const GOLDENROD_GAME_CORNER = readMap('goldenrod_game_corner');
const NPCS_BY_MAP = createNpcsByMap();

const WEEKDAYS = [
  { day: 0, name: 'Sunday', outside: false },
  { day: 1, name: 'Monday', outside: false },
  { day: 2, name: 'Tuesday', outside: false },
  { day: 3, name: 'Wednesday', outside: true },
  { day: 4, name: 'Thursday', outside: false },
  { day: 5, name: 'Friday', outside: false },
  { day: 6, name: 'Saturday', outside: true },
] as const;

let doc: MockDocument;

beforeEach(() => {
  vi.useFakeTimers();
  // Pin system clock to a Thursday (2026-12-24) so any simulated day other than Thursday
  // proves GameClock is read instead of new Date().getDay().
  vi.setSystemTime(new Date(2026, 11, 24, 12));
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  (window as unknown as { innerWidth: number }).innerWidth = 1024;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function enterWithClock(map: MapData, gameClock: GameClock, storyFlags: Set<string>, inventory: any): void {
  OverworldWarpAndMapTransitionController.syncMapOverworldItems(
    {
      storyFlags,
      inventory,
      gameClock,
      detectChosenStarterSpecies: () => undefined,
      overworldItemManager: {
        getActiveItemBalls: () => [],
        getFruitTreesForMap: () => [],
        getHarvestedTreeIds: () => [],
      },
      overworldRenderer: {},
    } as any,
    map
  );
}

const visibleTutorCount = (mapId: string, storyFlags: Set<string>): number =>
  NPCS_BY_MAP[mapId].filter((n) => n.id.includes('move_tutor') && isNpcActiveForStoryFlags(n.id, storyFlags)).length;

describe('Move Tutor reads GameClock weekday (all 7 days)', () => {
  it.each(WEEKDAYS)(
    '$name (day=$day): outside=$outside even when system clock is Thursday',
    ({ day, outside }) => {
      const gameClock = new GameClock();
      gameClock.setSimulatedDayOfWeek(day);
      const storyFlags = new Set(['champion_defeated']);
      const inventory = { keyItems: ['coin_case'], items: { coins: 4000 } };

      for (const map of [GOLDENROD_CITY, GOLDENROD_GAME_CORNER]) {
        enterWithClock(map, gameClock, storyFlags, inventory);
        expect(storyFlags.has(MOVE_TUTOR_OUTSIDE_FLAG)).toBe(outside);
        expect(visibleTutorCount('goldenrod_city', storyFlags)).toBe(outside ? 1 : 0);
        expect(visibleTutorCount('goldenrod_game_corner', storyFlags)).toBe(outside ? 0 : 1);
      }
    }
  );
});

describe('Day-Care pending Egg preserves inherited moves when a parent is withdrawn', () => {
  const parent = (species: string, moves: string[], gender: 'M' | 'F'): PokemonInstance => ({
    ...PokemonFactory.create(species, 30, moves),
    gender,
  });

  function click(id: string): void {
    const btn = doc.getElementById(id);
    expect(btn, id).not.toBeNull();
    btn!.click();
  }

  function openModal(manager: DayCareManager, party: PokemonInstance[]): OverworldModalRegistry {
    const registry = Object.create(OverworldModalRegistry.prototype) as OverworldModalRegistry;
    Object.assign(registry, {
      params: {
        dayCareManager: manager,
        inventory: { money: 5000 },
        playerParty: party,
        saveCurrentGame: vi.fn(),
        getOverworldHUD: () => ({ showToast: vi.fn() }),
      },
      _dayCareModalUI: null,
      dayCareModalUI: {
        open: (callbacks: unknown) => registry.getDayCareModalUI().open(callbacks as never),
      },
    });
    registry.openDayCareModal();
    return registry;
  }

  it.each([
    { label: 'withdraw father (slot 1)', withdrawSlots: [1] as const },
    { label: 'withdraw mother (slot 0)', withdrawSlots: [0] as const },
    { label: 'withdraw both parents', withdrawSlots: [0, 1] as const },
  ])('$label after egg discovery keeps inherited egg moves', ({ withdrawSlots }) => {
    const manager = new DayCareManager();
    const mother = parent('charmander', ['scratch'], 'F');
    const father = parent('charizard', ['bellydrum', 'outrage'], 'M');
    const party = [mother, father, PokemonFactory.create('pidgey', 10)];

    const registry = openModal(manager, party);
    click('daycare-deposit-slot-0-btn');
    doc.querySelectorAll('.daycare-party-pick-btn')[0].click();
    click('daycare-deposit-slot-1-btn');
    doc.querySelectorAll('.daycare-party-pick-btn')[0].click();
    expect(manager.getOccupiedCount()).toBe(2);

    // Discover the Egg on step 256 while both parents are present.
    manager.loadState({ ...manager.getState(), stepCounter: 255 });
    const rnd = vi.spyOn(Math, 'random').mockReturnValue(0);
    manager.onStepTaken();
    rnd.mockRestore();
    expect(manager.isEggReady()).toBe(true);

    // Save/load round-trip preserves the snapshotted moves.
    registry.getDayCareModalUI().close();
    const restored = new DayCareManager(JSON.parse(JSON.stringify(manager.getState())));

    const registry2 = openModal(restored, party);
    for (const slot of withdrawSlots) {
      click(`daycare-withdraw-slot-${slot}-btn`);
    }
    expect(restored.isEggReady()).toBe(true);

    click('daycare-collect-egg-btn');
    registry2.getDayCareModalUI().close();

    const egg = party[party.length - 1];
    expect(egg.isEgg).toBe(true);
    expect(egg.speciesId).toBe('charmander');
    expect(egg.moves.map((m) => m.moveId)).toEqual(['scratch', 'growl', 'bellydrum', 'outrage']);
    expect(restored.getState().eggMoves).toBeUndefined();
  });

  it('legacy save without eggMoves falls back to current parents', () => {
    const mother = parent('charmander', ['scratch'], 'F');
    const father = parent('charizard', ['bellydrum'], 'M');
    const manager = new DayCareManager();
    manager.deposit(mother);
    manager.deposit(father);
    manager.setEggReady(true, 'charmander');
    const legacyState = manager.getState();
    delete legacyState.eggMoves;

    const restored = new DayCareManager(legacyState);
    const egg = restored.collectEgg()!;
    expect(egg.moves.map((m) => m.moveId)).toEqual(['scratch', 'growl', 'bellydrum']);
  });
});
