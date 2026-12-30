/**
 * @fileoverview Orchestrates battle lifecycle, turn loop execution, exp distribution, and UI state reconciliation.
 * @module battle/BattleSessionController
 * @role Battle Engine Session Orchestrator
 * @exports BattleSessionController
 * @layer battle
 * @sections L1-7: Micro-Header & Types | L8-281: Core Implementation | L282-563: Public Interface & Exports
 */

import type { PokemonInstance, PokeballId, SpeedMultiplier } from '../types/game';
import type { BattleSessionContext, TriggerBattleOptions } from '../types/gameContext';
import { BattleStateMachine, type BattleEvent, type BattleTurnResult } from './BattleStateMachine';
import { PokemonFactory } from './PokemonFactory';
import { awardExperienceForFaintedFoe } from './state/ExperienceAward';
import { BattleAudio } from '../audio/BattleAudio';
import { toSpeciesId } from '../core/speciesId';
import { REACHED_GOLDENROD_FLAG, convertBerriesToBerryJuice, givePokerusAfterBattle } from '../core/pokerus';
import { applyFaintFriendship, applyGymLeaderFriendship } from '../core/friendship';
import { MOM_TEXTS, getMomMoney, setMomMoney, splitBattleRewardForMom } from '../core/bankOfMom';
import { MapManager } from '../world/MapManager';
import { getHealingItemInventoryKeys } from '../core/healingItems';
import { isDuskBallCave } from '../world/map/MapClassificationAndWarpRules';
import { recordLegendaryEncounterResolution, runPostBattleEvolutions } from './state/PostBattleEvolutionHelper';
import { getBattleForcedMove, isBattleMenuSkipped } from './state/MultiTurnMoves';
import { applyTrainerClassGenders } from './TrainerFixedGenders';
import { BattleSessionDebug } from './state/BattleSessionDebug';
import {
  collectCaughtSpeciesIds,
  forceReturnBattleToOverworld,
  guardBattleCallbacks,
  resolveBattleBgmTrack,
  runTutorialBattle,
  stampCaughtMetadata,
  storeCaughtPokemon,
} from './state/BattleSessionLifecycle';

