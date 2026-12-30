/**
 * @fileoverview The two Mt. Moon scenes: the rival battle on first entering Mt. Moon
 * (`maps/MountMoon.asm`) and the Monday-night Clefairy dance (`maps/MountMoonSquare.asm`).
 * Both use temporary `*_cutscene` people, which leaving or reloading the map removes.
 * @module world/MountMoonCutscenes
 * @layer world
 * @sections Text and helpers | Rival battle | Clefairy dance
 */

import type { Direction, MapData } from '../types/game';
import type { GridEntity } from './GridPhysics';
import type { StoryCutsceneContext } from './StoryCutscenes';
import type { OverworldItemManager } from './OverworldItemManager';
import { ScriptedWalk } from './ScriptedWalk';
import { makeNpc, resetBrokenRocksForMap } from './npcs/npcShared';
import { buildRivalTeam, resolvePlayerStarter } from '../battle/RivalTeams';
import { BattleAudio } from '../audio/BattleAudio';

export const MT_MOON_RIVAL_FLAG = 'EVENT_BEAT_RIVAL_IN_MT_MOON';
const MOON_STONE_FLAG = 'EVENT_MOUNT_MOON_SQUARE_HIDDEN_MOON_STONE';
/** Set = the rock over the stone is hidden (object_event 7,7). */
const ROCK_HIDDEN_FLAG = 'EVENT_MT_MOON_SQUARE_ROCK';
/** ENGINE_MT_MOON_SQUARE_CLEFAIRY(a daily flag), stored with the date it was set on. */
export const DANCE_FLAG = 'MT_MOON_CLEFAIRY_DANCED_ON:';

export const MT_MOON_RIVAL_BEFORE = (player: string): string[] => [
  '……… ……… ………',
  `It's been a while, ${player}.`,
  '…Since I lost to you, I thought about what I was lacking with my POKéMON…',
  'And we came up with an answer.',
  `${player}, now we'll show you!`,
];

/** The battle's win line, followed by the after-battle speech. */
export const MT_MOON_RIVAL_WIN = (player: string): string[] => [
  '……… ……… ………',
  'I thought I raised my POKéMON to be the best they could be…',
  "…But it still wasn't enough…",
  '……… ……… ………',
  '…You won, fair and square.',
  "I admit it. But this isn't the end.",
  "I'm going to be the greatest POKéMON trainer ever.",
  'Because these guys are behind me.',
  `…Listen, ${player}.`,
  "One of these days I'm going to prove how good I am by beating you.",
];

interface People {
  npcsByMap: Record<string, GridEntity[]>;
  storyFlags: Set<string>;
}

function refresh(flags: Set<string>): void {
  (flags as { bumpVersion?: () => void }).bumpVersion?.();
}

function removePeople(ctx: People, mapId: string, ids: string[]): void {
  ctx.npcsByMap[mapId] = (ctx.npcsByMap[mapId] || []).filter((n) => !ids.includes(n.id));
  refresh(ctx.storyFlags);
}

function addPeople(ctx: People, mapId: string, people: GridEntity[]): void {
  removePeople(ctx, mapId, people.map((p) => p.id));
  ctx.npcsByMap[mapId].push(...people);
  refresh(ctx.storyFlags);
}

/**
 * MAPCALLBACK_NEWMAP and MAPCALLBACK_OBJECTS: every warp into the square hides the rock and
 * the Moon Stone until that visit's dance. Continuing a save runs neither, so call it on warps only.
 */
export function hideMountMoonSquareRockAndStone(ctx: {
  storyFlags: Set<string>;
  overworldItemManager: Pick<OverworldItemManager, 'collectItem'>;
}): void {
  ctx.storyFlags.add(ROCK_HIDDEN_FLAG);
  // The A press reads the item manager, the Itemfinder reads the story flags.
  ctx.storyFlags.add(MOON_STONE_FLAG);
  ctx.overworldItemManager.collectItem(MOON_STONE_FLAG);
}

