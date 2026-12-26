/**
 * @fileoverview Tutorial battle runner and error-recovery helpers extracted from BattleSessionController.
 * @module battle/state/BattleSessionLifecycle
 * @layer battle
 */

import type { PokemonInstance } from '../../types/game';
import type { BattleSessionContext, TriggerBattleOptions } from '../../types/gameContext';
import { BattleAudio } from '../../audio/BattleAudio';
import { MapManager } from '../../world/MapManager';
import { resolveLocationId } from '../../world/townMapData';
import { PokemonFactory } from '../PokemonFactory';
import { BattleSessionDebug } from './BattleSessionDebug';

/** Plays the non-interactive catching tutorial and returns cleanly to the overworld. */
export async function runTutorialBattle(
  ctx: BattleSessionContext,
  opponentPokemon: PokemonInstance,
  options: TriggerBattleOptions
): Promise<void> {
  ctx.audioManager.playBattleBgm('wild');
  ctx.battleRenderer.setSpeedMultiplier(ctx.gameClock.battleSpeed);
  ctx.battleHUD.updateSpeedDisplay(ctx.gameClock.battleSpeed);
  const demoPlayerPokemon = PokemonFactory.create('rattata', 5);
  await BattleSessionDebug.awaitStep('tutorial.startBattle', ctx.battleRenderer.startBattle(demoPlayerPokemon, opponentPokemon));
  await BattleSessionDebug.awaitStep('tutorial.showMessage(appear)', ctx.battleHUD.showMessage(`Wild ${opponentPokemon.nickname} appeared!`));
  await BattleSessionDebug.awaitStep('tutorial.showMessage(throw)', ctx.battleHUD.showMessage('DUDE threw a POKé BALL!'));
  const ballGraphic = await BattleSessionDebug.awaitStep('tutorial.animateThrowBall', ctx.battleRenderer.animateThrowBall('poke-ball'));
  if (ballGraphic) await BattleSessionDebug.awaitStep('tutorial.animateShake', ctx.battleRenderer.animateShake(ballGraphic, 3, true));
  await BattleSessionDebug.awaitStep('tutorial.showMessage(caught)', ctx.battleHUD.showMessage(`Gotcha! ${opponentPokemon.nickname} was caught!`));
  ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT);
  ctx.battleRenderer.endBattle();
  ctx.battleHUD.hide();
  ctx.setGameState('OVERWORLD');
  BattleSessionDebug.end();
  ctx.audioManager.restoreOverworldBgm(0.6);
  ctx.overworldHUD.show();
  ctx.itemfinderHUD.resume();
  if (options.onBattleEnd) {
    await options.onBattleEnd({ turnNumber: 1, isBattleOver: true, caught: true, winner: 'PLAYER', events: [] });
  }
}

/**
 * Safety net teardown: restores backups, hides battle UI, and returns to OVERWORLD so an
 * unexpected exception never leaves the player stranded in BATTLE on a blank screen.
 */
export async function forceReturnBattleToOverworld(
  ctx: BattleSessionContext,
  restoreAllBackups: () => void,
  options: TriggerBattleOptions,
  error: unknown
): Promise<void> {
  console.error('Battle session failed; returning to the overworld', error);
  BattleSessionDebug.error(error);
  const attempt = (fn: () => void) => { try { fn(); } catch (e) { console.error(e); } };
  attempt(restoreAllBackups);
  attempt(() => ctx.battleRenderer.endBattle());
  attempt(() => ctx.battleHUD.hide());
  ctx.setGameState('OVERWORLD');
  BattleSessionDebug.end();
  attempt(() => ctx.audioManager.restoreOverworldBgm(0.6));
  attempt(() => ctx.overworldHUD.show());
  attempt(() => ctx.itemfinderHUD.resume());
  attempt(() => ctx.mapManager.activateEncounterGracePeriod(MapManager.GRACE_STEPS_DEFAULT));
  if (options.onBattleEnd) {
    try {
      await options.onBattleEnd({ turnNumber: 0, isBattleOver: true, winner: 'NONE', events: [] });
    } catch (e) { console.error(e); }
  }
}

/** Wraps HUD callback functions so synchronous throws and rejected promises route to `onError`. */
export function guardBattleCallbacks<T extends object>(
  callbacks: T,
  onError: (error: unknown) => Promise<void>
): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(callbacks)) {
    out[key] = typeof value !== 'function' ? value : (...args: unknown[]) => {
      try {
        const r = value(...args);
        return r instanceof Promise ? r.catch((e: unknown) => onError(e)) : r;
      } catch (e) {
        return onError(e);
      }
    };
  }
  return out as T;
}

/** Picks the BGM track for a battle encounter. */
export function resolveBattleBgmTrack(
  opponentPokemon: PokemonInstance,
  options: TriggerBattleOptions
): 'suicune' | 'gym_leader' | 'trainer' | 'wild' {
  const id = opponentPokemon.speciesId;
  const isLegendaryBeast =
    id === 'suicune' || id === 'entei' || id === 'raikou' ||
    id === '243' || id === '244' || id === '245';
  if (isLegendaryBeast) return 'suicune';
  if (options.isGymLeader) return 'gym_leader';
  if (options.isTrainer) return 'trainer';
  return 'wild';
}

/** Collects every species ID registered as caught (including party and boxed Pokémon). */
export function collectCaughtSpeciesIds(ctx: BattleSessionContext): Set<string> {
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
  return caughtSpeciesIds;
}

/** Stamps caught metadata (landmark, level, time of day) on a newly caught Pokémon. */
export function stampCaughtMetadata(ctx: BattleSessionContext, mon: PokemonInstance): void {
  const caughtLoc = resolveLocationId(ctx.mapManager.getCurrentMap?.()?.id);
  if (caughtLoc) mon.caughtLocation = caughtLoc;
  mon.caughtLevel = mon.level;
  const tod = ctx.gameClock.getTimeOfDay?.();
  if (tod === 'MORNING') mon.caughtTime = 'Morning';
  else if (tod === 'NIGHT') mon.caughtTime = 'Night';
  else if (tod === 'DAY') mon.caughtTime = 'Day';
}

/** Adds a caught Pokémon to the player's party, or transfers it to Bill's PC if the party is full. */
export async function storeCaughtPokemon(ctx: BattleSessionContext, mon: PokemonInstance): Promise<void> {
  if (ctx.playerParty.length < 6) {
    ctx.playerParty.push(mon);
    ctx.saveCurrentGame();
    return;
  }
  const depositRes = ctx.boxManager.deposit(mon);
  ctx.setPlayerBox?.(ctx.boxManager.flatten());
  const targetBox = ctx.boxManager.getBox(depositRes.boxIndex);
  const boxName = targetBox ? targetBox.name : `BOX ${depositRes.boxIndex + 1}`;
  BattleAudio.playOverworldSound('FANFARE');
  await ctx.battleHUD.showMessage("Bill's PC was accessed.");
  await ctx.battleHUD.showMessage(`${mon.nickname || mon.speciesId.toUpperCase()} was transferred to ${boxName}!`);
  if (depositRes.rolledOver) {
    await ctx.battleHUD.showMessage(`The previous box was full! Automatically stored in ${boxName}!`);
  }
  ctx.saveCurrentGame();
}