export class BattleSessionController {
  /**
   * Orchestrates a complete turn-based battle session (Wild, Trainer, Gym Leader, or 2v2 Stadium).
   * Extracted from src/main.ts to maintain pure domain isolation and agent readability.
   */
  public static async runBattleSession(
    ctx: BattleSessionContext,
    initialOpponentPokemon: PokemonInstance,
    options: TriggerBattleOptions = {}
  ): Promise<void> {
    // Defensively normalize if an array of PokemonInstance is passed as lead
    const isArrayLead = Array.isArray(initialOpponentPokemon);
    const normalizedTrainerTeam = options.trainerTeam ?? (isArrayLead ? (initialOpponentPokemon as unknown as PokemonInstance[]) : undefined);
    let opponentPokemon = isArrayLead ? (initialOpponentPokemon as unknown as PokemonInstance[])[0] : initialOpponentPokemon;
    if (isArrayLead && options.isTrainer === undefined) {
      options.isTrainer = true;
    }
    if (normalizedTrainerTeam && !options.trainerTeam) {
      options.trainerTeam = normalizedTrainerTeam;
    }

    if (options.isTrainer) {
      // The original fixes DVs per trainer class, so a trainer's Pokémon never change gender between battles.
      applyTrainerClassGenders(
        [opponentPokemon, ...(options.trainerTeam ?? []), options.doubleConfig?.enemyPartner],
        options
      );
    }

    const remainingTrainerParty: PokemonInstance[] =
      options.doubleConfig?.isDoubleBattle
        ? []
        : options.trainerTeam && options.trainerTeam.length > 1
        ? options.trainerTeam.slice(1)
        : [];

    if (ctx.playerParty.length === 0) return; // nothing to fight with: never enter BATTLE
    BattleSessionDebug.begin();
    ctx.setGameState('BATTLE');
    ctx.overworldHUD.hide();
    ctx.itemfinderHUD.suspend();
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    if (options.isTutorial) {
      await runTutorialBattle(ctx, opponentPokemon, options);
      return;
    }

    ctx.audioManager.playBattleBgm(resolveBattleBgmTrack(opponentPokemon, options));

    // Record species as SEEN in Pokédex
    ctx.seenSpecies.add(opponentPokemon.speciesId);
    if (options.doubleConfig?.enemyPartner) {
      ctx.seenSpecies.add(options.doubleConfig.enemyPartner.speciesId);
    }

    // Wild battle inside an active Bug-Catching Contest: the bag offers only the Park Balls left
    const contestBalls: Partial<Record<PokeballId, number>> | undefined =
      !options.isTrainer && !options.doubleConfig && ctx.bugContestManager?.state?.isActive
        ? { 'park-ball': ctx.bugContestManager.state.ballsRemaining }
        : undefined;
    // Reset temporary trapping flag at the start of a new encounter while keeping persistent HP/Status
    opponentPokemon.isTrapped = false;

    let activePlayerPokemon =
      ctx.playerParty.find((p) => !p.isEgg && p.currentHp > 0) ||
      ctx.playerParty.find((p) => !p.isEgg) ||
      ctx.playerParty[0];
    if (activePlayerPokemon.currentHp <= 0) {
      ctx.healPlayerParty();
      activePlayerPokemon = ctx.playerParty.find((p) => !p.isEgg) || ctx.playerParty[0];
    }
    // Party members sent out in this battle (original: wBattleParticipantsNotFainted). A fainted one
    // is excluded by its HP at the KO, and an enemy's own switch resets the set to the active battler.
    const battleParticipantUids = new Set<string>([activePlayerPokemon.uid]);
    const teams = { playerParty: ctx.playerParty, enemyParty: options.isTrainer ? (options.trainerTeam ?? [opponentPokemon]) : undefined };
    if (options.isRoamer) for (const m of opponentPokemon.moves) m.currentPp = m.maxPp; // `roam_struct` keeps no PP
    let battleSM = Object.assign(new BattleStateMachine(activePlayerPokemon, opponentPokemon, options.isRoamer, options.doubleConfig), teams);
    battleSM.battleType = options.battleType;
    if (options.isTrainer) {
      battleSM.setTrainerAI({
        trainerClass: options.trainerClass,
        trainerName: options.trainerName,
        trainerId: options.trainerId,
        isGymLeader: options.isGymLeader,
        inBattleTower: options.inBattleTower,
      });
    }

    ctx.battleRenderer.setSpeedMultiplier(ctx.gameClock.battleSpeed);
    ctx.battleHUD.updateSpeedDisplay(ctx.gameClock.battleSpeed);

    // Everything registered as caught, including Pokémon since released
    const caughtSpeciesIds = collectCaughtSpeciesIds(ctx);

    // True once the battle screen is torn down and the game is back in the overworld
    let battleUiClosed = false;
    // Safety net: an exception anywhere in the battle flow must never leave state BATTLE on a blank screen
    const forceReturnToOverworld = async (error: unknown) => {
      if (battleUiClosed) {
        console.error('Battle session failed; returning to the overworld', error);
        BattleSessionDebug.error(error);
        return;
      }
      battleUiClosed = true;
      await forceReturnBattleToOverworld(ctx, () => battleSM.restoreAllBackups(), options, error);
    };
    const guardCallbacks = <T extends object>(callbacks: T): T =>
      guardBattleCallbacks(callbacks, forceReturnToOverworld);

    try {
    await BattleSessionDebug.awaitStep('renderer.startBattle', ctx.battleRenderer.startBattle(activePlayerPokemon, opponentPokemon));

    if (options.doubleConfig?.isDoubleBattle) {
      const foePartner = options.doubleConfig.enemyPartner;
      const allyPartner = options.doubleConfig.playerPartner;
      await BattleSessionDebug.awaitStep(
        'hud.showMessage(doubleIntro)',
        ctx.battleHUD.showMessage(
          `🏟️ ${options.trainerName || 'Stadium Duo'} challenged you to a 2v2 Double Battle!`
        )
      );
      await BattleSessionDebug.awaitStep(
        'hud.showMessage(doubleSendOut)',
        ctx.battleHUD.showMessage(
          `${options.trainerName || 'Foe'} sent out ${opponentPokemon.nickname}${
            foePartner ? ` and ${foePartner.nickname}` : ''
          }!`
        )
      );
      if (allyPartner) {
        await BattleSessionDebug.awaitStep(
          'hud.showMessage(doubleAllyOut)',
          ctx.battleHUD.showMessage(
            `Go! ${activePlayerPokemon.nickname} and ${allyPartner.nickname}!`
          )
        );
      }
    } else if (options.isTrainer) {
      await BattleSessionDebug.awaitStep('hud.showMessage(trainerChallenge)', ctx.battleHUD.showMessage(`${options.trainerName} would like to battle!`));
      await BattleSessionDebug.awaitStep('hud.showMessage(trainerSendOut)', ctx.battleHUD.showMessage(`${options.trainerName} sent out ${opponentPokemon.nickname}!`));
    } else if (options.isRoamer) {
      await BattleSessionDebug.awaitStep('hud.showMessage(roamerAppear)', ctx.battleHUD.showMessage(`⚡ Legendary Beast ${opponentPokemon.nickname} appeared!`));
    } else {
      await BattleSessionDebug.awaitStep('hud.showMessage(wildAppear)', ctx.battleHUD.showMessage(`Wild ${opponentPokemon.nickname} appeared!`));
    }

    const playSpikeEvents = async (isPlayer: boolean, mon: PokemonInstance, evs: BattleEvent[]) => {
      for (const ev of evs) {
        if (ev.type === 'RESIDUAL_DAMAGE') ctx.battleHUD.updateHp(isPlayer, ev.remainingHp, mon.stats.hp);
        else if (ev.type === 'MESSAGE') await BattleSessionDebug.awaitStep(`hud.showMessage:${ev.text.slice(0, 40)}`, ctx.battleHUD.showMessage(ev.text));
      }
    };

    const bindBattleHudForActiveFoe = () => {
      ctx.battleHUD.initBattle(
        activePlayerPokemon,
        opponentPokemon,
        guardCallbacks({
          onMoveSelected: async (moveId: string, batonPassTarget?: PokemonInstance) => {
            const result = battleSM.executeRound({ type: 'FIGHT', moveId, batonPassTarget });
            await playTurnEventsAndFinishCheck(result);
          },
          onDoubleMovesSelected: async (
            slot1MoveId: string,
            slot2MoveId?: string,
            slot1Target?: 0 | 1,
            slot2Target?: 0 | 1
          ) => {
            const result = battleSM.executeDoubleRound(
              { type: 'FIGHT', moveId: slot1MoveId, targetSlot: slot1Target ?? 0 },
              slot2MoveId
                ? { type: 'FIGHT', moveId: slot2MoveId, targetSlot: slot2Target ?? 1 }
                : undefined
            );
            await playTurnEventsAndFinishCheck(result);
          },
          onPokemonSelected: async (targetPokemon: PokemonInstance) => {
            const result = battleSM.executeRound({ type: 'SWITCH', switchPokemon: targetPokemon });
            await playTurnEventsAndFinishCheck(result);
          },
          onBagSelected: async (selectedBallId: PokeballId) => {
            let ballId = selectedBallId;
            if (options.isTrainer) {
              await ctx.battleHUD.showMessage("The trainer blocked the ball! Don't be a thief!");
              ctx.battleHUD.showActionMenu();
              return;
            }

            if (contestBalls) {
              // Contest battle (BATTLETYPE_CONTEST): only PARK BALLS, counted by the contest
              if (!ctx.bugContestManager.useBall()) { ctx.battleHUD.showActionMenu(); return; }
              ballId = 'park-ball';
              contestBalls['park-ball'] = ctx.bugContestManager.state.ballsRemaining;
            } else if (ctx.inventory.balls[ballId] && ctx.inventory.balls[ballId]! > 0) {
              ctx.inventory.balls[ballId]!--;
            }

            const result = battleSM.executeRound({
              type: 'BAG',
              ballId,
              catchContext: {
                isNight: ctx.gameClock.getTimeOfDay() === 'NIGHT',
                isCave: isDuskBallCave(ctx.mapManager.getCurrentMap()?.id ?? ''),
                isSpeciesRegistered: caughtSpeciesIds.has(opponentPokemon.speciesId),
                isFishing: Boolean(options.isFishing),
                targetWeightKg: PokemonFactory.getWeightKg(opponentPokemon.speciesId),
                targetWeightTenthsLb: PokemonFactory.getWeightTenthsLb(opponentPokemon.speciesId),
              },
            });
            // Original CheckContestBattleOver (engine/battle/core.asm): running out of Park Balls ends the battle.
            if (contestBalls && ctx.bugContestManager.state.ballsRemaining <= 0 && !result.isBattleOver) {
              await playTurnEventsAndFinishCheck({ ...result, isBattleOver: true, winner: 'NONE' });
              return;
            }
            await playTurnEventsAndFinishCheck(result);
          },
          onItemUsed: async (itemId: string, targetPokemon: PokemonInstance) => {
            const keys = getHealingItemInventoryKeys(itemId);
            const items = ctx.inventory.items;
            const berries = ctx.inventory.berries;
            let decremented = false;
            if (items) {
              for (const k of keys) {
                if ((items[k] ?? 0) > 0) {
                  items[k] = (items[k] ?? 0) - 1;
                  decremented = true;
                  break;
                }
              }
            }
            if (!decremented && berries) {
              for (const k of keys) {
                const bk = k as keyof typeof berries;
                if ((berries[bk] ?? 0) > 0) {
                  berries[bk]!--;
                  break;
                }
              }
            }

            const result = battleSM.executeRound({ type: 'USE_ITEM', itemId, targetPokemon });
            await playTurnEventsAndFinishCheck(result);
          },
          getForcedMove: (uid: string) =>
            getBattleForcedMove(battleSM, uid),
          getDisabledMoveId: (uid: string) => battleSM.volatiles.get(uid)?.disabledMoveId ?? null,
          getFieldState: () => ({ sides: battleSM.sides, volatiles: battleSM.volatiles }),
          onRunSelected: async () => {
            if (options.isTrainer) {
              await ctx.battleHUD.showMessage("No! There's no running from a Trainer battle!");
              ctx.battleHUD.showActionMenu();
              return;
            }
            const runResult = battleSM.executeRound({ type: 'RUN' });
            const fled = runResult.events.some((e) => e.type === 'FLEE' && e.success);
            if (!fled) {
              await playTurnEventsAndFinishCheck(runResult);
              return;
            }
            if (options.isRoamer) {
              ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
            }
            const fleeMsg =
              runResult.events.find((e) => e.type === 'MESSAGE')?.text ?? 'Got away safely!';
            await ctx.battleHUD.showMessage(fleeMsg);
            ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
            ctx.battleRenderer.endBattle();
            ctx.battleHUD.hide();
            battleUiClosed = true;
            ctx.setGameState('OVERWORLD');
            BattleSessionDebug.end();
            ctx.audioManager.restoreOverworldBgm(0.6);
            ctx.overworldHUD.show();
            ctx.itemfinderHUD.resume();
            if (options.onBattleEnd) {
              await options.onBattleEnd(runResult);
            }
          },
          onSpeedToggle: () => ctx.cycleBattleSpeed(),
        }),
        contestBalls ?? ctx.inventory.balls,
        ctx.playerParty,
        caughtSpeciesIds,
        ctx.inventory.items,
        ctx.inventory.berries as Record<string, number | undefined>
      );

      if (options.doubleConfig?.isDoubleBattle || options.doubleConfig?.stadiumRules) {
        ctx.battleHUD.setDoubleBattlePeers(
          battleSM.playerPartner,
          battleSM.enemyPartner,
          options.doubleConfig?.stadiumRules
        );
      } else {
        ctx.battleHUD.setDoubleBattlePeers(undefined, undefined, undefined);
      }
    };

    const rewardedFoes = new Set<string>();
    const leveledUids = new Set<string>();
    const hasFitMon = () => ctx.playerParty.some((p) => !p.isEgg && p.currentHp > 0);
    const rewardFaintedFoe = async (foe: PokemonInstance) => {
      // GiveExperiencePoints (engine__battle__core.asm:6990-6992): no EXP in Battle Tower
      if (options.inBattleTower || rewardedFoes.has(foe.uid) || !hasFitMon()) return;
      rewardedFoes.add(foe.uid);
      await awardExperienceForFaintedFoe(ctx, foe, activePlayerPokemon, Boolean(options.isTrainer), leveledUids, battleParticipantUids);
    };

    // Multi-Pokémon Trainer Team continuation (Ticket 5.5)
    // Keeps the existing BattleStateMachine so player volatiles, stat stages, screens, weather,
    // Spikes, and Fury Cutter streaks persist across the trainer's replacement (core.asm:2750-2810).
    // Returns false when Spikes knocked out every Pokémon the trainer had left.
    const sendNextFoe = async (): Promise<boolean> => {
      while (remainingTrainerParty.length > 0) {
        opponentPokemon = remainingTrainerParty.shift()!;
        ctx.seenSpecies.add(opponentPokemon.speciesId);
        const spikeEvents: BattleEvent[] = [];
        const faintedFromSpikes = battleSM.replaceFaintedEnemy(opponentPokemon, spikeEvents);
        await ctx.battleHUD.showMessage(`${options.trainerName} sent out ${opponentPokemon.nickname}!`);
        await ctx.battleRenderer.animateSendOutNextPokemon(false, opponentPokemon);
        bindBattleHudForActiveFoe();
        ctx.battleHUD.slideInHealthCard(false);
        await playSpikeEvents(false, opponentPokemon, spikeEvents);
        if (!faintedFromSpikes) {
          // Spike messages hide the menu, so ask for the next turn again
          if (spikeEvents.length > 0) await startNextTurn();
          return true;
        }
        await rewardFaintedFoe(opponentPokemon);
      }
      return false;
    };

    const payVictoryMoney = async () => {
      if (options.isTrainer) {
        await ctx.battleHUD.showMessage(`You defeated ${options.trainerName}!`);
        // engine__battle__core.asm:2371-2420: Battle Tower skips .give_money (Pay Day still pays out)
        if (!options.inBattleTower) {
          const basePrize = BattleStateMachine.calculateTrainerPayout(options.trainerTeam || [opponentPokemon]);
          const prizeMoney = basePrize * (battleSM.amuletCoinActive ? 2 : 1);
          const split = splitBattleRewardForMom(prizeMoney, ctx.storyFlags);
          if (split.sentToMom) {
            setMomMoney(ctx.storyFlags, getMomMoney(ctx.storyFlags) + split.toMom);
            ctx.inventory.money += split.toWallet;
            await ctx.battleHUD.showMessage(MOM_TEXTS.sentToMom);
          } else {
            ctx.inventory.money += prizeMoney;
            await ctx.battleHUD.showMessage(`You got $${prizeMoney} for winning!`);
          }
        }
      }

      // CheckPayDay (engine/battle/core.asm:8326-8353): double with Amulet Coin, pay out on victory
      if (battleSM.payDayMoney > 0) {
        const payDayPayout = battleSM.payDayMoney * (battleSM.amuletCoinActive ? 2 : 1);
        ctx.inventory.money += payDayPayout;
        await ctx.battleHUD.showMessage(`${ctx.playerName} picked up $${payDayPayout}!`);
      }
    };

    const leaveBattle = async (result: BattleTurnResult) => {
      battleSM.restoreAllBackups();
      if (options.isRoamer) {
        ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
      }
      ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
      ctx.battleRenderer.endBattle();
      ctx.battleHUD.hide();
      battleUiClosed = true;
      ctx.setGameState('OVERWORLD');
      BattleSessionDebug.end();
      ctx.audioManager.restoreOverworldBgm(0.6);
      ctx.overworldHUD.show();
      ctx.itemfinderHUD.resume();

      // Check and run post-battle Level-Up Evolution sequences for any eligible party Pokémon
      if (result.winner === 'PLAYER') {
        if (options.isGymLeader && !options.doubleConfig?.stadiumRules) {
          applyGymLeaderFriendship(ctx.playerParty);
        }
        const skipEvoUids = result.caught ? new Set([opponentPokemon.uid]) : undefined;
        await BattleSessionDebug.awaitStep('postBattle.evolutions', runPostBattleEvolutions(ctx, leveledUids, skipEvoUids));
        convertBerriesToBerryJuice(ctx.playerParty, ctx.storyFlags.has(REACHED_GOLDENROD_FLAG));
        givePokerusAfterBattle(ctx.playerParty, ctx.storyFlags.has(REACHED_GOLDENROD_FLAG));
      }

      ctx.saveCurrentGame();

      if (options.onBattleEnd) {
        await options.onBattleEnd(result);
      }
      if (result.winner === 'PLAYER' && options.onVictory) {
        await options.onVictory();
      }
    };

    const runBlackout = async (result: BattleTurnResult) => {
      battleSM.restoreAllBackups();
      // LostBattle (engine__battle__core.asm:2919-2960): Battle Tower skips fine and Poké Center respawn
      const inTower = !!options.inBattleTower;
      const fine = inTower ? 0 : Math.min(ctx.inventory.money, Math.max(20, Math.floor(ctx.inventory.money * 0.1)));
      ctx.inventory.money = Math.max(0, ctx.inventory.money - fine);
      await ctx.battleHUD.showMessage(`${ctx.playerName} is out of usable POKéMON!`);
      if (fine > 0) {
        await ctx.battleHUD.showMessage(`${ctx.playerName} paid $${fine} as the prize money…`);
      }
      await ctx.battleHUD.showMessage(inTower ? 'Your BATTLE TOWER challenge has ended.' : `${ctx.playerName} blacked out and rushed to the POKéMON CENTER!`);

      if (options.isRoamer) {
        ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
      }

      ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
      ctx.battleRenderer.endBattle();
      ctx.battleHUD.hide();
      battleUiClosed = true;
      ctx.setGameState('OVERWORLD');
      BattleSessionDebug.end();

      if (inTower) {
        ctx.audioManager.restoreOverworldBgm(0.6);
        ctx.overworldHUD.show();
        ctx.itemfinderHUD.resume();
        ctx.healPlayerParty();
      } else {
        await BattleSessionDebug.awaitStep('blackout.respawn', ctx.respawnAtLastPokecenter());
      }
      if (options.onBattleEnd) {
        // A mutual knock-out reads as a win until the last Pokémon is gone
        await options.onBattleEnd({ ...result, winner: 'ENEMY' });
      }
    };

    const promptPlayerReplacement = (result: BattleTurnResult) => {
      ctx.battleHUD.showPartyMenu({
        forcedSwitch: true,
        onSelected: async (nextPokemon: PokemonInstance) => {
          activePlayerPokemon = nextPokemon;
          battleParticipantUids.add(nextPokemon.uid);
          const spikeEvents: BattleEvent[] = [];
          const faintedFromSpikes = battleSM.replaceFaintedPlayer(nextPokemon, spikeEvents);
          await ctx.battleHUD.showMessage(`Go! ${activePlayerPokemon.nickname}!`);
          await ctx.battleRenderer.animateSendOutNextPokemon(true, activePlayerPokemon);
          bindBattleHudForActiveFoe();
          ctx.battleHUD.slideInHealthCard(true);
          await playSpikeEvents(true, activePlayerPokemon, spikeEvents);
          if (!faintedFromSpikes) {
            // The foe fell in the same turn: its replacement enters now (core.asm DoubleSwitch)
            if (options.isTrainer && opponentPokemon.currentHp <= 0 && !(await sendNextFoe())) {
              await payVictoryMoney();
              await leaveBattle({ ...result, winner: 'PLAYER' });
            }
            return;
          }
          const stillAlive = ctx.playerParty.filter((p) => !p.isEgg && p.currentHp > 0);
          if (stillAlive.length > 0) {
            await ctx.battleHUD.showMessage(`${activePlayerPokemon.nickname} fainted! Choose another POKéMON to send in!`);
            promptPlayerReplacement(result);
          } else {
            await runBlackout(result);
          }
        },
      });
    };

    const playTurnEventsAndFinishCheck = async (turn: BattleTurnResult) => {
      let result = turn;
      let ballGraphic: any = null;
      BattleSessionDebug.setTurn(turn.turnNumber);
      // A Stadium partner is a copy sharing the real Pokémon's uid, so Stadium faints cost nothing
      if (!options.doubleConfig?.stadiumRules) {
        applyFaintFriendship(ctx.playerParty, result.events, opponentPokemon.level);
      }

      for (const ev of result.events) {
        if (ev.type === 'MESSAGE') {
          BattleSessionDebug.message(ev.text);
          await BattleSessionDebug.awaitStep(`hud.showMessage:${ev.text.slice(0, 40)}`, ctx.battleHUD.showMessage(ev.text));
        } else if (ev.type === 'SWITCH' && battleSM.isDoubleBattle) {
          // Either slot of either side may have changed: read the leads back from the state machine
          [activePlayerPokemon, opponentPokemon] = [battleSM.playerPokemon, battleSM.enemyPokemon];
          ctx.seenSpecies.add(ev.newPokemon.speciesId);
          if (ev.newPokemon === activePlayerPokemon) await BattleSessionDebug.awaitStep('renderer.animateSwitchPlayerPokemon', ctx.battleRenderer.animateSwitchPlayerPokemon(activePlayerPokemon));
          if (ev.newPokemon === opponentPokemon) await BattleSessionDebug.awaitStep('renderer.animateSendOutNextPokemon(enemy)', ctx.battleRenderer.animateSendOutNextPokemon(false, opponentPokemon));
          bindBattleHudForActiveFoe();
        } else if (ev.type === 'SWITCH') {
          const isPlayerSwitch = ctx.playerParty.includes(ev.newPokemon);
          if (isPlayerSwitch) {
            activePlayerPokemon = ev.newPokemon;
            battleParticipantUids.add(ev.newPokemon.uid);
            await BattleSessionDebug.awaitStep('renderer.animateSwitchPlayerPokemon', ctx.battleRenderer.animateSwitchPlayerPokemon(activePlayerPokemon));
            ctx.battleHUD.setActivePlayerPokemon(activePlayerPokemon);
            ctx.battleHUD.slideInHealthCard(true);
          } else {
            // Enemy-initiated switch: the original's ResetBattleParticipants keeps only the active battler
            battleParticipantUids.clear();
            battleParticipantUids.add(activePlayerPokemon.uid);
            const oldOpponent = opponentPokemon;
            const nextIdx = remainingTrainerParty.indexOf(ev.newPokemon);
            if (nextIdx >= 0) {
              remainingTrainerParty.splice(nextIdx, 1);
            }
            if (oldOpponent && oldOpponent !== ev.newPokemon && oldOpponent.currentHp > 0 && !remainingTrainerParty.includes(oldOpponent)) {
              remainingTrainerParty.push(oldOpponent);
            }
            opponentPokemon = ev.newPokemon;
            ctx.seenSpecies.add(opponentPokemon.speciesId);
            await BattleSessionDebug.awaitStep('renderer.animateSendOutNextPokemon(enemy)', ctx.battleRenderer.animateSendOutNextPokemon(false, opponentPokemon));
            bindBattleHudForActiveFoe();
            ctx.battleHUD.slideInHealthCard(false);
          }
        } else if (ev.type === 'THROW_BALL') {
          ballGraphic = await BattleSessionDebug.awaitStep(`renderer.animateThrowBall(${ev.ballId})`, ctx.battleRenderer.animateThrowBall(ev.ballId));
        } else if (ev.type === 'SHAKE' && ballGraphic) {
          await BattleSessionDebug.awaitStep('renderer.animateShake', ctx.battleRenderer.animateShake(ballGraphic, ev.shakes, ev.caught));
        } else if (ev.type === 'ATTACK') {
          const isAllyAttacker =
            ev.attackerId === activePlayerPokemon.uid ||
            ev.attackerId === battleSM.playerPartner?.uid;
          await BattleSessionDebug.awaitStep(
            `renderer.animateAttack(${ev.moveType}/${ev.moveCategory})`,
            ctx.battleRenderer.animateAttack(
              isAllyAttacker,
              ev.moveType,
              ev.moveCategory
            )
          );
        } else if (ev.type === 'DAMAGE') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          await BattleSessionDebug.awaitStep('renderer.animateDamage', ctx.battleRenderer.animateDamage(isPlayerTarget, ev.effectiveness, ev.isCritical));
          ctx.battleHUD.updateHpByUid(ev.targetId, ev.remainingHp);
        } else if (ev.type === 'HEAL') {
          BattleAudio.playMenuSound('HEAL');
          ctx.battleHUD.updatePartyDock();
          ctx.battleHUD.updateHpByUid(ev.targetId, ev.remainingHp); // whichever card it is
          ctx.battleHUD.updateStatusBadges();
        } else if (ev.type === 'RESIDUAL_DAMAGE') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          await BattleSessionDebug.awaitStep('renderer.animateResidualDamage', ctx.battleRenderer.animateDamage(isPlayerTarget, 1, false));
          ctx.battleHUD.updateHpByUid(ev.targetId, ev.remainingHp);
        } else if (ev.type === 'STAT_CHANGE') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          await BattleSessionDebug.awaitStep('renderer.animateStatChange', ctx.battleRenderer.animateStatChange(isPlayerTarget, ev.stages > 0));
          ctx.battleHUD.updateStatusBadges();
        } else if (ev.type === 'STATUS') {
          ctx.battleHUD.updateStatusBadges();
        } else if (ev.type === 'FAINT') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          BattleAudio.playCry(
            isPlayerTarget ? activePlayerPokemon.speciesId : opponentPokemon.speciesId,
            true
          );
          if (ev.targetId === activePlayerPokemon.uid || ev.targetId === opponentPokemon.uid) {
            await BattleSessionDebug.awaitStep('renderer.animateFaint', ctx.battleRenderer.animateFaint(ev.targetId === activePlayerPokemon.uid));
          }
        }
      }

      // Each foe is worth its experience as soon as it faints (doubles: when the battle ends)
      if (!result.caught && (!battleSM.isDoubleBattle || result.isBattleOver)) {
        for (const foe of [opponentPokemon, battleSM.enemyPartner]) {
          if (foe && foe.currentHp <= 0) await rewardFaintedFoe(foe);
        }
      }

      if (result.isBattleOver) {
        // Both sides can go down at once (core.asm HandlePlayerMonFaint): with no fit Pokémon the
        // battle is lost, otherwise a fainted foe counts even if the player's Pokémon fell too
        if (!options.doubleConfig && !result.caught && result.winner && result.winner !== 'NONE') {
          if (!hasFitMon()) result = { ...result, winner: 'ENEMY' };
          else if (opponentPokemon.currentHp <= 0) result = { ...result, winner: 'PLAYER' };
        }

        const oppSpecies = toSpeciesId(opponentPokemon.speciesId);
        const isRoamerSpecies =
          Boolean(options.isRoamer) || ['raikou', 'entei', 'suicune'].includes(oppSpecies);
        const recordSingleEncounterLegendaryResolution = (wasCaught: boolean) =>
          recordLegendaryEncounterResolution(
            ctx,
            caughtSpeciesIds,
            oppSpecies,
            isRoamerSpecies,
            wasCaught
          );

        if (result.caught) {
          stampCaughtMetadata(ctx, opponentPokemon);
          if (ctx.bugContestManager.isContestBattle?.() ?? ctx.bugContestManager.state.isActive) {
            await ctx.promptBugContestSpecimenSwap(opponentPokemon);
          }
          recordSingleEncounterLegendaryResolution(true);
          await storeCaughtPokemon(ctx, opponentPokemon);
        } else if (result.winner === 'PLAYER') {
          if (!options.isTrainer) {
            recordSingleEncounterLegendaryResolution(false);
            if (isRoamerSpecies || options.isLegendary) {
              ctx.saveCurrentGame();
            }
          }

          if (options.isTrainer && remainingTrainerParty.length > 0) {
            // The player picks a replacement first, then the trainer sends out (DoubleSwitch)
            if (activePlayerPokemon.currentHp <= 0) {
              await ctx.battleHUD.showMessage(`${activePlayerPokemon.nickname} fainted! Choose another POKéMON to send in!`);
              promptPlayerReplacement(result);
              return;
            }
            if (await sendNextFoe()) return;
          }

          await payVictoryMoney();
        } else if (result.winner === 'ENEMY') {
          if (hasFitMon()) {
            await ctx.battleHUD.showMessage(
              `${activePlayerPokemon.nickname} fainted! Choose another POKéMON to send in!`
            );
            promptPlayerReplacement(result);
            return;
          }

          await runBlackout(result);
          return;
        }

        await leaveBattle(result);
      } else {
        await startNextTurn();
      }
    };

    // As the original (core.asm BattleTurn): no menu while every Pokémon the player commands is locked in
    const startNextTurn = async () => {
      const active = [battleSM.playerPokemon, battleSM.isDoubleBattle ? battleSM.playerPartner : undefined]
        .filter((p): p is PokemonInstance => Boolean(p && p.currentHp > 0));
      if (active.length > 0 && active.every((p) => isBattleMenuSkipped(battleSM.volatiles.get(p.uid)))) {
        await playTurnEventsAndFinishCheck(battleSM.executeRound({ type: 'FIGHT' }));
      } else {
        ctx.battleHUD.showActionMenu();
      }
    };

    bindBattleHudForActiveFoe();
    } catch (e) {
      await forceReturnToOverworld(e);
    }
  }
}
