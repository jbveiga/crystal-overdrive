/**
 * @fileoverview SaveStateReconciler — Hydrates loaded SaveData into active world/party state and builds save snapshots.
 * @module core/SaveStateReconciler
 * @role Save State Hydration & Snapshot Builder
 * @exports SaveStateReconciler
 * @layer core
 * @sections L1-20: Micro-Header & Imports | L21-130: Game State Hydration | L131-235: Save Snapshot Builder
 */

import { openDB, type IDBPDatabase } from 'idb';
import { moveSmokeBallToItems } from './heldItems';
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
  MapData,
} from '../types/game';
import { GridPhysics, type GridEntity, type TileTypeLookup } from '../world/GridPhysics';
import { isCuttableTree } from '../world/cutTrees';
import { reopenSavedPassage } from '../world/savedPassages';
import { StorageManager } from '../world/StorageManager';
import type { DayCareState, DayCareManager } from '../world/DayCareManager';
import type { RoamingManager } from '../world/RoamingManager';
import type { BoxManager } from '../world/StorageManager';
import type { OverworldItemManager } from '../world/OverworldItemManager';
import type { KurtCraftingManager } from '../world/KurtCraftingManager';
import type { BugContestManager } from '../world/BugContestManager';
import { backfillMissionFlags } from './missionFlagBackfill';
import { MissionManager } from '../world/MissionManager';
import { deduplicateAndSortTms } from './tmIds';
import { toSpeciesId } from './speciesId';
import { ensureGender } from './gender';
import { getDigWarp, setDigWarp } from './digWarp';
import { REACHED_GOLDENROD_FLAG, getPokerusDay, hasPokerus, setPokerusDay, tickPokerus } from './pokerus';
import type { KurtCraftingOrder } from '../world/KurtCraftingManager';
import type { BugContestLeaderboardEntry } from '../world/BugContestManager';
import { SaveManager, type BootLoadRepair, type SaveData } from './SaveManager';
import { backfillSecretPotionFlags } from './secretPotionBackfill';

function normalizeSpeciesIdArray(list: string[]): string[] {
  let changed = false;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') {
      changed = true;
      continue;
    }
    const next = toSpeciesId(raw);
    if (next !== raw) changed = true;
    if (seen.has(next)) {
      changed = true;
      continue;
    }
    seen.add(next);
    out.push(next);
  }
  return changed ? out : list;
}

function normalizePokemonListSpeciesIds(list?: Array<PokemonInstance | null | undefined>): void {
  if (!Array.isArray(list)) return;
  for (const p of list) {
    if (p && typeof p === 'object' && typeof p.speciesId === 'string') {
      p.speciesId = toSpeciesId(p.speciesId);
      ensureGender(p);
    }
  }
}

export function normalizeLegacySpeciesIds(save: SaveData): void {
  if (!save) return;
  normalizePokemonListSpeciesIds(save.party);
  normalizePokemonListSpeciesIds(save.box);
  normalizePokemonListSpeciesIds([save.dayCare?.slot1?.pokemon, save.dayCare?.slot2?.pokemon]);
  if (Array.isArray(save.roamers)) normalizePokemonListSpeciesIds(save.roamers.map((r) => r?.pokemon));
  if (save.dayCare?.eggSpeciesId) save.dayCare.eggSpeciesId = toSpeciesId(save.dayCare.eggSpeciesId);
  if (save.storage && Array.isArray(save.storage.boxes)) {
    for (const box of save.storage.boxes) {
      if (box && Array.isArray(box.pokemon)) {
        normalizePokemonListSpeciesIds(box.pokemon);
      }
    }
  }
  if (Array.isArray(save.seenSpecies)) {
    save.seenSpecies = normalizeSpeciesIdArray(save.seenSpecies);
  }
  if (Array.isArray(save.caughtSpecies)) {
    save.caughtSpecies = normalizeSpeciesIdArray(save.caughtSpecies);
  }
}

/** Maps where Continue after Hall of Fame induction must spawn the player home in New Bark Town (engine/menus/intro_menu.asm). */
export const HALL_OF_FAME_RETURN_MAPS: ReadonlySet<string> = new Set(['wills_room', 'kogas_room', 'brunos_room', 'karens_room', 'lances_room', 'hall_of_fame']);

