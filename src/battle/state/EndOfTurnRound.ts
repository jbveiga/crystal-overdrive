/**
 * @fileoverview End-of-turn sequence over every Pokémon on the field (singles and doubles).
 * @module battle/state/EndOfTurnRound
 * @role Runs residual damage, Encore, Future Sight and side screen countdowns after a round
 * @exports applyBattleEndOfTurn
 * @layer battle
 * @sections L1-20: Header & Imports | L21-end: applyBattleEndOfTurn
 */

import type { PokemonInstance } from '../../types/game';
import type { BattleEvent, BattleStateMachine } from '../BattleStateMachine';
import { applyEndOfTurnResiduals } from './BattleItemAndResidualExecutor';
import { tickEncoreEndOfTurn } from './DisruptionAndSwitchMoves';
import { tickFutureSightSide, tickSideScreens } from './FieldAndSupportMoves';
import { clearEndOfTurnProtectAndEndure } from './ProtectAndSubstituteMoves';
import type { VolatileState } from './VolatileStatus';

/**
 * Matches HandleDefrost (engine/battle/core.asm:1524-1580):
 * A frozen Pokémon that was not just frozen this turn has a 25/256 (~9.8%)
 * chance to defrost at the end of the turn.
 */
function handleDefrostEndOfTurn(
  combatants: PokemonInstance[],
  volatiles: Map<string, VolatileState>,
  rng: () => number,
  events: BattleEvent[]
): void {
  for (const pkmn of combatants) {
    if (pkmn.currentHp <= 0 || pkmn.status !== 'FRZ') continue;
    const volatile = volatiles.get(pkmn.uid);
    if (volatile?.justGotFrozen) {
      volatile.justGotFrozen = false;
      continue;
    }
    if (rng() < 25 / 256) {
      pkmn.status = 'NONE';
      events.push({ type: 'STATUS', targetId: pkmn.uid, status: 'NONE' });
      events.push({ type: 'MESSAGE', text: `${pkmn.nickname} was defrosted!` });
    }
  }
}

export function applyBattleEndOfTurn(bsm: BattleStateMachine, events: BattleEvent[]): void {
  const combatants = [bsm.playerPokemon, bsm.playerPartner, bsm.enemyPokemon, bsm.enemyPartner].filter(
    (p): p is PokemonInstance => Boolean(p)
  );
  // In doubles, what was aimed at a fainted lead lands on its partner
  const standing = (lead: PokemonInstance, partner?: PokemonInstance) =>
    lead.currentHp > 0 ? lead : partner ?? lead;

  applyEndOfTurnResiduals({
    combatants,
    weather: bsm.weatherState.weather,
    weatherState: bsm.weatherState,
    isDoubleBattle: bsm.isDoubleBattle,
    events,
    volatiles: bsm.volatiles,
    getOpponent: (pkmn) =>
      pkmn === bsm.playerPokemon || pkmn === bsm.playerPartner
        ? standing(bsm.enemyPokemon, bsm.enemyPartner)
        : standing(bsm.playerPokemon, bsm.playerPartner),
  });
  handleDefrostEndOfTurn(combatants, bsm.volatiles, bsm.rng, events);
  tickEncoreEndOfTurn(combatants, bsm.volatiles, events);
  tickFutureSightSide(bsm.sides.player, standing(bsm.enemyPokemon, bsm.enemyPartner), bsm.volatiles, events);
  tickFutureSightSide(bsm.sides.enemy, standing(bsm.playerPokemon, bsm.playerPartner), bsm.volatiles, events);
  tickSideScreens(bsm.sides, events);
  clearEndOfTurnProtectAndEndure(bsm.volatiles);
}
