/**
 * @fileoverview Orchestrates battle lifecycle, turn loop execution, exp distribution, and UI state reconciliation.
 * @module battle/BattleSessionController
 * @role Battle Engine Session Orchestrator
 * @exports BattleSessionController
 * @layer battle
 * @sections L1-7: Micro-Header & Types | L8-281: Core Implementation | L282-563: Public Interface & Exports
 */

import type {
  PokemonInstance,
  PokeballId,
  ExpShareMode,
  SpeedMultiplier,
} from '../types/game';
import type { BattleSessionContext, TriggerBattleOptions } from '../types/gameContext';
import { BattleStateMachine, type BattleEvent, type BattleTurnResult } from './BattleStateMachine';
import { PokemonFactory, type PartyExpAward } from './PokemonFactory';
import { BattleAudio } from '../audio/BattleAudio';
import { toSpeciesId } from '../core/speciesId';
import { REACHED_GOLDENROD_FLAG, givePokerusAfterBattle } from '../core/pokerus';
import { applyFaintFriendship, gainLevelFriendship } from '../core/friendship';
import { MapManager } from '../world/MapManager';
import { getHealingItemInventoryKeys } from '../core/healingItems';
import { isDuskBallCave } from '../world/map/MapClassificationAndWarpRules';
import {
  recordLegendaryEncounterResolution,
  runPostBattleEvolutions,
} from './state/PostBattleEvolutionHelper';
import { getBattleForcedMove, isBattleMenuSkipped } from './state/MultiTurnMoves';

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

    const remainingTrainerParty: PokemonInstance[] =
      options.doubleConfig?.isDoubleBattle
        ? []
        : options.trainerTeam && options.trainerTeam.length > 1
        ? options.trainerTeam.slice(1)
        : [];

    ctx.setGameState('BATTLE');
    ctx.overworldHUD.hide();
    ctx.itemfinderHUD.suspend();
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    if (options.isTutorial) {
      ctx.audioManager.playBattleBgm('wild');
      ctx.battleRenderer.setSpeedMultiplier(ctx.gameClock.battleSpeed);
      ctx.battleHUD.updateSpeedDisplay(ctx.gameClock.battleSpeed);
      const demoPlayerPokemon = PokemonFactory.create('rattata', 5);
      await ctx.battleRenderer.startBattle(demoPlayerPokemon, opponentPokemon);
      await ctx.battleHUD.showMessage(`Wild ${opponentPokemon.nickname} appeared!`);
      await ctx.battleHUD.showMessage('DUDE threw a POKé BALL!');
      const ballGraphic = await ctx.battleRenderer.animateThrowBall('poke-ball');
      if (ballGraphic) await ctx.battleRenderer.animateShake(ballGraphic, 3, true);
      await ctx.battleHUD.showMessage(`Gotcha! ${opponentPokemon.nickname} was caught!`);
      ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
      ctx.battleRenderer.endBattle();
      ctx.battleHUD.hide();
      ctx.setGameState('OVERWORLD');
      ctx.audioManager.restoreOverworldBgm(0.6);
      ctx.overworldHUD.show();
      ctx.itemfinderHUD.resume();
      if (options.onBattleEnd) {
        await options.onBattleEnd({ turnNumber: 1, isBattleOver: true, caught: true, winner: 'PLAYER', events: [] });
      }
      return;
    }

    const isLegendaryBeast =
      opponentPokemon.speciesId === 'suicune' ||
      opponentPokemon.speciesId === 'entei' ||
      opponentPokemon.speciesId === 'raikou' ||
      opponentPokemon.speciesId === '243' ||
      opponentPokemon.speciesId === '244' ||
      opponentPokemon.speciesId === '245';

    ctx.audioManager.playBattleBgm(
      isLegendaryBeast
        ? 'suicune'
        : options.isGymLeader
        ? 'gym_leader'
        : options.isTrainer
        ? 'trainer'
        : 'wild'
    );

    // Record species as SEEN in Pokédex
    ctx.seenSpecies.add(opponentPokemon.speciesId);
    if (options.doubleConfig?.enemyPartner) {
      ctx.seenSpecies.add(options.doubleConfig.enemyPartner.speciesId);
    }

    // Reset temporary trapping flag at the start of a new encounter while keeping persistent HP/Status
    if (ctx.playerParty.length === 0) return;
    opponentPokemon.isTrapped = false;

    let activePlayerPokemon =
      ctx.playerParty.find((p) => !p.isEgg && p.currentHp > 0) ||
      ctx.playerParty.find((p) => !p.isEgg) ||
      ctx.playerParty[0];
    if (activePlayerPokemon.currentHp <= 0) {
      ctx.healPlayerParty();
      activePlayerPokemon = ctx.playerParty.find((p) => !p.isEgg) || ctx.playerParty[0];
    }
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
    const caughtSpeciesIds = new Set<string>(ctx.caughtSpecies);
    for (const p of ctx.playerParty) {
      for (const id of PokemonFactory.getOwnedAndEvolvedSpeciesIds(p)) {
        caughtSpeciesIds.add(id);
      }
    }
    const boxedPokemon = ctx.boxManager ? ctx.boxManager.flatten() : (ctx.playerBox || []);
    for (const p of boxedPokemon) {
      for (const id of PokemonFactory.getOwnedAndEvolvedSpeciesIds(p)) {
        caughtSpeciesIds.add(id);
      }
    }

    await ctx.battleRenderer.startBattle(activePlayerPokemon, opponentPokemon);

    if (options.doubleConfig?.isDoubleBattle) {
      const foePartner = options.doubleConfig.enemyPartner;
      const allyPartner = options.doubleConfig.playerPartner;
      await ctx.battleHUD.showMessage(
        `🏟️ ${options.trainerName || 'Stadium Duo'} challenged you to a 2v2 Double Battle!`
      );
      await ctx.battleHUD.showMessage(
        `${options.trainerName || 'Foe'} sent out ${opponentPokemon.nickname}${
          foePartner ? ` and ${foePartner.nickname}` : ''
        }!`
      );
      if (allyPartner) {
        await ctx.battleHUD.showMessage(
          `Go! ${activePlayerPokemon.nickname} and ${allyPartner.nickname}!`
        );
      }
    } else if (options.isTrainer) {
      await ctx.battleHUD.showMessage(`${options.trainerName} would like to battle!`);
      await ctx.battleHUD.showMessage(`${options.trainerName} sent out ${opponentPokemon.nickname}!`);
    } else if (options.isRoamer) {
      await ctx.battleHUD.showMessage(`⚡ Legendary Beast ${opponentPokemon.nickname} appeared!`);
    } else {
      await ctx.battleHUD.showMessage(`Wild ${opponentPokemon.nickname} appeared!`);
    }

    const playSpikeEvents = async (isPlayer: boolean, mon: PokemonInstance, evs: BattleEvent[]) => {
      for (const ev of evs) {
        if (ev.type === 'RESIDUAL_DAMAGE') ctx.battleHUD.updateHp(isPlayer, ev.remainingHp, mon.stats.hp);
        else if (ev.type === 'MESSAGE') await ctx.battleHUD.showMessage(ev.text);
      }
    };

    const bindBattleHudForActiveFoe = () => {
      ctx.battleHUD.initBattle(
        activePlayerPokemon,
        opponentPokemon,
        {
          onMoveSelected: async (moveId: string) => {
            const result = battleSM.executeRound({ type: 'FIGHT', moveId, ppSpent: true });
            await playTurnEventsAndFinishCheck(result);
          },
          onDoubleMovesSelected: async (
            slot1MoveId: string,
            slot2MoveId?: string,
            slot1Target?: 0 | 1,
            slot2Target?: 0 | 1
          ) => {
            const result = battleSM.executeDoubleRound(
              { type: 'FIGHT', moveId: slot1MoveId, targetSlot: slot1Target ?? 0, ppSpent: true },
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
          onBagSelected: async (ballId: PokeballId) => {
            if (options.isTrainer) {
              await ctx.battleHUD.showMessage("The trainer blocked the ball! Don't be a thief!");
              ctx.battleHUD.showActionMenu();
              return;
            }

            if (ctx.inventory.balls[ballId] && ctx.inventory.balls[ballId]! > 0) {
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
              },
            });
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
            ctx.setGameState('OVERWORLD');
            ctx.audioManager.restoreOverworldBgm(0.6);
            ctx.overworldHUD.show();
            ctx.itemfinderHUD.resume();
            if (options.onBattleEnd) {
              await options.onBattleEnd(runResult);
            }
          },
          onSpeedToggle: () => {
            return ctx.cycleBattleSpeed();
          },
        },
        ctx.inventory.balls,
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

    const playTurnEventsAndFinishCheck = async (result: BattleTurnResult) => {
      let ballGraphic: any = null;
      // A Stadium partner is a copy sharing the real Pokémon's uid, so Stadium faints cost nothing
      if (!options.doubleConfig?.stadiumRules) {
        applyFaintFriendship(ctx.playerParty, result.events, opponentPokemon.level);
      }

      for (const ev of result.events) {
        if (ev.type === 'MESSAGE') {
          await ctx.battleHUD.showMessage(ev.text);
        } else if (ev.type === 'SWITCH' && battleSM.isDoubleBattle) {
          // Either slot of either side may have changed: read the leads back from the state machine
          [activePlayerPokemon, opponentPokemon] = [battleSM.playerPokemon, battleSM.enemyPokemon];
          ctx.seenSpecies.add(ev.newPokemon.speciesId);
          if (ev.newPokemon === activePlayerPokemon) await ctx.battleRenderer.animateSwitchPlayerPokemon(activePlayerPokemon);
          if (ev.newPokemon === opponentPokemon) await ctx.battleRenderer.animateSendOutNextPokemon(false, opponentPokemon);
          bindBattleHudForActiveFoe();
        } else if (ev.type === 'SWITCH') {
          const isPlayerSwitch = ctx.playerParty.includes(ev.newPokemon);
          if (isPlayerSwitch) {
            activePlayerPokemon = ev.newPokemon;
            await ctx.battleRenderer.animateSwitchPlayerPokemon(activePlayerPokemon);
            ctx.battleHUD.setActivePlayerPokemon(activePlayerPokemon);
            ctx.battleHUD.slideInHealthCard(true);
          } else {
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
            await ctx.battleRenderer.animateSendOutNextPokemon(false, opponentPokemon);
            bindBattleHudForActiveFoe();
            ctx.battleHUD.slideInHealthCard(false);
          }
        } else if (ev.type === 'THROW_BALL') {
          ballGraphic = await ctx.battleRenderer.animateThrowBall(ev.ballId);
        } else if (ev.type === 'SHAKE' && ballGraphic) {
          await ctx.battleRenderer.animateShake(ballGraphic, ev.shakes, ev.caught);
        } else if (ev.type === 'ATTACK') {
          const isAllyAttacker =
            ev.attackerId === activePlayerPokemon.uid ||
            ev.attackerId === battleSM.playerPartner?.uid;
          await ctx.battleRenderer.animateAttack(
            isAllyAttacker,
            ev.moveType,
            ev.moveCategory
          );
        } else if (ev.type === 'DAMAGE') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          await ctx.battleRenderer.animateDamage(isPlayerTarget, ev.effectiveness, ev.isCritical);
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
          await ctx.battleRenderer.animateDamage(isPlayerTarget, 1, false);
          ctx.battleHUD.updateHpByUid(ev.targetId, ev.remainingHp);
        } else if (ev.type === 'STAT_CHANGE') {
          const isPlayerTarget =
            ev.targetId === activePlayerPokemon.uid ||
            ev.targetId === battleSM.playerPartner?.uid;
          await ctx.battleRenderer.animateStatChange(isPlayerTarget, ev.stages > 0);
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
            await ctx.battleRenderer.animateFaint(ev.targetId === activePlayerPokemon.uid);
          }
        }
      }

      if (result.isBattleOver) {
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
          if (ctx.bugContestManager.state.isActive) {
            await ctx.promptBugContestSpecimenSwap(opponentPokemon);
          }
          recordSingleEncounterLegendaryResolution(true);
          if (ctx.playerParty.length < 6) {
            ctx.playerParty.push(opponentPokemon);
            ctx.saveCurrentGame();
          } else {
            const depositRes = ctx.boxManager.deposit(opponentPokemon);
            ctx.setPlayerBox?.(ctx.boxManager.flatten());
            const targetBox = ctx.boxManager.getBox(depositRes.boxIndex);
            const boxName = targetBox ? targetBox.name : `BOX ${depositRes.boxIndex + 1}`;
            BattleAudio.playOverworldSound('FANFARE');
            await ctx.battleHUD.showMessage("Bill's PC was accessed.");
            await ctx.battleHUD.showMessage(
              `${opponentPokemon.nickname || opponentPokemon.speciesId.toUpperCase()} was transferred to ${boxName}!`
            );
            if (depositRes.rolledOver) {
              await ctx.battleHUD.showMessage(
                `The previous box was full! Automatically stored in ${boxName}!`
              );
            }
            ctx.saveCurrentGame();
          }
        } else if (result.winner === 'PLAYER') {
          if (!options.isTrainer) {
            recordSingleEncounterLegendaryResolution(false);
            if (isRoamerSpecies || options.isLegendary) {
              ctx.saveCurrentGame();
            }
          }

          // Award EXP & Check Level-Up across party via Unbound-Style Exp. Share (OFF | ALL | CAPPED)
          const expGained = PokemonFactory.calculateExpGain(opponentPokemon, Boolean(options.isTrainer));
          const expShareMode: ExpShareMode = ctx.gameOptions.expShare || 'CAPPED';
          const expAwards = PokemonFactory.distributePartyExp(
            ctx.playerParty,
            activePlayerPokemon,
            expGained,
            expShareMode,
            ctx.inventory.badges.length,
            undefined, opponentPokemon.baseStats
          );

          const processLevelUpAndMoves = async (award: PartyExpAward) => {
            if (!award.leveledUp) return;
            const member = award.pokemon;
            gainLevelFriendship(member);
            BattleAudio.playBallEvent('LEVEL_UP');
            await ctx.battleHUD.showMessage(
              `🎉 ${member.nickname} grew to Lv. ${award.newLevel}!`
            );

            // As the original (engine/battle/core.asm .level_loop): the moves of every level
            // gained, in order, checking the current moves at each one.
            const learnableMoveIds: string[] = [];
            for (let level = (award.oldLevel ?? award.newLevel - 1) + 1; level <= award.newLevel; level++) {
              learnableMoveIds.push(...(await PokemonFactory.getLearnableMovesAtLevel(member.speciesId, level)));
            }

            for (const newMoveId of learnableMoveIds) {
              const alreadyKnown = member.moves.some((m) => m.moveId === newMoveId);
              if (alreadyKnown) continue;

              const newMoveData = PokemonFactory.getMoveData(newMoveId);

              if (member.moves.length < 4) {
                // Auto-learn if fewer than 4 moves
                member.moves.push({
                  moveId: newMoveData.id,
                  currentPp: newMoveData.pp,
                  maxPp: newMoveData.pp,
                });
                BattleAudio.playBallEvent('LEVEL_UP');
                await ctx.battleHUD.showMessage(
                  `✨ ${member.nickname} learned ${newMoveData.name}!`
                );
              } else {
                // Prompt to forget an existing move or decline
                const chosenIdx = await ctx.battleHUD.promptMoveForget(member, newMoveData);
                if (chosenIdx !== null && chosenIdx >= 0 && chosenIdx < 4) {
                  const forgottenMove = member.moves[chosenIdx];
                  const forgottenData = PokemonFactory.getMoveData(forgottenMove.moveId);
                  member.moves[chosenIdx] = {
                    moveId: newMoveData.id,
                    currentPp: newMoveData.pp,
                    maxPp: newMoveData.pp,
                  };
                  BattleAudio.playBallEvent('LEVEL_UP');
                  await ctx.battleHUD.showMessage(
                    `1, 2, and... Poof! ${member.nickname} forgot ${forgottenData.name} and learned ${newMoveData.name}!`
                  );
                } else {
                  await ctx.battleHUD.showMessage(
                    `${member.nickname} did not learn ${newMoveData.name}.`
                  );
                }
              }
            }
          };

          // 1. Process active battler first
          for (const award of expAwards) {
            if (!award.isActiveBattler) continue;
            const member = award.pokemon;
            if (award.isCapped) {
              await ctx.battleHUD.showMessage(
                `🧢 ${member.nickname} is at the level cap (Lv. ${award.levelCap})! Received 1 EXP.`
              );
            } else {
              await ctx.battleHUD.showMessage(`${member.nickname} gained ${award.expAwarded} EXP. Points!`);
            }
            ctx.battleHUD.updateExp(activePlayerPokemon);
            ctx.battleHUD.updateHp(true, activePlayerPokemon.currentHp, activePlayerPokemon.stats.hp);
            await processLevelUpAndMoves(award);
          }

          // 2. Process benched party members via consolidated summary (Pokémon Unbound style)
          const benchSummary = PokemonFactory.formatBenchExpShareSummary(expAwards);
          if (benchSummary) {
            await ctx.battleHUD.showMessage(benchSummary);
          }

          // 3. Process benched members' level-ups and move learns
          for (const award of expAwards) {
            if (award.isActiveBattler || !award.leveledUp) continue;
            await processLevelUpAndMoves(award);
          }

          // Multi-Pokémon Trainer Team continuation (Ticket 5.5)
          // Keep the existing BattleStateMachine so player volatiles, stat stages, screens, weather,
          // Spikes, and Fury Cutter streaks persist across the trainer's replacement (core.asm:2750-2810).
          if (options.isTrainer && remainingTrainerParty.length > 0) {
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
              if (!faintedFromSpikes) return;
            }
          }

          if (options.isTrainer) {
            const fullTrainerTeam = options.trainerTeam || [opponentPokemon];
            const basePrize = BattleStateMachine.calculateTrainerPayout(fullTrainerTeam);
            const prizeMoney = battleSM.amuletCoinActive ? basePrize * 2 : basePrize;
            ctx.inventory.money += prizeMoney;
            await ctx.battleHUD.showMessage(`You defeated ${options.trainerName}!`);
            await ctx.battleHUD.showMessage(`You got $${prizeMoney} for winning!`);
          }

          // CheckPayDay (engine/battle/core.asm:8326-8353): double with Amulet Coin, pay out on victory
          if (battleSM.payDayMoney > 0) {
            const payDayPayout = battleSM.amuletCoinActive
              ? battleSM.payDayMoney * 2
              : battleSM.payDayMoney;
            ctx.inventory.money += payDayPayout;
            await ctx.battleHUD.showMessage(`${ctx.playerName} picked up $${payDayPayout}!`);
          }
        } else if (result.winner === 'ENEMY') {
          const runBlackout = async () => {
            const fine = Math.min(ctx.inventory.money, Math.max(20, Math.floor(ctx.inventory.money * 0.1)));
            ctx.inventory.money = Math.max(0, ctx.inventory.money - fine);
            await ctx.battleHUD.showMessage(`${ctx.playerName} is out of usable POKéMON!`);
            if (fine > 0) {
              await ctx.battleHUD.showMessage(`${ctx.playerName} paid $${fine} as the prize money…`);
            }
            await ctx.battleHUD.showMessage(
              `${ctx.playerName} blacked out and rushed to the POKéMON CENTER!`
            );

            if (options.isRoamer) {
              ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
            }

            ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
            ctx.battleRenderer.endBattle();
            ctx.battleHUD.hide();
            ctx.setGameState('OVERWORLD');

            await ctx.respawnAtLastPokecenter();
            if (options.onBattleEnd) {
              await options.onBattleEnd(result);
            }
          };

          const promptPlayerReplacement = () => {
            ctx.battleHUD.showPartyMenu({
              forcedSwitch: true,
              onSelected: async (nextPokemon: PokemonInstance) => {
                activePlayerPokemon = nextPokemon;
                const spikeEvents: BattleEvent[] = [];
                const faintedFromSpikes = battleSM.replaceFaintedPlayer(nextPokemon, spikeEvents);
                await ctx.battleHUD.showMessage(`Go! ${activePlayerPokemon.nickname}!`);
                await ctx.battleRenderer.animateSendOutNextPokemon(true, activePlayerPokemon);
                bindBattleHudForActiveFoe();
                ctx.battleHUD.slideInHealthCard(true);
                await playSpikeEvents(true, activePlayerPokemon, spikeEvents);
                if (!faintedFromSpikes) return;
                const stillAlive = ctx.playerParty.filter((p) => !p.isEgg && p.currentHp > 0);
                if (stillAlive.length > 0) {
                  await ctx.battleHUD.showMessage(`${activePlayerPokemon.nickname} fainted! Choose another POKéMON to send in!`);
                  promptPlayerReplacement();
                } else {
                  await runBlackout();
                }
              },
            });
          };

          const remainingConscious = ctx.playerParty.filter((p) => !p.isEgg && p.currentHp > 0);
          if (remainingConscious.length > 0) {
            await ctx.battleHUD.showMessage(
              `${activePlayerPokemon.nickname} fainted! Choose another POKéMON to send in!`
            );
            promptPlayerReplacement();
            return;
          }

          await runBlackout();
          return;
        }

        if (options.isRoamer) {
          ctx.eventBus.emit('roamer:updated', { roamers: ctx.roamingManager.getAllRoamers() });
        }
        ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
        ctx.battleRenderer.endBattle();
        ctx.battleHUD.hide();
        ctx.setGameState('OVERWORLD');
        ctx.audioManager.restoreOverworldBgm(0.6);
        ctx.overworldHUD.show();
        ctx.itemfinderHUD.resume();

        // Check and run post-battle Level-Up Evolution sequences for any eligible party Pokémon
        if (result.winner === 'PLAYER') {
          await runPostBattleEvolutions(ctx);
          givePokerusAfterBattle(ctx.playerParty, ctx.storyFlags.has(REACHED_GOLDENROD_FLAG));
        }

        ctx.saveCurrentGame();

        if (options.onBattleEnd) {
          await options.onBattleEnd(result);
        }
        if (result.winner === 'PLAYER' && options.onVictory) {
          await options.onVictory();
        }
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
  }
}