/** Maps rebuilt from their original layout: older saves may stand inside the new terrain. */
export const REBUILT_LAYOUT_MAPS: ReadonlySet<string> = new Set([
  'silver_cave_outside',
  'route_23',
  'dark_cave_violet_entrance',
  'dark_cave_blackthorn_entrance',
  'burned_tower_1f',
]);
const DIRECTIONS: readonly Direction[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];
type RescueMap = Pick<MapData, 'id' | 'width' | 'height' | 'collisionGrid' | 'warps' | 'connections' | 'sideWalls' | 'tileMap'>;

/**
 * For every passable cell, the cells one key press leads to under the walking rules of
 * `GridPhysics` (side walls, ledge hops). Water is passable (Surf); Cut trees only with `cut`.
 */
function walkingSteps(map: RescueMap, cut: boolean): number[][] {
  const { width, height, collisionGrid: grid } = map;
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const passable = (x: number, y: number) => {
    if (!inside(x, y)) return false;
    const v = grid[y * width + x];
    return v === 0 || v === 2 || v === 3 || (cut && isCuttableTree(map, x, y));
  };
  const tiles: TileTypeLookup = Object.assign((x: number, y: number) => (inside(x, y) ? grid[y * width + x] : 1), {
    sideWalls: (x: number, y: number) => (inside(x, y) ? map.sideWalls?.[y * width + x] ?? 0 : 0),
  });
  return grid.map((_, cell) => {
    const x = cell % width;
    const y = Math.floor(cell / width);
    const next: number[] = [];
    if (!passable(x, y)) return next;
    for (const direction of DIRECTIONS) {
      const { dx, dy } = GridPhysics.getDirectionDelta(direction);
      if (passable(x + dx, y + dy) && !GridPhysics.isStepWalled(x, y, dx, dy, tiles)) {
        next.push((y + dy) * width + x + dx);
        continue;
      }
      const hop = GridPhysics.resolveLedgeHopDistance({ x, y } as GridEntity, direction, dx, dy, passable, tiles);
      if (hop) next.push((y + dy * hop) * width + x + dx * hop);
    }
    return next;
  });
}

/** Warp cells, and the open cells on a connected edge (the way to and from the neighbour map). */
function exitCells(map: RescueMap): number[] {
  const { width, height, collisionGrid: grid } = map;
  const exits = map.warps.map((w) => w.y * width + w.x);
  for (const [side, link] of Object.entries(map.connections ?? {})) {
    const vertical = side === 'EAST' || side === 'WEST';
    const outward = side === 'NORTH' ? 1 : side === 'SOUTH' ? 2 : side === 'WEST' ? 4 : 8;
    // Rows or columns before the offset have no neighbour beside them.
    for (let i = Math.max(0, link?.offset ?? 0); i < (vertical ? height : width); i++) {
      const cell = vertical
        ? i * width + (side === 'EAST' ? width - 1 : 0)
        : (side === 'SOUTH' ? height - 1 : 0) * width + i;
      const v = grid[cell];
      if ((v === 0 || v === 2 || v === 3) && !((map.sideWalls?.[cell] ?? 0) & outward)) exits.push(cell);
    }
  }
  return exits;
}

/** Every cell reached from `starts`. A Set iterates entries added during the loop, so it is the BFS queue. */
function flood(starts: number[], edges: number[][]): Set<number> {
  const seen = new Set(starts);
  for (const cell of seen) for (const next of edges[cell]) seen.add(next);
  return seen;
}

