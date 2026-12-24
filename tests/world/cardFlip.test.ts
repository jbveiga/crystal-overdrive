import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  BOARD_COLUMNS, BOARD_ROWS, CARD_FLIP_COST, CARD_MONS, CardFlipSession, DECK_SIZE, START_CURSOR,
  betPayout, cardLevel, cardMon, moveBetCursor, scriptedCardFlipTable, shuffleDeck, type BetDirection,
} from '../../src/world/cardFlip';

const root = path.resolve(__dirname, '../..');
const asm = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/engine__games__card_flip.asm'), 'utf8');

/** Every card in order, so shuffled places are easy to read. */
const counting = (start = 0) => {
  let n = start;
  return () => n++ % 256;
};

/** The win test behind each label of CardFlip_CheckWinCondition, read from the original. */
function originalPayout(label: string, card: number): number {
  const lines = asm.split(`\n${label}:\n`)[1].split(/\n\.\w+:\n/)[0];
  const coins = (win: string): number => {
    const value = asm.split(`\n${win}:\n`)[1].match(/ld c, (\$?\w+)/)![1];
    return value.startsWith('$') ? parseInt(value.slice(1), 16) : Number(value);
  };
  if (label === '.Impossible') return 0;
  const exact = asm.split(`\n${label}:\n`)[1].match(/^\s*ld e, \$(\w+)/);
  if (exact) return card === parseInt(exact[1], 16) ? 72 : 0;
  const mask = parseInt(lines.match(/and \$(\w+)/)![1], 16);
  const compare = lines.match(/cp \$(\w+)/);
  const equal = (card & mask) === (compare ? parseInt(compare[1], 16) : 0);
  const jump = lines.match(/j[rp] (n?z), (\.\w+)/)!;
  const jumps = jump[1] === 'z' ? equal : !equal;
  if (jump[2] === '.Lose') {
    return jumps ? 0 : coins(lines.match(/jr (\.Win\w+)/)![1]);
  }
  return jumps ? coins(jump[2]) : 0;
}

