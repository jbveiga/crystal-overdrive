/**
 * @fileoverview Victory Road Cavern domain interactions: Rival Silver Ambush & Strength Boulders.
 * @module world/interactions/VictoryRoadInteractions
 * @role Victory Road Domain Interaction Handler
 * @exports VictoryRoadInteractions, handleVictoryRoadRival, handleVictoryRoadBoulder, handleVictoryRoadStep, getVictoryRoadInteractions, getVictoryRoadRivalTeam
 * @sections
 * 1. Types & Dialogue Constants
 * 2. Rival Team Dynamic Starter Resolver
 * 3. Rival Silver Confrontation & Battle Handler
 * 4. Strength Boulder Pusher Handler
 * 5. Victory Road Delegated Step Interceptor
 * 6. Interaction Registration Factory
 *
 * Strict Layer Purity: Zero DOM and zero PixiJS imports.
 */

import type { MapData } from '../../types/game';
import type { GridEntity } from '../GridPhysics';
import type { NpcInteractionHandler, NpcInteractionRegistration } from '../../types/gameContext';
import type { NpcInteractionContext } from '../../types/worldContext';
import type { PokemonInstance } from '../../types/pokemon';
import { BattleAudio } from '../../audio/BattleAudio';
import { getRivalTeamSpecs, resolvePlayerStarter } from '../../battle/RivalTeams';
import { handleStrengthBoulderInteract } from '../strengthBoulders';

// ============================================================================
// 1. Types & Dialogue Constants
// ============================================================================

export const VICTORY_ROAD_RIVAL_CHALLENGE: string[] = [
  'RIVAL: Hold it.',
  '…Are you going to take the POKéMON LEAGUE challenge?',
  "…Don't make me laugh. You're so much weaker than I am.",
  "I'm not like I was before. I now have the best and strongest POKéMON with me.",
  "I'm invincible! I'll crush you before you even see the LEAGUE doors!",
  'I challenge you!',
];

export const VICTORY_ROAD_RIVAL_DEFEAT: string[] = [
  "RIVAL: …I couldn't win…",
  'I gave it everything I had…',
  'What you possess, and what I lack…',
  "I'm beginning to understand what that dragon master said to me…",
  "…I haven't given up on becoming the greatest trainer…",
  "I'm going to find out why I can't win and become stronger…",
  'When I do, I will challenge you. And I will beat you down with all my power.',
  '…Humph! You keep at it until then.',
];

export const VICTORY_ROAD_RIVAL_POST_DEFEAT: string[] = [
  'RIVAL: …Go on to the LEAGUE. Next time we battle, I will prove that I have changed!',
];

// ============================================================================
// 2. Rival Team Dynamic Starter Resolver
// ============================================================================

export interface RivalPokemonSpec {
  speciesId: string;
  level: number;
  moves: string[];
}

export function getVictoryRoadRivalTeam(
  playerParty: PokemonInstance[] = [],
  storyFlags: ReadonlySet<string> = new Set()
): RivalPokemonSpec[] {
  return getRivalTeamSpecs('victory_road', resolvePlayerStarter(storyFlags, playerParty));
}

// ============================================================================
// 3. Rival Silver Confrontation & Battle Handler
// ============================================================================

