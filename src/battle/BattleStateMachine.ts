/**
 * @fileoverview Core battle state machine modeling turns, combat calculations, status effects, and weather.
 * @module battle/BattleStateMachine
 * @role Battle State Machine
 * @exports BattleStateMachine, BattleActionType, BattlePhase
 * @layer battle
 * @sections L1-7: Micro-Header & Types | L8-351: Core Implementation | L352-703: Public Interface & Exports
 */

import type { PokemonInstance, MoveData, PokemonType } from '../types/game';
import { DamageCalculator } from './DamageCalculator';
import { PokemonFactory } from './PokemonFactory';
import {
  executeBagCatchRound,
  executeRunRound,
  executeUseItemRound,
} from './state/BattleBagAndItemTurn';
import {
  SPREAD_MOVE_IDS,
  getWeatherDamageMultiplier as calculateWeatherMultiplier,
  executeMove as executeCombatMove,
  applyBattleItemEffect as executeBattleItemEffect,
} from './state/BattleMoveAndItemExecutor';
import { executeDoubleRoundForBattleState, type MoveExtra } from './state/DoubleBattleRoundExecutor';
import { recordBideDamage, type HitRecord } from './state/OhkoAndCounterMoves';
import { clearAllFlinch, getVolatile, restoreVolatileBackups, type VolatileState } from './state/VolatileStatus';
import { clearEndOfTurnProtectAndEndure } from './state/ProtectAndSubstituteMoves';
import { getLockedMoveId, isMustRecharge } from './state/MultiTurnMoves';
import { createBattleSidesState, type BattleSidesState } from './state/FieldAndSupportMoves';
import { applyBattleEndOfTurn } from './state/EndOfTurnRound';
import { createWeatherState, type WeatherState } from './state/WeatherMoves';
import { resolveMoveIdOrStruggle } from './state/SpecialOutcomeMoves';
import {
  executeBatonPassSwap,
  executePlayerSwitchRound,
  getEncoreForcedMoveId,
  replaceFaintedEnemyOnBattle,
  replaceFaintedPlayerOnBattle,
} from './state/DisruptionAndSwitchMoves';
import { executeForcedSwitchSwap, type BattleSpecialType } from './state/ForceSwitchAndTeleportMoves';
import { hasAmuletCoin, hasSmokeBall, rollQuickClaw, tryTriggerBerserkGene } from './state/HeldItemEffects';
import {
  applyTrainerAIOptions,
  chooseEnemyMoveId,
  createEnemyAiView,
  tryEnemySwitchOrItem,
  type TrainerAIOptions,
  type TrainerClassId,
} from './ai';

export { SPREAD_MOVE_IDS } from './state/BattleMoveAndItemExecutor';

export type {
  BattleActionType,
  StadiumWeather,
  StadiumRuleSet,
  DoubleBattleConfig,
  BattleAction,
  BattleTurnResult,
  BattleEvent,
} from './state/BattleTypes';
import type {
  DoubleBattleConfig,
  StadiumRuleSet,
  BattleAction,
  BattleTurnResult,
  BattleEvent,
} from './state/BattleTypes';


