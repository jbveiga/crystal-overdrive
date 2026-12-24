/**
 * Day-Care gender rule (CheckBreedmonCompatibility, DayCare_InitBreeding): the player deposits
 * both parents by clicking the real modal, reads the compatibility banner, walks the real
 * overworld ticker and collects the Egg from the modal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { genderFromSeed } from '../../src/core/gender';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MapManager } from '../../src/world/MapManager';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import type { PokemonGender, PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

let doc: MockDocument;

beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  (window as unknown as { innerWidth: number }).innerWidth = 1024;
  vi.stubGlobal('performance', { now: () => 0 });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const YES = 'seem to get along';
const NO = 'prefer to play with other';

const all = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
const gendersOf = (id: string): PokemonGender[] => {
  const s = Dex.species.get(id);
  if (s.gender) return [s.gender as PokemonGender];
  return ['F', 'M'];
};
const mon = (species: string, gender: PokemonGender, moves?: string[]): PokemonInstance => ({
  ...PokemonFactory.create(species, 30, moves),
  gender,
});

function click(id: string): void {
  const button = doc.getElementById(id);
  expect(button, id).not.toBeNull();
  button!.click();
}

/** A Day-Care with its real modal; `deposit` picks the first party member for each bay. */
function dayCare(first: PokemonInstance, second: PokemonInstance) {
  resetDefaultContainers(doc);
  const manager = new DayCareManager();
  const party = [first, second, PokemonFactory.create('pidgey', 10)];
  const registry = Object.create(OverworldModalRegistry.prototype) as OverworldModalRegistry;
  Object.assign(registry, {
    params: {
      dayCareManager: manager,
      inventory: { money: 3000 },
      playerParty: party,
      saveCurrentGame: vi.fn(),
      getOverworldHUD: () => ({ showToast: vi.fn() }),
    },
    _dayCareModalUI: null,
    dayCareModalUI: {
      open: (callbacks: unknown) => registry.getDayCareModalUI().open(callbacks as never),
    },
  });
  const open = () => registry.openDayCareModal();
  const close = () => registry.getDayCareModalUI().close();
  const banner = () => doc.getElementById('daycare-compatibility-banner')!.innerHTML;
  const deposit = () => {
    open();
    for (const slot of [0, 1]) {
      click(`daycare-deposit-slot-${slot}-btn`);
      doc.querySelectorAll('.daycare-party-pick-btn')[0].click();
    }
    expect(manager.getOccupiedCount()).toBe(2);
  };
  return { manager, party, open, close, banner, deposit };
}

/** Holds RIGHT on the real overworld ticker until `done`. */
function walk(manager: { onStepTaken: () => number }, party: PokemonInstance[], done: () => boolean): void {
  const mapManager = new MapManager();
  mapManager.registerMap({
    id: 'new_bark_town',
    name: 'Test Town',
    width: 20,
    height: 10,
    tilesetId: 'johto',
    tiles: new Array(200).fill(0),
    collisionGrid: new Array(200).fill(0),
    warps: [],
    connections: {},
    bgEvents: [],
  });
  mapManager.setCurrentMap('new_bark_town');
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player: {
      id: 'player',
      x: 5, y: 5, gridX: 5, gridY: 5, renderX: 5, renderY: 5, targetX: 5, targetY: 5,
      direction: 'RIGHT', isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
    },
    mapManager,
    gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => 'DAY' },
    overworldRenderer: {
      updateAmbientLighting: vi.fn(),
      spawnGrassRustle: vi.fn(),
      updateCamera: vi.fn(),
      updatePlayerSprite: vi.fn(),
      updateNpcSprites: vi.fn(),
    },
    overworldHUD: {
      getHeldDirection: () => 'RIGHT',
      consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: vi.fn(),
      isDialogueOpen: () => false,
      openDialogue: vi.fn(),
      showToast: vi.fn(),
    },
    getActiveMapNpcs: () => [],
    populateWorldNpcs: () => [],
    addPlayTimeDelta: vi.fn(),
    saveCurrentGame: vi.fn(),
    itemfinderHUD: { isActive: () => false },
    storyFlags: new Set(),
    seenSpecies: new Set(),
    defeatedTrainers: new Set(),
    dayCareManager: manager,
    playerParty: party,
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    bugContestManager: { state: { isActive: false } },
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    triggerWildEncounter: vi.fn(),
    handleMapTransition: vi.fn(),
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] },
  };
  for (let tick = 0; tick < 40 && !done(); tick++) {
    OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as never);
  }
  expect(done()).toBe(true);
}

/** Takes the 256th step with the given random rolls (egg chance, then Nidoran gender). */
function takeEggStep(manager: DayCareManager, rolls: [number, number]): void {
  manager.loadState({ ...manager.getState(), stepCounter: 255 });
  const stepping = {
    onStepTaken: () => {
      const random = vi.spyOn(Math, 'random').mockReturnValueOnce(rolls[0]).mockReturnValueOnce(rolls[1]);
      const steps = manager.onStepTaken();
      random.mockRestore();
      return steps;
    },
  };
  walk(stepping, [PokemonFactory.create('pidgey', 10)], () => manager.getState().stepCounter === 256);
}

