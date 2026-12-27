/**
 * @fileoverview GridPhysics domain module implementation.
 * @module world/GridPhysics
 * @role GridPhysics Component
 * @exports NpcSpriteType, TrainerPokemonSpec, GridEntity
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-220: Implementation | L221-440: Handlers & Exports
 */

import type { Direction, TileCoord } from '../types/game';

export type NpcSpriteType =
  | 'boy'
  | 'girl'
  | 'fat_man'
  | 'kris'
  | 'silver'
  | 'fisherman'
  | 'fisher'
  | 'bug_catcher'
  | 'teacher'
  | 'mom'
  | 'prof_elm'
  | 'sage'
  | 'elder'
  | 'elder_li'
  | 'falkner'
  | 'bird_keeper'
  | 'earl'
  | 'oak'
  | 'sudowoodo'
  | 'lapras'
  | 'whitney'
  | 'bike_shop_owner'
  | 'clerk'
  | 'nurse'
  | 'receptionist'
  | 'gentleman'
  | 'lass'
  | 'beauty'
  | 'rocket_grunt_m'
  | 'rocket_grunt_f'
  | 'officer'
  | 'camper'
  | 'picnicker'
  | 'psychic'
  | 'schoolboy'
  | 'juggler'
  | 'firebreather'
  | 'pokefan_m'
  | 'pokefan_f'
  | 'super_nerd'
  | 'youngster'
  | 'slowpoke'
  | 'farfetchd'
  | 'butterfree'
  | 'blackbelt'
  | 'black_belt'
  | 'boulder'
  | 'cooltrainer_f'
  | 'cooltrainer_m'
  | 'suicune'
  | 'raikou'
  | 'entei'
  | 'morty'
  | 'eusine'
  | 'fruit_tree'
  | 'gramps'
  | 'granny'
  | 'kimono_girl'
  | 'clair'
  | 'pryce'
  | 'ho_oh'
  | 'miltank'
  | 'ampharos'
  | 'gyarados'
  | 'red_gyarados'
  | 'electrode'
  | 'voltorb'
  | 'lugia'
  | 'swimmer_m'
  | 'swimmer_f'
  | 'lance'
  | 'murkrow'
  | 'fairy'
  | 'bird'
  | 'monster'
  | 'gym_guide';

export interface TrainerPokemonSpec {
  speciesId: string;
  level: number;
  moves?: string[];
  heldItem?: string;
}

export type NpcMovementType =
  | 'STILL'
  | 'WANDER'
  | 'WALK_LEFT_RIGHT'
  | 'WALK_UP_DOWN'
  | 'SPINRANDOM';

