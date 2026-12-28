/**
 * @fileoverview Buena's Password and the Blue Card prize exchange
 * (`maps/RadioTower2F.asm`, `engine/events/buena.asm`, `data/items/buena_prizes.asm`).
 * Points and the daily attempt live in story flags, so they save, load and reset with the game;
 * a save from before points existed reads as 0.
 *
 * @layer world
 * @sections L1-70: Constants, Prizes & Helpers | L71-165: Buena Handler | L166-205: Prize Receptionist | L206-225: Registration
 */

import { BattleAudio } from '../../audio/BattleAudio';
import { getBuenaPassword, heardBuenaPasswordOn } from '../radio/buenaPassword';
import { rocketsInRadioTower } from '../radio/radioStations';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/gameContext';

export const BLUE_CARD_POINT_CAP = 30;
const POINTS_FLAG = 'BLUE_CARD_POINTS:';
const PLAYED_FLAG = 'BUENA_PLAYED_ON:';

export interface BuenaPrize {
  id: string;
  label: string;
  cost: number;
  pocket: 'items' | 'balls';
}

export const BUENA_PRIZES: readonly BuenaPrize[] = [
  { id: 'ultra-ball', label: 'ULTRA BALL', cost: 2, pocket: 'balls' },
  { id: 'full-restore', label: 'FULL RESTORE', cost: 2, pocket: 'items' },
  { id: 'nugget', label: 'NUGGET', cost: 3, pocket: 'items' },
  { id: 'rare-candy', label: 'RARE CANDY', cost: 3, pocket: 'items' },
  { id: 'protein', label: 'PROTEIN', cost: 5, pocket: 'items' },
  { id: 'iron', label: 'IRON', cost: 5, pocket: 'items' },
  { id: 'carbos', label: 'CARBOS', cost: 5, pocket: 'items' },
  { id: 'calcium', label: 'CALCIUM', cost: 5, pocket: 'items' },
  { id: 'hp-up', label: 'HP UP', cost: 5, pocket: 'items' },
];

type Ctx = Pick<
  NpcInteractionContext,
  | 'inventory'
  | 'storyFlags'
  | 'gameClock'
  | 'playerName'
  | 'openDialogue'
  | 'openChoiceDialogue'
  | 'openMenuDialogue'
  | 'showToast'
  | 'saveCurrentGame'
>;

function replaceFlag(flags: Set<string>, prefix: string, value: string | number): void {
  for (const flag of flags) if (flag.startsWith(prefix)) flags.delete(flag);
  flags.add(prefix + value);
}

export function getBlueCardPoints(flags: Set<string>): number {
  for (const flag of flags) {
    if (flag.startsWith(POINTS_FLAG)) return Number(flag.slice(POINTS_FLAG.length)) || 0;
  }
  return 0;
}

/** NITE_HOUR of the original: her show airs from 18:00 to midnight. */
const NITE_HOUR = 18;
const MET_FLAG = 'EVENT_MET_BUENA';

/** VAR_HOUR is the game clock (a simulated hour wins), as the radio reads it. */
const hourNow = (ctx: Ctx): number => ctx.gameClock?.getSimulatedHour?.() ?? new Date().getHours();

const hasBlueCard =(ctx: Ctx): boolean =>
  Boolean(ctx.inventory.keyItems?.includes('BLUE_CARD') || ctx.inventory.keyItems?.includes('blue_card')) ||
  ctx.storyFlags.has('HAS_BLUE_CARD');