describe('Card flip rules match engine/games/card_flip.asm', () => {
  it('has the original deck size and price', () => {
    const constants = asm.split('.DeductCoins:')[1].split('.CardFlipNotEnoughCoinsText:')[0];
    expect(CARD_FLIP_COST).toBe(Number(constants.match(/cp (\d+)\n/)![1]));
    expect(constants).toContain(`ld de, -${CARD_FLIP_COST}`);
    expect(DECK_SIZE).toBe(CARD_MONS.length * 6);
  });

  it('pays all 24 cards on every one of the 48 board cells as the win table does', () => {
    const table = asm.split('CardFlip_CheckWinCondition:')[1].split('.Jumptable:')[1].split('.Impossible:\n\tjp')[0];
    const labels = [...table.matchAll(/dw (\.\w+)/g)].map((m) => m[1]);
    expect(labels.length).toBe(BOARD_COLUMNS * BOARD_ROWS);
    const paid = new Set<number>();
    labels.forEach((label, i) => {
      const cell = { x: i % BOARD_COLUMNS, y: Math.floor(i / BOARD_COLUMNS) };
      for (let card = 0; card < DECK_SIZE; card++) {
        const expected = originalPayout(label, card);
        paid.add(expected);
        expect(betPayout(cell, card), `${label} (${cell.x},${cell.y}) card ${card}`).toBe(expected);
      }
    });
    expect([...paid].sort((a, b) => a - b)).toEqual([0, 6, 9, 12, 18, 72]);
  });

  it('numbers cards by level then POKéMON, in the order of the original pictures', () => {
    const deck = [...asm.split('\n.Deck:\n')[1].split('CardFlip_UpdateCoinBalanceDisplay:')[0].matchAll(/"(\d)", \$(\w+)/g)];
    expect(deck.length).toBe(DECK_SIZE);
    const pictures = ['4e', '57', '69', '60'];
    deck.forEach(([, level, picture], card) => {
      expect([cardLevel(card), pictures[cardMon(card)]], `card ${card}`).toEqual([Number(level), picture]);
    });
  });

  it('shuffles as the original: low five bits of each byte, taken places skipped, card 0 last', () => {
    expect(shuffleDeck(counting())).toEqual([...Array.from({ length: 23 }, (_, i) => 23 - i), 0]);
    const bytes = [31, 24, 5, 5 + 32, 0xe6, ...Array.from({ length: 256 }, (_, i) => i)];
    const deck = shuffleDeck(() => bytes.shift()!);
    expect(deck[5]).toBe(23);
    expect(deck[6]).toBe(22);
    expect([...deck].sort((a, b) => a - b)).toEqual(Array.from({ length: DECK_SIZE }, (_, i) => i));
  });

  it('deals two cards a round, marks only the one turned up, and reshuffles after twelve', () => {
    const session = new CardFlipSession(counting());
    for (let round = 0; round < 12; round++) {
      const which = (round % 2) as 0 | 1;
      expect(session.reveal(which)).toBe(session.deck[round * 2 + which]);
      expect(session.discarded.size).toBe(round + 1);
      expect(session.nextRound()).toBe(round === 11);
    }
    expect(session.discarded.size).toBe(0);
    expect(session.played).toBe(0);
  });

  it('moves the cursor over the pair bets as ChooseCard_HandleJoypad does, reaching every bet', () => {
    expect(START_CURSOR).toEqual({ x: 2, y: 2 });
    const move = (x: number, y: number, d: BetDirection) => Object.values(moveBetCursor({ x, y }, d)).join();
    expect(move(2, 0, 'LEFT'), 'mon pair to number').toBe('1,2');
    expect(move(5, 0, 'LEFT')).toBe('2,0');
    expect(move(3, 0, 'RIGHT')).toBe('4,0');
    expect(move(5, 0, 'RIGHT')).toBe('4,0');
    expect(move(2, 1, 'LEFT')).toBe('1,2');
    expect(move(0, 3, 'UP'), 'number pair to mon').toBe('2,1');
    expect(move(1, 2, 'UP')).toBe('2,1');
    expect(move(0, 3, 'DOWN')).toBe('0,4');
    expect(move(0, 7, 'DOWN')).toBe('0,6');
    expect(move(5, 7, 'DOWN')).toBe('5,7');
    expect(move(0, 4, 'LEFT')).toBe('0,4');

    const canon = (x: number, y: number) => `${y === 0 ? x & ~1 : x},${x === 0 ? y & ~1 : y}`;
    const seen = new Set<string>();
    const queue = [{ ...START_CURSOR }];
    const visited = new Set<string>();
    while (queue.length) {
      const at = queue.pop()!;
      if (visited.has(`${at.x},${at.y}`)) continue;
      visited.add(`${at.x},${at.y}`);
      expect(at.x < 2 && at.y < 2, `${at.x},${at.y} holds no bet`).toBe(false);
      seen.add(canon(at.x, at.y));
      for (const d of ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const) queue.push(moveBetCursor(at, d));
    }
    expect(seen.size).toBe(2 + 4 + 3 + 6 + 24);
  });

  it('serves exactly the Goldenrod card tables of its map script', () => {
    const script = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/maps__GoldenrodGameCorner.asm'), 'utf8');
    const expected = [...script.matchAll(/bg_event\s+(\d+),\s+(\d+), BGEVENT_\w+, \w*CardFlip\w*Script/g)].map((m) => `${m[1]},${m[2]}`);
    const served: string[] = [];
    for (let x = 0; x < 20; x++) for (let y = 0; y < 14; y++) if (scriptedCardFlipTable('goldenrod_game_corner', x, y)) served.push(`${x},${y}`);
    expect(expected.length).toBe(12);
    expect(served.sort()).toEqual(expected.sort());
    expect(scriptedCardFlipTable('celadon_game_corner', 13, 6)).toBeUndefined();
  });
});