export class BattleStateMachine {
  /** Whole teams, for Beat Up. enemyParty stays unset for a wild Pokémon. */
  public playerParty?: PokemonInstance[];
  public enemyParty?: PokemonInstance[];
  /** Trainer AI state (matches pokecrystal data/trainers/attributes.asm & engine/battle/ai/*). */
  public trainerClass?: TrainerClassId;
  public trainerName: string = 'Trainer';
  public trainerItems: [string | null, string | null] = [null, null];
  public inBattleTower: boolean = false;
  public enemyTurnsTaken: number = 0;
  public playerTurnsTaken: number = 0;
  public playerUsedMoves: Set<string> = new Set();
  public lastPlayerMoveId: string | null = null;
  public rng: () => number = Math.random;
  public playerPokemon: PokemonInstance;
  public enemyPokemon: PokemonInstance;
  public playerPartner?: PokemonInstance;
  public enemyPartner?: PokemonInstance;
  public isDoubleBattle: boolean = false;
  public stadiumRules?: StadiumRuleSet;
  public isRoamer: boolean;
  /** Optional special Crystal battle type blocking Roar, Whirlwind, and Teleport. */
  public battleType?: BattleSpecialType;
  public turnCount: number = 0;
  public escapeAttempts: number = 0;
  public isBattleOver: boolean = false;
  /** Set true if any player Pokémon participates while holding Amulet Coin (HELD_AMULET_COIN). */
  public amuletCoinActive: boolean = false;
  /** Accumulated Pay Day coins (wPayDayMoney), paid out on player victory (doubled by Amulet Coin). */
  public payDayMoney: number = 0;
  public furyCutterStreaks: Map<string, number> = new Map();
  /** Per-battle volatile status state (flinch, confusion) keyed by combatant uid. */
  public volatiles: Map<string, VolatileState> = new Map();
  /** Per-side active screens (Reflect, Light Screen, Safeguard) matching wPlayerScreens / wEnemyScreens. */
  public sides: BattleSidesState = createBattleSidesState();
  /** Active battle weather and remaining turns matching wBattleWeather / wWeatherCount. */
  public weatherState: WeatherState = createWeatherState();
  /** Last direct hit each Pokémon took this turn, keyed by the uid of the one hit. */
  private hitsTaken: Map<string, HitRecord> = new Map();

  constructor(
    playerPokemon: PokemonInstance,
    enemyPokemon: PokemonInstance,
    isRoamer: boolean = false,
    doubleConfig?: DoubleBattleConfig
  ) {
    this.playerPokemon = playerPokemon;
    this.enemyPokemon = enemyPokemon;
    this.isRoamer = isRoamer;
    this.playerPokemon.statStages = PokemonFactory.createDefaultStatStages();
    this.enemyPokemon.statStages = PokemonFactory.createDefaultStatStages();

    if (doubleConfig) {
      this.isDoubleBattle = Boolean(
        doubleConfig.isDoubleBattle ||
          doubleConfig.playerPartner ||
          doubleConfig.enemyPartner ||
          doubleConfig.stadiumRules?.isDoubleBattle
      );
      this.playerPartner = doubleConfig.playerPartner;
      this.enemyPartner = doubleConfig.enemyPartner;
      this.stadiumRules = doubleConfig.stadiumRules;
      this.weatherState = createWeatherState(doubleConfig.stadiumRules?.weather ?? 'NONE');
      if (this.playerPartner) {
        this.playerPartner.statStages = PokemonFactory.createDefaultStatStages();
      }
      if (this.enemyPartner) {
        this.enemyPartner.statStages = PokemonFactory.createDefaultStatStages();
      }
    }
    if (hasAmuletCoin(this.playerPokemon) || (this.playerPartner && hasAmuletCoin(this.playerPartner))) {
      this.amuletCoinActive = true;
    }
  }

  private lockedAtRoundStart: string[] = []; // the menu spends the player's PP, except for these
  public getLockedMoveId(uid: string): string | null {
    const multi = getLockedMoveId(this.volatiles, uid);
    if (multi) return multi;
    const pkmn = this.getActiveCombatants().find((p) => p.uid === uid);
    return pkmn ? getEncoreForcedMoveId(pkmn, this.volatiles.get(uid)) : null;
  }

  private getEnemyLockedMoveId(): string | null {
    return this.isMustRecharge(this.enemyPokemon.uid)
      ? 'hyperbeam'
      : this.getLockedMoveId(this.enemyPokemon.uid);
  }

  private getActiveCombatants(): PokemonInstance[] {
    return [this.playerPokemon, this.playerPartner, this.enemyPokemon, this.enemyPartner]
      .filter((p): p is PokemonInstance => Boolean(p));
  }

  private isSideAlive(isPlayer: boolean): boolean {
    const primary = isPlayer ? this.playerPokemon : this.enemyPokemon;
    const partner = isPlayer ? this.playerPartner : this.enemyPartner;
    return primary.currentHp > 0 || Boolean(this.isDoubleBattle && partner && partner.currentHp > 0);
  }

  private hasRemainingBench(party: PokemonInstance[] | undefined): boolean {
    if (!party) return false;
    const active = this.getActiveCombatants();
    return party.some((p) => !p.isEgg && p.currentHp > 0 && !active.includes(p));
  }

