/**
 * @fileoverview Indigo Plateau PokéCenter 1F Mon/Wed Rival battle
 * (`PlateauRivalBattle1` / `PlateauRivalBattle2` in `maps/IndigoPlateauPokecenter1F.asm`).
 * @module world/IndigoPlateauRivalCutscene
 * @layer world
 */

import type { Direction } from '../types/game';
import type { StoryCutsceneContext } from './StoryCutscenes';
import { MT_MOON_RIVAL_FLAG } from './MountMoonCutscenes';
import { ScriptedWalk } from './ScriptedWalk';
import { makeNpc } from './npcs/npcShared';
import { buildRivalTeam, resolvePlayerStarter } from '../battle/RivalTeams';

export const INDIGO_RIVAL_FLAG_PREFIX = 'ENGINE_INDIGO_PLATEAU_RIVAL_FIGHT:';
export const INDIGO_RIVAL_NPC_ID = 'indigo_plateau_rival_cutscene';

/** `PlateauRivalMovement1` / `PlateauRivalMovement2` (5 steps UP). */
export const INDIGO_RIVAL_APPROACH_PATH: readonly Direction[] = ['UP', 'UP', 'UP', 'UP', 'UP'];
/** `PlateauRivalLeavesMovement` (5 steps DOWN). */
export const INDIGO_RIVAL_DEPART_PATH: readonly Direction[] = ['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN'];

export const INDIGO_RIVAL_BEFORE = (playerName: string): string[] => [
  'Hold it.',
  "You're going to take the POKéMON LEAGUE challenge now?",
  "That's not going to happen.",
  'My super-well-trained POKéMON are going to pound you.',
  `${playerName}! I challenge you!`,
];

export const INDIGO_RIVAL_AFTER: string[] = [
  '…Darn… I still can’t win…',
  'I… I have to think more about my POKéMON…',
  'Humph! Try not to lose!',
];

export function indigoRivalDailyFlag(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${INDIGO_RIVAL_FLAG_PREFIX}${y}-${m}-${d}`;
}

export function isIndigoPlateauRivalDay(dayOfWeek: number): boolean {
  // Original checks: skip Sun(0), Tue(2), Thu(4), Fri(5), Sat(6) -> Mon(1) or Wed(3) only.
  return dayOfWeek === 1 || dayOfWeek === 3;
}

export function canTriggerIndigoPlateauRival(
  storyFlags: ReadonlySet<string>,
  now: Date = new Date()
): boolean {
  if (!storyFlags.has(MT_MOON_RIVAL_FLAG)) return false;
  if (!isIndigoPlateauRivalDay(now.getDay())) return false;
  return !storyFlags.has(indigoRivalDailyFlag(now));
}

function refreshFlags(flags: Set<string>): void {
  (flags as { bumpVersion?: () => void }).bumpVersion?.();
}

function removeRival(ctx: StoryCutsceneContext): void {
  if (ctx.npcsByMap.indigo_plateau_poke_center) {
    ctx.npcsByMap.indigo_plateau_poke_center = ctx.npcsByMap.indigo_plateau_poke_center.filter(
      (n) => n.id !== INDIGO_RIVAL_NPC_ID
    );
    refreshFlags(ctx.storyFlags);
  }
}

export async function triggerIndigoPlateauRival(
  ctx: StoryCutsceneContext,
  coordX: number,
  now: Date = new Date()
): Promise<void> {
  if (coordX !== 16 && coordX !== 17) return;
  if (!canTriggerIndigoPlateauRival(ctx.storyFlags, now)) return;
  if (ctx.npcsByMap.indigo_plateau_poke_center?.some((n) => n.id === INDIGO_RIVAL_NPC_ID)) return;

  const isBattle1 = coordX === 16;
  const rivalX = isBattle1 ? 17 : 16;
  const rivalEndDir: Direction = isBattle1 ? 'LEFT' : 'RIGHT';
  const playerEndDir: Direction = isBattle1 ? 'RIGHT' : 'LEFT';
  const name = ctx.rivalName || 'SILVER';
  const speaker = `🔴 RIVAL ${name}`;
  const playerName = ctx.playerName || 'GOLD';
  const walkOpts = { speed: ctx.gameClock.playerSpeed, schedule: ctx.schedule };
  const dailyFlag = indigoRivalDailyFlag(now);

  ctx.setCutsceneLocked(true);
  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'DOWN';

  const rival = makeNpc(INDIGO_RIVAL_NPC_ID, rivalX, 9, 'UP', 'silver', speaker, []);
  if (!ctx.npcsByMap.indigo_plateau_poke_center) ctx.npcsByMap.indigo_plateau_poke_center = [];
  ctx.npcsByMap.indigo_plateau_poke_center.push(rival);
  refreshFlags(ctx.storyFlags);

  let handedOver = false;
  try {
    await ScriptedWalk.showExclamation(ctx.player, ctx, 450);
    await ScriptedWalk.walkPath(rival, [...INDIGO_RIVAL_APPROACH_PATH], walkOpts);
    rival.direction = rivalEndDir;
    ctx.player.direction = playerEndDir;
    ctx.audioManager.playBattleBgm('trainer');

    ctx.overworldHUD.openDialogue(INDIGO_RIVAL_BEFORE(playerName), speaker, () => {
      ctx.storyFlags.add('EVENT_INDIGO_PLATEAU_POKECENTER_RIVAL');
      const team = buildRivalTeam('indigo_plateau', resolvePlayerStarter(ctx.storyFlags, ctx.playerParty));
      ctx.triggerBattle(team[0], {
        isTrainer: true,
        trainerName: `Rival ${name}`,
        trainerTeam: team,
        onBattleEnd: (result: { winner?: string }) => {
          if (result?.winner === 'PLAYER') return;
          removeRival(ctx);
          ctx.setCutsceneLocked(false);
        },
        onVictory: () => {
          ctx.defeatedTrainers.add('rival_indigo_plateau');
          ctx.overworldHUD.openDialogue(INDIGO_RIVAL_AFTER, speaker, () => {
            ctx.player.direction = 'DOWN';
            void ScriptedWalk.walkPath(rival, [...INDIGO_RIVAL_DEPART_PATH], walkOpts).then(() => {
              removeRival(ctx);
              ctx.storyFlags.add(dailyFlag);
              ctx.audioManager.restoreOverworldBgm?.();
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
      removeRival(ctx);
      ctx.setCutsceneLocked(false);
    }
  }
}
