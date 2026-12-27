/**
 * @fileoverview npcShared domain module implementation.
 * @module world/npcs/npcShared
 * @role npcShared Component
 * @exports makeNpc, GuideGentTourLegDef, GUIDE_GENT_TOUR_LEGS
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-327: Implementation | L328-655: Handlers & Exports
 */

import type { Direction } from '../../types/game';
import type { GridEntity, NpcMovementType } from '../GridPhysics';
import {
  isRockBroken,
  markRockBroken,
  resetBrokenRocksForMap,
  clearAllBrokenRocks,
} from '../brokenRocks';

export { markRockBroken, isRockBroken, resetBrokenRocksForMap, clearAllBrokenRocks };

const STATIONARY_SPRITE_TYPES = new Set<GridEntity['spriteType']>([
  'nurse',
  'clerk',
  'receptionist',
  'bike_shop_owner',
  'sudowoodo',
  'lapras',
  'suicune',
  'raikou',
  'entei',
  'ho_oh',
  'lugia',
  'gyarados',
  'electrode',
  'voltorb',
  'boulder',
  'fruit_tree',
  'farfetchd',
  'murkrow',
  'slowpoke',
  'miltank',
  'butterfree',
  'prof_elm',
  'oak',
  'mom',
  'elder_li',
  'falkner',
  'whitney',
  'morty',
  'clair',
  'pryce',
  'silver',
]);

const STATIONARY_NPC_ID_PATTERNS = [
  // Door guards stand still in the original (SPRITEMOVEDATA_STANDING_*); wandering opens the door
  'blackthorn_city_super_nerd_',
  'blackthorn_city_gramps_',
  'route_5_pokefan_m',
  'route_6_pokefan_m_0',
  'nurse',
  'clerk',
  'guard',
  'blocker',
  'officer',
  'guide',
  'statue',
  'sign',
  'shutter',
  'door',
  'switch',
  'elevator',
  'cut_tree',
  'boulder',
  'snorlax',
  'sudowoodo',
  'gyarados',
  'suicune',
  'raikou',
  'entei',
  'beasts',
  'lugia',
  'ho_oh',
  'rival',
  'silver',
  'kurt',
  'elm',
  'oak',
  'mom',
  'bill',
  'lance',
  'falkner',
  'bugsy',
  'whitney',
  'morty',
  'chuck',
  'jasmine',
  'pryce',
  'clair',
  'brock',
  'misty',
  'surge',
  'erika',
  'janine',
  'sabrina',
  'blaine',
  'blue',
  'will',
  'koga',
  'bruno',
  'karen',
  'proton',
  'petrel',
  'ariana',
  'archer',
  'director',
  'kimono',
  'farfetchd',
  'apprentice',
  'cut_master',
  'tutor',
  'day_care',
  'daycare',
  'namerater',
  'name_rater',
  'move_deleter',
  'deleter',
  'guru',
  'mania',
  'recluse',
  'warden',
  'captain',
  'conductor',
  'salesman',
  'merchant',
  'haircut',
  'brother',
  'trade',
  'sibling',
  'monica',
  'tuscany',
  'wesley',
  'arthur',
  'frieda',
  'santos',
  'sunny',
  'kenya',
  'randy',
];

