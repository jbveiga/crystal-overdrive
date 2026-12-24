/**
 * @fileoverview DoubleBattleRoundExecutor domain module implementation.
 * @module battle/state/DoubleBattleRoundExecutor
 * @role Simultaneous 2v2 Double Battle turn queue and spread move resolution
 * @exports executeDoubleRoundForBattleState, MoveExtra
 * @layer battle
 * @sections L1-60: Types & helpers | L61-end: 2v2 Double Battle Round Resolution
 *
 * The turn rules are the singles ones of BattleStateMachine.executeRound, applied to four slots.
 */

import type { MoveData, PokemonInstance } from '../../types/game';
import type { BattleAction, BattleEvent, BattleStateMachine, BattleTurnResult } from '../BattleStateMachine';
import { PokemonFactory } from '../PokemonFactory';
import { chooseEnemyMoveId, createEnemyAiView, tryEnemySwitchOrItem } from '../ai';
import { SPREAD_MOVE_IDS } from './BattleMoveAndItemExecutor';
import { getEncoreForcedMoveId, swapPlayerLead } from './DisruptionAndSwitchMoves';
import { rollQuickClaw } from './HeldItemEffects';
import { resolveMoveIdOrStruggle } from './SpecialOutcomeMoves';

export interface MoveExtra {
  defenderIsSwitching?: boolean;
  preferredBatonPassTarget?: PokemonInstance;
  /** Set for the second target of a spread move, whose user has already passed its turn checks. */
  skipPreTurnChecks?: boolean;
}

export interface DoubleRoundHooks {
  executeMove: (
    attacker: PokemonInstance,
    defender: PokemonInstance,
    move: MoveData,
    events: BattleEvent[],
    spreadMultiplier?: number,
    wentFirst?: boolean,
    extra?: MoveExtra
  ) => void;
  applyResiduals: (events: BattleEvent[]) => void;
  applyItem: (itemId: string, target: PokemonInstance, events: BattleEvent[]) => void;
}

interface QueuedCombatTurn {
  attacker: PokemonInstance;
  isPlayerSide: boolean;
  move: MoveData;
  preferredTargetSlot: 0 | 1;
  quickClaw: boolean;
  tieBreak: number;
}

const standing = (...slots: Array<PokemonInstance | undefined>): PokemonInstance[] =>
  slots.filter((p): p is PokemonInstance => Boolean(p && p.currentHp > 0));

const fielded = (bsm: BattleStateMachine): PokemonInstance[] =>
  [bsm.playerPokemon, bsm.playerPartner, bsm.enemyPokemon, bsm.enemyPartner].filter(
    (p): p is PokemonInstance => Boolean(p)
  );

