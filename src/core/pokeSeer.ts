/**
 * @fileoverview PokeSeer: pure caught-data reading and advice logic.
 * Canonical source:
 * - scripts/pokecrystal_raw/engine__events__poke_seer.asm
 * - scripts/pokecrystal_raw/data__text__common_3.asm
 * @module core/pokeSeer
 * @layer core
 */

import type { PokemonInstance } from '../types/pokemon';

export type SeerActionKind = 'met' | 'traded' | 'cant_tell' | 'level_only' | 'egg';

export const SEER_TEXTS = {
  intro: ['I see all. I know all…', 'Certainly, I know of your POKéMON!'],
  cancel: ["Fufufu! I saw that you'd do nothing!"],
  egg: ['Hey!', "That's an EGG!", "You can't say that you've met it yet…"],
  cantTell: ["Whaaaat? I can't tell a thing!", 'How could I not know of this?'],
  nameLocation: (nickname: string, location: string) =>
    `Hm… I see you met ${nickname} here: ${location}!`,
  timeLevel: (timeOfDay: string, level: string) =>
    `The time was ${timeOfDay}! Its level was ${level}! Am I good or what?`,
  trade: (nickname: string, ot: string, location: string) =>
    `Hm… ${nickname} came from ${ot} in a trade? ${location} was where ${ot} met ${nickname}!`,
  noLocation: (level: string) =>
    `What!? Incredible! I don't understand how, but it is incredible! You are special. I can't tell where you met it, but it was at level ${level}. Am I good or what?`,
  advice: {
    moreCare: 'Incidentally… It would be wise to raise your POKéMON with a little more care.',
    moreConfident: (nickname: string) =>
      `Incidentally… It seems to have grown a little. ${nickname} seems to be becoming more confident.`,
    muchStrength: (nickname: string) =>
      `Incidentally… ${nickname} has grown. It's gained much strength.`,
    mighty: (nickname: string) =>
      `Incidentally… It certainly has grown mighty! This ${nickname} must have come through numerous POKéMON battles. It looks brimming with confidence.`,
    impressed: (nickname: string) =>
      `Incidentally… I'm impressed by your dedication. It's been a long time since I've seen a POKéMON as mighty as this ${nickname}. I'm sure that seeing ${nickname} in battle would excite anyone.`,
  },
} as const;

export function formatSeerLocation(rawLocation?: string): string {
  if (!rawLocation) return 'Unknown';
  return rawLocation
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Matches SeerAdviceTexts table in engine__events__poke_seer.asm:343-349:
 * - diff <= 9:  SeerMoreCareText
 * - diff <= 29: SeerMoreConfidentText
 * - diff <= 59: SeerMuchStrengthText
 * - diff <= 89: SeerMightyText
 * - diff <= 100: SeerImpressedText
 * - else:       SeerMoreCareText
 */
export function getSeerAdviceText(nickname: string, currentLevel: number, caughtLevel: number): string {
  const diff = (currentLevel - caughtLevel) & 0xff;
  if (diff <= 9) return SEER_TEXTS.advice.moreCare;
  if (diff <= 29) return SEER_TEXTS.advice.moreConfident(nickname);
  if (diff <= 59) return SEER_TEXTS.advice.muchStrength(nickname);
  if (diff <= 89) return SEER_TEXTS.advice.mighty(nickname);
  if (diff <= 100) return SEER_TEXTS.advice.impressed(nickname);
  return SEER_TEXTS.advice.moreCare;
}

export interface SeerEvaluation {
  action: SeerActionKind;
  pages: string[];
}

export function evaluatePokeSeer(
  mon: PokemonInstance,
  playerName: string,
  playerTrainerId?: number
): SeerEvaluation {
  if (mon.isEgg) {
    return { action: 'egg', pages: [...SEER_TEXTS.egg] };
  }

  const nickname = (mon.nickname || mon.speciesId).toUpperCase();
  const hasAnyData = Boolean(mon.caughtLocation || mon.caughtLevel || mon.caughtTime);
  if (!hasAnyData) {
    return { action: 'cant_tell', pages: [...SEER_TEXTS.cantTell] };
  }

  if (mon.caughtLocation === 'gift') {
    return { action: 'cant_tell', pages: [...SEER_TEXTS.cantTell] };
  }

  const levelStr = mon.caughtLevel && mon.caughtLevel > 0 ? String(mon.caughtLevel) : '???';
  const caughtLevelNum = mon.caughtLevel && mon.caughtLevel > 0 ? mon.caughtLevel : mon.level;
  const advice = getSeerAdviceText(nickname, mon.level, caughtLevelNum);

  if (mon.caughtLocation === 'event') {
    return {
      action: 'level_only',
      pages: [SEER_TEXTS.noLocation(levelStr), advice],
    };
  }

  const locationStr = formatSeerLocation(mon.caughtLocation);
  const timeStr = mon.caughtTime || 'Unknown';

  const otIdMismatch =
    mon.otId !== undefined &&
    playerTrainerId !== undefined &&
    String(mon.otId) !== String(playerTrainerId);
  const otNameMismatch =
    Boolean(mon.originalTrainer) && mon.originalTrainer !== playerName;
  const isTraded = otIdMismatch || otNameMismatch;

  if (isTraded) {
    const ot = mon.originalTrainer || 'Unknown';
    return {
      action: 'traded',
      pages: [
        SEER_TEXTS.trade(nickname, ot, locationStr),
        SEER_TEXTS.timeLevel(timeStr, levelStr),
        advice,
      ],
    };
  }

  return {
    action: 'met',
    pages: [
      SEER_TEXTS.nameLocation(nickname, locationStr),
      SEER_TEXTS.timeLevel(timeStr, levelStr),
      advice,
    ],
  };
}