export interface GridEntity {
  id: string;
  x: number;
  y: number;
  originX?: number;
  originY?: number;
  originDirection?: Direction;
  gridX?: number;
  gridY?: number;
  targetX: number;
  targetY: number;
  renderX: number;
  renderY: number;
  direction: Direction;
  isMoving: boolean;
  isJumping?: boolean;
  progress: number;
  isPlayer?: boolean;
  speed?: number;
  frame?: number;
  animTimer?: number;
  turnDelayTimer?: number;
  worldOffsetX?: number;
  worldOffsetY?: number;
  spriteType?: NpcSpriteType;
  speaker?: string;
  pages?: string[];
  wanders?: boolean;
  movementType?: NpcMovementType;
  wanderRadius?: number;
  talkAcrossCounter?: boolean;
  action?:
    | 'HEAL_AND_SAVE'
    | 'OPEN_MART'
    | 'TRAINER_BATTLE'
    | 'TRAINER_JOEY'
    | 'MR_POKEMON_EVENT'
    | 'BERRY_MAN_EVENT'
    | 'ELDER_LI_EVENT'
    | 'FALKNER_EVENT'
    | 'BUGSY_EVENT'
    | 'WHITNEY_EVENT'
    | 'MORTY_EVENT'
    | 'JASMINE_EVENT'
    | 'CHUCK_EVENT'
    | 'PRYCE_EVENT'
    | 'CLAIR_EVENT'
    | 'BROCK_EVENT'
    | 'MISTY_EVENT'
    | 'SURGE_EVENT'
    | 'ERIKA_EVENT'
    | 'JANINE_EVENT'
    | 'SABRINA_EVENT'
    | 'BLAINE_EVENT'
    | 'BLUE_EVENT'
    | 'BLUE_CINNABAR_MEET'
    | 'E4_EVENT'
    | 'AMPHY_EVENT'
    | 'PHARMACY_SECRET_POTION_EVENT'
    | 'MANIA_SHUCKLE_EVENT'
    | 'PHOTO_STUDIO_EVENT'
    | 'ELMS_AIDE_EVENT'
    | 'SUDOWOODO_EVENT'
    | 'POLICE_RIVAL_NAMING'
    | 'PROTON_EVENT'
    | 'DAY_SIBLING_EVENT'
    | 'LAPRAS_EVENT'
    | 'GUIDE_GENT_EVENT'
    | 'KINGS_ROCK_EVENT'
    | 'UNOWN_DEX_EVENT'
    | 'FARFETCHD_HERD_EVENT'
    | 'CHARCOAL_MASTER_EVENT'
    | 'HEADBUTT_TUTOR_EVENT'
    | 'DEPT_ELEVATOR'
    | 'ROCK_SMASH_GUY_EVENT'
    | 'SMASHABLE_ROCK'
    | 'QUICK_CLAW_EVENT'
    | 'BUG_CONTEST_OFFICER_EVENT'
    | 'RIVAL_BURNED_TOWER_BATTLE'
    | 'BEASTS_AWAKENING'
    | 'RED_GYARADOS_EVENT'
    | 'LANCE_LAKE_EVENT'
    | 'MAHOGANY_GYM_BLOCKER'
    | 'LANCE_MART_EVENT'
    | 'LANCE_BASE_HEAL'
    | 'ROCKET_GENERATOR_ELECTRODE'
    | 'AZALEA_RIVAL_EVENT'
    | 'CHARCOAL_KILN_APPRENTICE_EVENT'
    | 'SWEET_SCENT_TEACHER_EVENT'
    | 'FAKE_DIRECTOR_EVENT'
    | 'TRUE_DIRECTOR_EVENT'
    | 'ARCHER_EVENT'
    | 'RADIO_DIRECTOR_AFTER_EVENT'
    | 'SUICUNE_TIN_TOWER_EVENT'
    | 'WISE_TRIO_SAGE_EVENT'
    | 'ECRUTEAK_TIN_TOWER_ENTRANCE_SAGE_EVENT'
    | 'WISE_TRIOS_ROOM_SAGE_EVENT'
    | 'TIN_TOWER_EUSINE_EVENT'
    | 'ROUTE_36_SUICUNE_EVENT'
    | 'VERMILION_PORT_SUICUNE_EVENT'
    | 'DRAGON_ELDER_EVENT'
    | 'VICTORY_ROAD_RIVAL_EVENT'
    | 'VICTORY_ROAD_GATE_OFFICER'
    | 'MT_SILVER_GATE_GUARD'
    | 'OAK_MT_SILVER_CLEARANCE'
    | 'KANTO_GATE_GUARD'
    | 'CHAMPION_LANCE_EVENT'
    | 'E4_WILL_EVENT'
    | 'E4_KOGA_EVENT'
    | 'E4_BRUNO_EVENT'
    | 'E4_KAREN_EVENT'
    | 'INDIGO_TELEPORT_EVENT'
    | 'INDIGO_LEAGUE_GUARD'
    | 'HALL_OF_FAME_EVENT'
    | 'VENDING_MACHINE'
    | 'GOLDENROD_PC_CLERK_EVENT'
    | 'BUENA_PASSWORD_EVENT'
    | 'BUENA_PRIZE_EVENT'
    | 'OFFICER_RANDY_KENYA'
    | 'GAME_CORNER_COIN_CLERK'
    | 'GAME_CORNER_TM_PRIZE'
    | 'GAME_CORNER_MON_PRIZE'
    | 'OLDER_HAIRCUT_BROTHER'
    | 'YOUNGER_HAIRCUT_BROTHER'
    | 'TIM_TRADE'
    | 'PORT_SAILOR_GUARD'
    | 'FAST_SHIP_SAILOR_EXIT'
    | 'FAST_SHIP_GRANDPA'
    | 'FAST_SHIP_GRANDDAUGHTER'
    | 'FAST_SHIP_CAPTAIN'
    | 'FAST_SHIP_GRANDPA_CABIN'
    | 'FAST_SHIP_GRANDDAUGHTER_CABIN'
    | 'VERMILION_PORT_SAILOR'
    | 'SNORLAX_OBSTACLE'
    | 'ROUTE_42_SUICUNE_EVENT'
    | 'ROUTE_42_GATE_OFFICER'
    | 'STRENGTH_BOULDER'
    | 'BLACKTHORN_BOULDER'
    | 'KIYO_EVENT'
    | 'BIKE_SHOP_CLERK'
    | 'BITTER_MERCHANT'
    | 'BARGAIN_MERCHANT'
    | 'UNDERGROUND_BASEMENT_DOOR'
    | 'UNDERGROUND_SHUTTER_SWITCH'
    | 'UNDERGROUND_REAL_DIRECTOR'
    | 'RADIO_TOWER_CARD_KEY_SHUTTER'
    | 'EXECUTIVE_PROTON_EVENT'
    | 'EXECUTIVE_ARIANA_EVENT'
    | 'BATTLE_TOWER_RECEPTIONIST'
    | 'ROCKET_DISGUISE_OPERATIVE'
    | 'RADIO_TOWER_GUARD'
    | 'RIVAL_RADIO_UNMASK'
    | 'EXECUTIVE_ARCHER_EVENT'
    | 'LIBERATED_DIRECTOR_EVENT'
    | 'DJ_MARY_EVENT'
    | 'MAHOGANY_RAGECANDYBAR_SALESMAN'
    | 'ROUTE_43_GATE_OFFICER'
    | 'LAKE_OF_RAGE_HIDDEN_POWER'
    | 'LAKE_OF_RAGE_MAGIKARP_GURU'
    | 'ROCKET_BASE_SECURITY_SWITCH'
    | 'ROCKET_BASE_OFFICE_DOOR'
    | 'ROCKET_BASE_PETREL_EVENT'
    | 'ROCKET_BASE_MURKROW_EVENT'
    | 'ROCKET_BASE_PASSWORD_GRUNT_F'
    | 'ROCKET_BASE_PASSWORD_GRUNT_M'
    | 'ROCKET_BASE_TRANSMITTER_DOOR'
    | 'ROCKET_BASE_ARIANA_EVENT'
    | 'LUGIA_SHRINE_EVENT'
    | 'LUGIA_BOSS_EVENT'
    | 'WHIRLPOOL_OBSTACLE_EVENT'
    | 'WHIRL_ISLAND_LORE_EVENT'
    | 'MAHOGANY_GYM_STATUE'
    | 'MAHOGANY_GYM_GUIDE'
    | 'ROUTE_46_GATE_OFFICER'
    | 'ROUTE_46_GATE_YOUNGSTER'
    | 'TIN_TOWER_SAGE_EVENT'
    | 'HO_OH_BOSS_EVENT'
    | 'FIRST_STEP_KANTO_FISHER'
    | 'ROUTE27_SANDSTORM_EVENT'
    | 'ROUTE26_HEAL_EVENT'
    | 'DEPT_STORE_TRADE_MIKE'
    | 'VERMILION_CUT_TREE'
    | 'VERMILION_GYM_GUIDE'
    | 'VERMILION_GYM_TRAINER'
    | 'VERMILION_GYM_SURGE'
    | 'FAN_CLUB_CHAIRMAN'
    | 'FAN_CLUB_CLEFAIRY_GUY'
    | 'FAN_CLUB_SEEL_FAN'
    | 'VERMILION_GYM_STATUE'
    | 'DEPT_ELEVATOR_PANEL'
    | 'SAFFRON_GYM_GUIDE'
    | 'SAFFRON_GYM_TRAINER'
    | 'SAFFRON_GYM_STATUE'
    | 'COPYCAT_EVENT'
    | 'MAGNET_TRAIN_CONDUCTOR'
    | 'SILPH_CO_GUARD'
    | 'MR_PSYCHIC'
    | 'ROUTE_6_TRAINER'
    | 'FIGHTING_DOJO_DISCIPLE'
    | 'CELADON_CUT_TREE'
    | 'CELADON_GYM_GUIDE'
    | 'CELADON_GYM_TRAINER'
    | 'CELADON_GYM_STATUE'
    | 'CELADON_MANSION_STORYTELLER'
    | 'CELADON_CAFE_TRASH'
    | 'CELADON_PRIZE_MON_VENDOR'
    | 'ROUTE_8_TRAINER'
    | 'POWER_PLANT_MANAGER'
    | 'CERULEAN_GYM_ROCKET_GRUNT'
    | 'ROUTE_24_ROCKET_GRUNT'
    | 'ROUTE_25_MISTY_DATE'
    | 'CERULEAN_GYM_GUIDE'
    | 'CERULEAN_GYM_TRAINER'
    | 'CERULEAN_GYM_STATUE'
    | 'CERULEAN_GYM_MACHINE_PART'
    | 'LAVENDER_RADIO_TOWER_DIRECTOR'
    | 'ROUTE_5_CLEANSE_TAG_GRANDMA'
    | 'ROUTE_25_TRAINER'
    | 'FUCHSIA_GYM_DECOY'
    | 'FUCHSIA_GYM_GUIDE'
    | 'FUCHSIA_GYM_STATUE'
    | 'ROUTE_16_RECLUSE'
    | 'WARDEN_GRANDDAUGHTER'
    | 'BIKER_TRAINER'
    | 'BIRD_KEEPER_TRAINER'
    | 'GOLDENROD_HAPPINESS_RATER';
  trainerId?: string;
  trainerName?: string;
  trainerClass?: string;
  visionRange?: number;
  challengePages?: string[];
  defeatPages?: string[];
  trainerPokemon?: TrainerPokemonSpec;
  trainerTeam?: TrainerPokemonSpec[];
  team?: TrainerPokemonSpec[];
}