export async function triggerMountMoonRival(ctx: StoryCutsceneContext): Promise<void> {
  if (ctx.storyFlags.has(MT_MOON_RIVAL_FLAG)) return;
  const id = 'mount_moon_rival_cutscene';
  if (ctx.npcsByMap.mount_moon?.some((n) => n.id === id)) return;
  const name = ctx.rivalName || 'SILVER';
  const speaker = `❓ RIVAL ${name}`;
  const playerName = ctx.playerName || 'GOLD';
  const walkOpts = { speed: ctx.gameClock.playerSpeed, schedule: ctx.schedule };

  ctx.setCutsceneLocked(true);
  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'RIGHT';
  const rival = makeNpc(id, 7, 3, 'LEFT', 'silver', speaker, []);
  addPeople(ctx, 'mount_moon', [rival]);

  let handedOver = false;
  try {
    await ScriptedWalk.showExclamation(ctx.player, ctx, 450);
    await ScriptedWalk.walkPath(rival, ['LEFT', 'LEFT', 'LEFT'], walkOpts);
    ctx.audioManager.playBattleBgm('trainer');
    ctx.overworldHUD.openDialogue(MT_MOON_RIVAL_BEFORE(playerName), speaker, () => {
      const team = buildRivalTeam('mt_moon', resolvePlayerStarter(ctx.storyFlags, ctx.playerParty));
      ctx.triggerBattle(team[0], {
        isTrainer: true,
        trainerName: `Rival ${name}`,
        trainerTeam: team,
        onBattleEnd: (result: { winner?: string }) => {
          if (result?.winner === 'PLAYER') return;
          // No CANLOSE: the player whites out and the scene stays pending. The original's loss
          // line is inside the battle; here the player is already healing at the Center.
          removePeople(ctx, 'mount_moon', [id]);
          ctx.setCutsceneLocked(false);
        },
        onVictory: () => {
          ctx.storyFlags.add(MT_MOON_RIVAL_FLAG);
          ctx.defeatedTrainers.add('rival_mt_moon');
          ctx.overworldHUD.openDialogue(MT_MOON_RIVAL_WIN(playerName), speaker, () => {
            const exit: Direction[] = ['RIGHT', 'RIGHT', 'DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN'];
            void ScriptedWalk.walkPath(rival, exit, walkOpts).then(() => {
              removePeople(ctx, 'mount_moon', [id]);
              ctx.setCutsceneLocked(false);
              void ctx.saveCurrentGame();
            });
          });
        },
      });
    });
    handedOver = true;
  } finally {
    if (!handedOver) {
      removePeople(ctx, 'mount_moon', [id]);
      ctx.setCutsceneLocked(false);
    }
  }
}

export interface ClefairyDanceContext extends People {
  player: GridEntity;
  gameClock: { playerSpeed: number; getDayOfWeek: () => number; getTimeOfDay: () => string };
  overworldItemManager: Pick<OverworldItemManager, 'uncollectItem'>;
  overworldRenderer?: StoryCutsceneContext['overworldRenderer'];
  setCutsceneLocked?: (locked: boolean) => void;
  saveCurrentGame: () => Promise<void> | void;
  schedule?: StoryCutsceneContext['schedule'];
}

/** A leader movement: `jump_step` / `slow_jump_step` is two tiles with a hop, the others one. */
type Move = [Direction, number, boolean?];
/** ClefairyDanceStep1-5 (`maps/MountMoonSquare.asm`), performed while the second Clefairy follows. */
export const CLEFAIRY_DANCE_MOVES: readonly (readonly Move[])[] = [
  [['DOWN', 1, false], ['DOWN', 2, true]],
  [['RIGHT', 2, true]],
  [['UP', 1, false], ['UP', 2, true]],
  [['LEFT', 2, true]],
  [['DOWN', 1, false], ['DOWN', 2, true]],
];
/** ClefairyFleeMovement (`maps/MountMoonSquare.asm`). */
export const CLEFAIRY_FLEE_MOVES: readonly Move[] = [
  ['RIGHT', 1, false],
  ['RIGHT', 1, false],
  ['RIGHT', 1, false],
  ['RIGHT', 2, true],
  ['RIGHT', 1, false],
  ['RIGHT', 1, false],
];