export class SaveStateReconciler {
  public static hydrateGameState(
    existingSave: SaveData,
    state: {
      playTimeSeconds: { val: number };
      playerName: { val: string };
      playerGender: { val: PlayerGender };
      playerTrainerId?: { val: number };
      rivalName: { val: string };
      playerParty: PokemonInstance[];
      playerBox?: PokemonInstance[];
      boxManager?: any;
      gameOptions: GameOptions;
      inventory: {
        balls: Partial<Record<PokeballId, number>>;
        items?: Partial<Record<MedicineId, number>>;
        berries?: Partial<Record<string, number>>;
        keyItems?: string[];
        tms: string[];
        money: number;
        badges: string[];
      };
      defeatedTrainers: Set<string>;
      visitedMaps?: Set<string>;
      storyFlags: Set<string>;
      seenSpecies: Set<string>; caughtSpecies?: Set<string>;
      overworldItemManager: any;
      missionManager: any;
      gameClock: any;
      roamingManager: any;
      dayCareManager?: DayCareManager;
      kurtCraftingManager?: KurtCraftingManager;
      bugContestManager?: BugContestManager;
    }
  ): {
    mapId: string;
    x: number;
    y: number;
    direction: Direction;
    lastVisitedPokecenter: { mapId: string; x: number; y: number };
  } {
    normalizeLegacySpeciesIds(existingSave);
    setDigWarp(existingSave.digWarp);
    state.playTimeSeconds.val = existingSave.playTimeSeconds || 0;
    state.playerName.val = existingSave.player.name || 'GOLD';
    state.playerGender.val = existingSave.player.gender || 'BOY';
    if (state.playerTrainerId) {
      state.playerTrainerId.val = SaveManager.normalizeTrainerId(existingSave.player.trainerId);
    }
    state.rivalName.val = existingSave.player.rivalName || existingSave.rivalName || 'SILVER';
    const validParty = (Array.isArray(existingSave.party) ? existingSave.party : []).filter((p) => p && typeof p === 'object' && p.speciesId);
    state.playerParty.splice(0, state.playerParty.length, ...validParty);
    setPokerusDay(existingSave.pokerusDay);
    tickPokerus(state.playerParty);

    const legacyBox = StorageManager.sanitizeLegacyBox(existingSave.box);
    const storageState = existingSave.storage && Array.isArray(existingSave.storage.boxes)
      ? existingSave.storage
      : StorageManager.createDefaultStorage(legacyBox);
    StorageManager.reconcilePartyAndStorageIntegrity(state.playerParty, storageState);

    if (state.boxManager && typeof state.boxManager.setState === 'function') {
      state.boxManager.setState(storageState);
    }
    const flattenedBoxes = StorageManager.flattenStorage(storageState);
    if (state.playerBox) {
      state.playerBox.splice(0, state.playerBox.length, ...flattenedBoxes);
    }

    const normalizedOpts = SaveManager.normalizeOptions(existingSave.options, existingSave.player);
    Object.assign(state.gameOptions, normalizedOpts);
    const rawInv = existingSave.inventory && typeof existingSave.inventory === 'object' ? existingSave.inventory : undefined;
    state.inventory.balls = rawInv?.balls && typeof rawInv.balls === 'object' && !Array.isArray(rawInv.balls) ? rawInv.balls : {};
    state.inventory.items = rawInv?.items && typeof rawInv.items === 'object' && !Array.isArray(rawInv.items) ? rawInv.items : {};
    state.inventory.berries = rawInv?.berries && typeof rawInv.berries === 'object' && !Array.isArray(rawInv.berries) ? rawInv.berries : {};
    state.inventory.keyItems = Array.isArray(rawInv?.keyItems) ? rawInv.keyItems : [];
    state.inventory.tms = Array.isArray(rawInv?.tms) ? rawInv.tms : [];
    moveSmokeBallToItems(state.inventory);
    state.inventory.money = typeof existingSave.player.money === 'number' && Number.isFinite(existingSave.player.money)
      ? Math.max(0, Math.floor(existingSave.player.money))
      : 3000;
    state.inventory.badges = Array.isArray(existingSave.player.badges) ? existingSave.player.badges : [];
    state.defeatedTrainers.clear();
    if (Array.isArray(existingSave.defeatedTrainers)) existingSave.defeatedTrainers.forEach((t) => state.defeatedTrainers.add(t));
    state.storyFlags.clear();
    if (Array.isArray(existingSave.storyFlags)) existingSave.storyFlags.forEach((f) => state.storyFlags.add(f));
    state.seenSpecies.clear();
    if (Array.isArray(existingSave.seenSpecies)) existingSave.seenSpecies.forEach((s) => state.seenSpecies.add(s));
    state.caughtSpecies?.clear();
    if (state.caughtSpecies && Array.isArray(existingSave.caughtSpecies)) existingSave.caughtSpecies.forEach((s) => state.caughtSpecies!.add(s));
    const ownedSpecies = new Set<string>();
    state.playerParty.forEach((p) => {
      if (p && p.speciesId) {
        const sp = p.speciesId.toLowerCase();
        state.seenSpecies.add(p.speciesId);
        ownedSpecies.add(sp);
        state.caughtSpecies?.add(sp);
      }
    });
    flattenedBoxes.forEach((p) => {
      if (p && p.speciesId) {
        const sp = p.speciesId.toLowerCase();
        state.seenSpecies.add(p.speciesId);
        ownedSpecies.add(sp);
        state.caughtSpecies?.add(sp);
      }
    });

    // Reconcile single-encounter legendary flags from owned/caught species
    if (ownedSpecies.has('raikou') || state.caughtSpecies?.has('raikou')) {
      state.storyFlags.add('caught_raikou');
      state.storyFlags.add('EVENT_CAUGHT_RAIKOU');
    }
    if (ownedSpecies.has('entei') || state.caughtSpecies?.has('entei')) {
      state.storyFlags.add('caught_entei');
      state.storyFlags.add('EVENT_CAUGHT_ENTEI');
    }
    if (ownedSpecies.has('suicune') || state.caughtSpecies?.has('suicune')) {
      state.storyFlags.add('suicune_caught_or_defeated');
      state.storyFlags.add('EVENT_CAUGHT_SUICUNE');
      state.storyFlags.add('EVENT_FOUGHT_SUICUNE');
    }
    if (ownedSpecies.has('lugia') || state.caughtSpecies?.has('lugia')) {
      state.storyFlags.add('lugia_defeated');
      state.storyFlags.add('EVENT_FOUGHT_LUGIA');
      state.storyFlags.add('EVENT_CAUGHT_LUGIA');
    }
    if (ownedSpecies.has('hooh') || state.caughtSpecies?.has('hooh')) {
      state.storyFlags.add('ho_oh_defeated');
      state.storyFlags.add('EVENT_FOUGHT_HO_OH');
      state.storyFlags.add('EVENT_CAUGHT_HO_OH');
    }
    if (ownedSpecies.has('celebi') || state.caughtSpecies?.has('celebi')) {
      state.storyFlags.add('EVENT_FOUGHT_CELEBI');
      state.storyFlags.add('EVENT_CAUGHT_CELEBI');
    }

    // Reconcile Lake of Rage Red Gyarados & Champion Lance shoreline appearance
    const hasRedScaleInInv =
      Boolean(
        state.inventory.keyItems?.some((k) => {
          const kl = k.toLowerCase();
          return kl === 'red_scale' || kl === 'red-scale' || kl === 'red scale';
        })
      ) ||
      Boolean(((state.inventory.items ?? {}) as Record<string, number | undefined>).red_scale || ((state.inventory.items ?? {}) as Record<string, number | undefined>)['red-scale']);
    const hasShinyGyarados = [...state.playerParty, ...flattenedBoxes].some(
      (p) => p && p.speciesId?.toLowerCase() === 'gyarados' && p.isShiny
    );
    if (
      state.storyFlags.has('red_gyarados_subdued') ||
      state.storyFlags.has('EVENT_LAKE_OF_RAGE_RED_GYARADOS') ||
      state.storyFlags.has('received_exp_share') ||
      state.storyFlags.has('EVENT_GOT_EXP_SHARE_FROM_MR_POKEMON') ||
      hasRedScaleInInv ||
      hasShinyGyarados
    ) {
      state.storyFlags.add('red_gyarados_subdued');
      state.storyFlags.add('EVENT_LAKE_OF_RAGE_RED_GYARADOS');
    }

    backfillSecretPotionFlags(state.storyFlags, state.inventory);

    state.overworldItemManager.setCollectedFlags([
      ...(existingSave.collectedItems || []),
      ...(existingSave.collectedItemFlags || []),
      ...Array.from(state.storyFlags),
    ]);
    state.overworldItemManager.setFruitTreePicks(
      existingSave.fruitTreePicks || existingSave.harvestedFruitTrees || {}
    );
    backfillMissionFlags(state.storyFlags, existingSave.bugContestRecords);

    state.missionManager.deserialize(existingSave.missions);
    state.missionManager.reconcileStarterState(state.playerParty, state.storyFlags);

    const initialMapId = (typeof existingSave.player.mapId === 'string' && existingSave.player.mapId.trim())
      ? existingSave.player.mapId
      : 'new_bark_town';
    if (state.visitedMaps) {
      state.visitedMaps.clear();
      if (Array.isArray(existingSave.visitedMaps)) {
        existingSave.visitedMaps.forEach((m) => state.visitedMaps!.add(m));
      }
      state.visitedMaps.add(initialMapId);
      state.visitedMaps.add('new_bark_town');
      const badges = state.inventory.badges || [];
      const hasPlainOrLater =
        badges.includes('plain') ||
        badges.includes('fog') ||
        badges.includes('storm') ||
        badges.includes('mineral') ||
        badges.includes('glacier') ||
        badges.includes('rising') ||
        state.storyFlags.has('whitney_defeated') ||
        state.storyFlags.has('has_squirtbottle') ||
        state.storyFlags.has('morty_defeated') ||
        state.storyFlags.has('chuck_defeated') ||
        state.storyFlags.has('has_hm02_fly');
      const hasFogOrLater =
        badges.includes('fog') ||
        badges.includes('storm') ||
        badges.includes('mineral') ||
        badges.includes('glacier') ||
        badges.includes('rising') ||
        state.storyFlags.has('morty_defeated') ||
        state.storyFlags.has('chuck_defeated') ||
        state.storyFlags.has('has_hm02_fly');
      const hasStormOrLater =
        badges.includes('storm') ||
        badges.includes('mineral') ||
        badges.includes('glacier') ||
        badges.includes('rising') ||
        state.storyFlags.has('chuck_defeated') ||
        state.storyFlags.has('has_hm02_fly');

      if (
        badges.includes('zephyr') ||
        badges.includes('hive') ||
        hasPlainOrLater ||
        state.storyFlags.has('sprout_tower_cleared') ||
        state.storyFlags.has('falkner_defeated')
      ) {
        ['cherrygrove_city', 'route_29', 'route_30', 'route_31', 'violet_city'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (
        badges.includes('hive') ||
        hasPlainOrLater ||
        state.storyFlags.has('slowpoke_well_cleared') ||
        state.storyFlags.has('bugsy_defeated')
      ) {
        ['route_32', 'route_33', 'azalea_town'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (hasPlainOrLater) {
        ['route_34', 'goldenrod_city'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (hasFogOrLater) {
        ['route_35', 'route_36', 'route_37', 'ecruteak_city'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (hasStormOrLater) {
        ['route_38', 'route_39', 'olivine_city', 'route_40', 'route_41', 'cianwood_city'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (badges.includes('glacier') || badges.includes('rising') || state.storyFlags.has('pryce_defeated')) {
        ['route_42', 'route_43', 'mahogany_town', 'lake_of_rage'].forEach((m) => state.visitedMaps!.add(m));
      }
      if (badges.includes('rising') || state.storyFlags.has('clair_defeated')) {
        ['route_44', 'route_45', 'blackthorn_city'].forEach((m) => state.visitedMaps!.add(m));
      }
    }
    const initialPlayerX = typeof existingSave.player.x === 'number' && Number.isFinite(existingSave.player.x)
      ? Math.max(0, Math.floor(existingSave.player.x))
      : 7;
    const initialPlayerY = typeof existingSave.player.y === 'number' && Number.isFinite(existingSave.player.y)
      ? Math.max(0, Math.floor(existingSave.player.y))
      : 1;
    const initialPlayerDir = existingSave.player.direction || 'DOWN';
    const savedPc = existingSave.lastVisitedPokecenter;
    let lastVisitedPokecenter = { mapId: 'new_bark_town', x: 13, y: 6 };
    if (
      savedPc &&
      typeof savedPc.mapId === 'string' &&
      savedPc.mapId.trim() &&
      typeof savedPc.x === 'number' &&
      Number.isFinite(savedPc.x) &&
      typeof savedPc.y === 'number' &&
      Number.isFinite(savedPc.y)
    ) {
      lastVisitedPokecenter = {
        mapId: savedPc.mapId,
        x: Math.max(0, Math.floor(savedPc.x)),
        y: Math.max(0, Math.floor(savedPc.y)),
      };
    } else if (initialMapId.endsWith('_poke_center')) {
      lastVisitedPokecenter = { mapId: initialMapId, x: 3, y: 3 };
    }

    if (state.dayCareManager) {
      state.dayCareManager.loadState(existingSave.dayCare ?? { slot1: null, slot2: null, hasEgg: false, stepCounter: 0 });
    }
    if (state.kurtCraftingManager) {
      state.kurtCraftingManager.activeOrder = existingSave.kurtCraftingOrder ? { ...existingSave.kurtCraftingOrder } : undefined;
    }
    if (state.bugContestManager) {
      state.bugContestManager.deserializeRecords(existingSave.bugContestRecords);
    }

    state.gameClock.playerSpeed = normalizedOpts.playerSpeedDefault;
    state.gameClock.battleSpeed = normalizedOpts.battleSpeedMultiplier ?? 1;
    state.gameOptions.playerSpeedDefault = state.gameClock.playerSpeed;
    state.gameOptions.battleSpeedMultiplier = state.gameClock.battleSpeed;

    state.roamingManager.hydrateRoamers?.(Array.isArray(existingSave.roamers) ? existingSave.roamers : [], {
      caughtSpecies: state.caughtSpecies,
      ownedSpecies,
      storyFlags: state.storyFlags,
    });

    if (
      (Array.isArray(existingSave.storyFlags) && existingSave.storyFlags.includes('beasts_awakened')) ||
      state.storyFlags.has('beasts_awakened') ||
      state.inventory.badges.length >= 4
    ) {
      state.roamingManager.awakenBeasts();
    } else {
      state.roamingManager.sleepBeasts();
    }

    // Sync roamer caught/defeated states back into storyFlags
    const hydratedRoamers: RoamerState[] = state.roamingManager.getAllRoamers?.() || [];
    for (const r of hydratedRoamers) {
      const sp = r.speciesId.toLowerCase();
      const upper = sp.toUpperCase();
      if (r.isCaught) {
        state.storyFlags.add(`caught_${sp}`);
        state.storyFlags.add(`EVENT_CAUGHT_${upper}`);
      } else if (r.isDefeated) {
        state.storyFlags.add(`${sp}_defeated`);
        state.storyFlags.add(`EVENT_FOUGHT_${upper}`);
      }
    }

    return {
      mapId: initialMapId,
      x: initialPlayerX,
      y: initialPlayerY,
      direction: initialPlayerDir,
      lastVisitedPokecenter,
    };
  }

  public static createSaveSnapshot(params: {
    playTimeSeconds: number;
    playerName: string;
    playerGender: PlayerGender;
    playerTrainerId?: number;
    rivalName: string;
    player: { x: number; y: number; direction: Direction };
    mapId: string;
    gameClock: { playerSpeed: SpeedMultiplier; battleSpeed: SpeedMultiplier };
    inventory: {
      balls: Partial<Record<PokeballId, number>>;
      items?: Partial<Record<MedicineId, number>>;
      berries?: Partial<Record<string, number>>;
      keyItems?: string[];
      tms: string[];
      money: number;
      badges: string[];
    };
    playerParty: PokemonInstance[];
    boxManager: any;
    roamingManager: any;
    defeatedTrainers: Set<string>;
    visitedMaps?: Set<string>;
    storyFlags: Set<string>;
    seenSpecies: Set<string>;
    caughtSpecies?: Set<string>;
    overworldItemManager: any;
    gameOptions: GameOptions;
    missionManager: any;
    dayCareManager: any;
    kurtCraftingManager: any;
    bugContestManager: any;
    lastVisitedPokecenter?: { mapId: string; x: number; y: number };
  }): SaveData {
    const {
      playTimeSeconds, playerName, playerGender, playerTrainerId, rivalName, player, mapId, gameClock,
      inventory, playerParty, boxManager, roamingManager, defeatedTrainers, visitedMaps, storyFlags,
      seenSpecies, caughtSpecies, overworldItemManager, gameOptions, missionManager, dayCareManager,
      kurtCraftingManager, bugContestManager, lastVisitedPokecenter,
    } = params;

    const normalizedOpts = SaveManager.normalizeOptions({
      ...gameOptions,
      playerSpeedDefault: gameClock.playerSpeed,
      battleSpeedMultiplier: gameClock.battleSpeed,
    });

    // CheckPokerusTick: the game saves on every map change, heal and battle end.
    tickPokerus(playerParty);
    if (visitedMaps?.has('goldenrod_city')) storyFlags.add(REACHED_GOLDENROD_FLAG);
    const storageState = boxManager.getState();
    StorageManager.reconcilePartyAndStorageIntegrity(playerParty, storageState);

    return {
      version: 1,
      timestamp: Date.now(),
      playTimeSeconds: Math.floor(playTimeSeconds),
      player: {
        name: playerName,
        gender: playerGender,
        ...(playerTrainerId !== undefined ? { trainerId: playerTrainerId } : {}),
        mapId,
        x: player.x,
        y: player.y,
        direction: player.direction,
        speedMultiplier: normalizedOpts.playerSpeedDefault,
        battleSpeedMultiplier: normalizedOpts.battleSpeedMultiplier,
        badges: inventory.badges,
        money: inventory.money,
        rivalName,
      },
      rivalName,
      party: playerParty,
      digWarp: getDigWarp(),
      // Only an active case needs the last tick; without one, loading starts from that day.
      ...(playerParty.some(hasPokerus) ? { pokerusDay: getPokerusDay() } : {}),
      ...(lastVisitedPokecenter ? { lastVisitedPokecenter: { ...lastVisitedPokecenter } } : {}),
      storage: storageState,
      inventory: {
        balls: inventory.balls,
        items: inventory.items,
        berries: inventory.berries,
        tms: inventory.tms,
        keyItems: inventory.keyItems,
      },
      roamers: roamingManager.getAllRoamers(),
      defeatedTrainers: Array.from(defeatedTrainers),
      visitedMaps: visitedMaps ? Array.from(visitedMaps) : [mapId],
      storyFlags: Array.from(storyFlags),
      collectedItems: overworldItemManager.getCollectedFlags(),
      collectedItemFlags: overworldItemManager.getCollectedFlags(),
      harvestedFruitTrees: overworldItemManager.getHarvestedTreeIds(),
      fruitTreePicks: overworldItemManager.getFruitTreePicksRecord(),
      seenSpecies: Array.from(seenSpecies),
      caughtSpecies: caughtSpecies ? Array.from(caughtSpecies) : undefined,
      options: normalizedOpts,
      missions: missionManager.serialize(),
      dayCare: dayCareManager?.getState(),
      kurtCraftingOrder: kurtCraftingManager?.activeOrder,
      bugContestRecords: bugContestManager?.serializeRecords(),
    };
  }

  /** New Game: empties the saved records kept by managers, so nothing of a loaded save carries over. */
  public static resetSavedWorld(world: {
    boxManager: BoxManager;
    overworldItemManager: OverworldItemManager;
    roamingManager: RoamingManager;
    missionManager: MissionManager;
    dayCareManager: DayCareManager;
    kurtCraftingManager: KurtCraftingManager;
    bugContestManager: BugContestManager;
  }): void {
    world.boxManager.setState(StorageManager.createDefaultStorage());
    world.overworldItemManager.setCollectedFlags([]);
    world.overworldItemManager.setFruitTreePicks({});
    world.roamingManager.reset();
    world.missionManager.deserialize(new MissionManager().serialize());
    world.dayCareManager.loadState({ slot1: null, slot2: null, hasEgg: false, stepCounter: 0 });
    world.kurtCraftingManager.activeOrder = undefined;
    world.bugContestManager.deserializeRecords([]);
    setDigWarp(null);
    setPokerusDay(null);
  }

  /**
   * The Bag and wallet of a new game, as in the original: ₽3000 and every pocket empty.
   */
  public static createEmptyBag(): {
    balls: Partial<Record<PokeballId, number>>;
    items: Partial<Record<MedicineId, number>>;
    berries: Partial<Record<string, number>>;
    tms: string[];
    keyItems: string[];
    money: number;
    badges: string[];
  } {
    return { balls: {}, items: {}, berries: {}, tms: [], keyItems: [], money: 3000, badges: [] };
  }

  /**
   * Returns the default initial boot options and empty Bag.
   */
  public static createDefaultBootState(): {
    gameOptions: GameOptions;
    inventory: {
      balls: Partial<Record<PokeballId, number>>;
      items: Partial<Record<MedicineId, number>>;
      berries: Partial<Record<string, number>>;
      tms: string[];
      keyItems: string[];
      money: number;
      badges: string[];
    };
  } {
    return {
      gameOptions: {
        soundVolume: 0.8,
        bgmVolume: 0.6,
        battleAnimations: true,
        playerSpeedDefault: 3,
        battleSpeedMultiplier: 1,
        textSpeed: 'MID',
        touchControlStyle: 'DPAD',
        expShare: 'CAPPED',
        encounterRateMode: 'NORMAL',
        autoHm: true,
        crtScanlines: false,
        gbcPalette: 'VIBRANT',
        lowHpBeepEnabled: true,
        chiptuneMode: false,
      },
      inventory: SaveStateReconciler.createEmptyBag(),
    };
  }

  /**
   * Moves a player saved on a cell of a rebuilt map from which no warp or connected edge can be
   * walked to (cutting trees and surfing included) to the nearest land cell that is reached from
   * an exit without Cut and leads back to one. Mutates `player`; no-op elsewhere.
   */
  public static rescueFromRebuiltTerrain(
    map: RescueMap,
    player: { x: number; y: number; targetX: number; targetY: number; renderX: number; renderY: number }
  ): void {
    if (!REBUILT_LAYOUT_MAPS.has(map.id)) return;
    const { width, height, collisionGrid: grid } = map;
    const exits = exitCells(map);
    const steps = walkingSteps(map, true);
    const backwards: number[][] = steps.map(() => []);
    steps.forEach((next, cell) => next.forEach((n) => backwards[n].push(cell)));
    const leadsOut = flood(exits, backwards);
    const isLand = (cell: number) => grid[cell] === 0 || grid[cell] === 2;
    const inside = player.x >= 0 && player.x < width && player.y >= 0 && player.y < height;
    const here = player.y * width + player.x;
    if (inside && isLand(here) && leadsOut.has(here)) return;
    let best: { x: number; y: number; distance: number } | null = null;
    for (const cell of flood(exits, walkingSteps(map, false))) {
      if (!isLand(cell) || !leadsOut.has(cell)) continue;
      const x = cell % width;
      const y = Math.floor(cell / width);
      const distance = Math.abs(x - player.x) + Math.abs(y - player.y);
      if (!best || distance < best.distance) best = { x, y, distance };
    }
    if (!best) return;
    const { x, y } = best;
    Object.assign(player, { x, y, targetX: x, targetY: y, renderX: x, renderY: y });
  }

  /**
   * Resolves the initial boot map and spawn position, falling back to New Bark Town
   * (13, 6) when the map is missing or the spawn tile is unwalkable. Records
   * `unknown_map_fallback` into `repairs` when the saved map ID could not be found.
   */
  public static resolveBootInitialMap<TMap>(
    mapManager: { getMap(id: string): TMap | null | undefined; setCurrentMap(id: string): TMap; isWalkable(x: number, y: number): boolean },
    player: { x: number; y: number; targetX: number; targetY: number; renderX: number; renderY: number },
    initialMapId: string,
    initialPlayerX: number,
    initialPlayerY: number,
    repairs: BootLoadRepair[],
    storyFlags?: ReadonlySet<string>
  ): { initialMap: TMap; initialMapId: string; initialPlayerX: number; initialPlayerY: number } {
    // After the Hall of Fame the original's Continue starts at home, never inside the Elite Four rooms.
    const goHome = !!storyFlags?.has('hall_of_fame_inducted') && HALL_OF_FAME_RETURN_MAPS.has(initialMapId);
    let initialMap: TMap | null = !goHome && mapManager.getMap(initialMapId) ? mapManager.setCurrentMap(initialMapId) : null;
    const unknownInitialMap = !initialMap && !goHome;
    if (initialMap) {
      Object.assign(player, { x: initialPlayerX, y: initialPlayerY });
      reopenSavedPassage(initialMapId, initialMap as unknown as MapData, initialPlayerX, initialPlayerY);
      SaveStateReconciler.rescueFromRebuiltTerrain(initialMap as unknown as MapData, player);
      ({ x: initialPlayerX, y: initialPlayerY } = player);
    }
    if (!initialMap || !mapManager.isWalkable(initialPlayerX, initialPlayerY)) {
      if (unknownInitialMap) {
        repairs.push('unknown_map_fallback');
      }
      initialMapId = 'new_bark_town';
      initialMap = mapManager.setCurrentMap(initialMapId);
      initialPlayerX = 13;
      initialPlayerY = 6;
      Object.assign(player, { x: 13, y: 6, targetX: 13, targetY: 6, renderX: 13, renderY: 6 });
    }
    return { initialMap, initialMapId, initialPlayerX, initialPlayerY };
  }
}
