import type { Direction, PokemonInstance } from '../types/game';
import type { GridEntity } from '../world/GridPhysics';
import { PokemonFactory } from './PokemonFactory';
import { ScriptedWalk } from '../world/ScriptedWalk';
import type { StoryCutsceneContext } from '../world/StoryCutscenes';

export class BattleController {
  public static buildTrainerTeamInstances(trainer: GridEntity): PokemonInstance[] {
    const multiTeam = trainer.trainerTeam || (trainer as any).team;
    if (multiTeam && multiTeam.length > 0) {
      return multiTeam.map((spec: any) => {
        const pkmn = PokemonFactory.create(spec.speciesId, spec.level, spec.moves);
        if (spec.heldItem) pkmn.heldItem = spec.heldItem;
        return pkmn;
      });
    }
    if (trainer.trainerPokemon) {
      const pkmn = PokemonFactory.create(
        trainer.trainerPokemon.speciesId,
        trainer.trainerPokemon.level,
        trainer.trainerPokemon.moves
      );
      if (trainer.trainerPokemon.heldItem) pkmn.heldItem = trainer.trainerPokemon.heldItem;
      return [pkmn];
    }
    return [];
  }

  public static getOppositeDirection(dir: Direction): Direction {
    return ScriptedWalk.getOppositeDirection(dir);
  }

  /**
   * Executes an authentic Gen 2 Line-of-Sight Trainer Encounter:
   * 1. Locks player input & pops bouncy [!] balloon above trainer's head
   * 2. Walks trainer tile-by-tile up to 1 tile away from the player
   * 3. Turns player toward trainer, displays challenge dialogue, and starts Trainer Battle
   */
  public static async runTrainerSightSequence(
    trainer: GridEntity,
    ctx: StoryCutsceneContext
  ): Promise<void> {
    const hasRoster = Boolean(
      trainer.trainerPokemon ||
      (trainer.trainerTeam && trainer.trainerTeam.length > 0) ||
      ((trainer as any).team && (trainer as any).team.length > 0)
    );
    if (!trainer.trainerId || !hasRoster) return;
    ctx.setCutsceneLocked(true);
    ctx.defeatedTrainers.add(trainer.trainerId);
    ctx.player.isMoving = false;
    ctx.player.progress = 0;

    let dialogueOpened = false;
    try {
      await ScriptedWalk.showExclamation(trainer, ctx);

      // Walk trainer tile-by-tile up to 1 tile away from player
      const stepsToWalk = Math.max(
        0,
        Math.abs(ctx.player.x - trainer.x) + Math.abs(ctx.player.y - trainer.y) - 1
      );
      const steps: Direction[] = Array(stepsToWalk).fill(trainer.direction);

      await ScriptedWalk.walkPath(trainer, steps, {
        speed: ctx.gameClock.playerSpeed,
        isWalkable: ScriptedWalk.createWalkabilityCheck(ctx.mapManager),
        schedule: ctx.schedule,
      });

      ScriptedWalk.faceEachOther(trainer, ctx.player);
      const rawPages =
        trainer.challengePages && trainer.challengePages.length > 0
          ? trainer.challengePages
          : trainer.pages;
      const dialoguePages = rawPages && rawPages.length > 0 ? rawPages : ['Let us battle!'];

      let completedSynchronously = false;
      ctx.overworldHUD.openDialogue(dialoguePages, trainer.speaker, () => {
        completedSynchronously = true;
        ctx.setCutsceneLocked(false);
        const team = BattleController.buildTrainerTeamInstances(trainer);
        if (team.length === 0) return;
        ctx.triggerBattle(team[0], {
          isTrainer: true,
          trainerId: trainer.trainerId,
          trainerClass: trainer.trainerClass,
          trainerName: trainer.trainerName || trainer.speaker || 'Trainer',
          trainerTeam: team,
          onVictory: () => {
            ctx.handleTrainerDefeatRewards(trainer);
          },
        });
      });
      dialogueOpened =
        completedSynchronously ||
        (typeof ctx.overworldHUD.isDialogueOpen === 'function'
          ? ctx.overworldHUD.isDialogueOpen()
          : true);
    } finally {
      if (!dialogueOpened) {
        ctx.setCutsceneLocked(false);
      }
    }
  }
}