/** `follow`: the second walks to where the first stood before each movement. No walkability check: the flight crosses walls. */
async function lead(ctx: ClefairyDanceContext, first: GridEntity, second: GridEntity, moves: readonly Move[]): Promise<void> {
  const opts = { speed: ctx.gameClock.playerSpeed, schedule: ctx.schedule };
  for (const [dir, tiles, hop] of moves) {
    const behind = ScriptedWalk.buildManhattanSteps(second.x, second.y, first.x, first.y);
    await Promise.all([
      ScriptedWalk.walkPath(first, new Array<Direction>(tiles).fill(dir), hop ? { ...opts, jump: true } : opts),
      ScriptedWalk.walkPath(second, behind, opts),
    ]);
  }
}

function pause(ctx: ClefairyDanceContext, ms: number): Promise<void> {
  const delay = Math.round(ms / Math.max(1, ctx.gameClock.playerSpeed));
  return new Promise((resolve) => void (ctx.schedule ?? setTimeout)(() => resolve(), delay));
}

async function runClefairyDance(ctx: ClefairyDanceContext): Promise<void> {
  const ids = ['mount_moon_square_fairy_1_cutscene', 'mount_moon_square_fairy_2_cutscene'];
  const first = makeNpc(ids[0], 6, 6, 'DOWN', 'fairy', 'CLEFAIRY', []);
  const second = makeNpc(ids[1], 7, 6, 'DOWN', 'fairy', 'CLEFAIRY', []);
  const cry = (): void => BattleAudio.playCry('clefairy');
  const opts = { speed: ctx.gameClock.playerSpeed, schedule: ctx.schedule };
  try {
    addPeople(ctx, 'mount_moon_square', [first, second]);
    await ScriptedWalk.walkPath(ctx.player, ['UP'], opts);
    await pause(ctx, 250);
    // `appear MOUNTMOONSQUARE_ROCK`: also brings back a rock smashed earlier this visit.
    resetBrokenRocksForMap('mount_moon_square');
    ctx.storyFlags.delete(ROCK_HIDDEN_FLAG);
    refresh(ctx.storyFlags);
    first.direction = 'RIGHT';
    cry();
    await pause(ctx, 500);
    for (const movement of CLEFAIRY_DANCE_MOVES) {
      cry();
      await lead(ctx, first, second, movement);
    }
    await ScriptedWalk.walkPath(second, ['DOWN'], opts);
    await lead(ctx, first, second, [['RIGHT', 1, false]]);
    first.direction = 'DOWN';
    await pause(ctx, 170);
    await ScriptedWalk.showExclamation(first, ctx, 250);
    cry();
    await pause(ctx, 250);
    await lead(ctx, first, second, CLEFAIRY_FLEE_MOVES);

    // `clearevent`: the Moon Stone under the rock can be found (again).
    ctx.overworldItemManager.uncollectItem(MOON_STONE_FLAG);
    ctx.storyFlags.delete(MOON_STONE_FLAG);
    for (const flag of ctx.storyFlags) if (flag.startsWith(DANCE_FLAG)) ctx.storyFlags.delete(flag);
    ctx.storyFlags.add(DANCE_FLAG + new Date().toDateString());
    void ctx.saveCurrentGame();
  } finally {
    removePeople(ctx, 'mount_moon_square', ids);
    ctx.setCutsceneLocked?.(false);
  }
}

/** coord_event 7,11: Monday nights, once a day. */
export function handleClefairyDanceStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: ClefairyDanceContext,
): boolean {
  if (currentMap?.id !== 'mount_moon_square' || coord.x !== 7 || coord.y !== 11) return false;
  if (ctx.gameClock.getDayOfWeek() !== 1 || ctx.gameClock.getTimeOfDay() !== 'NIGHT') return false;
  if (ctx.storyFlags.has(DANCE_FLAG + new Date().toDateString())) return false;

  ctx.setCutsceneLocked?.(true);
  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'UP';
  void runClefairyDance(ctx);
  return true;
}