  public isMustRecharge(uid: string): boolean {
    return isMustRecharge(this.volatiles, uid);
  }

  public getEffectiveSpeed(pkmn: PokemonInstance): number {
    const stageMult = DamageCalculator.getStatStageMultiplier(pkmn.statStages?.spe ?? 0);
    const parMult = pkmn.status === 'PAR' ? 0.5 : 1.0;
    return Math.max(1, Math.floor(pkmn.stats.speed * stageMult * parMult));
  }

  /**
   * Authentic Gen 2 Run escape calculation (engine/battle/core.asm TryToRunAwayFromBattle):
   * dividend = (playerSpeed * 32) & 0xFFFF
   * divisor = (enemySpeed >>> 2) & 0xFF (0 escapes immediately)
   * quotient = floor(dividend / divisor) (>= 256 escapes immediately)
   * chance = quotient + 30 * (escapeAttempts - 1) (> 255 escapes immediately)
   * Escapes when random byte (0..255) <= chance.
   */
  public calculateEscapeSuccess(rng: () => number = Math.random): boolean {
    this.escapeAttempts++;
    if (hasSmokeBall(this.playerPokemon)) {
      return true;
    }
    const playerSpeed = this.getEffectiveSpeed(this.playerPokemon);
    const enemySpeed = Math.max(1, this.getEffectiveSpeed(this.enemyPokemon));
    if (playerSpeed >= enemySpeed) {
      return true;
    }
    const dividend = (playerSpeed * 32) & 0xffff;
    const divisor = (enemySpeed >>> 2) & 0xff;
    if (divisor === 0) {
      return true;
    }
    const quotient = Math.floor(dividend / divisor);
    if (quotient >= 256) {
      return true;
    }
    const chance = quotient + 30 * (this.escapeAttempts - 1);
    if (chance > 255) {
      return true;
    }
    return Math.floor(rng() * 256) <= chance;
  }

  /**
   * Computes canonical Gen 2 trainer victory payout based on highest level Pokémon in the trainer's party.
   */
  public static calculateTrainerPayout(
    trainerTeam: PokemonInstance[],
    baseRewardPerLevel: number = 40
  ): number {
    if (!trainerTeam || trainerTeam.length === 0) return 200;
    const maxLevel = Math.max(...trainerTeam.map((p) => p.level || 5));
    return Math.max(200, maxLevel * baseRewardPerLevel);
  }