export function executeDoubleRoundForBattleState(
  bsm: BattleStateMachine,
  playerAction: BattleAction,
  events: BattleEvent[],
  hooks: DoubleRoundHooks
): BattleTurnResult {
  const result = (over: boolean, winner?: BattleTurnResult['winner']): BattleTurnResult => ({
    turnNumber: bsm.turnCount,
    events,
    isBattleOver: over,
    ...(winner ? { winner } : {}),
  });

  // Whoever was already down has had its faint announced in an earlier round
  const announcedFaints = new Set(fielded(bsm).filter((p) => p.currentHp <= 0).map((p) => p.uid));
  const actedUids = new Set<string>();

  const recordAnyNewFaints = (): BattleTurnResult | null => {
    for (const c of fielded(bsm)) {
      if (c.currentHp > 0 || announcedFaints.has(c.uid)) continue;
      c.currentHp = 0;
      announcedFaints.add(c.uid);
      // Selfdestruct, Destiny Bond and crash damage announce their own faint
      if (events.some((e) => e.type === 'FAINT' && e.targetId === c.uid)) continue;
      events.push({ type: 'FAINT', targetId: c.uid });
      events.push({ type: 'MESSAGE', text: `${c.nickname} fainted!` });
    }

    const enemyAlive = standing(bsm.enemyPokemon, bsm.enemyPartner).length > 0;
    const playerAlive = standing(bsm.playerPokemon, bsm.playerPartner).length > 0;
    if (enemyAlive && playerAlive) return null;
    // Both sides down at once: the player wins only with a Pokémon left to fight
    // (engine/battle/core.asm HandleEnemyMonFaint).
    const onField = new Set(fielded(bsm).map((p) => p.uid));
    const hasBench = Boolean(
      bsm.playerParty?.some((p) => !p.isEgg && p.currentHp > 0 && !onField.has(p.uid))
    );
    bsm.isBattleOver = true;
    return result(true, !enemyAlive && (playerAlive || hasBench) ? 'PLAYER' : 'ENEMY');
  };

  const switchIn = playerAction.type === 'SWITCH' ? playerAction.switchPokemon : undefined;
  if (switchIn) {
    if (switchIn.isEgg) {
      events.push({ type: 'MESSAGE', text: "An EGG can't battle!" });
      return result(false);
    }
    if (standing(bsm.playerPokemon, bsm.playerPartner).some((p) => p.uid === switchIn.uid)) {
      events.push({ type: 'MESSAGE', text: `${switchIn.nickname} is already in battle!` });
      return result(false);
    }
  }
  if (playerAction.type === 'USE_ITEM' && bsm.stadiumRules?.itemClause) {
    events.push({
      type: 'MESSAGE',
      text: '🚫 Stadium Item Clause is active! Bag items are prohibited in this Cup!',
    });
    return result(false);
  }

  // A locked, recharging or encored Pokémon uses that move whatever was chosen for it
  const lockedMove = (pkmn: PokemonInstance): string | null =>
    bsm.isMustRecharge(pkmn.uid) ? 'hyperbeam' : bsm.getLockedMoveId(pkmn.uid);
  const queued = (
    attacker: PokemonInstance,
    isPlayerSide: boolean,
    moveId: string,
    preferredTargetSlot: 0 | 1
  ): QueuedCombatTurn => ({
    attacker,
    isPlayerSide,
    move: PokemonFactory.getMoveData(
      lockedMove(attacker) ??
        // The menu has already spent the player's PP (see BattleStateMachine.executeRound)
        (isPlayerSide && playerAction.ppSpent
          ? moveId
          : resolveMoveIdOrStruggle(attacker, moveId, isPlayerSide ? undefined : bsm.volatiles.get(attacker.uid)))
    ),
    preferredTargetSlot,
    quickClaw: rollQuickClaw(attacker),
    tieBreak: Math.random(),
  });

  const queue: QueuedCombatTurn[] = [];

  // POKéMON and item turns cost the player's side its moves
  if (playerAction.type === 'FIGHT') {
    const slots = [
      [bsm.playerPokemon, playerAction.moveId, playerAction.targetSlot ?? 0],
      [bsm.playerPartner, playerAction.partnerMoveId, playerAction.partnerTargetSlot ?? 1],
    ] as const;
    for (const [pkmn, moveId, targetSlot] of slots) {
      if (!pkmn || pkmn.currentHp <= 0) continue;
      const turn = queued(pkmn, true, moveId || pkmn.moves[0]?.moveId || 'tackle', targetSlot);
      queue.push(turn);
      bsm.playerUsedMoves.add(turn.move.id);
      bsm.lastPlayerMoveId = turn.move.id;
    }
  }

  // Foes, slot by slot: a trainer switch or item first, otherwise the AI's move choice
  for (const slot of [0, 1] as const) {
    const foe = slot === 0 ? bsm.enemyPokemon : bsm.enemyPartner;
    if (!foe || foe.currentHp <= 0 || foe.moves.length === 0) continue;
    const allies = standing(bsm.playerPokemon, bsm.playerPartner);
    if (allies.length === 0) break;
    const target =
      slot === 1 && bsm.playerPartner && bsm.playerPartner.currentHp > 0 ? bsm.playerPartner : allies[0];
    const otherFoe = slot === 0 ? bsm.enemyPartner : bsm.enemyPokemon;
    const view = () => ({
      ...createEnemyAiView(bsm),
      enemyPokemon: foe,
      playerPokemon: target,
      // Item Clause binds the challengers' bags as well as the player's
      trainerItems: (bsm.stadiumRules?.itemClause ? [null, null] : bsm.trainerItems) as [string | null, string | null],
      switchParty: bsm.enemyParty?.filter((p) => p.uid !== otherFoe?.uid),
    });
    const locked = lockedMove(foe);
    if (!locked && bsm.enemyParty && playerAction.type === 'FIGHT') {
      const pre = tryEnemySwitchOrItem(view(), events, (incoming) => {
        if (slot === 0) bsm.enemyPokemon = incoming;
        else bsm.enemyPartner = incoming;
      });
      if (pre.actionTaken !== 'NONE') continue;
    }
    queue.push(queued(foe, false, locked ?? chooseEnemyMoveId(view()), target === bsm.playerPartner ? 1 : 0));
  }

  // Priority, then Quick Claw, then effective speed, then a coin flip
  queue.sort(
    (a, b) =>
      (b.move.priority ?? 0) - (a.move.priority ?? 0) ||
      Number(b.quickClaw) - Number(a.quickClaw) ||
      bsm.getEffectiveSpeed(b.attacker) - bsm.getEffectiveSpeed(a.attacker) ||
      a.tieBreak - b.tieBreak
  );
  for (const item of queue) {
    if (item.quickClaw && (item.move.priority ?? 0) === 0) {
      events.push({ type: 'MESSAGE', text: `${item.attacker.nickname}'s QUICK CLAW let it move first!` });
    }
  }

  const act = (item: QueuedCombatTurn, extra: MoveExtra = {}): BattleTurnResult | null => {
    // Fainted, dragged out or passed the baton: the queued turn is lost
    if (item.attacker.currentHp <= 0 || !fielded(bsm).includes(item.attacker)) return null;

    const opponents = item.isPlayerSide
      ? standing(bsm.enemyPokemon, bsm.enemyPartner)
      : standing(bsm.playerPokemon, bsm.playerPartner);
    if (opponents.length === 0) return null;

    const encored = getEncoreForcedMoveId(item.attacker, bsm.volatiles.get(item.attacker.uid));
    const move =
      encored && !bsm.isMustRecharge(item.attacker.uid)
        ? PokemonFactory.getMoveData(encored)
        : item.move;
    const moveExtra: MoveExtra = {
      ...extra,
      preferredBatonPassTarget: item.isPlayerSide ? playerAction.batonPassTarget : undefined,
    };
    const use = (target: PokemonInstance, spread: number, more?: MoveExtra) =>
      hooks.executeMove(
        item.attacker, target, move, events, spread, !actedUids.has(target.uid), { ...moveExtra, ...more }
      );

    if (SPREAD_MOVE_IDS.has(move.id) && move.category !== 'Status' && opponents.length > 1) {
      events.push({
        type: 'MESSAGE',
        text: `🌊 ${item.attacker.nickname}'s ${move.name} sweeps across both opponents!`,
      });
      const from = events.length;
      use(opponents[0], 0.75);
      // Asleep, flinching, confused or paralysed: the whole move is lost, not just one target
      const attacked = events
        .slice(from)
        .some((e) => e.type === 'ATTACK' && e.attackerId === item.attacker.uid);
      for (const opp of opponents.slice(1)) {
        if (!attacked || item.attacker.currentHp <= 0 || opp.currentHp <= 0) break;
        use(opp, 0.75, { skipPreTurnChecks: true });
      }
    } else {
      const slot0Candidate = item.isPlayerSide ? bsm.enemyPokemon : bsm.playerPokemon;
      const slot1Candidate = item.isPlayerSide ? bsm.enemyPartner : bsm.playerPartner;
      const target =
        item.preferredTargetSlot === 1 && slot1Candidate && slot1Candidate.currentHp > 0
          ? slot1Candidate
          : slot0Candidate && slot0Candidate.currentHp > 0
          ? slot0Candidate
          : opponents[0];
      use(target, 1.0);
    }
    actedUids.add(item.attacker.uid);

    // Roar, Whirlwind or Teleport ended a wild battle
    if (bsm.isBattleOver) return result(true, 'NONE');
    return recordAnyNewFaints();
  };

  let turns = queue;
  if (switchIn) {
    // Pursuit strikes the Pokémon being withdrawn (core.asm PursuitSwitch)
    for (const item of queue.filter((q) => q.move.id === 'pursuit')) {
      const outcome = act({ ...item, preferredTargetSlot: 0 }, { defenderIsSwitching: true });
      if (outcome) return outcome;
    }
    turns = queue.filter((q) => q.move.id !== 'pursuit');
    swapPlayerLead(bsm, switchIn, events);
    // The fainted copy of this Pokémon leaves the other slot
    if (bsm.playerPartner?.uid === switchIn.uid) bsm.playerPartner = undefined;
    const outcome = recordAnyNewFaints();
    if (outcome) return outcome;
  } else if (playerAction.type === 'USE_ITEM') {
    const chosen = playerAction.targetPokemon ?? bsm.playerPokemon;
    const target =
      [bsm.playerPokemon, bsm.playerPartner].find((p) => p?.uid === chosen.uid) ?? chosen;
    hooks.applyItem(playerAction.itemId!, target, events);
    // A revived partner can faint again
    if (target.currentHp > 0) announcedFaints.delete(target.uid);
  }

  for (const item of turns) {
    const outcome = act(item);
    if (outcome) return outcome;
  }

  bsm.enemyTurnsTaken++;
  bsm.playerTurnsTaken++;
  hooks.applyResiduals(events);
  return recordAnyNewFaints() ?? result(false);
}
