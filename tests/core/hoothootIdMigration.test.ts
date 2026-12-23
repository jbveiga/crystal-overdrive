import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Dex } from '@pkmn/dex';
import { SaveManager, LEGACY_STORAGE_KEYS, type SaveData } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { createNewBarkToSproutTowerNpcs } from '../../src/world/npcs/newBarkToSproutTowerNpcs';
import { JOHTO_DEX_SPECIES, getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { StorageManager } from '../../src/world/StorageManager';
import { installMockDomGlobals } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const partiesAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__trainers__parties.asm');

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    m,
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

function makeLegacyHoothoot(level: number, speciesId = 'hoot-hoot') {
  const mon = PokemonFactory.create('hoothoot', level);
  mon.speciesId = speciesId;
  return mon;
}

function makeSave(over: Partial<SaveData> = {}): SaveData {
  return {
    version: 1,
    timestamp: 100,
    player: {
      name: 'GOLD',
      gender: 'BOY',
      trainerId: 12345,
      mapId: 'violet_city',
      x: 10,
      y: 10,
      direction: 'DOWN',
      speedMultiplier: 1,
      badges: [],
      money: 3000,
    },
    party: [],
    inventory: { balls: {}, items: {}, tms: [] },
    roamers: [],
    defeatedTrainers: [],
    storyFlags: [],
    ...over,
  };
}

function parseTrainerPartyFromAsm(asm: string, label: string): Array<{ level: number; species: string }> {
  const idx = asm.indexOf(`db "${label}@"`);
  if (idx === -1) throw new Error(`Missing trainer ${label} in parties.asm`);
  const lines = asm.slice(idx).split('\n').slice(1);
  const party: Array<{ level: number; species: string }> = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('db -1')) break;
    const match = trimmed.match(/^db\s+(\d+),\s+([A-Z0-9_]+)/);
    if (match) party.push({ level: Number(match[1]), species: match[2] });
  }
  return party;
}

