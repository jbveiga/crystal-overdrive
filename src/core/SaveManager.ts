/**
 * @fileoverview SaveManager domain module implementation.
 * @module core/SaveManager
 * @role SaveManager Component
 * @exports SaveData, LEGACY_STORAGE_KEYS, STARTER_LINEAGE_MAP
 * @layer core
 * @sections L1-15: Micro-Header & Imports | L16-362: Implementation | L363-725: Handlers & Exports
 */

import { openDB, type IDBPDatabase } from 'idb';
import type { DigWarp } from './digWarp';
import type {
  PokemonInstance,
  RoamerState,
  SpeedMultiplier,
  Direction,
  PokeballId,
  MedicineId,
  PlayerGender,
  GameOptions,
  SavePreview,
  SerializedMissionState,
  PokemonStorageState,
} from '../types/game';
import { StorageManager } from '../world/StorageManager';
import type { DayCareState } from '../world/DayCareManager';
import { deduplicateAndSortTms } from './tmIds';
import { stripMarkupDeep } from './textSanitizer';
import type { KurtCraftingOrder } from '../world/KurtCraftingManager';
import type { BugContestLeaderboardEntry } from '../world/BugContestManager';
import { SaveStateReconciler, normalizeLegacySpeciesIds } from './SaveStateReconciler';
import { signSaveData, verifySaveEnvelope } from './SaveIntegrity';

const isSpeed = (v: unknown): v is SpeedMultiplier => v === 1 || v === 2 || v === 3 || v === 4;
const isPlainObject = (v: unknown): v is Record<string, any> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const clampNonNegativeInt = (v: unknown, fallback: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(0, Math.floor(v));
};
const sanitizePokemonLevels = (list: Array<PokemonInstance | null | undefined>): void => {
  for (const p of list) {
    if (!p || typeof p !== 'object') continue;
    if (typeof p.level !== 'number' || !Number.isFinite(p.level)) {
      p.level = 5;
    } else {
      p.level = Math.max(1, Math.min(100, Math.floor(p.level)));
    }
  }
};

export interface SaveData {
  /** Where Escape Rope leads (absent in older saves). */
  digWarp?: DigWarp | null;
  version: number;
  timestamp: number;
  playTimeSeconds?: number;
  player: {
    name: string;
    gender: PlayerGender;
    trainerId?: number;
    mapId: string;
    x: number;
    y: number;
    direction: Direction;
    speedMultiplier: SpeedMultiplier;
    battleSpeedMultiplier?: SpeedMultiplier;
    badges: string[];
    money: number;
    rivalName?: string;
  };
  rivalName?: string;
  party: PokemonInstance[];
  box?: PokemonInstance[];
  storage?: PokemonStorageState;
  inventory: {
    balls: Partial<Record<PokeballId, number>>;
    items?: Partial<Record<MedicineId, number>>;
    tms: string[];
    berries?: Partial<Record<string, number>>;
    keyItems?: string[];
  };
  roamers: RoamerState[];
  defeatedTrainers: string[];
  visitedMaps?: string[];
  storyFlags?: string[];
  seenSpecies?: string[];
  caughtSpecies?: string[];
  options?: GameOptions;
  missions?: Record<string, SerializedMissionState>;
  collectedItems?: string[];
  collectedItemFlags?: string[];
  harvestedFruitTrees?: string[];
  fruitTreePicks?: Record<string, number>;
  dayCare?: DayCareState;
  kurtCraftingOrder?: KurtCraftingOrder;
  bugContestRecords?: BugContestLeaderboardEntry[];
}
const DB_NAME = 'crystal-overdrive-db';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const SAVE_KEY = 'main-save';
export const LEGACY_STORAGE_KEYS = [
  'crystal-overdrive-save',
  'crystal_overdrive_save',
  'main-save',
  'saveData',
];
export const STARTER_LINEAGE_MAP: Readonly<Record<string, 'cyndaquil' | 'totodile' | 'chikorita'>> = {
  cyndaquil: 'cyndaquil',
  quilava: 'cyndaquil',
  typhlosion: 'cyndaquil',
  totodile: 'totodile',
  croconaw: 'totodile',
  feraligatr: 'totodile',
  chikorita: 'chikorita',
  bayleef: 'chikorita',
  meganium: 'chikorita',
};
const LOCATION_NAME_TABLE: Record<string, string> = {
  new_bark_town: 'New Bark Town',
  players_house_1f: "Player's House",
  players_house_2f: "Player's Room",
  players_neighbors_house: "Neighbor's House",
  elms_lab: "Elm's Lab",
  elms_house: "Elm's House",
  route_29: 'Route 29',
  cherrygrove_city: 'Cherrygrove City',
  cherrygrove_mart: 'Cherrygrove Mart',
  cherrygrove_poke_center: 'Cherrygrove Poké Center',
  guide_gents_house: "Guide Gent's House",
  cherrygrove_gym_speech_house: 'Cherrygrove Gym Speech House',
  cherrygrove_evolution_speech_house: 'Cherrygrove Evolution House',
  route_30: 'Route 30',
  mr_pokemons_house: "Mr. Pokémon's House",
  route_30_berry_house: 'Route 30 Berry House',
  route_31: 'Route 31',
  violet_city: 'Violet City',
  violet_mart: 'Violet Mart',
  violet_poke_center: 'Violet Poké Center',
  earls_pokemon_academy: "Earl's Pokémon Academy",
  violet_nickname_speech_house: 'Violet Nickname House',
  violet_kyles_house: "Kyle's House",
  route_31_violet_gate: 'Route 31 Violet Gate',
  sprout_tower_1f: 'Sprout Tower 1F',
  sprout_tower_2f: 'Sprout Tower 2F',
  sprout_tower_3f: 'Sprout Tower 3F',
  violet_gym: 'Violet Gym',
};
export type BootLoadRepair = 'corrupt_save_discarded' | 'unknown_map_fallback';