export type CollisionCheck = (x: number, y: number) => boolean;
/** A terrain lookup may also report the one-sided walls of a cell (`MapData.sideWalls` mask). */
export type TileTypeLookup = ((x: number, y: number) => number) & {
  sideWalls?: (x: number, y: number) => number;
};
export type TileEnteredCallback = (entity: GridEntity, coord: TileCoord, tileType: number) => void;
export type LedgeJumpCallback = (entity: GridEntity) => void;
export type CollisionBumpCallback = (entity: GridEntity) => void;
export type StepBlockedCallback = (
  entity: GridEntity,
  nextX: number,
  nextY: number,
  dx: number,
  dy: number
) => boolean | 'WAIT';

export class GridPhysics {
  public static readonly BASE_TRAVERSAL_TIME: number = 0.24; // 0.24 seconds per tile at 1x speed

  public static readonly DIRECTION_DELTAS: Record<Direction, { readonly dx: number; readonly dy: number }> = {
    UP: { dx: 0, dy: -1 },
    DOWN: { dx: 0, dy: 1 },
    LEFT: { dx: -1, dy: 0 },
    RIGHT: { dx: 1, dy: 0 },
  };

  /**
   * Helper to get integer delta for a direction (zero-allocation static lookup)
   */
  public static getDirectionDelta(dir: Direction): { dx: number; dy: number } {
    return this.DIRECTION_DELTAS[dir];
  }

