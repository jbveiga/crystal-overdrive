/**
 * @fileoverview Experience, stat experience, level-ups and move learning for one fainted foe.
 * @module battle/state/ExperienceAward
 * @layer battle
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { gainLevelFriendship } from '../../core/friendship';
import { resolveLocationId } from '../../world/townMapData';
import type { ExpShareMode, PokemonInstance } from '../../types/game';
import type { BattleSessionContext } from '../../types/gameContext';
import { PokemonFactory, type PartyExpAward } from '../PokemonFactory';
import { BattleSessionDebug } from './BattleSessionDebug';

/**
 * Awards one fainted foe at once, as core.asm UpdateBattleStateAndExperienceAfterEnemyFaint does.
 * `participantUids` is the battle's participant set (party uids sent out against this foe's side).
 * `leveledUids` collects who levelled up, for the evolution check after the battle (wEvolvableFlags).
 */
export async function awardExperienceForFaintedFoe(
  ctx: BattleSessionContext,
  foe: PokemonInstance,
  activeBattler: PokemonInstance,
  isTrainer: boolean,
  leveledUids: Set<string>,
  participantUids: ReadonlySet<string>
): Promise<void> {
  const expShareMode: ExpShareMode = ctx.gameOptions.expShare || 'CAPPED';
  const awards = PokemonFactory.distributePartyExp(
    ctx.playerParty,
    activeBattler,
    PokemonFactory.calculateExpGain(foe, isTrainer),
    expShareMode,
    ctx.inventory.badges.length,
    undefined,
    foe.baseStats,
    participantUids
  );

  // 1. Active battler first, then the other participants (each names itself, as the original does)
  for (const award of awards) {
    if (!award.isActiveBattler && !award.isParticipant) continue;
    const member = award.pokemon;
    await BattleSessionDebug.awaitStep(
      `exp.showMessage:${member.nickname}`,
      ctx.battleHUD.showMessage(
        award.isCapped
          ? `🧢 ${member.nickname} is at the level cap (Lv. ${award.levelCap})! Received 1 EXP.`
          : `${member.nickname} gained ${award.expAwarded} EXP. Points!`
      )
    );
    if (!award.isActiveBattler) continue;
    ctx.battleHUD.updateExp(member);
    ctx.battleHUD.updateHp(true, member.currentHp, member.stats.hp);
    await levelUp(ctx, award, leveledUids);
  }

  // 2. Benched party members via one summary (Pokémon Unbound style), then their level-ups
  const benchSummary = PokemonFactory.formatBenchExpShareSummary(awards);
  if (benchSummary) {
    await ctx.battleHUD.showMessage(benchSummary);
  }
  for (const award of awards) {
    if (!award.isActiveBattler) await levelUp(ctx, award, leveledUids);
  }
}

async function levelUp(
  ctx: BattleSessionContext,
  award: PartyExpAward,
  leveledUids: Set<string>
): Promise<void> {
  if (!award.leveledUp) return;
  const member = award.pokemon;
  leveledUids.add(member.uid);
  gainLevelFriendship(member, resolveLocationId(ctx.mapManager.getCurrentMap?.()?.id));
  BattleAudio.playBallEvent('LEVEL_UP');
  await ctx.battleHUD.showMessage(`🎉 ${member.nickname} grew to Lv. ${award.newLevel}!`);

  // As the original (engine/battle/core.asm .level_loop): the moves of every level
  // gained, in order, checking the current moves at each one.
  const learnableMoveIds: string[] = [];
  for (let level = (award.oldLevel ?? award.newLevel - 1) + 1; level <= award.newLevel; level++) {
    learnableMoveIds.push(...(await PokemonFactory.getLearnableMovesAtLevel(member.speciesId, level)));
  }

  for (const newMoveId of learnableMoveIds) {
    if (member.moves.some((m) => m.moveId === newMoveId)) continue;

    const newMoveData = PokemonFactory.getMoveData(newMoveId);
    const learned = { moveId: newMoveData.id, currentPp: newMoveData.pp, maxPp: newMoveData.pp };

    if (member.moves.length < 4) {
      // Auto-learn if fewer than 4 moves
      member.moves.push(learned);
      BattleAudio.playBallEvent('LEVEL_UP');
      await ctx.battleHUD.showMessage(`✨ ${member.nickname} learned ${newMoveData.name}!`);
      continue;
    }
    // Prompt to forget an existing move or decline
    const chosenIdx = await BattleSessionDebug.awaitStep(
      `hud.promptMoveForget:${newMoveData.id}`,
      ctx.battleHUD.promptMoveForget(member, newMoveData)
    );
    if (chosenIdx !== null && chosenIdx >= 0 && chosenIdx < 4) {
      const forgottenData = PokemonFactory.getMoveData(member.moves[chosenIdx].moveId);
      member.moves[chosenIdx] = learned;
      BattleAudio.playBallEvent('LEVEL_UP');
      await ctx.battleHUD.showMessage(
        `1, 2, and... Poof! ${member.nickname} forgot ${forgottenData.name} and learned ${newMoveData.name}!`
      );
    } else {
      await ctx.battleHUD.showMessage(`${member.nickname} did not learn ${newMoveData.name}.`);
    }
  }
}
