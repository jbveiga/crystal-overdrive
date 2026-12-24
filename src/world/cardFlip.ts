/**
 * @fileoverview Game Corner card flip rules.
 * @module world/cardFlip
 * @role Deck, betting board, cursor movement and payouts, ported from engine/games/card_flip.asm
 * @exports CardFlipSession, shuffleDeck, betPayout, moveBetCursor, cardMon, cardLevel, scriptedCardFlipTable, constants
 * @layer world
 * @sections Cards and shuffle | Betting board | Cursor | CardFlipSession | Table tiles
 */

import type { RandomByte } from './slotMachine';

export const CARD_FLIP_COST = 3;
export const DECK_SIZE = 24;
/** A deck gives two cards a round. */
export const ROUNDS_PER_DECK = 12;
/** In the order of the low two bits of a card. */
export const CARD_MONS = ['PIKACHU', 'JIGGLYPUFF', 'POLIWAG', 'ODDISH'] as const;

export const cardMon = (card: number): number => card & 3;
/** 1 to 6. */
export const cardLevel = (card: number): number => (card >> 2) + 1;

const defaultRandomByte: RandomByte = () => Math.floor(Math.random() * 256);

/** CardFlip_ShuffleDeck: cards 23 down to 1 take random empty places; card 0 keeps the last one. */
export function shuffleDeck(random: RandomByte = defaultRandomByte): number[] {
  const deck = new Array<number>(DECK_SIZE).fill(0);
  for (let card = DECK_SIZE - 1; card > 0; ) {
    const place = random() & 0x1f;
    if (place >= DECK_SIZE || deck[place] !== 0) continue;
    deck[place] = card--;
  }
  return deck;
}

/** The betting board, as the cursor sees it. */
export const BOARD_COLUMNS = 6;
export const BOARD_ROWS = 8;
export interface BetCursor {
  x: number;
  y: number;
}
export const START_CURSOR: Readonly<BetCursor> = { x: 2, y: 2 };

/** Coins paid for a bet on the board cell when `card` is turned up; 0 is a loss. */
export function betPayout({ x, y }: BetCursor, card: number): number {
  const mon = cardMon(card);
  const level = cardLevel(card);
  // Two left columns bet on numbers, two top rows on POKéMON; the corner holds no bet.
  if (y < 2) {
    if (x < 2) return 0;
    if (y === 0) return mon >> 1 === (x >> 1) - 1 ? 6 : 0;
    return mon === x - 2 ? 12 : 0;
  }
  if (x === 0) return Math.ceil(level / 2) === y >> 1 ? 9 : 0;
  if (x === 1) return level === y - 1 ? 18 : 0;
  return card === (y - 2) * 4 + (x - 2) ? 72 : 0;
}

export type BetDirection = 'LEFT' | 'RIGHT' | 'UP' | 'DOWN';

/** ChooseCard_HandleJoypad: the pair bets are two cells wide (or tall) and count as one. */
export function moveBetCursor({ x, y }: BetCursor, direction: BetDirection): BetCursor {
  switch (direction) {
    case 'LEFT':
      if (y === 0) {
        const pair = x & ~1;
        return pair < 3 ? { x: 1, y: 2 } : { x: pair - 2, y };
      }
      if (y === 1) return x < 3 ? { x: 1, y: 2 } : { x: x - 1, y };
      return { x: Math.max(0, x - 1), y };
    case 'RIGHT':
      if (y === 0) {
        const pair = x & ~1;
        return { x: pair >= 4 ? pair : pair + 2, y };
      }
      return { x: Math.min(BOARD_COLUMNS - 1, x + 1), y };
    case 'UP':
      if (x === 0) {
        const pair = y & ~1;
        return pair < 3 ? { x: 2, y: 1 } : { x, y: pair - 2 };
      }
      if (x === 1) return y < 3 ? { x: 2, y: 1 } : { x, y: y - 1 };
      return { x, y: Math.max(0, y - 1) };
    case 'DOWN':
      if (x === 0) {
        const pair = y & ~1;
        return { x, y: pair >= 6 ? pair : pair + 2 };
      }
      return { x, y: Math.min(BOARD_ROWS - 1, y + 1) };
  }
}

/** One sitting at a table: a shuffled deck played two cards a round. */
export class CardFlipSession {
  public deck: number[];
  /** Rounds finished with this deck. */
  public played = 0;
  /** Cards that have been turned up. The other card of each round is never shown or marked. */
  public readonly discarded = new Set<number>();
  public cursor: BetCursor = { ...START_CURSOR };

  constructor(private readonly random: RandomByte = defaultRandomByte) {
    this.deck = shuffleDeck(random);
  }

  /** Turns up the chosen card (0 top, 1 bottom) of this round's pair. */
  public reveal(which: 0 | 1): number {
    const card = this.deck[this.played * 2 + which];
    this.discarded.add(card);
    return card;
  }

  /** Moves to the next round; true when the deck ran out and was shuffled again. */
  public nextRound(): boolean {
    if (++this.played < ROUNDS_PER_DECK) return false;
    this.deck = shuffleDeck(this.random);
    this.discarded.clear();
    this.played = 0;
    return true;
  }
}

/**
 * Goldenrod's card tables (its script's bg_events in columns 13 and 18). Served from code
 * like its slot machines, because the map file does not list them.
 */
export function scriptedCardFlipTable(mapId: string, x: number, y: number) {
  if (mapId !== 'goldenrod_game_corner' || (x !== 13 && x !== 18) || y < 6 || y > 11) return undefined;
  return { x, y, speaker: '🃏 CARD FLIP', action: 'GAME_CORNER_MACHINE', pages: ['A card flip table!'] };
}