  /**
   * True when a one-sided wall lies between (x, y) and the next cell in (dx, dy): on the leaving
   * edge of this cell or the entering edge of the next. Zero allocations.
   */
  public static isStepWalled(x: number, y: number, dx: number, dy: number, getTileType: TileTypeLookup): boolean {
    if (!getTileType.sideWalls) return false;
    const leaving = dy < 0 ? 1 : dy > 0 ? 2 : dx < 0 ? 4 : 8;
    const entering = dy < 0 ? 2 : dy > 0 ? 1 : dx < 0 ? 8 : 4;
    return (getTileType.sideWalls(x, y) & leaving) !== 0 || (getTileType.sideWalls(x + dx, y + dy) & entering) !== 0;
  }

  /**
   * Zero-allocation check if a tile is currently occupied or reserved by another entity
   */
  public static isTileOccupiedByEntities(
    x: number,
    y: number,
    self: GridEntity,
    obstacles?: readonly GridEntity[]
  ): boolean {
    if (!obstacles) return false;
    for (let i = 0; i < obstacles.length; i++) {
      const other = obstacles[i];
      if (other === self || other.id === self.id) continue;
      if (other.x === x && other.y === y) return true;
      if (other.isMoving && other.targetX === x && other.targetY === y) return true;
    }
    return false;
  }

