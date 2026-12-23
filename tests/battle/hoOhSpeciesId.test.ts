import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { SaveManager, LEGACY_STORAGE_KEYS, type SaveData } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { StorageManager } from '../../src/world/StorageManager';
import { MapManager } from '../../src/world/MapManager';
import { GameClock } from '../../src/core/GameClock';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { handleHoOhBoss } from '../../src/world/interactions/TinTowerHoOhInteractions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const MAPS_DIR = path.resolve(process.cwd(), 'public/assets/data/maps');
const readMap = (id: string) => JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));
const HO_OH_FLAGS = ['ho_oh_defeated', 'EVENT_FOUGHT_HO_OH', 'EVENT_CAUGHT_HO_OH'];

/** Every Gen 1-2 species whose name carries punctuation, with the spellings an old save may hold. */
const PUNCTUATED = Dex.species
  .all()
  .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme && /[^A-Za-z0-9]/.test(s.name))
  .map((s) => ({
    name: s.name,
    id: s.id,
    legacy: [...new Set(['-', '_'].map((sep) => s.name.toLowerCase().replace(/[^a-z0-9]+/g, sep)))],
  }));

function makeSave(over: Partial<SaveData> = {}): SaveData {
  return {
    version: 1,
    timestamp: 100,
    player: {
      name: 'GOLD', gender: 'BOY', trainerId: 1, mapId: 'violet_city', x: 10, y: 10,
      direction: 'DOWN', speedMultiplier: 1, badges: [], money: 3000,
    },
    party: [],
    inventory: { balls: {}, items: {}, tms: [] },
    roamers: [],
    defeatedTrainers: [],
    storyFlags: [],
    ...over,
  };
}

function old(speciesId: string, legacyId: string): PokemonInstance {
  return { ...PokemonFactory.create(speciesId, 20), speciesId: legacyId };
}

function hydrate(save: SaveData) {
  const state = {
    playTimeSeconds: { val: 0 },
    playerName: { val: 'GOLD' },
    playerGender: { val: 'BOY' as const },
    rivalName: { val: 'SILVER' },
    playerParty: [] as PokemonInstance[],
    playerBox: [] as PokemonInstance[],
    boxManager: new StorageManager(),
    gameOptions: SaveManager.getDefaultOptions(),
    inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] },
    defeatedTrainers: new Set<string>(),
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    overworldItemManager: { setCollectedFlags: () => {}, setFruitTreePicks: () => {} },
    missionManager: { deserialize: () => {}, reconcileStarterState: () => {} },
    gameClock: { playerSpeed: 1, battleSpeed: 1 },
    roamingManager: { hydrateRoamers: () => {}, awakenBeasts: () => {}, sleepBeasts: () => {}, getAllRoamers: () => [] },
  };
  SaveStateReconciler.hydrateGameState(save, state);
  return state;
}

/** Opens the Start menu, clicks POKéDEX and the OWNED filter; returns each listed row. */
function ownedInPokedex(caught: Set<string>) {
  const { doc } = installMockDomGlobals();
  const container = doc.createElement('div');
  container.id = 'modal-container';
  doc.body.appendChild(container);
  doc.register(container);
  const menu = new StartMenuUI(
    'modal-container',
    {
      getTrainerName: () => 'GOLD', getMoney: () => 0, getBadges: () => [], getPartyCount: () => 1,
      getCaughtCount: () => caught.size, getCaughtSpeciesIds: () => caught, getSeenSpeciesIds: () => caught,
      getKeyItems: () => [], getPlayTimeSeconds: () => 0, getMapName: () => 'Violet City',
    },
    { onOpenParty: vi.fn(), onOpenBag: vi.fn(), onOpenPokegear: vi.fn(), onSaveGame: vi.fn(async () => {}) }
  );
  menu.open();
  doc.getElementById('start-opt-pokedex')!.click();
  const modal = doc.getElementById('pokedex-modal')!;
  modal.querySelector('#dex-filter-caught')!.click();
  return modal
    .querySelector('#dex-roster-list')!
    .querySelectorAll('button[data-dex-id]')
    .map((row) => ({ id: row.getAttribute('data-dex-id'), label: row.getAttribute('aria-label') }));
}

