/**
 * @fileoverview Post-battle level-up evolution checks and move-learning flow.
 * @module battle/state/PostBattleEvolutionHelper
 * @layer battle
 */

import type { BattleSessionContext } from '../../types/gameContext';
import { EvolutionManager } from '../../world/EvolutionManager';
import { PokemonFactory } from '../PokemonFactory';

/**
 * Checks and runs post-battle Level-Up Evolution sequences for any eligible party Pokémon.
 */
export async function runPostBattleEvolutions(ctx: BattleSessionContext): Promise<void> {
  for (const member of ctx.playerParty) {
    if (member.isEgg || member.currentHp <= 0) continue;
    const evoCandidate = EvolutionManager.canEvolve(member, {
      trigger: 'LEVEL_UP',
      level: member.level,
      timeOfDay: ctx.gameClock.getTimeOfDay(),
    });
    if (!evoCandidate) continue;

    const evoResult = await ctx.playEvolutionScene(member, evoCandidate.targetSpeciesId);
    if (!evoResult.evolved) continue;

    const targetSpecies =
      evoResult.newSpeciesId || evoResult.targetSpecies || evoCandidate.targetSpeciesId;
    if (member.speciesId.toLowerCase() !== targetSpecies.toLowerCase()) {
      EvolutionManager.executeEvolution(member, targetSpecies);
    }
    // The original marks an evolved species seen and caught (engine/pokemon/evolve.asm)
    ctx.seenSpecies.add(member.speciesId);
    ctx.caughtSpecies.add(member.speciesId);
    const evoMoves = await PokemonFactory.getLearnableMovesAtLevel(
      member.speciesId,
      member.level
    );
    for (const moveId of evoMoves) {
      if (member.moves.some((m) => m.moveId === moveId)) continue;
      const moveData = PokemonFactory.getMoveData(moveId);
      if (member.moves.length < 4) {
        member.moves.push({
          moveId: moveData.id,
          currentPp: moveData.pp,
          maxPp: moveData.pp,
        });
        ctx.overworldHUD.showToast(`✨ ${member.nickname} learned ${moveData.name}!`);
      } else {
        const chosenSlot = await ctx.openMoveReplacementModal(member, moveData);
        if (chosenSlot !== null && chosenSlot >= 0 && chosenSlot < 4) {
          const replacedMove = member.moves[chosenSlot];
          let replacedName = replacedMove.moveId.toUpperCase();
          try {
            const replacedData = PokemonFactory.getMoveData(replacedMove.moveId);
            replacedName = replacedData.name;
          } catch {}
          member.moves[chosenSlot] = {
            moveId: moveData.id,
            currentPp: moveData.pp,
            maxPp: moveData.pp,
          };
          ctx.overworldHUD.showToast(
            `✨ ${member.nickname} forgot ${replacedName} and learned ${moveData.name}!`
          );
        } else {
          ctx.overworldHUD.showToast(
            `${member.nickname} did not learn ${moveData.name}.`
          );
        }
      }
    }
  }
}