  /**
   * Executes a full battle round based on player's chosen action
   */
  public executeRound(playerAction: BattleAction): BattleTurnResult {
    if (this.isBattleOver) {
      return { turnNumber: this.turnCount, events: [], isBattleOver: true };
    }

    this.turnCount++;
    this.lockedAtRoundStart = [this.playerPokemon, this.playerPartner].map((p) => (p && this.getLockedMoveId(p.uid) ? p.uid : ''));
    this.hitsTaken.clear();
    clearAllFlinch(this.volatiles);
    clearEndOfTurnProtectAndEndure(this.volatiles);
    if (hasAmuletCoin(this.playerPokemon) || (this.playerPartner && hasAmuletCoin(this.playerPartner))) {
      this.amuletCoinActive = true;
    }
    const events: BattleEvent[] = [];

    // core.asm:175 HandleBerserkGene: trigger at start of turn for active combatants (player then enemy).
    for (const pkmn of [this.playerPokemon, this.playerPartner, this.enemyPokemon, this.enemyPartner]) {
      if (pkmn && pkmn.currentHp > 0) tryTriggerBerserkGene(pkmn, getVolatile(this.volatiles, pkmn.uid), events, this.rng);
    }

    // In a Double Battle, FIGHT, POKéMON and item turns all resolve with both foes acting
    if (
      this.isDoubleBattle &&
      (playerAction.type === 'FIGHT' ||
        (playerAction.type === 'SWITCH' && playerAction.switchPokemon) ||
        (playerAction.type === 'USE_ITEM' && playerAction.itemId))
    ) {
      const own = this.volatiles.get(this.playerPokemon.uid);
      if (own && playerAction.type === 'USE_ITEM') own.bideTurns = 0;
      return this.executeDoubleRoundInternal(playerAction, events);
    }

    // 1. Handle Run action (engine/battle/core.asm TryToRunAwayFromBattle)
    if (playerAction.type === 'RUN') {
      return executeRunRound({
        turnCount: this.turnCount,
        battleType: this.battleType,
        isTrainerBattle: Boolean(this.enemyParty),
        playerPokemon: this.playerPokemon,
        enemyPokemon: this.enemyPokemon,
        playerVolatiles: this.volatiles.get(this.playerPokemon.uid),
        enemyVolatiles: this.volatiles.get(this.enemyPokemon.uid),
        enemyLockedMoveId: this.getEnemyLockedMoveId(),
        rng: this.rng,
        events,
        calculateEscapeSuccess: (rng) => this.calculateEscapeSuccess(rng),
        executeMove: (attacker, defender, move, evts) =>
          this.executeMove(attacker, defender, move, evts),
        checkFaints: (evts) => this.checkFaints(evts),
        applyEndOfTurnResiduals: (evts) => this.applyEndOfTurnResiduals(evts),
        onBattleEnd: () => {
          this.isBattleOver = true;
          this.restoreAllBackups();
        },
      });
    }

    // core.asm ParsePlayerAction .reset_bide: using an item or ball ends Bide
    const ownVolatile = this.volatiles.get(this.playerPokemon.uid);
    if (ownVolatile && (playerAction.type === 'BAG' || playerAction.type === 'USE_ITEM')) {
      ownVolatile.bideTurns = 0;
    }

    // 2. Handle Party Switch action
    if (playerAction.type === 'SWITCH' && playerAction.switchPokemon) {
      if (hasAmuletCoin(playerAction.switchPokemon)) {
        this.amuletCoinActive = true;
      }
      return executePlayerSwitchRound({
        state: this,
        switchPokemon: playerAction.switchPokemon,
        events,
        executeMove: (attacker, defender, move, evts, mult, wentFirst, extra) =>
          this.executeMove(attacker, defender, move, evts, mult, wentFirst, extra),
        checkFaints: (evts) => this.checkFaints(evts),
        applyEndOfTurnResiduals: (evts) => this.applyEndOfTurnResiduals(evts),
      });
    }

    // 3. Handle Bag (Pokéball Throw) action
    if (playerAction.type === 'BAG') {
      return executeBagCatchRound({
        turnCount: this.turnCount,
        isRoamer: this.isRoamer,
        playerPokemon: this.playerPokemon,
        enemyPokemon: this.enemyPokemon,
        enemyVolatiles: this.volatiles.get(this.enemyPokemon.uid),
        enemyLockedMoveId: this.getEnemyLockedMoveId(),
        playerAction,
        events,
        executeMove: (attacker, defender, move, evts) =>
          this.executeMove(attacker, defender, move, evts),
        checkFaints: (evts) => this.checkFaints(evts),
        applyEndOfTurnResiduals: (evts) => this.applyEndOfTurnResiduals(evts),
        onBattleEnd: () => {
          this.isBattleOver = true;
          this.restoreAllBackups();
        },
      });
    }

    // 3b. Handle Medicine / Battle Item Usage
    if (playerAction.type === 'USE_ITEM' && playerAction.itemId) {
      return executeUseItemRound({
        turnCount: this.turnCount,
        stadiumRules: this.stadiumRules,
        playerPokemon: this.playerPokemon,
        enemyPokemon: this.enemyPokemon,
        enemyVolatiles: this.volatiles.get(this.enemyPokemon.uid),
        enemyLockedMoveId: this.getEnemyLockedMoveId(),
        playerAction,
        events,
        executeMove: (attacker, defender, move, evts) =>
          this.executeMove(attacker, defender, move, evts),
        checkFaints: (evts) => this.checkFaints(evts),
        applyEndOfTurnResiduals: (evts) => this.applyEndOfTurnResiduals(evts),
        applyBattleItemEffect: (itemId, target, evts) =>
          this.applyBattleItemEffect(itemId, target, evts),
      });
    }

    // 4. Determine Enemy Action
    // Check Roaming Beast 2-turn grace window flee rule
    if (this.isRoamer && this.turnCount >= 3) {
      const canFlee =
        !this.enemyPokemon.isTrapped &&
        this.enemyPokemon.status !== 'SLP' &&
        this.enemyPokemon.status !== 'FRZ';
      if (canFlee) {
        events.push({ type: 'MESSAGE', text: `Wild ${this.enemyPokemon.nickname} fled!` });
        events.push({ type: 'FLEE', runnerId: this.enemyPokemon.uid, success: true });
        this.isBattleOver = true;
        this.restoreAllBackups();
        return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'NONE' };
      }
    }