  /**
   * Zero-allocation check if a player has stepped into an undefeated trainer's line-of-sight
   */
  public static checkTrainerLineOfSight(
    player: GridEntity,
    npcs: readonly GridEntity[],
    defeatedTrainers: ReadonlySet<string>,
    getTileType: TileTypeLookup
  ): GridEntity | null {
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      if (!npc.trainerId || defeatedTrainers.has(npc.trainerId) || !npc.visionRange || npc.visionRange <= 0) {
        continue;
      }

      const isNpcOnWater = getTileType(npc.x, npc.y) === 3;
      const delta = this.getDirectionDelta(npc.direction);
      for (let dist = 1; dist <= npc.visionRange; dist++) {
        const tx = npc.x + delta.dx * dist;
        const ty = npc.y + delta.dy * dist;
        // A one-sided wall blocks sight too: the trainer could not walk up across it.
        if (this.isStepWalled(tx - delta.dx, ty - delta.dy, delta.dx, delta.dy, getTileType)) break;

        // Vision is blocked by solid walls/trees (1), ledges/fences (4..9), or water (3) when trainer is on land
        const tileType = getTileType(tx, ty);
        const isWaterBlocked = tileType === 3 && !isNpcOnWater;
        if (tileType === 1 || isWaterBlocked || (tileType >= 4 && tileType <= 9)) {
          break;
        }

        if (player.x === tx && player.y === ty) {
          return npc;
        }
      }
    }
    return null;
  }

  /**
   * Checks whether a given ledge/fence tileType (4..9) allows hopping in heldDirection
   * 4 = HOP_DOWN, 5 = HOP_UP, 6 = HOP_LEFT, 7 = HOP_RIGHT, 8 = HOP_DOWN_LEFT, 9 = HOP_DOWN_RIGHT
   */
  public static canJumpLedge(heldDirection: Direction, ledgeTileType: number): boolean {
    switch (heldDirection) {
      case 'DOWN':
        return ledgeTileType === 4 || ledgeTileType === 8 || ledgeTileType === 9;
      case 'UP':
        return ledgeTileType === 5;
      case 'LEFT':
        return ledgeTileType === 6 || ledgeTileType === 8;
      case 'RIGHT':
        return ledgeTileType === 7 || ledgeTileType === 9;
    }
  }

  /**
   * Resolves one-way ledge hop distance (2 tiles over standard 1-tile ledge rim, or 3 tiles over a 2-tile ledge+cliff pair).
   * Returns 0 if no valid ledge hop can be performed. Zero allocations.
   */
  public static resolveLedgeHopDistance(
    entity: GridEntity,
    heldDirection: Direction,
    deltaDx: number,
    deltaDy: number,
    isWalkable: CollisionCheck,
    getTileType: TileTypeLookup,
    obstacles?: readonly GridEntity[]
  ): 0 | 2 | 3 {
    const nextX = entity.x + deltaDx;
    const nextY = entity.y + deltaDy;
    if (!this.canJumpLedge(heldDirection, getTileType(nextX, nextY))) {
      return 0;
    }

    const target2X = entity.x + deltaDx * 2;
    const target2Y = entity.y + deltaDy * 2;
    if (isWalkable(target2X, target2Y) && !this.isTileOccupiedByEntities(target2X, target2Y, entity, obstacles)) {
      return 2;
    }

    const target3X = entity.x + deltaDx * 3;
    const target3Y = entity.y + deltaDy * 3;
    if (
      getTileType(target2X, target2Y) === 1 &&
      isWalkable(target3X, target3Y) &&
      !this.isTileOccupiedByEntities(target3X, target3Y, entity, obstacles)
    ) {
      return 3;
    }

    return 0;
  }

  /**
   * Updates an entity's position, stepping through fractional progress and chaining overflow
   * without allocating intermediate objects. Supports 2-tile and 3-tile one-way ledge hops in all directions (tileType 4..9).
   */
  public static updateEntity(
    entity: GridEntity,
    dt: number,
    heldDirection: Direction | null,
    isWalkable: CollisionCheck,
    getTileType: TileTypeLookup,
    onTileEntered?: TileEnteredCallback,
    obstacles?: readonly GridEntity[],
    onLedgeJump?: LedgeJumpCallback,
    onBump?: CollisionBumpCallback,
    onTryStepBlocked?: StepBlockedCallback
  ): void {
    if (dt <= 0) return;

    // 1. If currently idle, check if we should turn in place or start moving / hop ledge
    if (!entity.isMoving) {
      if (!heldDirection) {
        entity.turnDelayTimer = 0;
      } else {
        // If player changes direction while idle, enter a brief turn-in-place window (55ms)
        // so quick directional taps rotate in place without stepping off the tile,
        // while large single-step dt values (>55ms) consume the turn delay and continue moving.
        if (entity.isPlayer && entity.direction !== heldDirection && dt < 0.04) {
          entity.direction = heldDirection;
          entity.turnDelayTimer = 0.055 - dt;
          return;
        }

        if (entity.isPlayer && entity.turnDelayTimer !== undefined && entity.turnDelayTimer > 0) {
          if (dt < 0.04 && dt <= entity.turnDelayTimer) {
            entity.turnDelayTimer -= dt;
            return;
          }
          entity.turnDelayTimer = 0;
        }

        entity.direction = heldDirection;
        const delta = this.getDirectionDelta(heldDirection);
        const nextX = entity.x + delta.dx;
        const nextY = entity.y + delta.dy;

        const tileClear =
          isWalkable(nextX, nextY) &&
          !this.isStepWalled(entity.x, entity.y, delta.dx, delta.dy, getTileType);
        const occupied = tileClear && this.isTileOccupiedByEntities(nextX, nextY, entity, obstacles);
        const blockedRes =
          tileClear && occupied && entity.isPlayer
            ? onTryStepBlocked?.(entity, nextX, nextY, delta.dx, delta.dy)
            : false;
        if (tileClear && (!occupied || blockedRes === true)) {
          entity.isMoving = true;
          entity.isJumping = false;
          entity.targetX = nextX;
          entity.targetY = nextY;
          entity.progress = 0.0;
        } else if (blockedRes === 'WAIT') {
          // Silent wait (e.g. player pushing or waiting for a Strength boulder to stop sliding)
          return;
        } else if (entity.isPlayer) {
          const hopDist = this.resolveLedgeHopDistance(
            entity,
            heldDirection,
            delta.dx,
            delta.dy,
            isWalkable,
            getTileType,
            obstacles
          );
          if (hopDist > 0) {
            // One-way Ledge Hop (jumps 2 or 3 tiles over the cliff edge / fence)
            entity.isMoving = true;
            entity.isJumping = true;
            entity.targetX = entity.x + delta.dx * hopDist;
            entity.targetY = entity.y + delta.dy * hopDist;
            entity.progress = 0.0;
            if (onLedgeJump) onLedgeJump(entity);
          } else if (onBump) {
            onBump(entity);
          }
        }
      }
    }

    // 2. If moving, advance progress (ledge jump takes 1.6x normal single-tile step duration)
    if (entity.isMoving) {
      const duration = entity.isJumping ? this.BASE_TRAVERSAL_TIME * 1.6 : this.BASE_TRAVERSAL_TIME;
      entity.progress += dt / duration;

      // Handle tile arrivals and fractional overflow chaining
      while (entity.progress >= 1.0) {
        // Snap logically to target
        entity.x = entity.targetX;
        entity.y = entity.targetY;
        entity.gridX = entity.x;
        entity.gridY = entity.y;
        entity.isJumping = false;
        const overflow = entity.progress - 1.0;

        // Tile entered callback (checks for warps, wild encounters, grass rustle, trainer vision)
        if (onTileEntered) {
          const tileType = getTileType(entity.x, entity.y);
          onTileEntered(entity, { x: entity.x, y: entity.y }, tileType);
        }

        // Check if movement was halted by the callback (e.g., warp transition or battle)
        if (!entity.isMoving) {
          entity.progress = 0.0;
          break;
        }

        // If direction is still held, attempt seamless continuation
        if (heldDirection) {
          entity.direction = heldDirection;
          const delta = this.getDirectionDelta(heldDirection);
          const nextX = entity.x + delta.dx;
          const nextY = entity.y + delta.dy;

          const contClear =
            isWalkable(nextX, nextY) &&
            !this.isStepWalled(entity.x, entity.y, delta.dx, delta.dy, getTileType);
          const contOccupied = contClear && this.isTileOccupiedByEntities(nextX, nextY, entity, obstacles);
          const contBlockedRes =
            contClear && contOccupied && entity.isPlayer
              ? onTryStepBlocked?.(entity, nextX, nextY, delta.dx, delta.dy)
              : false;
          if (contClear && (!contOccupied || contBlockedRes === true)) {
            entity.targetX = nextX;
            entity.targetY = nextY;
            entity.isJumping = false;
            entity.progress = overflow;
          } else if (contBlockedRes === 'WAIT') {
            // Silent wait (e.g. Strength boulder started sliding or is still moving)
            entity.isMoving = false;
            entity.isJumping = false;
            entity.progress = 0.0;
            break;
          } else if (entity.isPlayer) {
            const hopDist = this.resolveLedgeHopDistance(
              entity,
              heldDirection,
              delta.dx,
              delta.dy,
              isWalkable,
              getTileType,
              obstacles
            );
            if (hopDist > 0) {
              entity.targetX = entity.x + delta.dx * hopDist;
              entity.targetY = entity.y + delta.dy * hopDist;
              entity.isJumping = true;
              entity.progress = overflow;
              if (onLedgeJump) onLedgeJump(entity);
            } else {
              // Blocked by collision
              entity.isMoving = false;
              entity.isJumping = false;
              entity.progress = 0.0;
              if (onBump) {
                onBump(entity);
              }
              break;
            }
          } else {
            // Blocked by collision
            entity.isMoving = false;
            entity.isJumping = false;
            entity.progress = 0.0;
            break;
          }
        } else {
          // No input held, stop smoothly on the tile
          entity.isMoving = false;
          entity.isJumping = false;
          entity.progress = 0.0;
          break;
        }
      }
    }

    // 3. Compute continuous render coordinates for smooth visual interpolation
    if (entity.isMoving) {
      entity.renderX = entity.x + (entity.targetX - entity.x) * entity.progress;
      entity.renderY = entity.y + (entity.targetY - entity.y) * entity.progress;
    } else {
      entity.renderX = entity.x;
      entity.renderY = entity.y;
    }
  }
}