describe('Day-Care gender rule, through the modal', () => {
  it('all 251 species: same-species and Ditto pairs, every gender the species has', () => {
    expect(all).toHaveLength(251);
    const wrong: string[] = [];
    let rows = 0;
    const check = (a: PokemonInstance, b: PokemonInstance, breeds: boolean) => {
      const care = dayCare(a, b);
      care.deposit();
      if (!care.banner().includes(breeds ? YES : NO)) {
        wrong.push(`${a.speciesId} ${a.gender} + ${b.speciesId} ${b.gender}: expected ${breeds}`);
      }
      care.close();
      rows++;
    };
    for (const s of all) {
      const eggs = !s.eggGroups.includes('Undiscovered');
      const isDitto = s.id === 'ditto';
      const genders = gendersOf(s.id);
      for (const g1 of genders) {
        for (const g2 of genders) check(mon(s.id, g1), mon(s.id, g2), eggs && !isDitto && g1 !== 'N' && g1 !== g2);
        check(mon(s.id, g1), mon('ditto', 'N'), eggs && !isDitto);
        check(mon('ditto', 'N'), mon(s.id, g1), eggs && !isDitto);
      }
    }
    expect(wrong).toEqual([]);
    expect(rows).toBeGreaterThan(1000);
  }, 60000);

  it('a compatible pair of different species needs opposite genders', () => {
    const table: Array<[PokemonGender, PokemonGender, boolean]> = [
      ['F', 'M', true], ['M', 'F', true], ['F', 'F', false], ['M', 'M', false],
    ];
    for (const [g1, g2, breeds] of table) {
      const care = dayCare(mon('pikachu', g1), mon('clefairy', g2));
      care.deposit();
      expect(care.banner(), `${g1}${g2}`).toContain(breeds ? YES : NO);
      takeEggStep(care.manager, [0, 0]);
      expect(care.manager.isEggReady(), `${g1}${g2}`).toBe(breeds);
    }
  });

  it('the female is the mother whichever bay she is in', () => {
    for (const [first, second] of [
      [mon('pikachu', 'F'), mon('clefairy', 'M')],
      [mon('clefairy', 'M'), mon('pikachu', 'F')],
    ]) {
      const care = dayCare(first, second);
      care.deposit();
      takeEggStep(care.manager, [0, 0]);
      expect(care.manager.getEggSpeciesId()).toBe('pichu');
    }
  });

  it('with Ditto, a female of a two-gender species passes no moves and a male passes them', () => {
    for (const [gender, passes] of [['F', false], ['M', true]] as const) {
      for (const dittoFirst of [true, false]) {
        const partner = mon('charmander', gender, ['bellydrum']);
        const ditto = mon('ditto', 'N', ['transform']);
        const care = dayCare(dittoFirst ? ditto : partner, dittoFirst ? partner : ditto);
        care.deposit();
        takeEggStep(care.manager, [0, 0]);
        care.open();
        click('daycare-collect-egg-btn');
        const egg = care.party[care.party.length - 1];
        expect(egg.isEgg).toBe(true);
        expect(egg.moves.map((m) => m.moveId).includes('bellydrum'), `${gender} ${dittoFirst}`).toBe(passes);
      }
    }
  });

  it('a Nidoran♀ Egg is ♀ or ♂ by an even roll; other mothers are unaffected', () => {
    const fathers = all.filter(
      (s) => s.gender !== 'F' && s.gender !== 'N' && !s.eggGroups.includes('Undiscovered') &&
        s.eggGroups.some((g) => Dex.species.get('nidoranf').eggGroups.includes(g))
    );
    expect(fathers.length).toBeGreaterThan(50);
    const pairs: Array<[PokemonInstance, PokemonInstance]> = [
      ...fathers.map((s): [PokemonInstance, PokemonInstance] => [mon('nidoranf', 'F'), mon(s.id, 'M')]),
      [mon('nidoranf', 'F'), mon('ditto', 'N')],
      [mon('ditto', 'N'), mon('nidoranf', 'F')],
    ];
    for (const [a, b] of pairs) {
      for (const [roll, baby] of [[0.4999, 'nidoranf'], [0.5, 'nidoranm']] as const) {
        const care = dayCare({ ...a }, { ...b });
        care.deposit();
        takeEggStep(care.manager, [0, roll]);
        care.open();
        click('daycare-collect-egg-btn');
        const egg = care.party[care.party.length - 1];
        expect(egg.speciesId, `${a.speciesId}+${b.speciesId} ${roll}`).toBe(baby);
        care.close();
        egg.eggSteps = 1;
        walk({ onStepTaken: () => 0 }, [egg], () => !egg.isEgg);
        expect(egg.speciesId).toBe(baby);
      }
    }
    for (const [mother, father, baby] of [
      ['nidoranm', 'ditto', 'nidoranm'],
      ['rattata', 'nidoranm', 'rattata'],
    ]) {
      const care = dayCare(mon(mother, mother === 'nidoranm' ? 'M' : 'F'), mon(father, father === 'ditto' ? 'N' : 'M'));
      care.deposit();
      takeEggStep(care.manager, [0, 0.99]);
      expect(care.manager.getEggSpeciesId()).toBe(baby);
    }
  }, 60000);

  it('parents saved without a gender get the same one on every load', () => {
    for (const s of all) {
      const bare = PokemonFactory.create(s.id, 30);
      delete bare.gender;
      const slot = { pokemon: bare, depositLevel: 30, initialExp: 0, stepsWalked: 0 };
      const state = { slot1: slot, slot2: null, hasEgg: false, stepCounter: 0 };
      const loaded = () => new DayCareManager(JSON.parse(JSON.stringify(state))).getSlot(0)!.pokemon.gender;
      expect(loaded(), s.id).toBe(genderFromSeed(s.id, bare.uid));
      expect(loaded(), s.id).toBe(loaded());
    }
  });
});
