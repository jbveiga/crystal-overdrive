/**
 * @fileoverview Domain type contracts for maps, warps, wild encounters, overworld items, and coordinates.
 * @module types/map
 * @layer types
 */

export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type SpriteType =
  | 'boy' | 'girl' | 'fat_man' | 'kris' | 'silver' | 'fisherman'
  | 'bug_catcher' | 'teacher' | 'mom' | 'prof_elm' | 'sage' | 'elder'
  | 'elder_li' | 'falkner' | 'bird_keeper' | 'earl' | 'oak' | 'sudowoodo';

export interface TileCoord { x: number; y: number; }
export interface WarpEvent { x: number; y: number; targetMapId: string; targetX: number; targetY: number; direction?: Direction; }
export type WarpSoundCue = 'DOOR_ENTER' | 'DOOR_EXIT' | 'STAIRS_STEP' | 'CAVE_WARP';

export interface WarpTransitionConfig {
  previousMapId: string; targetMapId: string;
  isEnteringIndoor: boolean; isExitingToOverworld: boolean;
  isStairs: boolean; isCave: boolean;
  landingX: number; landingY: number; landingFacing: Direction;
  soundCue: WarpSoundCue; fadeDurationMs: number;
}

export interface WildEncounterSlot {
  speciesId: string; minLevel: number; maxLevel: number; weight: number;
  timeOfDay?: 'MORNING' | 'DAY' | 'NIGHT' | 'ANY';
}

/** Original `db N percent` rates from data/wild (chance = floor(N * 255 / 100) / 256). */
export interface MapEncounterRates {
  grass?: { MORNING: number; DAY: number; NIGHT: number };
  water?: number;
}

export interface MapConnection { mapId: string; offset: number; }

export interface BgEvent {
  x: number; y: number; speaker?: string; pages: string[];
  action?: 'HEAL_AND_SAVE' | 'FAST_SHIP_CABIN_REST' | 'OPEN_MART' | 'OPEN_POKEGEAR' | 'POKECENTER_MAP'
    | 'OPEN_MAP' | 'OPEN_PC' | 'STARTER_CYNDAQUIL' | 'STARTER_TOTODILE' | 'STARTER_CHIKORITA'
    | 'ROCKET_BASE_SECURITY_SWITCH' | 'ROCKET_BASE_OFFICE_DOOR' | 'ROCKET_BASE_TRANSMITTER_DOOR'
    | 'LUGIA_SHRINE_EVENT' | 'WHIRLPOOL_OBSTACLE_EVENT' | 'MAHOGANY_GYM_STATUE'
    | 'VENDING_MACHINE' | 'DEPT_ELEVATOR_PANEL' | 'DEPT_ELEVATOR'
    | 'CELADON_CAFE_TRASH' | 'CELADON_GYM_STATUE'
    | 'CERULEAN_GYM_MACHINE_PART' | 'CERULEAN_GYM_STATUE'
    | 'FUCHSIA_GYM_STATUE' | string;
}

export interface MapData {
  id: string; name: string; isIndoor?: boolean;
  width: number; height: number; tileSize: number;
  groundLayer: number[]; objectLayer: number[]; collisionGrid: number[];
  /** Cell index -> blocked edges of a one-sided wall: 1 up, 2 down, 4 left, 8 right. */
  sideWalls?: Record<number, number>;
  tileMap?: string[]; overlayMap?: (string | null)[];
  connections: Partial<Record<'NORTH' | 'EAST' | 'SOUTH' | 'WEST', MapConnection>>;
  warps: WarpEvent[]; bgEvents?: BgEvent[];
  encounterRates?: MapEncounterRates;
  grassEncounters: WildEncounterSlot[]; waterEncounters?: WildEncounterSlot[];
}

export type ItemPocket = 'BALLS' | 'ITEMS' | 'KEY_ITEMS' | 'TMS' | 'BERRIES';

export interface OverworldItemBall { id: string; mapId: string; region: 'johto' | 'kanto'; x: number; y: number; itemId: string; eventFlag: string; }
export type ItemBallEntry = OverworldItemBall;

export interface OverworldHiddenItem { id: string; mapId: string; region: 'johto' | 'kanto'; x: number; y: number; itemId: string; eventFlag: string; }
export type HiddenItemEntry = OverworldHiddenItem;

export interface OverworldFruitTree { id: string; mapId: string; region: 'johto' | 'kanto'; x: number; y: number; berryId: string; treeId: string; }
export type FruitTreeEntry = OverworldFruitTree;

export interface OverworldItemsDataset {
  summary: {
    totalItemBalls: number; totalHiddenItems: number; totalFruitTrees: number;
    total?: number; totalMapsWithItems?: number;
    johto?: { itemBalls: number; hiddenItems: number; fruitTrees: number; total: number };
    kanto?: { itemBalls: number; hiddenItems: number; fruitTrees: number; total: number };
  };
  itemBalls: OverworldItemBall[]; hiddenItems: OverworldHiddenItem[]; fruitTrees: OverworldFruitTree[];
  byMap: Record<string, { mapId?: string; region?: 'johto' | 'kanto'; itemBalls: OverworldItemBall[]; hiddenItems: OverworldHiddenItem[]; fruitTrees: OverworldFruitTree[]; }>;
}

export interface RadarPing {
  active: boolean; hasItemInRange: boolean;
  nearestItem: { eventFlag: string; itemId: string; x: number; y: number; distance: number; dx: number; dy: number; } | null;
  distance: number | null; dx: number; dy: number;
  bearing: 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'HERE' | 'NONE';
  bearingAngleDeg: number; angleRad: number;
  isFacingTarget: boolean; isFacingDirectly: boolean;
  proximityBand: 'NONE' | 'FAR' | 'MEDIUM' | 'CLOSE' | 'FACING';
}
