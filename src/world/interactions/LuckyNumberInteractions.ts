/**
 * @fileoverview The Lucky Number man of the Goldenrod Radio Tower (`maps/RadioTower1F.asm`).
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';
import type { Direction } from '../../types/game';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { findLuckyWinner, formatLuckyNumber, luckyIdOf, LUCKY_WON_FLAG, refreshLuckyNumber } from '../luckyNumber';
import { ScriptedWalk } from '../ScriptedWalk';

/** RadioTower1FLuckyNumberManGoToPCMovement: step RIGHT, turn_head UP. */
export const LUCKY_NUMBER_GO_TO_PC: Direction[] = ['RIGHT'];
/** RadioTower1FLuckyNumberManReturnToPlayerMovement: step LEFT, turn_head UP. */
export const LUCKY_NUMBER_RETURN_FROM_PC: Direction[] = ['LEFT'];

const PRIZES = {
  1: { id: 'master-ball', name: 'MASTER BALL', pocket: 'balls', pages: ['Wow! You have a perfect match of all five numbers!', 'We have a grand prize winner!', 'You have won a MASTER BALL!'] },
  2: { id: 'exp-share', name: 'EXP. SHARE', pocket: 'items', pages: ["Hey! You've matched the last three numbers!", "You've won second prize, an EXP. SHARE!"] },
  3: { id: 'pp-up', name: 'PP UP', pocket: 'items', pages: ["Ooh, you've matched the last two numbers.", "You've won third prize, a PP UP."] },
} as const;

const COME_AGAIN = 'Please come back next week for the next LUCKY NUMBER.';

function walkMan(npc: GridEntity, steps: readonly Direction[], ctx: NpcInteractionContext): Promise<boolean> {
  return ScriptedWalk.withCutsceneLock(ctx.setCutsceneLocked, ctx.player, () =>
    ScriptedWalk.walkPath(npc, steps, {
      speed: ctx.gameClock?.playerSpeed ?? 1,
      endDirection: 'UP',
    }),
  );
}

function presentLuckyResult(
  lucky: number,
  speaker: string | undefined,
  ctx: NpcInteractionContext,
  leadingPages: string[],
): void {
  const storage = ctx.boxManager?.getState();
  const winner = findLuckyWinner(
    lucky,
    ctx.playerParty,
    storage?.boxes ?? [],
    storage?.currentBoxIndex ?? 0,
    (mon) => luckyIdOf(mon, ctx.playerName, ctx.playerTrainerId ?? 0),
  );
  if (!winner) {
    ctx.openDialogue([...leadingPages, 'Nope, none of your ID numbers match.'], speaker);
    return;
  }

  const prize = PRIZES[winner.place];
  const pages = [
    ...leadingPages,
    'Congratulations!',
    'We have a match with the ID number',
    `of ${PokemonFactory.formatSpeciesName(winner.mon.speciesId).toUpperCase()} in your ${winner.inBox ? 'PC BOX' : 'party'}.`,
    ...prize.pages,
  ];
  ctx.openDialogue(pages, speaker, () => {
    const pocket: Partial<Record<string, number>> | undefined = ctx.inventory[prize.pocket];
    if ((pocket?.[prize.id] ?? 0) >= 99) {
      ctx.openDialogue(["You've got no room for your prize.", 'Make room and come back right away.'], speaker);
      return;
    }
    ctx.addOverworldItemToInventory(prize.id);
    ctx.storyFlags.add(LUCKY_WON_FLAG);
    BattleAudio.playOverworldSound('KEY_ITEM');
    ctx.saveCurrentGame();
    ctx.openDialogue([`${ctx.playerName} received ${prize.name}!`, COME_AGAIN], speaker);
  });
}

function handleLuckyNumberMan(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  const speaker = npc.speaker;
  const lucky = refreshLuckyNumber(ctx.storyFlags, new Date(), ctx.gameClock?.getDayOfWeek() ?? new Date().getDay());
  ctx.saveCurrentGame();
  const introPages = [
    'Hi, are you here for the LUCKY NUMBER SHOW?',
    'Want me to check the ID numbers of your POKéMON?',
    'If you get lucky, you win a prize.',
  ];
  if (ctx.storyFlags.has(LUCKY_WON_FLAG)) {
    ctx.openDialogue([...introPages, COME_AGAIN], speaker);
    return true;
  }

  const idPage = `This week's ID number is ${formatLuckyNumber(lucky)}.`;
  const checkPages = ["Let's see if you have a match.", '……\n……'];

  // In the real game `ctx.setCutsceneLocked` is always provided; older synchronous test mocks omit it.
  if (typeof ctx.setCutsceneLocked !== 'function') {
    presentLuckyResult(lucky, speaker, ctx, [...introPages, idPage, ...checkPages]);
    return true;
  }

  ctx.openDialogue([...introPages, idPage], speaker, () => {
    void (async () => {
      await walkMan(npc, LUCKY_NUMBER_GO_TO_PC, ctx);
      ctx.openDialogue(checkPages, speaker, () => {
        void (async () => {
          await walkMan(npc, LUCKY_NUMBER_RETURN_FROM_PC, ctx);
          presentLuckyResult(lucky, speaker, ctx, []);
        })();
      });
    })();
  });
  return true;
}

export function getLuckyNumberInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['origciv_radio_lucky_number_man'],
      handler: (npc, _map, ctx) => handleLuckyNumberMan(npc, ctx),
    },
  ];
}