function handleBuena(speaker: string | undefined, ctx: Ctx): boolean {
  const say = (pages: string[], then?: () => void): void => ctx.openDialogue(pages, speaker, then);

  if (rocketsInRadioTower(ctx.storyFlags)) {
    say(["BUENA: Huh? Today's password?", 'HELP, of course!']);
    return true;
  }

  if (!ctx.storyFlags.has(MET_FLAG) && !hasBlueCard(ctx)) {
    say(
      [
        "BUENA: Hi! I'm BUENA!",
        'Do you know about a radio program called PASSWORD?',
        'If you can tell me the password from the program, you will earn points.',
        'Save up those points and trade them to that sweet young lady over there for some choice prizes!',
        `${ctx.playerName} received the BLUE CARD!`,
        'BUENA: Tune in to my PASSWORD SHOW!',
      ],
      () => {
        if (!ctx.inventory.keyItems) ctx.inventory.keyItems = [];
        if (!ctx.inventory.keyItems.includes('BLUE_CARD')) ctx.inventory.keyItems.push('BLUE_CARD');
        ctx.storyFlags.add(MET_FLAG);
        ctx.storyFlags.add('HAS_BLUE_CARD');
        BattleAudio.playOverworldSound('KEY_ITEM');
        ctx.saveCurrentGame();
        ctx.showToast('📻 Received BLUE CARD from Buena!');
      }
    );
    return true;
  }

  const today = new Date().toDateString();
  if (ctx.storyFlags.has(PLAYED_FLAG + today)) {
    say(['BUENA: Sorry… You get just one chance each day.', 'Come back tomorrow for another try!']);
    return true;
  }
  if (hourNow(ctx) < NITE_HOUR) {
    say(['BUENA: Tune in to PASSWORD every night from six to midnight!', 'Tune in, then drop in for a visit!']);
    return true;
  }
  if (!heardBuenaPasswordOn(ctx.storyFlags, today)) {
    say(['BUENA: Tune in to my PASSWORD SHOW!']);
    return true;
  }
  if (!hasBlueCard(ctx)) {
    say(['BUENA: Oh? You forgot to bring your BLUE CARD?', "I can't give you points if you don't have it."]);
    return true;
  }
  if (getBlueCardPoints(ctx.storyFlags) >= BLUE_CARD_POINT_CAP) {
    say(["BUENA: Your BLUE CARD's full.", 'Trade it in for a fabulous prize!']);
    return true;
  }

  const password = getBuenaPassword(ctx.storyFlags);
  const answer = (choice: string | null): void => {
    // The original disables B on the password list
    if (choice === null) return askPassword();
    replaceFlag(ctx.storyFlags, PLAYED_FLAG, today);
    const thanks = `BUENA: Yup! Our contestant was ${ctx.playerName}. Thanks for coming!`;
    if (choice !== password.answer) {
      ctx.saveCurrentGame();
      say(["BUENA: Aww… That's not it… Did you forget the password?", thanks]);
      return;
    }
    const points = getBlueCardPoints(ctx.storyFlags) + 1;
    replaceFlag(ctx.storyFlags, POINTS_FLAG, points);
    ctx.saveCurrentGame();
    BattleAudio.playOverworldSound('KEY_ITEM');
    say(
      ["BUENA: YIPPEE! That's right!", "You did tune in! I'm so happy!", 'You earned one point! Congrats!', thanks],
      () => ctx.showToast(`📻 BLUE CARD points: ${points}`)
    );
  };
  const askPassword = (): void =>
    ctx.openMenuDialogue?.(
      [`BUENA: ${ctx.playerName}, OK! Everyone, say the password!`],
      speaker,
      password.options.map((name) => ({ label: name, value: name })),
      answer
    );

  ctx.openChoiceDialogue?.(
    ['BUENA: Hi! Did you tune in to my radio show?', "Do you remember today's password?"],
    speaker,
    (choice) => {
      if (choice !== 'YES') {
        say(['BUENA: Come back after listening to my show, OK?']);
        return;
      }
      say(['BUENA: Oh, wow! Thank you!'], askPassword);
    }
  );
  return true;
}

function handlePrizeReceptionist(speaker: string | undefined, ctx: Ctx): boolean {
  const say = (pages: string[], then?: () => void): void => ctx.openDialogue(pages, speaker, then);

  if (!hasBlueCard(ctx)) {
    say(["You can't trade in points without your BLUE CARD.", "Don't forget your BLUE CARD!"]);
    return true;
  }

  const buy = (prize: BuenaPrize): void => {
    const points = getBlueCardPoints(ctx.storyFlags);
    if (points < prize.cost) return say(["You don't have enough points."], openPrizes);
    const pocket: Partial<Record<string, number>> =
      prize.pocket === 'balls' ? ctx.inventory.balls : (ctx.inventory.items ??= {});
    if ((pocket[prize.id] ?? 0) >= 99) return say(['You have no room for it.'], openPrizes);
    pocket[prize.id] = (pocket[prize.id] ?? 0) + 1;
    replaceFlag(ctx.storyFlags, POINTS_FLAG, points - prize.cost);
    ctx.saveCurrentGame();
    BattleAudio.playOverworldSound('KEY_ITEM');
    say(['Here you go!'], openPrizes);
  };

  const openPrizes = (): void =>
    ctx.openMenuDialogue?.(
      [`Which prize would you like?\nPoints: ${getBlueCardPoints(ctx.storyFlags)}`],
      speaker,
      [
        ...BUENA_PRIZES.map((p) => ({ label: `${p.label.padEnd(13)}${p.cost}`, value: p.id })),
        { label: 'CANCEL', value: 'CANCEL' },
      ],
      (selected) => {
        const prize = BUENA_PRIZES.find((p) => p.id === selected);
        if (!prize) return say(['Oh. Please come back again!']);
        ctx.openChoiceDialogue?.([`${prize.label}?\nIs that right?`], speaker, (choice) =>
          choice === 'YES' ? buy(prize) : openPrizes()
        );
      }
    );

  say(['You can cash in your saved points for a lovely prize of your choice!'], openPrizes);
  return true;
}

export function getBuenaInteractions(): NpcInteractionRegistration[] {
  return [
    {
      actions: ['BUENA_PASSWORD_EVENT'],
      npcIds: ['buena'],
      handler: (npc, _map, ctx) => handleBuena(npc.speaker, ctx),
    },
    {
      actions: ['BUENA_PRIZE_EVENT'],
      npcIds: ['buena_prize_receptionist'],
      handler: (npc, _map, ctx) => handlePrizeReceptionist(npc.speaker, ctx),
    },
  ];
}