export const handleVictoryRoadRival: NpcInteractionHandler = (
  targetNpc: GridEntity,
  currentMap: MapData,
  ctx: NpcInteractionContext
) => {
  const speaker = targetNpc?.speaker || '🔴 RIVAL SILVER';
  const openDialogue = ctx.openDialogue || (ctx as any).overworldHUD?.openDialogue?.bind((ctx as any).overworldHUD);
  const showToast = ctx.showToast || (ctx as any).overworldHUD?.showToast?.bind((ctx as any).overworldHUD);

  if (ctx.storyFlags.has('victory_road_rival_defeated')) {
    openDialogue?.(VICTORY_ROAD_RIVAL_POST_DEFEAT, speaker);
    return true;
  }

  const teamSpecs = getVictoryRoadRivalTeam(ctx.playerParty, ctx.storyFlags);
  targetNpc.trainerTeam = teamSpecs;
  targetNpc.trainerPokemon = teamSpecs[0];

  openDialogue?.(VICTORY_ROAD_RIVAL_CHALLENGE, speaker, () => {
    const team = ctx.buildTrainerTeamInstances ? ctx.buildTrainerTeamInstances(targetNpc) : [];
    if (team.length === 0) return;

    ctx.audioManager?.playBattleBgm?.('trainer');
    ctx.triggerBattle(team[0], {
      isTrainer: true,
      trainerName: targetNpc.trainerName || 'Rival Silver',
      trainerTeam: team,
      onVictory: () => {
        ctx.storyFlags.add('victory_road_rival_defeated');
        ctx.defeatedTrainers.add('rival_victory_road');

        // Silver steps aside to (12, 7) facing RIGHT, clearing exit ladder at (13, 5)
        targetNpc.x = 12;
        targetNpc.y = 7;
        targetNpc.gridX = 12;
        targetNpc.gridY = 7;
        targetNpc.targetX = 12;
        targetNpc.targetY = 7;
        targetNpc.renderX = 12;
        targetNpc.renderY = 7;
        targetNpc.direction = 'RIGHT';
        targetNpc.isMoving = false;
        targetNpc.progress = 0;

        BattleAudio.playOverworldSound('KEY_ITEM');
        openDialogue?.(VICTORY_ROAD_RIVAL_DEFEAT, speaker, () => {
          showToast?.('⚔️ Rival Silver accepted defeat and stepped aside!');
          ctx.saveCurrentGame?.();
          if (currentMap) ctx.renderMap?.(currentMap);
        });
      },
    });
  });

  return true;
};

// ============================================================================
// 4. Strength Boulder Pusher Handler
// ============================================================================

export const handleVictoryRoadBoulder: NpcInteractionHandler = handleStrengthBoulderInteract;

// ============================================================================
// 5. Victory Road Delegated Step Interceptor
// ============================================================================

export function handleVictoryRoadStep(
  coord: { x: number; y: number },
  currentMap: MapData,
  ctx: any
): boolean {
  if (currentMap.id !== 'victory_road') return false;
  if (ctx.storyFlags?.has('victory_road_rival_defeated')) return false;

  // Exit ladder chokepoint at (12..14, 8) heading north
  if (coord.y === 8 && coord.x >= 12 && coord.x <= 14) {
    if (ctx.player) {
      ctx.player.isMoving = false;
      ctx.player.progress = 0;
      ctx.player.direction = 'UP';
    }
    BattleAudio.playOverworldSound('EXCLAMATION');

    const npcs = ctx.npcsByMap?.victory_road || [];
    let rival = npcs.find((n: GridEntity) => n.id === 'victory_road_rival');
    if (!rival) {
      rival = {
        id: 'victory_road_rival',
        x: 18,
        y: 13,
        gridX: 18,
        gridY: 13,
        renderX: 18,
        renderY: 13,
        targetX: 18,
        targetY: 13,
        direction: 'UP',
        sprite: 'silver',
        speaker: '🔴 RIVAL SILVER',
        action: 'VICTORY_ROAD_RIVAL_EVENT',
      };
    }

    handleVictoryRoadRival(rival, currentMap, ctx);
    return true;
  }

  return false;
}

// ============================================================================
// 6. Interaction Registration Factory
// ============================================================================

export function getVictoryRoadInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['VICTORY_ROAD_RIVAL_EVENT'],
      npcIds: ['victory_road_rival'],
      handler: handleVictoryRoadRival,
    },
    {
      npcIds: [
        'cianwood_gym_boulder_1',
        'cianwood_gym_boulder_2',
        'cianwood_gym_boulder_3',
        'cianwood_gym_boulder_4',
      ],
      handler: handleVictoryRoadBoulder,
    },
  ];
}
