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
import { CatchCalculator } from './CatchCalculator';
import {
  SPREAD_MOVE_IDS,
  getWeatherDamageMultiplier as calculateWeatherMultiplier,
  applyEndOfTurnResiduals as executeEndOfTurnResiduals,
  executeMove as executeCombatMove,
  applyBattleItemEffect as executeBattleItemEffect,
} from './state/BattleMoveAndItemExecutor';
import { executeDoubleRoundForBattleState } from './state/DoubleBattleRoundExecutor';
import type { HitRecord } from './state/OhkoAndCounterMoves';
import { clearAllFlinch, restoreVolatileBackups, type VolatileState } from './state/VolatileStatus';
import { clearEndOfTurnProtectAndEndure } from './state/ProtectAndSubstituteMoves';
import { getLockedMoveId, isMustRecharge } from './state/MultiTurnMoves';
import {
  createBattleSidesState,
  tickSideScreens,
  type BattleSidesState,
} from './state/FieldAndSupportMoves';
import { createWeatherState, type WeatherState } from './state/WeatherMoves';
import { resolveMoveIdOrStruggle } from './state/SpecialOutcomeMoves';
import {
  executeBatonPassSwap,
  executePlayerSwitchRound,
  getEncoreForcedMoveId,
  tickEncoreEndOfTurn,
} from './state/DisruptionAndSwitchMoves';
import {
  executeForcedSwitchSwap,
  type BattleSpecialType,
} from './state/ForceSwitchAndTeleportMoves';
import {
  hasAmuletCoin,
  hasSmokeBall,
  rollQuickClaw,
} from './state/HeldItemEffects';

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

  public getLockedMoveId(uid: string): string | null {
    const multi = getLockedMoveId(this.volatiles, uid);
    if (multi) return multi;
    const pkmn = [this.playerPokemon, this.playerPartner, this.enemyPokemon, this.enemyPartner].find(
      (p) => p?.uid === uid
    );
    return pkmn ? getEncoreForcedMoveId(pkmn, this.volatiles.get(uid)) : null;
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
   * Authentic Gen 2 Run escape calculation:
   * F = floor((PlayerSpeed * 128) / EnemySpeed) + 30 * escapeAttempts
   * Always succeeds if PlayerSpeed >= EnemySpeed or F >= 255.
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
    const f = Math.floor((playerSpeed * 128) / enemySpeed) + 30 * this.escapeAttempts;
    if (f >= 255) {
      return true;
    }
    return Math.floor(rng() * 256) < f;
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
    this.hitsTaken.clear();
    clearAllFlinch(this.volatiles);
    clearEndOfTurnProtectAndEndure(this.volatiles);
    if (hasAmuletCoin(this.playerPokemon) || (this.playerPartner && hasAmuletCoin(this.playerPartner))) {
      this.amuletCoinActive = true;
    }
    const events: BattleEvent[] = [];

    // 1. Handle Run action
    if (playerAction.type === 'RUN') {
      this.escapeAttempts++;
      events.push({ type: 'FLEE', runnerId: this.playerPokemon.uid, success: true });
      events.push({ type: 'MESSAGE', text: 'Got away safely!' });
      this.isBattleOver = true;
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: 'NONE',
      };
    }

    // 2. Handle Party Switch action
    if (playerAction.type === 'SWITCH' && playerAction.switchPokemon) {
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
      const ballId = playerAction.ballId || 'poke-ball';
      events.push({ type: 'THROW_BALL', ballId });
      events.push({ type: 'MESSAGE', text: `You threw a ${ballId.replace('-', ' ').toUpperCase()}!` });

      const catchResult = CatchCalculator.attemptCatch(ballId, this.enemyPokemon, {
        turnNumber: this.turnCount,
        isRoamer: this.isRoamer,
        playerPokemon: this.playerPokemon,
        ...playerAction.catchContext,
      });

      events.push({ type: 'SHAKE', shakes: catchResult.shakes, caught: catchResult.caught });

      if (catchResult.caught) {
        events.push({ type: 'CAUGHT', targetId: this.enemyPokemon.uid });
        events.push({ type: 'MESSAGE', text: `Gotcha! ${this.enemyPokemon.nickname} was caught!` });
        this.isBattleOver = true;
        this.restoreAllBackups();
        return {
          turnNumber: this.turnCount,
          events,
          isBattleOver: true,
          winner: 'PLAYER',
          caught: true,
        };
      } else {
        const shakeMessages = [
          'Oh no! The Pokémon broke free!',
          'Aww! It appeared to be caught!',
          'Aargh! Almost had it!',
          'Shoot! It was so close, too!',
        ];
        events.push({ type: 'MESSAGE', text: shakeMessages[catchResult.shakes] || shakeMessages[0] });

        // Enemy gets to attack after failed catch
        const enemyMoves = this.enemyPokemon.moves;
        const enemyMoveId = enemyMoves[Math.floor(Math.random() * enemyMoves.length)].moveId;
        const enemyMove = PokemonFactory.getMoveData(enemyMoveId);
        this.executeMove(this.enemyPokemon, this.playerPokemon, enemyMove, events);

        const faintResult = this.checkFaints(events);
        if (faintResult) return faintResult;

        this.applyEndOfTurnResiduals(events);
        const residualFaintResult = this.checkFaints(events);
        if (residualFaintResult) return residualFaintResult;

        return {
          turnNumber: this.turnCount,
          events,
          isBattleOver: false,
        };
      }
    }

    // 3b. Handle Medicine / Battle Item Usage
    if (playerAction.type === 'USE_ITEM' && playerAction.itemId) {
      if (this.stadiumRules?.itemClause) {
        events.push({
          type: 'MESSAGE',
          text: '🚫 Stadium Item Clause is active! Bag items are prohibited in this Cup!',
        });
        return {
          turnNumber: this.turnCount,
          events,
          isBattleOver: false,
        };
      }
      const target = playerAction.targetPokemon || this.playerPokemon;
      this.applyBattleItemEffect(playerAction.itemId, target, events);

      // Enemy acts after player uses an item
      const enemyMoves = this.enemyPokemon.moves;
      const enemyMoveId = enemyMoves[Math.floor(Math.random() * enemyMoves.length)].moveId;
      const enemyMove = PokemonFactory.getMoveData(enemyMoveId);
      this.executeMove(this.enemyPokemon, this.playerPokemon, enemyMove, events);

      const faintResult = this.checkFaints(events);
      if (faintResult) return faintResult;

      this.applyEndOfTurnResiduals(events);
      const residualFaintResult = this.checkFaints(events);
      if (residualFaintResult) return residualFaintResult;

      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: false,
      };
    }

    // Delegate to 2v2 simultaneous combat resolution if Double Battle is active with FIGHT action
    if (this.isDoubleBattle && playerAction.type === 'FIGHT') {
      return this.executeDoubleRoundInternal(playerAction, events);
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
        return {
          turnNumber: this.turnCount,
          events,
          isBattleOver: true,
          winner: 'NONE',
        };
      }
    }

    // Pick enemy move (enforce move lock when charging/rampaging/rolling out/encored; Struggle if 0 PP)
    const enemyLockedMoveId = this.getLockedMoveId(this.enemyPokemon.uid);
    const enemyMoves = this.enemyPokemon.moves;
    const rawEnemyMoveId =
      enemyLockedMoveId ??
      (enemyMoves.length > 0
        ? enemyMoves[Math.floor(Math.random() * enemyMoves.length)].moveId
        : 'struggle');
    const enemyMoveId = enemyLockedMoveId
      ? rawEnemyMoveId
      : resolveMoveIdOrStruggle(this.enemyPokemon, rawEnemyMoveId);
    const enemyMove = PokemonFactory.getMoveData(enemyMoveId);

    // 5. Resolve Turn Order (Priority > Effective Speed [Stat Stage + PAR 0.5x] > 50/50 Coin flip)
    let playerMove: MoveData | null = null;
    const playerLockedMoveId = this.getLockedMoveId(this.playerPokemon.uid);
    if (playerLockedMoveId) {
      playerMove = PokemonFactory.getMoveData(playerLockedMoveId);
    } else if (playerAction.moveId) {
      playerMove = PokemonFactory.getMoveData(
        resolveMoveIdOrStruggle(this.playerPokemon, playerAction.moveId)
      );
    } else if (isMustRecharge(this.volatiles, this.playerPokemon.uid)) {
      playerMove = PokemonFactory.getMoveData(this.playerPokemon.moves[0]?.moveId || 'hyperbeam');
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
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: 'NONE',
      };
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
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: playerFirst ? 'PLAYER' : 'ENEMY',
      };
    }

    // Check if first attacker fainted (e.g. confusion self-hit or recoil)
    if (firstAttacker.currentHp <= 0) {
      firstAttacker.currentHp = 0;
      if (!events.some((e) => e.type === 'FAINT' && e.targetId === firstAttacker.uid)) {
        events.push({ type: 'FAINT', targetId: firstAttacker.uid });
        events.push({ type: 'MESSAGE', text: `${firstAttacker.nickname} fainted!` });
      }
      this.isBattleOver = true;
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: playerFirst ? 'ENEMY' : 'PLAYER',
      };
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
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: 'NONE',
      };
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
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: playerFirst ? 'ENEMY' : 'PLAYER',
      };
    }

    if (secondAttacker.currentHp <= 0) {
      secondAttacker.currentHp = 0;
      if (!events.some((e) => e.type === 'FAINT' && e.targetId === secondAttacker.uid)) {
        events.push({ type: 'FAINT', targetId: secondAttacker.uid });
        events.push({ type: 'MESSAGE', text: `${secondAttacker.nickname} fainted!` });
      }
      this.isBattleOver = true;
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: playerFirst ? 'PLAYER' : 'ENEMY',
      };
    }

    // Check if Spikes KO'd a dragged-out Pokémon
    const faintAfterForcedSwitch = this.checkFaints(events);
    if (faintAfterForcedSwitch) return faintAfterForcedSwitch;

    // 6. End-of-Turn Residuals (Burn / Poison)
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
    const res = executeDoubleRoundForBattleState(
      this,
      playerAction,
      events,
      (attacker, defender, move, evts, mult, wentFirst) =>
        this.executeMove(attacker, defender, move, evts, mult, wentFirst),
      (evts) => this.applyEndOfTurnResiduals(evts)
    );
    if (res.isBattleOver) {
      this.restoreAllBackups();
    }
    return res;
  }

  private restoreAllBackups(): void {
    const combatants = [
      this.playerPokemon,
      this.playerPartner,
      this.enemyPokemon,
      this.enemyPartner,
    ].filter((p): p is PokemonInstance => Boolean(p));
    for (const c of combatants) {
      restoreVolatileBackups(c, this.volatiles.get(c.uid));
    }
  }

  private checkFaints(events: BattleEvent[]): BattleTurnResult | null {
    const enemyAlive =
      this.enemyPokemon.currentHp > 0 ||
      Boolean(this.isDoubleBattle && this.enemyPartner && this.enemyPartner.currentHp > 0);
    if (!enemyAlive) {
      this.enemyPokemon.currentHp = 0;
      events.push({ type: 'FAINT', targetId: this.enemyPokemon.uid });
      events.push({ type: 'MESSAGE', text: `${this.enemyPokemon.nickname} fainted!` });
      this.isBattleOver = true;
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: 'PLAYER',
      };
    }
    const playerAlive =
      this.playerPokemon.currentHp > 0 ||
      Boolean(this.isDoubleBattle && this.playerPartner && this.playerPartner.currentHp > 0);
    if (!playerAlive) {
      this.playerPokemon.currentHp = 0;
      events.push({ type: 'FAINT', targetId: this.playerPokemon.uid });
      events.push({ type: 'MESSAGE', text: `${this.playerPokemon.nickname} fainted!` });
      this.isBattleOver = true;
      this.restoreAllBackups();
      return {
        turnNumber: this.turnCount,
        events,
        isBattleOver: true,
        winner: 'ENEMY',
      };
    }
    return null;
  }

  private applyEndOfTurnResiduals(events: BattleEvent[]): void {
    const combatants = [
      this.playerPokemon,
      this.playerPartner,
      this.enemyPokemon,
      this.enemyPartner,
    ].filter((p): p is PokemonInstance => Boolean(p));

    executeEndOfTurnResiduals({
      combatants,
      weather: this.weatherState.weather,
      weatherState: this.weatherState,
      isDoubleBattle: this.isDoubleBattle,
      events,
      volatiles: this.volatiles,
      getOpponent: (pkmn) => {
        const isPlayerSide = pkmn === this.playerPokemon || pkmn === this.playerPartner;
        if (isPlayerSide) {
          return this.enemyPokemon.currentHp > 0 ? this.enemyPokemon : this.enemyPartner;
        }
        return this.playerPokemon.currentHp > 0 ? this.playerPokemon : this.playerPartner;
      },
    });
    tickEncoreEndOfTurn(combatants, this.volatiles, events);
    tickSideScreens(this.sides, events);
    clearEndOfTurnProtectAndEndure(this.volatiles);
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
    extra?: { defenderIsSwitching?: boolean; preferredBatonPassTarget?: PokemonInstance }
  ): void {
    const firstNewEvent = events.length;
    const isAttackerPlayerSide =
      attacker === this.playerPokemon || attacker === this.playerPartner;
    const isDefenderPlayerSide =
      defender === this.playerPokemon || defender === this.playerPartner;
    const allCombatants = [
      this.playerPokemon,
      this.playerPartner,
      this.enemyPokemon,
      this.enemyPartner,
    ].filter((p): p is PokemonInstance => Boolean(p));

    executeCombatMove({
      attacker,
      defender,
      move,
      events,
      spreadMultiplier,
      furyCutterStreaks: this.furyCutterStreaks,
      weather: this.weatherState.weather,
      weatherState: this.weatherState,
      attackerParty: isAttackerPlayerSide
        ? (this.playerParty ?? [attacker])
        : this.enemyParty,
      hitTaken: this.hitsTaken.get(attacker.uid),
      volatiles: this.volatiles,
      wentFirst,
      attackerScreens: isAttackerPlayerSide ? this.sides.player : this.sides.enemy,
      defenderScreens: isDefenderPlayerSide ? this.sides.player : this.sides.enemy,
      allCombatants,
      defenderIsSwitching: extra?.defenderIsSwitching,
      preferredBatonPassTarget: extra?.preferredBatonPassTarget,
      onBatonPass: (incoming) =>
        executeBatonPassSwap({
          state: this,
          attacker,
          defender,
          incoming,
          isAttackerPlayerSide,
          events,
        }),
      isTrainerBattle: Boolean(this.enemyParty),
      battleType: this.battleType,
      defenderParty: isDefenderPlayerSide
        ? (this.playerParty ?? [defender])
        : this.enemyParty,
      onWildFlee: (runnerId) => {
        events.push({ type: 'FLEE', runnerId, success: true });
        this.isBattleOver = true;
      },
      onForcedSwitch: (incoming) =>
        executeForcedSwitchSwap({
          state: this,
          defender,
          incoming,
          isDefenderPlayerSide,
          events,
        }),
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
    }
  }

  private applyBattleItemEffect(
    itemId: string,
    target: PokemonInstance,
    events: BattleEvent[]
  ): void {
    executeBattleItemEffect(itemId, target, events);
  }
}