describe('species ids with punctuation', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size; },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('covers the five punctuated species', () => {
    expect(PUNCTUATED.map((s) => s.id).sort()).toEqual(['farfetchd', 'hooh', 'mrmime', 'nidoranf', 'nidoranm']);
  });

  it.each(PUNCTUATED)('$name: an old save loads it under $id, owned in the Pokédex with its sprite', async ({ id, name, legacy }) => {
    for (const legacyId of legacy) {
      const save = makeSave({
        party: [old(id, legacyId)],
        box: [old(id, legacyId)],
        seenSpecies: [legacyId],
        caughtSpecies: [legacyId],
        dayCare: {
          slot1: { pokemon: old(id, legacyId), depositLevel: 20, initialExp: 0, stepsWalked: 0 },
          slot2: null, hasEgg: true, eggSpeciesId: legacyId, stepCounter: 0,
        },
      });
      localStorage.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(save));
      const loaded = (await new SaveManager().loadGame())!;
      expect(loaded.dayCare!.slot1!.pokemon.speciesId, legacyId).toBe(id);
      expect(loaded.dayCare!.eggSpeciesId, legacyId).toBe(id);

      const state = hydrate(loaded);
      expect(state.playerParty.map((p) => p.speciesId), legacyId).toEqual([id]);
      expect(state.playerBox.map((p) => p.speciesId), legacyId).toEqual([id]);
      expect([...state.seenSpecies], legacyId).toEqual([id]);
      expect([...state.caughtSpecies], legacyId).toEqual([id]);
      expect(state.storyFlags.has('EVENT_CAUGHT_HO_OH'), legacyId).toBe(id === 'hooh');

      const rows = ownedInPokedex(state.caughtSpecies);
      expect(rows.map((r) => r.id), legacyId).toEqual([id]);
      expect(rows[0].label).toContain(`${name}, Caught`);
      expect(fs.existsSync(path.resolve('public/assets/sprites/pokemon', `${id}_front.png`))).toBe(true);
    }
  });

  describe('Ho-Oh through the real battle', () => {
    let doc: MockDocument;
    let battleHUD: BattleHUD;

    beforeEach(() => {
      ({ doc } = installMockDomGlobals());
      (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
      resetDefaultContainers(doc);
      battleHUD = new BattleHUD('battle-hud-container');
      vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
      vi.spyOn(Math, 'random').mockReturnValue(0.999);
    });

    function makeContext() {
      const mapManager = new MapManager();
      mapManager.registerMap(readMap('tin_tower_roof'));
      mapManager.setCurrentMap('tin_tower_roof');
      const noop = vi.fn();
      const anim = vi.fn(async () => {});
      const party = [PokemonFactory.create('blastoise', 100, ['surf'])];
      return {
        setGameState: vi.fn(),
        overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
        itemfinderHUD: { suspend: noop, resume: noop },
        player: { isMoving: false, progress: 0, x: 9, y: 6, direction: 'UP' },
        audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop, playSfx: noop },
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        playerParty: party,
        playerBox: [],
        setPlayerBox: noop,
        healPlayerParty: noop,
        battleHUD,
        battleRenderer: {
          setSpeedMultiplier: noop, startBattle: anim, animateThrowBall: anim, animateShake: anim,
          animateAttack: anim, animateDamage: anim, animateFaint: anim, animateStatChange: anim,
          endBattle: noop,
        } as any,
        inventory: { money: 0, items: {}, balls: { 'master-ball': 1 }, badges: [], berries: {}, keyItems: ['rainbow_wing'] } as any,
        gameClock: new GameClock(),
        gameOptions: {},
        eventBus: { emit: noop },
        mapManager,
        boxManager: { flatten: () => [], deposit: noop, getBox: noop } as any,
        storyFlags: new Set<string>(),
        bugContestManager: { state: { isActive: false } } as any,
        roamingManager: { markCaught: noop, markDefeated: noop, getAllRoamers: () => [] } as any,
        missionManager: {} as any,
        playerName: 'GOLD',
        cycleBattleSpeed: () => 1,
        saveCurrentGame: vi.fn(),
        respawnAtLastPokecenter: anim,
        promptBugContestSpecimenSwap: noop,
        playEvolutionScene: vi.fn(async () => ({ evolved: false })),
        openMoveReplacementModal: vi.fn(async () => null),
      } satisfies BattleSessionContext;
    }

    const findIn = (el: any, match: (c: any) => boolean): any => {
      for (const child of el.children) {
        const found = match(child) ? child : findIn(child, match);
        if (found) return found;
      }
      return undefined;
    };

    /** Catches with the Master Ball from the Bag, or knocks out with the FIGHT menu, by clicks. */
    function play(outcome: 'caught' | 'defeated') {
      const hud = battleHUD as any;
      if (outcome === 'caught') {
        hud.rootElement.querySelector('#btn-bag').click();
        findIn(hud.bagMenu, (c) => c.className === 'battle-bag-tab-balls').click();
        findIn(hud.bagMenu, (c) => c.getAttribute('data-ball-id') === 'master-ball').click();
      } else {
        hud.rootElement.querySelector('#btn-fight').click();
        findIn(hud.rootElement, (c) => c.id === 'move-btn-0').click();
      }
    }

    function checkAftermath(ctx: ReturnType<typeof makeContext>, outcome: 'caught' | 'defeated') {
      const caught = outcome === 'caught';
      expect(HO_OH_FLAGS.map((f) => ctx.storyFlags.has(f))).toEqual([true, true, caught]);
      expect(ctx.seenSpecies.has('hooh')).toBe(true);
      expect(ctx.caughtSpecies.has('hooh')).toBe(caught);
      expect(ctx.playerParty.some((p) => p.speciesId === 'hooh')).toBe(caught);

      // Later checks: the roof is empty and stays quiet
      expect(isNpcActiveForStoryFlags('ho_oh_boss', ctx.storyFlags)).toBe(false);
      const openDialogue = vi.fn();
      handleHoOhBoss({} as any, readMap('tin_tower_roof'), { ...ctx, openDialogue } as any);
      expect(openDialogue.mock.calls[0][0][0]).toContain('A serene calm');

      expect(ownedInPokedex(ctx.caughtSpecies).map((r) => r.id)).toEqual(caught ? ['hooh'] : []);
    }

    it.each(['caught', 'defeated'] as const)('%s, with no scripted end-of-battle handler', async (outcome) => {
      const ctx = makeContext();
      const hoOh = PokemonFactory.create('ho-oh', 60);
      if (outcome === 'defeated') hoOh.currentHp = 1;
      await BattleSessionController.runBattleSession(ctx, hoOh, {});
      play(outcome);
      await vi.waitFor(() => expect(ctx.setGameState).toHaveBeenLastCalledWith('OVERWORLD'));
      checkAftermath(ctx, outcome);
    });

    it.each(['caught', 'defeated'] as const)('%s, started from the Tin Tower roof', async (outcome) => {
      const ctx = makeContext();
      let started: Promise<void> | undefined;
      handleHoOhBoss({} as any, readMap('tin_tower_roof'), {
        ...ctx,
        openDialogue: (_pages: string[], _speaker?: string, done?: () => void) => done?.(),
        triggerBattle: (foe: PokemonInstance, options: TriggerBattleOptions) => {
          if (outcome === 'defeated') foe.currentHp = 1;
          started = BattleSessionController.runBattleSession(ctx, foe, options);
        },
        renderMap: vi.fn(),
        showToast: vi.fn(),
      } as any);
      await started;
      play(outcome);
      await vi.waitFor(() => expect(ctx.setGameState).toHaveBeenLastCalledWith('OVERWORLD'));
      checkAftermath(ctx, outcome);
    });

    it('a caught Ho-Oh in the party opens the Ruins of Alph wall, even from an old save', () => {
      for (const speciesId of ['hooh', 'ho-oh', 'ho_oh']) {
        const storyFlags = new Set<string>();
        const map = readMap('ruins_of_alph_ho_oh_chamber');
        const ctx: any = {
          playerName: 'GOLD', storyFlags, defeatedTrainers: new Set(),
          inventory: { items: {}, balls: {}, keyItems: [], tms: [], badges: [] },
          playerParty: [old('hooh', speciesId)],
          openDialogue: (_p: string[], _s?: string, done?: () => void) => done?.(),
          showToast: vi.fn(), saveCurrentGame: vi.fn(), triggerBattle: vi.fn(),
          mapManager: { getCurrentMap: () => map, checkBgEvent: () => undefined },
          player: { x: 4, y: 3, direction: 'UP' },
        };
        FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 4, 2);
        expect(storyFlags.has('ruins_ho_oh_vault_opened'), speciesId).toBe(true);
      }
    });

    it('a save that already holds a caught Ho-Oh without its flags gets them on load', () => {
      const state = hydrate(makeSave({ party: [PokemonFactory.create('ho-oh', 60)] }));
      expect(HO_OH_FLAGS.every((f) => state.storyFlags.has(f))).toBe(true);
    });
  });
});