/**
 * Formats recorded boot load repairs into a single plain player-facing toast message,
 * or null when the save loaded cleanly with no repairs.
 */
export function formatBootLoadRepairToast(repairs: readonly BootLoadRepair[]): string | null {
  const unique = new Set(repairs);
  const parts: string[] = [];
  if (unique.has('corrupt_save_discarded')) {
    parts.push('Saved game could not be read and was discarded.');
  }
  if (unique.has('unknown_map_fallback')) {
    parts.push('Saved location was not found; returned to New Bark Town.');
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

export class SaveManager {
  private dbPromise: Promise<IDBPDatabase> | null = null;
  private memoryStore: Map<string, SaveData> = new Map();
  private saveQueue: Promise<void> = Promise.resolve();
  private lastLoadRepairs: BootLoadRepair[] = [];

  public getLastLoadRepairs(): BootLoadRepair[] {
    return [...this.lastLoadRepairs];
  }
  constructor() {
    if (typeof indexedDB !== 'undefined') {
      this.dbPromise = openDB(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        },
      });
    }
  }

  /**
   * Returns canonical default GameOptions (Ticket 4.1 & TICKET-KEY-ITEMS-UNBOUND-01).
   */
  public static getDefaultOptions(): GameOptions {
    return {
      soundVolume: 0.7, bgmVolume: 0.7, muted: false, textSpeed: 'MID', battleStyle: 'SHIFT',
      battleAnimations: true, playerSpeedDefault: 3, battleSpeedMultiplier: 1, touchControlStyle: 'DPAD',
      gamepadActive: false, expShare: 'CAPPED', encounterRateMode: 'NORMAL', autoHm: true,
      crtScanlines: false, gbcPalette: 'VIBRANT', lowHpBeepEnabled: true, chiptuneMode: false,
    };
  }

  /**
   * Defensively normalizes user options against canonical defaults.
   */
  public static normalizeOptions(
    raw?: Partial<GameOptions> | null,
    player?: Partial<SaveData['player']> | null
  ): GameOptions {
    const def = SaveManager.getDefaultOptions();
    const r = raw && typeof raw === 'object' ? raw : {};
    const cv = (v: any, d: number): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };
    const pick = <T>(v: any, valid: T[], d: T): T => (valid.includes(v) ? v : d);
    const b = (v: any, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
    const pSpeed = isSpeed(r.playerSpeedDefault) ? r.playerSpeedDefault! : isSpeed(player?.speedMultiplier) ? player!.speedMultiplier! : def.playerSpeedDefault;
    const bSpeed = isSpeed(r.battleSpeedMultiplier) ? r.battleSpeedMultiplier! : isSpeed(player?.battleSpeedMultiplier) ? player!.battleSpeedMultiplier! : def.battleSpeedMultiplier!;
    return {
      soundVolume: cv(r.soundVolume, def.soundVolume), bgmVolume: cv(r.bgmVolume, def.bgmVolume), muted: b(r.muted, def.muted!),
      textSpeed: pick(r.textSpeed, ['SLOW', 'MID', 'FAST', 'INSTANT'], def.textSpeed),
      battleStyle: pick(r.battleStyle, ['SHIFT', 'SET'], def.battleStyle!),
      battleAnimations: b(r.battleAnimations, def.battleAnimations),
      playerSpeedDefault: pSpeed as SpeedMultiplier, battleSpeedMultiplier: bSpeed as SpeedMultiplier,
      touchControlStyle: pick(r.touchControlStyle, ['DPAD', 'JOYSTICK'], def.touchControlStyle!),
      gamepadActive: b(r.gamepadActive, def.gamepadActive!), expShare: pick(r.expShare, ['OFF', 'ALL', 'CAPPED'], def.expShare!),
      encounterRateMode: pick(r.encounterRateMode, ['NORMAL', 'RELAXED', 'CLASSIC'], def.encounterRateMode!),
      autoHm: b(r.autoHm, def.autoHm!), crtScanlines: b(r.crtScanlines, def.crtScanlines!),
      gbcPalette: pick(r.gbcPalette, ['VIBRANT', 'POCKET', 'DMG', 'NIGHT'], def.gbcPalette!),
      lowHpBeepEnabled: b(r.lowHpBeepEnabled, def.lowHpBeepEnabled!), chiptuneMode: b(r.chiptuneMode, def.chiptuneMode!),
    };
  }

  /**
   * Generates a canonical 16-bit player Trainer ID in [0, 65535].
   */
  public static generateTrainerId(): number {
    return Math.floor(Math.random() * 65536);
  }

  /**
   * Returns a valid integer Trainer ID in [0, 65535], or generates a new one if missing/invalid.
   */
  public static normalizeTrainerId(value: unknown): number {
    if (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 65535
    ) {
      return value;
    }
    return SaveManager.generateTrainerId();
  }

  /**
   * Returns a fresh, pristine SaveData structure for a new game adventure (Ticket 4.3).
   */
  public static createFreshSaveData(name: string, gender: PlayerGender): SaveData {
    return {
      version: 1,
      timestamp: Date.now(),
      playTimeSeconds: 0,
      player: {
        name,
        gender,
        trainerId: SaveManager.generateTrainerId(),
        mapId: 'players_house_2f',
        x: 7,
        y: 1,
        direction: 'DOWN',
        speedMultiplier: 3,
        battleSpeedMultiplier: 1,
        badges: [],
        money: 3000,
        rivalName: 'SILVER',
      },
      rivalName: 'SILVER',
      party: [],
      storage: StorageManager.createDefaultStorage(),
      inventory: {
        balls: {
          'quick-ball': 5,
          'fast-ball': 5,
          'net-ball': 5,
          'ultra-ball': 10,
          'great-ball': 15,
          'poke-ball': 30,
          'master-ball': 1,
        },
        items: {
          potion: 5,
          'super-potion': 2,
          antidote: 3,
          'parlyz-heal': 2,
          awakening: 2,
          revive: 1,
        },
        berries: {},
        tms: ['TM54', 'TM73', 'TM99'],
        keyItems: [],
      },
      roamers: [],
      defeatedTrainers: [],
      storyFlags: [],
      collectedItems: [],
      collectedItemFlags: [],
      harvestedFruitTrees: [],
      fruitTreePicks: {},
      seenSpecies: [],
      options: SaveManager.getDefaultOptions(),
    };
  }

  /**
   * Formats total elapsed seconds into canonical `"HH:MM:ss"` (e.g. `0` -> `"00:00:00"`, `65` -> `"00:01:05"`, `3665` -> `"01:01:05"`).
   */
  public static formatPlayTime(seconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(seconds || 0));
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const secs = safeSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  /**
   * Resolves a human-readable location title from a `mapId`.
   */
  public static formatLocationName(mapId?: string): string {
    if (!mapId) return 'New Bark Town';
    if (LOCATION_NAME_TABLE[mapId]) {
      return LOCATION_NAME_TABLE[mapId];
    }
    return mapId
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Reconciles legacy save states where the player already owns a starter (or party Pokémon)
   * from an earlier game version but lacks 'starter_chosen' / 'starter_<species>' in storyFlags.
   */
  public static reconcileStarterFlags(save: SaveData): void {
    if (!save) return;
    save.storyFlags = Array.isArray(save.storyFlags) ? save.storyFlags : [];

    // 1. Gather all candidate Pokémon from party, box, and storage boxes
    const candidatePkmn: Array<{ speciesId?: string; isEgg?: boolean }> = [];
    if (Array.isArray(save.party)) {
      for (const p of save.party) {
        if (p && typeof p === 'object') candidatePkmn.push(p);
      }
    }
    if (Array.isArray(save.box)) {
      for (const p of save.box) {
        if (p && typeof p === 'object') candidatePkmn.push(p);
      }
    }
    if (save.storage && Array.isArray(save.storage.boxes)) {
      for (const b of save.storage.boxes) {
        if (b && Array.isArray(b.pokemon)) {
          for (const p of b.pokemon) {
            if (p && typeof p === 'object') candidatePkmn.push(p);
          }
        }
      }
    }

    const nonEggPkmn = candidatePkmn.filter((p) => Boolean(p && !p.isEgg && p.speciesId));
    if (nonEggPkmn.length === 0 && (!Array.isArray(save.party) || save.party.length === 0)) {
      return;
    }

    // 2. Check for starter lineage
    let baseStarter: 'cyndaquil' | 'totodile' | 'chikorita' | undefined;
    for (const p of nonEggPkmn) {
      const sid = (p.speciesId || '').toLowerCase();
      if (STARTER_LINEAGE_MAP[sid]) {
        baseStarter = STARTER_LINEAGE_MAP[sid];
        break;
      }
    }

    // Fallback: check seenSpecies
    if (!baseStarter && Array.isArray(save.seenSpecies)) {
      for (const s of save.seenSpecies) {
        const sid = (s || '').toLowerCase();
        if (STARTER_LINEAGE_MAP[sid]) {
          baseStarter = STARTER_LINEAGE_MAP[sid];
          break;
        }
      }
    }

    const hasPartyPokemon = Array.isArray(save.party) && save.party.some((p) => Boolean(p && !p.isEgg));
    if (baseStarter || hasPartyPokemon) {
      if (!save.storyFlags.includes('starter_chosen')) {
        save.storyFlags.push('starter_chosen');
      }
      if (baseStarter) {
        const hasSpecificStarter =
          save.storyFlags.includes('starter_cyndaquil') ||
          save.storyFlags.includes('starter_totodile') ||
          save.storyFlags.includes('starter_chikorita');
        if (!hasSpecificStarter) {
          save.storyFlags.push(`starter_${baseStarter}`);
        }
      }
    }
  }

  public async saveGame(data: SaveData): Promise<boolean> {
    try {
      if (!Array.isArray(data.party)) {
        data.party = [];
      }
      const legacyBox = StorageManager.sanitizeLegacyBox(data.box);
      if (!data.storage) {
        data.storage = StorageManager.createDefaultStorage(legacyBox);
      }
      delete data.box;
      StorageManager.reconcilePartyAndStorageIntegrity(data.party, data.storage);
      SaveManager.reconcileStarterFlags(data);
      data.timestamp = Date.now();
      // Synchronously clone snapshot & mirror to memoryStore + localStorage before async IndexedDB write
      const serialized = JSON.stringify(data);
      const snapshot: SaveData = JSON.parse(serialized);
      this.memoryStore.set(SAVE_KEY, snapshot);

      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('crystal-overdrive-save', serialized);
        } catch (err) {
          console.warn('Could not mirror save to localStorage:', err);
        }
      }

      if (this.dbPromise) {
        const dbPromise = this.dbPromise;
        this.saveQueue = this.saveQueue
          .catch(() => {})
          .then(async () => {
            const db = await dbPromise;
            await db.put(STORE_NAME, snapshot, SAVE_KEY);
          });
        await this.saveQueue;
      }
      return true;
    } catch (err) {
      console.error('Failed to save game to IndexedDB:', err);
      return false;
    }
  }

  public async loadGame(): Promise<SaveData | null> {
    this.lastLoadRepairs = [];
    let sawCorruptSave = false;
    try {
      await this.saveQueue.catch(() => {});
      let loaded: SaveData | null = null;
      if (this.dbPromise) {
        const db = await this.dbPromise;
        const save = await db.get(STORE_NAME, SAVE_KEY);
        if (isPlainObject(save) && isPlainObject(save.player)) {
          loaded = save as SaveData;
        } else if (save !== undefined && save !== null) {
          sawCorruptSave = true;
        } else {
          try {
            const allSaves = await db.getAll(STORE_NAME);
            const found = allSaves.find((s) => isPlainObject(s) && isPlainObject(s.player));
            if (found) loaded = found;
          } catch {
            // ignore getAll errors
          }
        }
        // Reconcile if synchronous localStorage mirror has a newer timestamp than IndexedDB
        if (typeof localStorage !== 'undefined') {
          try {
            const rawMirror = localStorage.getItem('crystal-overdrive-save');
            if (rawMirror) {
              const parsedMirror = JSON.parse(rawMirror);
              if (
                isPlainObject(parsedMirror) &&
                isPlainObject(parsedMirror.player) &&
                (!loaded || (parsedMirror.timestamp ?? 0) > (loaded.timestamp ?? 0))
              ) {
                loaded = parsedMirror as SaveData;
                await db.put(STORE_NAME, loaded, SAVE_KEY);
              }
            }
          } catch {
            // ignore mirror parse errors
          }
        }
      }
      if (!loaded && typeof localStorage !== 'undefined') {
        for (const k of LEGACY_STORAGE_KEYS) {
          const raw = localStorage.getItem(k);
          if (raw !== null) {
            try {
              const parsed = JSON.parse(raw);
              if (isPlainObject(parsed) && isPlainObject(parsed.player)) {
                loaded = parsed as SaveData;
                // Auto-migrate legacy localStorage save into IndexedDB
                if (this.dbPromise) {
                  const db = await this.dbPromise;
                  await db.put(STORE_NAME, loaded, SAVE_KEY);
                }
                break;
              }
              sawCorruptSave = true;
            } catch {
              sawCorruptSave = true;
            }
          }
        }
        if (!loaded) {
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (!key) continue;
              const raw = localStorage.getItem(key);
              if (raw && (raw.startsWith('{') || raw.startsWith('"{\\'))) {
                try {
                  const parsed = JSON.parse(raw);
                  if (isPlainObject(parsed) && isPlainObject(parsed.player) && Array.isArray(parsed.party)) {
                    loaded = parsed as SaveData;
                    if (this.dbPromise) {
                      const db = await this.dbPromise;
                      await db.put(STORE_NAME, loaded, SAVE_KEY);
                    }
                    break;
                  }
                } catch {
                  // ignore
                }
              }
            }
          } catch {
            // ignore localStorage scan errors
          }
        }
      }
      if (!loaded) {
        const memSave = this.memoryStore.get(SAVE_KEY);
        loaded = memSave ? JSON.parse(JSON.stringify(memSave)) : null;
      }
      if (!loaded && sawCorruptSave) {
        this.lastLoadRepairs.push('corrupt_save_discarded');
      }
      if (loaded) {
        loaded = stripMarkupDeep(loaded);
        try {
          if (Array.isArray(loaded.party)) {
            loaded.party = loaded.party.filter((p) => p && typeof p === 'object' && p.speciesId);
          } else {
            loaded.party = [];
          }
          sanitizePokemonLevels(loaded.party);
          const legacyBox = StorageManager.sanitizeLegacyBox(loaded.box);
          if (!loaded.storage || !Array.isArray(loaded.storage.boxes)) {
            loaded.storage = StorageManager.createDefaultStorage(legacyBox);
          }
          for (const b of loaded.storage.boxes) {
            if (b && Array.isArray(b.pokemon)) {
              sanitizePokemonLevels(b.pokemon);
            }
          }
          delete loaded.box;
          normalizeLegacySpeciesIds(loaded);
          StorageManager.reconcilePartyAndStorageIntegrity(loaded.party, loaded.storage);
          SaveManager.reconcileStarterFlags(loaded);
          if (!isPlainObject(loaded.inventory)) {
            loaded.inventory = { balls: {}, items: {}, berries: {}, tms: [], keyItems: [] };
          } else {
            if (!isPlainObject(loaded.inventory.balls)) loaded.inventory.balls = {};
            if (loaded.inventory.items !== undefined && !isPlainObject(loaded.inventory.items)) loaded.inventory.items = {};
            if (loaded.inventory.berries !== undefined && !isPlainObject(loaded.inventory.berries)) loaded.inventory.berries = {};
            if (!Array.isArray(loaded.inventory.tms)) loaded.inventory.tms = [];
            if (loaded.inventory.keyItems !== undefined && !Array.isArray(loaded.inventory.keyItems)) loaded.inventory.keyItems = [];
          }
          if (!Array.isArray(loaded.defeatedTrainers)) loaded.defeatedTrainers = [];
          if (!Array.isArray(loaded.roamers)) loaded.roamers = [];
          if (typeof loaded.player.mapId !== 'string' || !loaded.player.mapId.trim()) {
            loaded.player.mapId = 'new_bark_town';
            this.lastLoadRepairs.push('unknown_map_fallback');
          }
          if (!Array.isArray(loaded.player.badges)) loaded.player.badges = [];
          loaded.player.money = clampNonNegativeInt(loaded.player.money, 3000);
          loaded.player.x = clampNonNegativeInt(loaded.player.x, 7);
          loaded.player.y = clampNonNegativeInt(loaded.player.y, 1);
          if (loaded.playTimeSeconds !== undefined) {
            loaded.playTimeSeconds = clampNonNegativeInt(loaded.playTimeSeconds, 0);
          }
          if (typeof loaded.timestamp !== 'number' || !Number.isFinite(loaded.timestamp) || loaded.timestamp < 0) {
            loaded.timestamp = 0;
          }
          loaded.options = SaveManager.normalizeOptions(loaded.options, loaded.player);
          if (loaded.player && !loaded.player.rivalName && loaded.rivalName) {
            loaded.player.rivalName = loaded.rivalName;
          } else if (loaded.player && loaded.player.rivalName && !loaded.rivalName) {
            loaded.rivalName = loaded.player.rivalName;
          }
          // Backfill missing/invalid Trainer ID for older saves and persist so subsequent loads keep it
          const rawTrainerId = loaded.player?.trainerId;
          const hasValidTrainerId =
            typeof rawTrainerId === 'number' &&
            Number.isInteger(rawTrainerId) &&
            rawTrainerId >= 0 &&
            rawTrainerId <= 65535;
          if (!hasValidTrainerId && loaded.player) {
            loaded.player.trainerId = SaveManager.generateTrainerId();
            const migratedSnapshot: SaveData = JSON.parse(JSON.stringify(loaded));
            this.memoryStore.set(SAVE_KEY, migratedSnapshot);
            if (typeof localStorage !== 'undefined') {
              try {
                localStorage.setItem('crystal-overdrive-save', JSON.stringify(migratedSnapshot));
              } catch {
                // ignore storage mirror errors during migration
              }
            }
            if (this.dbPromise) {
              try {
                const db = await this.dbPromise;
                await db.put(STORE_NAME, migratedSnapshot, SAVE_KEY);
              } catch {
                // ignore db persist errors during migration
              }
            }
          }
          // Gen 2 has no TM70: Flash is exclusively HM05. Prune legacy duplicate.
          if (loaded.inventory && Array.isArray(loaded.inventory.tms)) {
            if (loaded.inventory.tms.includes('TM70')) {
              const hadHm05 = loaded.inventory.tms.includes('HM05');
              loaded.inventory.tms = loaded.inventory.tms.filter((id) => id !== 'TM70');
              if (!hadHm05 && loaded.storyFlags?.includes('sprout_tower_cleared')) {
                loaded.inventory.tms.push('HM05');
              }
            }
            loaded.inventory.tms = deduplicateAndSortTms(loaded.inventory.tms);
          }
        } catch (normErr) {
          console.warn('Error normalizing loaded save:', normErr);
        }
      }
      return loaded;
    } catch (err) {
      console.error('Failed to load game from IndexedDB:', err);
      return this.memoryStore.get(SAVE_KEY) || null;
    }
  }

  public async hasSave(): Promise<boolean> {
    const save = await this.loadGame();
    return !!save;
  }

  public async deleteSave(): Promise<void> {
    this.memoryStore.delete(SAVE_KEY);
    if (this.dbPromise) {
      const db = await this.dbPromise;
      await db.delete(STORE_NAME, SAVE_KEY);
    }
    if (typeof localStorage !== 'undefined') {
      for (const k of LEGACY_STORAGE_KEYS) {
        try {
          localStorage.removeItem(k);
        } catch {
          // ignore
        }
      }
    }
  }

  /**
   * Queries the active save slot and constructs a lightweight `SavePreview` summary for the Title Screen (Ticket 4.1).
   * Gracefully handles legacy save objects lacking `player.name` or `player.gender`.
   */
  public async getSavePreview(): Promise<SavePreview | null> {
    const save = await this.loadGame();
    if (!save || !save.player) {
      return null;
    }

    const playerName = save.player.name || 'GOLD';
    const gender: PlayerGender = save.player.gender || 'BOY';
    const badgeCount = Array.isArray(save.player.badges) ? save.player.badges.length : 0;
    const pokedexCount = Array.isArray(save.seenSpecies) ? save.seenSpecies.length : 0;
    const playTimeFormatted = SaveManager.formatPlayTime(save.playTimeSeconds || 0);
    const currentLocationName = SaveManager.formatLocationName(save.player.mapId);
    const leadPokemon = Array.isArray(save.party) && save.party.length > 0 ? save.party[0] : undefined;
    const rivalName = save.rivalName || save.player.rivalName || 'SILVER';

    return {
      playerName,
      gender,
      badgeCount,
      pokedexCount,
      playTimeFormatted,
      currentLocationName,
      partyLeadSpeciesId: leadPokemon?.speciesId,
      partyLeadLevel: leadPokemon?.level,
      timestamp: save.timestamp || 0,
      rivalName,
    };
  }

  public async exportSaveJson(): Promise<string> {
    const save = await this.loadGame();
    if (!save) {
      throw new Error('No save state found to export.');
    }
    const envelope = await signSaveData(save);
    return JSON.stringify(envelope, null, 2);
  }

  public async importSaveJson(rawInput: string): Promise<boolean> {
    try {
      const trimmed = (rawInput || '').trim();
      if (!trimmed) return false;
      const jsonStr = trimmed.startsWith('CRYSTAL_SAVE_V1:')
        ? decodeURIComponent(escape(atob(trimmed.slice('CRYSTAL_SAVE_V1:'.length).trim())))
        : trimmed;
      const verifyResult = await verifySaveEnvelope(jsonStr);
      if (!verifyResult.valid || !verifyResult.data) {
        console.error('Failed to import save file: signature invalid or missing:', verifyResult.error);
        return false;
      }
      const parsed: SaveData = stripMarkupDeep(verifyResult.data);
      if (!parsed.player || !parsed.party) {
        throw new Error('Invalid save file format.');
      }
      return await this.saveGame(parsed);
    } catch (err) {
      console.error('Failed to import save file:', err);
      return false;
    }
  }

  public static hydrateGameState(
    ...args: Parameters<typeof SaveStateReconciler.hydrateGameState>
  ): ReturnType<typeof SaveStateReconciler.hydrateGameState> {
    return SaveStateReconciler.hydrateGameState(...args);
  }

  public static createSaveSnapshot(params: Parameters<typeof SaveStateReconciler.createSaveSnapshot>[0]): SaveData {
    return SaveStateReconciler.createSaveSnapshot(params);
  }
}
