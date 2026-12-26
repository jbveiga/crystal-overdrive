/**
 * @fileoverview The Viridian Trainer House daily battle (`maps/TrainerHouseB1F.asm`): a step on the
 * tile below the receptionist starts it. The `TrainerHouse` special only picks CAL2 after a Mystery
 * Gift, which this game does not have, so the opponent is always CAL3.
 * @layer world
 */

import { PokemonFactory } from '../../battle/PokemonFactory';
import { trainerClassIvs } from '../../core/fixedDvs';
import { recalculateMonStats } from '../../core/stats';
import type { Direction, MapData } from '../../types/game';
import type { OverworldTickerContext } from '../../types/worldContext';
import { ScriptedWalk } from '../ScriptedWalk';

/** ENGINE_FOUGHT_IN_TRAINER_HALL_TODAY, stored with the date it was set on. */
const FOUGHT_FLAG = 'TRAINER_HOUSE_FOUGHT_ON:';
const SPEAKER = '💁 RECEPTIONIST';
const CAL = '🧢 CAL';
/** CAL (3) in `data/trainers/parties.asm`. */
const CAL_TEAM = ['meganium', 'typhlosion', 'feraligatr'] as const;
const CAL_LEVEL = 50;

const run = (dir: Direction, steps: number): Direction[] => new Array<Direction>(steps).fill(dir);
export const ENTER: Direction[] = [...run('LEFT', 3), ...run('DOWN', 8), 'LEFT'];
export const EXIT: Direction[] = [...run('UP', 3), 'RIGHT', ...run('UP', 5), ...run('RIGHT', 4)];

function walk(ctx: OverworldTickerContext, steps: Direction[], endDirection?: Direction): Promise<boolean> {
  return ScriptedWalk.withCutsceneLock((v) => ctx.setCutsceneLocked?.(v), ctx.player, () =>
    ScriptedWalk.walkPath(ctx.player, steps, { speed: ctx.gameClock.playerSpeed, endDirection }),
  );
}

export function handleTrainerHouseStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: OverworldTickerContext,
): boolean {
  if (currentMap?.id !== 'trainer_house_b1f' || coord.x !== 7 || coord.y !== 3) return false;
  // The walk out crosses this tile.
  if (ctx.isCutsceneLocked()) return false;

  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'UP';
  const say = (pages: string[], speaker: string, then?: () => void): void => ctx.overworldHUD.openDialogue(pages, speaker, then);
  const turnBack = (): void => void walk(ctx, ['RIGHT'], 'LEFT');

  const today = new Date().toDateString();
  if (ctx.storyFlags.has(FOUGHT_FLAG + today)) {
    say(["I'm sorry. This would be your second time today.", "You're permitted to enter just once a day."], SPEAKER, turnBack);
    return true;
  }

  const fight = async (): Promise<void> => {
    await walk(ctx, ENTER, 'RIGHT');
    say(['I traveled out here just so I could battle you.'], CAL, () => {
      const calIvs = trainerClassIvs('CAL');
      const team = CAL_TEAM.map((id) => {
        const mon = PokemonFactory.create(id, CAL_LEVEL);
        if (calIvs) {
          mon.ivs = { ...calIvs };
          mon.stats = recalculateMonStats(mon);
          mon.currentHp = mon.stats.hp;
        }
        return mon;
      });
      void ctx.triggerBattle?.(team[0], {
        isTrainer: true,
        trainerName: 'CAL',
        trainerClass: 'CAL',
        trainerTeam: team,
        onVictory: () => say(['I lost…\nDarn…'], CAL, () => void walk(ctx, EXIT).then(() => ctx.saveCurrentGame())),
      });
    });
  };

  say(
    ['Hi. Welcome to our TRAINING HALL.', 'You may battle a trainer once per day.', 'CAL is your opponent today.'],
    SPEAKER,
    () =>
      ctx.overworldHUD.openChoiceDialogue(['Would you like to battle?'], SPEAKER, (choice) => {
        if (choice !== 'YES') {
          say(['Sorry. Only those trainers who will be battling are allowed to go in.'], SPEAKER, turnBack);
          return;
        }
        for (const flag of ctx.storyFlags) if (flag.startsWith(FOUGHT_FLAG)) ctx.storyFlags.delete(flag);
        ctx.storyFlags.add(FOUGHT_FLAG + today);
        void ctx.saveCurrentGame();
        say(['Please go right through.', 'You may begin right away.'], SPEAKER, () => void fight());
      }),
  );
  return true;
}
