/**
 * @fileoverview The Lucky Number man of the Goldenrod Radio Tower (`maps/RadioTower1F.asm`).
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/gameContext';
import { findLuckyWinner, formatLuckyNumber, luckyIdOf, LUCKY_WON_FLAG, refreshLuckyNumber } from '../luckyNumber';

const PRIZES = {
  1: { id: 'master-ball', name: 'MASTER BALL', pocket: 'balls', pages: ['Wow! You have a perfect match of all five numbers!', 'We have a grand prize winner!', 'You have won a MASTER BALL!'] },
  2: { id: 'exp-share', name: 'EXP. SHARE', pocket: 'items', pages: ["Hey! You've matched the last three numbers!", "You've won second prize, an EXP. SHARE!"] },
  3: { id: 'pp-up', name: 'PP UP', pocket: 'items', pages: ["Ooh, you've matched the last two numbers.", "You've won third prize, a PP UP."] },
} as const;

const COME_AGAIN = 'Please come back next week for the next LUCKY NUMBER.';

function handleLuckyNumberMan(speaker: string | undefined, ctx: NpcInteractionContext): boolean {
  const lucky = refreshLuckyNumber(ctx.storyFlags, new Date(), ctx.gameClock?.getDayOfWeek() ?? new Date().getDay());
  ctx.saveCurrentGame();
  const pages = [
    'Hi, are you here for the LUCKY NUMBER SHOW?',
    'Want me to check the ID numbers of your POKéMON?',
    'If you get lucky, you win a prize.',
  ];
  if (ctx.storyFlags.has(LUCKY_WON_FLAG)) {
    ctx.openDialogue([...pages, COME_AGAIN], speaker);
    return true;
  }

  pages.push(`This week's ID number is ${formatLuckyNumber(lucky)}.`, "Let's see if you have a match.", '……\n……');
  const storage = ctx.boxManager?.getState();
  const winner = findLuckyWinner(
    lucky,
    ctx.playerParty,
    storage?.boxes ?? [],
    storage?.currentBoxIndex ?? 0,
    (mon) => luckyIdOf(mon, ctx.playerName, ctx.playerTrainerId ?? 0),
  );
  if (!winner) {
    ctx.openDialogue([...pages, 'Nope, none of your ID numbers match.'], speaker);
    return true;
  }

  const prize = PRIZES[winner.place];
  pages.push(
    'Congratulations!',
    'We have a match with the ID number',
    `of ${PokemonFactory.formatSpeciesName(winner.mon.speciesId).toUpperCase()} in your ${winner.inBox ? 'PC BOX' : 'party'}.`,
    ...prize.pages,
  );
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
  return true;
}

export function getLuckyNumberInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['origciv_radio_lucky_number_man'],
      handler: (npc, _map, ctx) => handleLuckyNumberMan(npc.speaker, ctx),
    },
  ];
}