    // Pick enemy move (enforce move lock when recharging/charging/rampaging/rolling out/bide/encored; Struggle if 0 PP)
    const enemyLockedMoveId = this.getEnemyLockedMoveId();
    let enemyPreAction: 'NONE' | 'SWITCH' | 'ITEM' = 'NONE';
    if (!enemyLockedMoveId && this.enemyParty) {
      const pre = tryEnemySwitchOrItem(createEnemyAiView(this), events, (incoming) => {
        this.enemyPokemon = incoming;
        this.enemyTurnsTaken = 0;
      });
      enemyPreAction = pre.actionTaken;
      if (pre.actionTaken === 'SWITCH') {
        const faintAfterSwitch = this.checkFaints(events);
        if (faintAfterSwitch) return faintAfterSwitch;
      }
    }

    const rawEnemyMoveId =
      enemyPreAction !== 'NONE'
        ? 'struggle'
        : enemyLockedMoveId ?? chooseEnemyMoveId(createEnemyAiView(this));
    const enemyMoveId = enemyLockedMoveId
      ? rawEnemyMoveId
      : resolveMoveIdOrStruggle(this.enemyPokemon, rawEnemyMoveId, this.volatiles.get(this.enemyPokemon.uid));
    const enemyMove = PokemonFactory.getMoveData(enemyMoveId);

    // 5. Resolve Turn Order (Priority > Effective Speed [Stat Stage + PAR 0.5x] > 50/50 Coin flip)
    let playerMove: MoveData | null = null;
    const playerLockedMoveId = this.getLockedMoveId(this.playerPokemon.uid);
    if (playerLockedMoveId) {
      playerMove = PokemonFactory.getMoveData(playerLockedMoveId);
    } else if (playerAction.moveId) {
      // A menu pick already spent its PP, so a last PP must not turn into Struggle
      playerMove = PokemonFactory.getMoveData(playerAction.ppSpent ? playerAction.moveId : resolveMoveIdOrStruggle(this.playerPokemon, playerAction.moveId));
    } else if (isMustRecharge(this.volatiles, this.playerPokemon.uid)) {
      playerMove = PokemonFactory.getMoveData('hyperbeam');
    }

    if (playerMove) {
      this.playerUsedMoves.add(playerMove.id);
      this.lastPlayerMoveId = playerMove.id;
    }