function hashNpcKey(id: string, x: number, y: number): number {
  let h = (x * 37 + y * 101) | 0;
  for (let i = 0; i < id.length; i++) {
    h = ((h << 5) - h + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function resolveDefaultNpcMovement(
  id: string,
  x: number,
  y: number,
  spriteType: GridEntity['spriteType'],
  opts: {
    wanders?: boolean;
    movementType?: NpcMovementType;
    wanderRadius?: number;
    talkAcrossCounter?: boolean;
    action?: GridEntity['action'];
    trainerId?: string;
    visionRange?: number;
    trainerTeam?: GridEntity['trainerTeam'];
    team?: GridEntity['trainerTeam'];
  }
): { wanders: boolean; movementType: NpcMovementType; wanderRadius: number } {
  if (opts.movementType) {
    const isMovingType = opts.movementType !== 'STILL';
    return {
      wanders: opts.wanders ?? isMovingType,
      movementType: opts.movementType,
      wanderRadius: opts.wanderRadius ?? (opts.movementType === 'SPINRANDOM' ? 0 : 1),
    };
  }
  if (opts.wanders === true) {
    return {
      wanders: true,
      movementType: 'WANDER',
      wanderRadius: opts.wanderRadius ?? 1,
    };
  }
  if (
    opts.wanders === false ||
    opts.talkAcrossCounter ||
    opts.action ||
    opts.trainerId ||
    (opts.visionRange && opts.visionRange > 0) ||
    (opts.trainerTeam && opts.trainerTeam.length > 0) ||
    (opts.team && opts.team.length > 0) ||
    STATIONARY_SPRITE_TYPES.has(spriteType)
  ) {
    return { wanders: false, movementType: 'STILL', wanderRadius: 0 };
  }

  const lowerId = id.toLowerCase();
  for (let i = 0; i < STATIONARY_NPC_ID_PATTERNS.length; i++) {
    if (lowerId.includes(STATIONARY_NPC_ID_PATTERNS[i])) {
      return { wanders: false, movementType: 'STILL', wanderRadius: 0 };
    }
  }

  // Deterministic Gen 2 ambient NPC movement assignment (WANDER, WALK_LEFT_RIGHT, WALK_UP_DOWN, SPINRANDOM)
  const h = hashNpcKey(id, x, y) % 5;
  if (h === 0 || h === 1) {
    return { wanders: true, movementType: 'WANDER', wanderRadius: opts.wanderRadius ?? 1 };
  }
  if (h === 2) {
    return { wanders: true, movementType: 'WALK_LEFT_RIGHT', wanderRadius: opts.wanderRadius ?? 1 };
  }
  if (h === 3) {
    return { wanders: true, movementType: 'WALK_UP_DOWN', wanderRadius: opts.wanderRadius ?? 1 };
  }
  return { wanders: true, movementType: 'SPINRANDOM', wanderRadius: 0 };
}

export const makeNpc = (
  id: string,
  x: number,
  y: number,
  direction: Direction,
  spriteType: GridEntity['spriteType'],
  speaker: string,
  pages: string[],
  opts: {
    wanders?: boolean;
    movementType?: NpcMovementType;
    wanderRadius?: number;
    talkAcrossCounter?: boolean;
    action?: GridEntity['action'];
    trainerId?: string;
    trainerName?: string;
    trainerClass?: string;
    visionRange?: number;
    challengePages?: string[];
    defeatPages?: string[];
    trainerPokemon?: GridEntity['trainerPokemon'];
    trainerTeam?: GridEntity['trainerTeam'];
    team?: GridEntity['trainerTeam'];
  } = {}
): GridEntity => {
  const movement = resolveDefaultNpcMovement(id, x, y, spriteType, opts);
  return {
    id, x, y, originX: x, originY: y, originDirection: direction,
    gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y,
    direction, isMoving: false, progress: 0, isPlayer: false,
    spriteType, speaker, pages,
    wanders: movement.wanders,
    movementType: movement.movementType,
    wanderRadius: movement.wanderRadius,
    talkAcrossCounter: opts.talkAcrossCounter ?? false,
    action: opts.action, trainerId: opts.trainerId, trainerName: opts.trainerName, trainerClass: opts.trainerClass,
    visionRange: opts.visionRange, challengePages: opts.challengePages, defeatPages: opts.defeatPages,
    trainerPokemon: opts.trainerPokemon, trainerTeam: opts.trainerTeam || opts.team,
    team: opts.team || opts.trainerTeam,
  };
};

export interface GuideGentTourLegDef {
  leg: number;
  name: string;
  steps: Direction[];
  guideEnd: { x: number; y: number; direction: Direction };
  playerEnd: { x: number; y: number; direction: Direction };
  dialoguePages?: string[];
  isRetireLeg?: boolean;
}

export const GUIDE_GENT_TOUR_LEGS: GuideGentTourLegDef[] = [
  {
    leg: 1,
    name: 'Pokemon Center',
    steps: ['LEFT', 'LEFT', 'UP', 'LEFT'],
    guideEnd: { x: 29, y: 5, direction: 'UP' },
    playerEnd: { x: 30, y: 5, direction: 'UP' },
    dialoguePages: [
      "GUIDE GENT: This is a POKéMON CENTER. They heal your POKéMON in no time at all. You'll be relying on them a lot, so you ought to know about them.",
    ],
  },
  {
    leg: 2,
    name: 'Pokemon Mart',
    steps: ['LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT'],
    guideEnd: { x: 23, y: 5, direction: 'UP' },
    playerEnd: { x: 24, y: 5, direction: 'UP' },
    dialoguePages: [
      "GUIDE GENT: This is a POKéMON MART. They sell BALLS for catching wild POKéMON and other useful items.",
    ],
  },
  {
    leg: 3,
    name: 'Route 30 Road',
    steps: ['LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT', 'LEFT'],
    guideEnd: { x: 16, y: 5, direction: 'UP' },
    playerEnd: { x: 17, y: 5, direction: 'UP' },
    dialoguePages: [
      "GUIDE GENT: ROUTE 30 is out this way. Trainers will be battling their prized POKéMON there.",
    ],
  },
  {
    leg: 4,
    name: 'The Sea',
    steps: ['LEFT', 'LEFT', 'LEFT', 'DOWN', 'LEFT', 'LEFT', 'LEFT', 'DOWN'],
    guideEnd: { x: 10, y: 7, direction: 'LEFT' },
    playerEnd: { x: 10, y: 6, direction: 'LEFT' },
    dialoguePages: [
      "GUIDE GENT: This is the sea, as you can see. Some POKéMON are found only in water.",
    ],
  },
  {
    leg: 5,
    name: "Guide Gent's House Porch",
    steps: ['DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT', 'RIGHT'],
    guideEnd: { x: 25, y: 11, direction: 'LEFT' },
    playerEnd: { x: 24, y: 11, direction: 'RIGHT' },
    dialoguePages: [
      "GUIDE GENT: Here... It's my house! Thanks for your company. I'd like you to have this!",
    ],
  },
  {
    leg: 6,
    name: 'Retire Inside House',
    steps: ['UP', 'UP'],
    guideEnd: { x: 25, y: 9, direction: 'UP' },
    playerEnd: { x: 24, y: 11, direction: 'UP' },
    isRetireLeg: true,
  },
];

export function calculateTourLegCoordinates(
  initialGuidePos: { x: number; y: number } = { x: 32, y: 6 },
  initialPlayerPos: { x: number; y: number } = { x: 32, y: 7 },
  legs: GuideGentTourLegDef[] = GUIDE_GENT_TOUR_LEGS
): Array<{
  leg: number;
  name: string;
  guideEnd: { x: number; y: number; direction: Direction };
  playerEnd: { x: number; y: number; direction: Direction };
  path: Array<{
    guide: { x: number; y: number };
    player: { x: number; y: number };
  }>;
}> {
  const deltas: Record<Direction, { dx: number; dy: number }> = {
    UP: { dx: 0, dy: -1 },
    DOWN: { dx: 0, dy: 1 },
    LEFT: { dx: -1, dy: 0 },
    RIGHT: { dx: 1, dy: 0 },
  };

  let curGuide = { ...initialGuidePos };
  let curPlayer = { ...initialPlayerPos };
  const results: Array<{
    leg: number;
    name: string;
    guideEnd: { x: number; y: number; direction: Direction };
    playerEnd: { x: number; y: number; direction: Direction };
    path: Array<{
      guide: { x: number; y: number };
      player: { x: number; y: number };
    }>;
  }> = [];

  for (const leg of legs) {
    const path: Array<{
      guide: { x: number; y: number };
      player: { x: number; y: number };
    }> = [];

    for (const step of leg.steps) {
      const d = deltas[step];
      const nextGuide = { x: curGuide.x + d.dx, y: curGuide.y + d.dy };
      if (!leg.isRetireLeg) {
        curPlayer = { x: curGuide.x, y: curGuide.y };
      }
      curGuide = nextGuide;
      path.push({
        guide: { ...curGuide },
        player: { ...curPlayer },
      });
    }

    results.push({
      leg: leg.leg,
      name: leg.name,
      guideEnd: { ...curGuide, direction: leg.guideEnd.direction },
      playerEnd: { ...curPlayer, direction: leg.playerEnd.direction },
      path,
    });
  }

  return results;
}

export { isNpcActiveForStoryFlags } from './npcStoryVisibility';

export type GuideGentTourLeg = GuideGentTourLegDef;
export {
  type DaySiblingInfo,
  type DaySiblingConfig,
  DAY_SIBLINGS,
  DAY_OF_WEEK_SIBLINGS,
  resolveDaySiblingInteraction,
  resolveElmLabDialogue,
} from './daySiblingsAndElmDialogue';

