/**
 * @fileoverview Post-battle level-up evolution checks and move-learning flow.
 * @module battle/state/PostBattleEvolutionHelper
 * @layer battle
 */

import type { BattleSessionContext } from '../../types/gameContext';
import type { MoveData, PokemonInstance } from '../../types/game';
import { EvolutionManager } from '../../world/EvolutionManager';
import { PokemonFactory } from '../PokemonFactory';
import { BattleSessionDebug } from './BattleSessionDebug';

/**
 * Records capture or defeat flags for roaming beasts and single-encounter legendaries.
 */
export function recordLegendaryEncounterResolution(
  ctx: BattleSessionContext,
  caughtSpeciesIds: Set<string>,
  oppSpecies: string,
  isRoamerSpecies: boolean,
  wasCaught: boolean
): void {
  if (wasCaught) {
    caughtSpeciesIds.add(oppSpecies);
    ctx.caughtSpecies?.add(oppSpecies);
  }
  if (isRoamerSpecies) {
    if (wasCaught) {
      ctx.roamingManager.markCaught(oppSpecies);
      ctx.storyFlags.add(`caught_${oppSpecies}`);
      ctx.storyFlags.add(`EVENT_CAUGHT_${oppSpecies.toUpperCase()}`);
    } else {
      ctx.roamingManager.markDefeated(oppSpecies);
      ctx.storyFlags.add(`${oppSpecies}_defeated`);
      ctx.storyFlags.add(`EVENT_FOUGHT_${oppSpecies.toUpperCase()}`);
    }
    ctx.overworldHUD.hideRoamerAlert();
    ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
  }
  if (oppSpecies === 'suicune') {
    ctx.storyFlags.add('suicune_caught_or_defeated');
    ctx.storyFlags.add('EVENT_FOUGHT_SUICUNE');
    if (wasCaught) ctx.storyFlags.add('EVENT_CAUGHT_SUICUNE');
  } else if (oppSpecies === 'lugia') {
    ctx.storyFlags.add('lugia_defeated');
    ctx.storyFlags.add('EVENT_FOUGHT_LUGIA');
    if (wasCaught) ctx.storyFlags.add('EVENT_CAUGHT_LUGIA');
  } else if (oppSpecies === 'hooh') {
    ctx.storyFlags.add('ho_oh_defeated');
    ctx.storyFlags.add('EVENT_FOUGHT_HO_OH');
    if (wasCaught) ctx.storyFlags.add('EVENT_CAUGHT_HO_OH');
  } else if (oppSpecies === 'celebi') {
    ctx.storyFlags.add('EVENT_FOUGHT_CELEBI');
    if (wasCaught) ctx.storyFlags.add('EVENT_CAUGHT_CELEBI');
  }
}

/**
 * Checks and runs post-battle Level-Up Evolution sequences for any eligible party Pokémon.
 */
export async function runPostBattleEvolutions(
  ctx: BattleSessionContext,
  leveledUids: ReadonlySet<string> = new Set(),
  excludeUids: ReadonlySet<string> = new Set()
): Promise<void> {
  for (const member of ctx.playerParty) {
    // A Pokémon just caught in this battle never levelled up (wEvolvableFlags is clear; in the
    // Bug-Catching Contest wContestMon is held separately from the party until after judging).
    if (member.isEgg || excludeUids.has(member.uid)) continue;
    const didLevelUp = leveledUids.has(member.uid);
    // EvolveAfterBattle (engine__pokemon__evolve.asm:37-42) checks wEvolvableFlags only, which
    // engine__battle__core.asm:7338 sets solely on level-up (so one that fainted afterwards still
    // evolves). Non-leveled conscious members are restricted to FRIENDSHIP only because
    // tests/ui/friendshipLocationsAndTriggers.test.ts:310-323 still pins that behavior.
    if (!didLevelUp && member.currentHp <= 0) continue;
    const evoCandidate = EvolutionManager.canEvolve(member, {
      trigger: didLevelUp ? 'LEVEL_UP' : 'FRIENDSHIP',
      level: member.level,
      timeOfDay: ctx.gameClock.getTimeOfDay(),
    });
    if (!evoCandidate) continue;

    const evoResult = await BattleSessionDebug.awaitStep(
      `postBattle.playEvolutionScene:${member.speciesId}->${evoCandidate.targetSpeciesId}`,
      ctx.playEvolutionScene(member, evoCandidate.targetSpeciesId)
    );
    if (!evoResult.evolved) continue;

    const targetSpecies =
      evoResult.newSpeciesId || evoResult.targetSpecies || evoCandidate.targetSpeciesId;
    if (member.speciesId.toLowerCase() !== targetSpecies.toLowerCase()) {
      EvolutionManager.executeEvolution(member, targetSpecies);
    }
    // The original marks an evolved species seen and caught (engine/pokemon/evolve.asm)
    ctx.seenSpecies.add(member.speciesId);
    ctx.caughtSpecies.add(member.speciesId);
    await learnEvolutionMoves(member, ctx.openMoveReplacementModal, (msg) => {
      ctx.overworldHUD.showToast(msg);
    });
  }
}

/**
 * Offers an evolved Pokémon the moves its new species learns at its current level
 * (engine/pokemon/evolve.asm LearnLevelMoves), prompting to replace a move when 4 are known.
 */
export async function learnEvolutionMoves(
  member: PokemonInstance,
  openMoveReplacementModal: (pokemon: PokemonInstance, moveData: MoveData) => Promise<number | null>,
  onMessage?: (message: string) => void
): Promise<void> {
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
      onMessage?.(`✨ ${member.nickname} learned ${moveData.name}!`);
    } else {
      const chosenSlot = await BattleSessionDebug.awaitStep(
        `postBattle.moveReplacementModal:${moveData.id}`,
        openMoveReplacementModal(member, moveData)
      );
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
        onMessage?.(
          `✨ ${member.nickname} forgot ${replacedName} and learned ${moveData.name}!`
        );
      } else {
        onMessage?.(
          `${member.nickname} did not learn ${moveData.name}.`
        );
      }
    }
  }
}