    // If enemy switched or used an item, enemy already acted first; player takes their turn now.
    if (enemyPreAction !== 'NONE') {
      if (playerMove) {
        this.executeMove(this.playerPokemon, this.enemyPokemon, playerMove, events, 1.0, false, {
          defenderIsSwitching: enemyPreAction === 'SWITCH',
          preferredBatonPassTarget: playerAction.batonPassTarget,
        });
      }
      if (this.isBattleOver) {
        this.restoreAllBackups();
        return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'NONE' };
      }
      const postFaint = this.checkFaints(events);
      if (postFaint) return postFaint;
      this.enemyTurnsTaken++;
      this.playerTurnsTaken++;
      this.applyEndOfTurnResiduals(events);
      const residualFaintPre = this.checkFaints(events);
      if (residualFaintPre) return residualFaintPre;
      return { turnNumber: this.turnCount, events, isBattleOver: false };
    }

    const playerPriority = playerMove?.priority ?? 0;
    const enemyPriority = enemyMove.priority;
    const playerSpeed = this.getEffectiveSpeed(this.playerPokemon);
    const enemySpeed = this.getEffectiveSpeed(this.enemyPokemon);

    let playerFirst = true;
    if (playerPriority !== enemyPriority) {
      playerFirst = playerPriority > enemyPriority;
    } else {
      const playerQuickClaw = rollQuickClaw(this.playerPokemon);
      const enemyQuickClaw = rollQuickClaw(this.enemyPokemon);
      if (playerQuickClaw && !enemyQuickClaw) {
        playerFirst = true;
        events.push({ type: 'MESSAGE', text: `${this.playerPokemon.nickname}'s QUICK CLAW let it move first!` });
      } else if (enemyQuickClaw && !playerQuickClaw) {
        playerFirst = false;
        events.push({ type: 'MESSAGE', text: `${this.enemyPokemon.nickname}'s QUICK CLAW let it move first!` });
      } else if (playerSpeed !== enemySpeed) {
        playerFirst = playerSpeed > enemySpeed;
      } else {
        playerFirst = Math.random() < 0.5;
      }
    }

    const firstAttacker = playerFirst ? this.playerPokemon : this.enemyPokemon;
    const firstDefender = playerFirst ? this.enemyPokemon : this.playerPokemon;
    const firstMove = playerFirst ? playerMove : enemyMove;

    const secondAttacker = playerFirst ? this.enemyPokemon : this.playerPokemon;
    const secondMove = playerFirst ? enemyMove : playerMove;

    // Execute First Attack
    if (firstMove) {
      this.executeMove(firstAttacker, firstDefender, firstMove, events, 1.0, true, {
        preferredBatonPassTarget: playerFirst ? playerAction.batonPassTarget : undefined,
      });
    }

    // Check if wild flee (Roar, Whirlwind, Teleport) ended the battle
    if (this.isBattleOver) {
      this.restoreAllBackups();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'NONE' };
    }

    // Check if first defender fainted
    if (firstDefender.currentHp <= 0) {
      firstDefender.currentHp = 0;
      events.push({ type: 'FAINT', targetId: firstDefender.uid });
      events.push({ type: 'MESSAGE', text: `${firstDefender.nickname} fainted!` });
      if (firstAttacker.currentHp <= 0) {
        firstAttacker.currentHp = 0;
        if (!events.some((e) => e.type === 'FAINT' && e.targetId === firstAttacker.uid)) {
          events.push({ type: 'FAINT', targetId: firstAttacker.uid });
          events.push({ type: 'MESSAGE', text: `${firstAttacker.nickname} fainted!` });
        }
      }
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: playerFirst ? 'PLAYER' : 'ENEMY' };
    }

    // Check if first attacker fainted (e.g. confusion self-hit or recoil)
    if (firstAttacker.currentHp <= 0) {
      firstAttacker.currentHp = 0;
      if (!events.some((e) => e.type === 'FAINT' && e.targetId === firstAttacker.uid)) {
        events.push({ type: 'FAINT', targetId: firstAttacker.uid });
        events.push({ type: 'MESSAGE', text: `${firstAttacker.nickname} fainted!` });
      }
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: playerFirst ? 'ENEMY' : 'PLAYER' };
    }

    // Execute Second Attack (re-read target in case Baton Pass switched out; overwrite move if Encore hit)
    const activeSecondDefender = playerFirst ? this.playerPokemon : this.enemyPokemon;
    let effectiveSecondMove = secondMove;
    const secondEncoreId = getEncoreForcedMoveId(secondAttacker, this.volatiles.get(secondAttacker.uid));
    if (secondEncoreId) {
      effectiveSecondMove = PokemonFactory.getMoveData(secondEncoreId);
    }
    if (effectiveSecondMove) {
      this.executeMove(secondAttacker, activeSecondDefender, effectiveSecondMove, events, 1.0, false, {
        preferredBatonPassTarget: !playerFirst ? playerAction.batonPassTarget : undefined,
      });
    }

    // Check if wild flee (Roar, Whirlwind, Teleport) ended the battle
    if (this.isBattleOver) {
      this.restoreAllBackups();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'NONE' };
    }

    if (activeSecondDefender.currentHp <= 0) {
      activeSecondDefender.currentHp = 0;
      events.push({ type: 'FAINT', targetId: activeSecondDefender.uid });
      events.push({ type: 'MESSAGE', text: `${activeSecondDefender.nickname} fainted!` });
      if (secondAttacker.currentHp <= 0) {
        secondAttacker.currentHp = 0;
        if (!events.some((e) => e.type === 'FAINT' && e.targetId === secondAttacker.uid)) {
          events.push({ type: 'FAINT', targetId: secondAttacker.uid });
          events.push({ type: 'MESSAGE', text: `${secondAttacker.nickname} fainted!` });
        }
      }
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: playerFirst ? 'ENEMY' : 'PLAYER' };
    }

    if (secondAttacker.currentHp <= 0) {
      secondAttacker.currentHp = 0;
      if (!events.some((e) => e.type === 'FAINT' && e.targetId === secondAttacker.uid)) {
        events.push({ type: 'FAINT', targetId: secondAttacker.uid });
        events.push({ type: 'MESSAGE', text: `${secondAttacker.nickname} fainted!` });
      }
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: playerFirst ? 'PLAYER' : 'ENEMY' };
    }

    // Check if Spikes KO'd a dragged-out Pokémon
    const faintAfterForcedSwitch = this.checkFaints(events);
    if (faintAfterForcedSwitch) return faintAfterForcedSwitch;

    // 6. End-of-Turn Residuals (Burn / Poison)
    this.enemyTurnsTaken++;
    this.playerTurnsTaken++;
    this.applyEndOfTurnResiduals(events);
    const residualFaint = this.checkFaints(events);
    if (residualFaint) return residualFaint;

    return {
      turnNumber: this.turnCount,
      events,
      isBattleOver: false,
    };
  }

  /**
   * Executes a simultaneous 2v2 Double Battle round where up to 4 active Pokémon
   * act in Priority + Effective Speed order, with spread move and target redirection support.
   */
  public executeDoubleRound(
    slot1Action: BattleAction,
    slot2Action?: BattleAction
  ): BattleTurnResult {
    if (this.isBattleOver) {
      return { turnNumber: this.turnCount, events: [], isBattleOver: true };
    }
    this.isDoubleBattle = true;
    const mergedAction: BattleAction = {
      ...slot1Action,
      partnerMoveId: slot2Action?.moveId ?? slot1Action.partnerMoveId,
      partnerTargetSlot: slot2Action?.targetSlot ?? slot1Action.partnerTargetSlot,
    };
    return this.executeRound(mergedAction);
  }

  private executeDoubleRoundInternal(
    playerAction: BattleAction,
    events: BattleEvent[]
  ): BattleTurnResult {
    const res = executeDoubleRoundForBattleState(this, playerAction, events, {
      executeMove: (attacker, defender, move, evts, mult, wentFirst, extra) =>
        this.executeMove(attacker, defender, move, evts, mult, wentFirst, extra),
      applyResiduals: (evts) => this.applyEndOfTurnResiduals(evts),
      applyItem: (itemId, target, evts) => this.applyBattleItemEffect(itemId, target, evts),
    });
    if (res.isBattleOver) {
      this.restoreAllBackups();
    }
    return res;
  }

  private restoreBackupsIfBattleFinished(): void {
    if (!this.isSideAlive(false) && this.hasRemainingBench(this.enemyParty)) return;
    if (!this.isSideAlive(true) && this.hasRemainingBench(this.playerParty)) return;
    this.restoreAllBackups();
  }

  public restoreAllBackups(): void {
    for (const c of this.getActiveCombatants()) {
      restoreVolatileBackups(c, this.volatiles.get(c.uid));
    }
  }

  public replaceFaintedEnemy(incoming: PokemonInstance, events: BattleEvent[] = []): boolean {
    return replaceFaintedEnemyOnBattle(this, incoming, events);
  }

  public replaceFaintedPlayer(incoming: PokemonInstance, events: BattleEvent[] = []): boolean {
    return replaceFaintedPlayerOnBattle(this, incoming, events);
  }

  private checkFaints(events: BattleEvent[]): BattleTurnResult | null {
    if (!this.isSideAlive(false)) {
      this.enemyPokemon.currentHp = 0;
      events.push({ type: 'FAINT', targetId: this.enemyPokemon.uid });
      events.push({ type: 'MESSAGE', text: `${this.enemyPokemon.nickname} fainted!` });
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'PLAYER' };
    }
    if (!this.isSideAlive(true)) {
      this.playerPokemon.currentHp = 0;
      events.push({ type: 'FAINT', targetId: this.playerPokemon.uid });
      events.push({ type: 'MESSAGE', text: `${this.playerPokemon.nickname} fainted!` });
      this.isBattleOver = true;
      this.restoreBackupsIfBattleFinished();
      return { turnNumber: this.turnCount, events, isBattleOver: true, winner: 'ENEMY' };
    }
    return null;
  }

  private applyEndOfTurnResiduals(events: BattleEvent[]): void {
    applyBattleEndOfTurn(this, events);
  }

  public setTrainerAI(opts: TrainerAIOptions): void {
    applyTrainerAIOptions(this, opts);
  }

  public getWeatherDamageMultiplier(moveType: PokemonType, moveId?: string): number {
    return calculateWeatherMultiplier(moveType, this.weatherState.weather, moveId);
  }

  private executeMove(
    attacker: PokemonInstance,
    defender: PokemonInstance,
    move: MoveData,
    events: BattleEvent[],
    spreadMultiplier: number = 1.0,
    wentFirst: boolean = false,
    extra?: MoveExtra
  ): void {
    const firstNewEvent = events.length;
    const isAttackerPlayerSide =
      attacker === this.playerPokemon || attacker === this.playerPartner;
    const isDefenderPlayerSide =
      defender === this.playerPokemon || defender === this.playerPartner;
    const allCombatants = this.getActiveCombatants();

    // Doubles: Roar, Whirlwind and Baton Pass cannot bring in a Pokémon already in the other slot
    const onField = new Set(allCombatants.map((p) => p.uid));
    const bench = (party: PokemonInstance[] | undefined, self: PokemonInstance) =>
      this.isDoubleBattle ? party?.filter((p) => p === self || !onField.has(p.uid)) : party;
    const attackerParty = isAttackerPlayerSide ? (this.playerParty ?? [attacker]) : this.enemyParty;

    executeCombatMove({
      attacker, defender, move, events, spreadMultiplier,
      spendPp: !isAttackerPlayerSide || this.lockedAtRoundStart.includes(attacker.uid),
      furyCutterStreaks: this.furyCutterStreaks,
      weather: this.weatherState.weather,
      weatherState: this.weatherState,
      attackerParty,
      batonPassParty: bench(attackerParty, attacker),
      skipPreTurnChecks: extra?.skipPreTurnChecks,
      hitTaken: this.hitsTaken.get(attacker.uid),
      volatiles: this.volatiles,
      wentFirst,
      attackerScreens: isAttackerPlayerSide ? this.sides.player : this.sides.enemy,
      defenderScreens: isDefenderPlayerSide ? this.sides.player : this.sides.enemy,
      allCombatants,
      defenderIsSwitching: extra?.defenderIsSwitching,
      preferredBatonPassTarget: extra?.preferredBatonPassTarget,
      onBatonPass: (incoming) => executeBatonPassSwap({ state: this, attacker, defender, incoming, isAttackerPlayerSide, events }),
      isTrainerBattle: Boolean(this.enemyParty),
      battleType: this.battleType,
      defenderParty: bench(isDefenderPlayerSide ? (this.playerParty ?? [defender]) : this.enemyParty, defender),
      onWildFlee: (runnerId) => { events.push({ type: 'FLEE', runnerId, success: true }); this.isBattleOver = true; },
      onForcedSwitch: (incoming) => executeForcedSwitchSwap({ state: this, defender, incoming, isDefenderPlayerSide, events }),
      onPayDay: (coins) => { this.payDayMoney += coins; },
    });
    for (let i = firstNewEvent; i < events.length; i++) {
      const ev = events[i];
      if (ev.type !== 'DAMAGE' || ev.targetId !== defender.uid) continue;
      this.hitsTaken.set(defender.uid, {
        attackerId: attacker.uid,
        moveId: move.id,
        category: move.category,
        damage: ev.damage,
      });
      recordBideDamage(this.volatiles.get(defender.uid), ev.damage);
    }
  }

  private applyBattleItemEffect(
    itemId: string,
    target: PokemonInstance,
    events: BattleEvent[]
  ): void {
    // Toxic counter, Nightmare and Confusion only exist for the Pokémon in battle.
    const volatile = target.uid === this.playerPokemon.uid ? this.volatiles.get(target.uid) : undefined;
    executeBattleItemEffect(itemId, target, events, volatile);
  }
}
