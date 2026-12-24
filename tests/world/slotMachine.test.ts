import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALWAYS_LUCKY_SLOTS, MAX_COINS, SLOT_BIAS_LUCKY, SLOT_BIAS_NORMAL, SLOT_PAYOUTS, SLOT_REELS,
  SlotMachineSession, SlotSymbol, activeLines, addWinnings, isSlotMachineTile, matchThree, reelWindow,
  rollLuckySlot, scriptedSlotMachine, type SlotBet, type SlotBias,
} from '../../src/world/slotMachine';

const root = path.resolve(__dirname, '../..');
const raw = (name: string): string => fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', name), 'utf8');
const asm = raw('engine__games__slot_machine.asm');
const NAMES = Object.keys(SlotSymbol) as Array<keyof typeof SlotSymbol>;
const id = (name: string): SlotBias => (name === 'NO_BIAS' ? -1 : SlotSymbol[name as keyof typeof SlotSymbol]);
const BETS: SlotBet[] = [1, 2, 3];

function session(bytes: number | number[], lucky = false): SlotMachineSession {
  const queue = Array.isArray(bytes) ? [...bytes] : null;
  return new SlotMachineSession(lucky, () => (queue ? queue.shift() ?? 255 : (bytes as number)));
}

describe('Slot machine rules match engine/games/slot_machine.asm', () => {
  it('has the original three reel strips', () => {
    [1, 2, 3].forEach((reel) => {
      const block = asm.split(`Reel${reel}Tilemap:`).pop()!;
      const symbols = [...block.matchAll(/db SLOTS_(\w+)/g)].slice(0, 15).map((m) => id(m[1]));
      expect(SLOT_REELS[reel - 1], `reel ${reel}`).toEqual(symbols);
    });
  });

  it('has the original payout table', () => {
    const block = asm.split('.PayoutTable:')[1].split('assert_table_length')[0];
    const rows = [...block.matchAll(/dw\s+(\d+)\s*; SLOTS_(\w+)/g)];
    expect(rows.map((m) => m[2])).toEqual(NAMES);
    expect(SLOT_PAYOUTS).toEqual(rows.map((m) => Number(m[1])));
  });

  it('picks the bias of every random byte as the Normal and Lucky tables do', () => {
    const body = asm.split('Slots_InitBias:')[1];
    for (const [label, table, lucky] of [['.Normal:', SLOT_BIAS_NORMAL, false], ['.Lucky:', SLOT_BIAS_LUCKY, true]] as const) {
      const rows = [...body.split(`\n${label}`)[1].split('SLOTS_NO_BIAS')[0].concat('SLOTS_NO_BIAS')
        .matchAll(/db\s+(\d+) percent(?: ([+-]) (\d+))?,\s+SLOTS_(\w+)/g)].map((m) => {
        const base = Math.floor((Number(m[1]) * 0xff) / 100);
        return [base + (m[2] === '-' ? -1 : 1) * Number(m[3] ?? 0), id(m[4])] as const;
      });
      expect(table, label).toEqual(rows);
      for (let byte = 0; byte < 256; byte++) {
        const s = session([255, byte], lucky);
        s.startRound(3);
        expect(s.bias, `${label} ${byte}`).toBe(rows.find(([max]) => byte <= max)![1]);
      }
    }
  });

  it('pays every symbol on every line of every bet, and nothing on a line that was not bought', () => {
    const lineCount: Record<SlotBet, number> = { 1: 1, 2: 3, 3: 5 };
    for (const bet of BETS) {
      expect(activeLines(bet).length).toBe(lineCount[bet]);
      for (const [r1, r2, r3] of activeLines(3)) {
        const bought = activeLines(bet).some((l) => l.join() === [r1, r2, r3].join());
        for (const name of NAMES) {
          const symbol = SlotSymbol[name];
          const found = findOnlyLine(symbol, [r1, r2, r3]);
          expect(found, `${name} ${r1}${r2}${r3}`).not.toBeNull();
          const s = session(0);
          s.bet = bet;
          s.reels = found!;
          const result = s.finishRound();
          expect(result, `${name} bet ${bet} line ${r1}${r2}${r3}`).toEqual(
            bought ? { symbol, payout: SLOT_PAYOUTS[symbol] } : { symbol: null, payout: 0 }
          );
        }
      }
    }
  });

  it('only ever lines up the biased symbol, whatever the timing, and always comes to rest', () => {
    const wins = new Set<SlotBias>();
    const modes = new Set<string>();
    for (const bias of [-1, 0, 1, 2, 3, 4, 5] as SlotBias[]) {
      for (const bet of BETS) {
        for (let press = 0; press < 15 * 15 * 15; press++) {
          // Cycles the reel 2 skip and the reel 3 mode rolls through every outcome.
          const byte = [0, 70, 130, 170, 250][press % 5];
          const s = session(byte);
          s.bias = bias;
          s.bet = bet;
          s.stopped = 0;
          let mode = 'STOP';
          for (const from of [press % 15, Math.floor(press / 15) % 15, Math.floor(press / 225)]) {
            const stop = s.stopNextReel(from);
            expect(stop.steps).toBeLessThan(2000);
            expect((from + stop.steps) % 15).toBe(stop.index);
            modes.add(stop.mode);
            mode = stop.mode;
          }
          const symbol = matchThree(bet, s.reels);
          if (symbol !== null) wins.add(symbol);
          // Golems without a 7 bias are the original's own exception (see countUnbiasedGolems).
          if (bias !== 0 && mode === 'GOLEM') continue;
          if (symbol !== null && symbol !== bias) throw new Error(`bias ${bias} bet ${bet} press ${press} lined up ${symbol}`);
          if (mode === 'CHANSEY' && symbol !== 0) throw new Error(`Chansey without 7s: bet ${bet} press ${press}`);
        }
      }
    }
    expect([...wins].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect([...modes].sort()).toEqual(['CHANSEY', 'GOLEM', 'SKIP_TO_7', 'SLOW_ADVANCE', 'STOP']);
  }, 60000);

  it('keeps a 7 bias through losses and usually drops it after a 7 win', () => {
    for (const [seat, keepByte, dropByte] of [[255, 0, 0b10100], [0, 0, 0b01000]]) {
      for (const [byte, expected] of [[keepByte, 0], [dropByte, -1]]) {
        const s = session([seat, 0, byte]);
        s.startRound(1);
        expect(s.bias).toBe(0);
        s.startRound(1);
        expect(s.bias, 'kept between rounds').toBe(0);
        s.reels = findOnlyLine(0, [1, 1, 1])!;
        expect(s.finishRound().payout).toBe(300);
        expect(s.bias).toBe(expected);
      }
    }
  });

  it('adds winnings up to the Coin Case limit', () => {
    expect(addWinnings(10, 300)).toBe(310);
    expect(addWinnings(9990, 300)).toBe(MAX_COINS);
    expect(addWinnings(12000, 300)).toBe(12000);
  });

  it('knows every slot machine and lucky machine of both Game Corners from their scripts', () => {
    for (const [mapId, file, alwaysScript] of [
      ['celadon_game_corner', 'maps__CeladonGameCorner.asm', 'CeladonGameCornerSlotMachineScript'],
      ['goldenrod_game_corner', 'maps__GoldenrodGameCorner.asm', 'GoldenrodGameCornerLuckySlotsMachineScript'],
    ]) {
      const events = [...raw(file).matchAll(/bg_event\s+(\d+),\s+(\d+), BGEVENT_\w+, (\w*(?:Slot|CardFlip)\w*Script)/g)];
      expect(events.length).toBeGreaterThanOrEqual(30);
      const map = JSON.parse(fs.readFileSync(path.join(root, `public/assets/data/maps/${mapId}.json`), 'utf8'));
      const machines = map.bgEvents.filter((b: { action?: string }) => b.action === 'GAME_CORNER_MACHINE');
      // Goldenrod's slots are served from code and its card tables are not in the game yet.
      const wanted = events.filter((m) => mapId === 'celadon_game_corner' || !m[3].includes('CardFlip'));
      const served = wanted.filter((m) => scriptedSlotMachine(mapId, Number(m[1]), Number(m[2])));
      const listed = machines.map((b: { x: number; y: number }) => `${b.x},${b.y}`);
      expect([...listed, ...served.map((m) => `${m[1]},${m[2]}`)].sort()).toEqual(wanted.map((m) => `${m[1]},${m[2]}`).sort());
      let tiles = 0;
      for (let x = 0; x < map.width; x++) for (let y = 0; y < map.height; y++) if (scriptedSlotMachine(mapId, x, y)) tiles++;
      expect(tiles).toBe(mapId === 'goldenrod_game_corner' ? 18 : 0);
      for (const [, x, y, script] of events) {
        expect(isSlotMachineTile(mapId, Number(x)), `${mapId} ${x},${y}`).toBe(!script.includes('CardFlip'));
        const always = script === alwaysScript;
        expect(ALWAYS_LUCKY_SLOTS[mapId] === `${x},${y}`, `${mapId} ${x},${y}`).toBe(always);
        expect(rollLuckySlot(mapId, Number(x), Number(y), () => 0.99)).toBe(always);
        expect(rollLuckySlot(mapId, Number(x), Number(y), () => 0)).toBe(true);
      }
    }
  });
});

/** Reel positions where `rows` shows the symbol and no other line matches. */
function findOnlyLine(symbol: number, rows: [number, number, number]): [number, number, number] | null {
  for (let a = 0; a < 15; a++) {
    if (reelWindow(0, a)[rows[0]] !== symbol) continue;
    for (let b = 0; b < 15; b++) {
      if (reelWindow(1, b)[rows[1]] !== symbol) continue;
      for (let c = 0; c < 15; c++) {
        if (reelWindow(2, c)[rows[2]] !== symbol) continue;
        const windows = [a, b, c].map((index, reel) => reelWindow(reel, index));
        const lines = activeLines(3).filter((l) => windows[0][l[0]] === windows[1][l[1]] && windows[1][l[1]] === windows[2][l[2]]);
        if (lines.length === 1) return [a, b, c];
      }
    }
  }
  return null;
}