describe('Canonical hoothoot ID and legacy hoot-hoot save migration', () => {
  let ls: ReturnType<typeof fakeLocalStorage>;

  beforeEach(() => {
    ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses canonical hoothoot for Sprout Tower sage_troy and elder_li matching pokecrystal parties.asm and builds working battles', () => {
    const asm = fs.readFileSync(partiesAsmPath, 'utf8');
    const sprout3f = createNewBarkToSproutTowerNpcs().sprout_tower_3f;
    const lead = PokemonFactory.create('cyndaquil', 15);

    const cases = [
      { id: 'sage_troy', asmLabel: 'TROY', expectedSpecies: ['BELLSPROUT', 'HOOTHOOT'], hoothootLevel: 7 },
      { id: 'elder_li', asmLabel: 'LI', expectedSpecies: ['BELLSPROUT', 'BELLSPROUT', 'HOOTHOOT'], hoothootLevel: 10 },
    ];

    for (const c of cases) {
      const asmParty = parseTrainerPartyFromAsm(asm, c.asmLabel);
      expect(asmParty.map((m) => m.species)).toEqual(c.expectedSpecies);
      const npc = sprout3f.find((n) => n.id === c.id);
      expect(npc).toBeDefined();
      expect(npc!.trainerTeam?.some((m) => m.speciesId === 'hoot-hoot')).toBe(false);
      const team = BattleController.buildTrainerTeamInstances(npc!);
      const owl = team.find((p) => p.speciesId === 'hoothoot');
      expect(owl).toBeDefined();
      expect(owl!.level).toBe(c.hoothootLevel);
      const battle = new BattleStateMachine({ ...lead, currentHp: lead.stats.hp }, owl!);
      expect(battle.enemyPokemon.speciesId).toBe('hoothoot');
      expect(battle.enemyPokemon.nickname).toBe('Hoothoot');
    }
  });

  it('keeps JOHTO_DEX_SPECIES free of hoot-hoot and uses canonical hoothoot (pinning pre-existing ho-oh)', () => {
    const nonCanonical = JOHTO_DEX_SPECIES.filter((entry) => {
      const sp = Dex.species.get(entry.id);
      return !sp.exists || sp.id !== entry.id;
    }).map((e) => e.id);
    // ho-oh is pre-existing and logged in OPEN_ITEMS.md (out of scope for hoothoot rename).
    expect(nonCanonical).toEqual(['ho-oh']);
    expect(JOHTO_DEX_SPECIES.some((e) => e.id === 'hoothoot')).toBe(true);
    expect(JOHTO_DEX_SPECIES.some((e) => e.id === 'hoot-hoot')).toBe(false);
    expect(getCompleteDexSpecies().some((e) => e.id === 'hoothoot')).toBe(true);
  });

  it('migrates legacy hoot-hoot in party, legacy box, storage boxes, seenSpecies, and caughtSpecies on SaveManager.loadGame()', async () => {
    const legacySave = makeSave({
      party: [makeLegacyHoothoot(5, 'hoot-hoot'), makeLegacyHoothoot(8, 'HOOT-HOOT')],
      box: [makeLegacyHoothoot(4, 'hoot-hoot')],
      seenSpecies: ['cyndaquil', 'hoot-hoot', 'hoothoot', 'HOOT-HOOT'],
      caughtSpecies: ['hoot-hoot', 'cyndaquil', 'hoothoot'],
    });
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(legacySave));

    const loaded = await new SaveManager().loadGame();
    expect(loaded).not.toBeNull();
    expect(loaded!.party.map((p) => p.speciesId)).toEqual(['hoothoot', 'hoothoot']);
    const flatStorage = StorageManager.flattenStorage(loaded!.storage!);
    expect(flatStorage.map((p) => p.speciesId)).toEqual(['hoothoot']);
    expect(loaded!.seenSpecies).toEqual(['cyndaquil', 'hoothoot']);
    expect(loaded!.caughtSpecies).toEqual(['hoothoot', 'cyndaquil']);

    const preview = await new SaveManager().getSavePreview();
    expect(preview).not.toBeNull();
    expect(preview!.partyLeadSpeciesId).toBe('hoothoot');
    expect(preview!.pokedexCount).toBe(2);

    // Also verify storage.boxes path directly
    ls.clear();
    const storage = StorageManager.createDefaultStorage([makeLegacyHoothoot(12, 'hoot-hoot')]);
    const storageSave = makeSave({
      party: [makeLegacyHoothoot(6, 'hoot-hoot')],
      storage,
      seenSpecies: ['hoot-hoot'],
      caughtSpecies: ['hoot-hoot'],
    });
    ls.setItem(LEGACY_STORAGE_KEYS[0], JSON.stringify(storageSave));
    const loadedStorage = await new SaveManager().loadGame();
    expect(loadedStorage!.party[0].speciesId).toBe('hoothoot');
    expect(StorageManager.flattenStorage(loadedStorage!.storage!).map((p) => p.speciesId)).toEqual(['hoothoot']);
    expect(loadedStorage!.seenSpecies).toEqual(['hoothoot']);
    expect(loadedStorage!.caughtSpecies).toEqual(['hoothoot']);
  });

  it('hydrates an un-migrated hoot-hoot save via SaveStateReconciler and shows HOOTHOOT as owned in the rendered Pokédex modal', () => {
    const oldSave = makeSave({
      party: [makeLegacyHoothoot(5, 'hoot-hoot')],
      box: [makeLegacyHoothoot(7, 'hoot-hoot')],
      seenSpecies: ['hoot-hoot'],
      caughtSpecies: ['hoot-hoot'],
    });
    const seenSpecies = new Set<string>();
    const caughtSpecies = new Set<string>();
    const playerParty: ReturnType<typeof PokemonFactory.create>[] = [];
    const playerBox: ReturnType<typeof PokemonFactory.create>[] = [];
    const boxManager = new StorageManager();

    SaveStateReconciler.hydrateGameState(oldSave, {
      playTimeSeconds: { val: 0 },
      playerName: { val: 'GOLD' },
      playerGender: { val: 'BOY' },
      rivalName: { val: 'SILVER' },
      playerParty,
      playerBox,
      boxManager,
      gameOptions: SaveManager.getDefaultOptions(),
      inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 3000, badges: [] },
      defeatedTrainers: new Set(),
      storyFlags: new Set(),
      seenSpecies,
      caughtSpecies,
      overworldItemManager: { setCollectedFlags: () => {}, setFruitTreePicks: () => {} },
      missionManager: { deserialize: () => {}, reconcileStarterState: () => {} },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      roamingManager: { hydrateRoamers: () => {}, awakenBeasts: () => {}, sleepBeasts: () => {}, getAllRoamers: () => [] },
    });

    expect(playerParty.map((p) => p.speciesId)).toEqual(['hoothoot']);
    expect(playerBox.map((p) => p.speciesId)).toEqual(['hoothoot']);
    expect(seenSpecies.has('hoothoot')).toBe(true);
    expect(seenSpecies.has('hoot-hoot')).toBe(false);
    expect(caughtSpecies.has('hoothoot')).toBe(true);
    expect(caughtSpecies.has('hoot-hoot')).toBe(false);

    // Mount the real StartMenuUI Pokédex modal and click Hoothoot in the roster
    const { doc } = installMockDomGlobals();
    const modalContainer = doc.createElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    const menu = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 3000,
        getBadges: () => [],
        getPartyCount: () => playerParty.length,
        getCaughtCount: () => caughtSpecies.size,
        getCaughtSpeciesIds: () => caughtSpecies,
        getSeenSpeciesIds: () => seenSpecies,
        getKeyItems: () => [],
        getPlayTimeSeconds: () => 0,
        getMapName: () => 'Violet City',
      },
      {
        onOpenParty: vi.fn(),
        onOpenBag: vi.fn(),
        onOpenPokegear: vi.fn(),
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );

    menu.open();
    const dexMenuBtn = doc.getElementById('start-opt-pokedex');
    expect(dexMenuBtn).not.toBeNull();
    dexMenuBtn!.click();
    const pokedexModal = doc.getElementById('pokedex-modal');
    expect(pokedexModal).not.toBeNull();
    expect(pokedexModal!.style.display).toBe('flex');
    const seenPill = doc.getElementById('dex-seen-pill');
    const ownedPill = doc.getElementById('dex-owned-pill');
    expect(seenPill?.textContent).toContain('SEEN: 1 / 251');
    expect(ownedPill?.textContent).toContain('OWNED: 1 / 251');

    const filterCaught = pokedexModal!.querySelector('#dex-filter-caught');
    expect(filterCaught).not.toBeNull();
    filterCaught!.click();

    const rosterList = pokedexModal!.querySelector('#dex-roster-list');
    expect(rosterList).not.toBeNull();
    const hoothootRow = rosterList!
      .querySelectorAll('button[data-dex-id]')
      .find((el) => el.getAttribute('data-dex-id') === 'hoothoot');
    expect(hoothootRow).toBeDefined();
    expect(hoothootRow!.getAttribute('aria-label')).toBe('#163 Hoothoot, Caught');
    hoothootRow!.click();
    const stageName = doc.getElementById('dex-stage-name');
    const stageStatus = doc.getElementById('dex-stage-status');
    expect(stageName?.textContent).toBe('HOOTHOOT');
    expect(stageStatus?.textContent).toContain('CAUGHT');
  });
});
