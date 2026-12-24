/**
 * @fileoverview Game Corner slot machine rules.
 * @module world/slotMachine
 * @role Reels, bets, bias, reel stopping and payouts, ported from engine/games/slot_machine.asm
 * @exports SlotSymbol, SLOT_REELS, SLOT_PAYOUTS, SlotMachineSession, addWinnings, isSlotMachineTile, rollLuckySlot, scriptedSlotMachine
 * @layer world
 * @sections Reel strips, payouts and bias tables | Line matching | SlotMachineSession | Machine tiles
 */

export const SlotSymbol = { SEVEN: 0, POKEBALL: 1, CHERRY: 2, PIKACHU: 3, SQUIRTLE: 4, STARYU: 5 } as const;
export type SlotSymbolId = (typeof SlotSymbol)[keyof typeof SlotSymbol];
export type SlotBias = SlotSymbolId | -1;
export const NO_BIAS = -1;
export type SlotBet = 1 | 2 | 3;
export const MAX_COINS = 9999;
export const REEL_SIZE = 15;
/** Indexed by symbol. */
export const SLOT_PAYOUTS: readonly number[] = [300, 50, 6, 8, 10, 15];

const { SEVEN: S7, POKEBALL: BL, CHERRY: CH, PIKACHU: PK, SQUIRTLE: SQ, STARYU: ST } = SlotSymbol;

export const SLOT_REELS: readonly (readonly SlotSymbolId[])[] = [
  [S7, CH, ST, PK, SQ, S7, CH, ST, PK, SQ, BL, CH, ST, PK, SQ],
  [S7, PK, CH, SQ, ST, BL, PK, CH, SQ, ST, BL, PK, CH, SQ, ST],
  [S7, PK, CH, SQ, ST, PK, CH, SQ, ST, PK, BL, CH, SQ, ST, PK],
];

/** [highest random byte that picks the entry, bias], as in Slots_InitBias. */
export const SLOT_BIAS_NORMAL: readonly (readonly [number, SlotBias])[] = [
  [1, S7], [3, BL], [10, ST], [20, SQ], [40, PK], [48, CH], [255, NO_BIAS],
];
export const SLOT_BIAS_LUCKY: readonly (readonly [number, SlotBias])[] = [
  [2, S7], [3, BL], [8, ST], [16, SQ], [30, PK], [80, CH], [255, NO_BIAS],
];

/** Visible symbols of a reel, [bottom, middle, top]. */
export function reelWindow(reel: number, index: number): SlotSymbolId[] {
  const strip = SLOT_REELS[reel];
  return [0, 1, 2].map((row) => strip[(index + row) % REEL_SIZE]);
}

/** Rows per reel, in the order the original checks them: a later line overwrites an earlier one. */
export function activeLines(bet: SlotBet): readonly (readonly [number, number, number])[] {
  const middle: [number, number, number] = [1, 1, 1];
  if (bet === 1) return [middle];
  const outer: [number, number, number][] = [[0, 0, 0], [2, 2, 2], middle];
  return bet === 2 ? outer : [[0, 1, 2], [2, 1, 0], ...outer];
}

export function matchThree(bet: SlotBet, indexes: readonly number[]): SlotSymbolId | null {
  const [a, b, c] = indexes.map((index, reel) => reelWindow(reel, index));
  let match: SlotSymbolId | null = null;
  for (const [r1, r2, r3] of activeLines(bet)) {
    if (a[r1] === b[r2] && b[r2] === c[r3]) match = a[r1];
  }
  return match;
}

function matchTwo(bet: SlotBet, first: number, second: number): { building: SlotSymbolId | null; sevens: boolean } {
  const a = reelWindow(0, first);
  const b = reelWindow(1, second);
  let building: SlotSymbolId | null = null;
  let sevens = false;
  for (const [r1, r2] of activeLines(bet)) {
    if (a[r1] !== b[r2]) continue;
    building = a[r1];
    if (building === S7) sevens = true;
  }
  return { building, sevens };
}

export type ReelStopMode = 'STOP' | 'SKIP_TO_7' | 'SLOW_ADVANCE' | 'GOLEM' | 'CHANSEY';

export interface ReelStop {
  mode: ReelStopMode;
  /** How many symbols the reel still moves before it rests. */
  steps: number;
  index: number;
}

export interface SlotRoundResult {
  symbol: SlotSymbolId | null;
  payout: number;
}

/** A random byte, 0-255. */
export type RandomByte = () => number;
const defaultRandomByte: RandomByte = () => Math.floor(Math.random() * 256);

/** Ends a search that would otherwise never finish; no real layout gets near it. */
const STEP_LIMIT = 2000;
/** Manipulation counter each reel starts a round with. */
const MANIP = 4;

export class SlotMachineSession {
  public bias: SlotBias = NO_BIAS;
  /** wKeepSevenBiasChance: a 12.5% roll made on sitting down. */
  public readonly lowSevenStreak: boolean;
  public bet: SlotBet = 3;
  /** Index of the bottom visible symbol of each reel. */
  public reels: [number, number, number] = [14, 14, 14];
  public stopped = 0;

  constructor(
    public readonly lucky: boolean,
    private readonly random: RandomByte = defaultRandomByte
  ) {
    this.lowSevenStreak = (random() & 0b101010) === 0;
  }

  /** Starts a spin. A bias to 7 is kept from the round before; any other is rolled again. */
  public startRound(bet: SlotBet): void {
    this.bet = bet;
    this.stopped = 0;
    if (this.bias === S7) return;
    const roll = this.random();
    const table = this.lucky ? SLOT_BIAS_LUCKY : SLOT_BIAS_NORMAL;
    this.bias = table.find(([max]) => roll <= max)![1];
  }

  /** Stops the next reel, pressed while `from` was its bottom symbol. */
  public stopNextReel(from: number): ReelStop {
    const reel = this.stopped;
    let index = from % REEL_SIZE;
    let steps = 0;
    const at = (): number => index;
    const advance = (count = 1): void => {
      index = (index + count) % REEL_SIZE;
      steps += count;
    };
    const mode = reel === 0 ? this.stopFirst(at, advance)
      : reel === 1 ? this.stopSecond(at, advance)
      : this.stopThird(at, advance);
    this.reels[reel] = index;
    this.stopped = reel + 1;
    return { mode, steps, index };
  }

  private stopFirst(at: () => number, advance: () => void): ReelStopMode {
    for (let manip = MANIP; this.bias !== NO_BIAS && manip > 0; manip--) {
      if (reelWindow(0, at()).includes(this.bias)) break;
      advance();
    }
    return 'STOP';
  }

  private stopSecond(at: () => number, advance: () => void): ReelStopMode {
    const two = () => matchTwo(this.bet, this.reels[0], at());
    const canSkip =
      this.bet >= 2 &&
      (this.bias === S7 || this.bias === NO_BIAS) &&
      reelWindow(0, this.reels[0]).includes(S7) &&
      this.random() < 80;
    if (canSkip) {
      for (let guard = 0; guard < STEP_LIMIT && !two().sevens; guard++) advance();
      return 'SKIP_TO_7';
    }
    for (let manip = MANIP; this.bias !== NO_BIAS && manip > 0; manip--) {
      if (two().building === this.bias) break;
      advance();
    }
    return 'STOP';
  }

  private stopThird(at: () => number, advance: (count?: number) => void): ReelStopMode {
    const match = () => matchThree(this.bet, [this.reels[0], this.reels[1], at()]);
    const seven = this.bias === S7;
    const until = (done: () => boolean, count = 1): void => {
      for (let guard = 0; guard < STEP_LIMIT && !done(); guard++) advance(count);
    };
    let mode: ReelStopMode = 'STOP';
    if (matchTwo(this.bet, this.reels[0], this.reels[1]).sevens) {
      const roll = this.random();
      if (seven) mode = roll >= 180 ? 'STOP' : roll >= 120 ? 'SLOW_ADVANCE' : roll >= 60 ? 'GOLEM' : 'CHANSEY';
      else mode = roll >= 160 ? 'STOP' : roll >= 80 ? 'SLOW_ADVANCE' : 'GOLEM';
    }

    if (mode === 'STOP') {
      let manip = MANIP;
      for (let guard = 0; guard < STEP_LIMIT; guard++) {
        const line = match();
        if (line !== null) {
          // A line that is not the bias is never left standing, even with no manipulation left.
          if (line === this.bias) break;
          if (manip > 0) manip--;
        } else {
          if (this.bias === NO_BIAS || manip === 0) break;
          manip--;
        }
        advance();
      }
      return mode;
    }

    until(() => match() === null);
    const wanted = () => (seven ? match() === S7 : match() === null);
    if (mode === 'SLOW_ADVANCE') {
      advance(16);
      until(wanted);
    } else if (mode === 'CHANSEY') {
      // One egg moves the reel 17 symbols.
      advance(17);
      until(() => match() === S7, 17);
    } else if (seven) {
      // One Golem per symbol until the 7s line up.
      advance();
      until(() => match() === S7);
    } else {
      advance(this.countUnbiasedGolems(at()));
    }
    return mode;
  }

  /**
   * Slots_GetNumberOfGolems without a 7 bias. The original tests cumulative offsets but then
   * throws one Golem per count, so the reel can rest somewhere it never tested.
   */
  private countUnbiasedGolems(index: number): number {
    let count = this.random() & 7;
    for (let guard = 0; guard < STEP_LIMIT && count < 4; guard++) count = this.random() & 7;
    let position = index + 1;
    for (let guard = 0; guard < STEP_LIMIT; guard++) {
      position = (position + count++) & 0xff;
      const tested = (((position === 0 ? 15 : position) - 1) & 0xf) % REEL_SIZE;
      if (matchThree(this.bet, [this.reels[0], this.reels[1], tested]) === null) break;
    }
    return count;
  }

  /** Pays the line left standing. Lining up 7s usually ends the 7 bias. */
  public finishRound(): SlotRoundResult {
    const symbol = matchThree(this.bet, this.reels);
    if (symbol === S7 && (this.random() & (this.lowSevenStreak ? 0b11100 : 0b10100)) !== 0) this.bias = NO_BIAS;
    return { symbol, payout: symbol === null ? 0 : SLOT_PAYOUTS[symbol] };
  }
}

/** Winnings are counted in one coin at a time and stop at the Coin Case's limit. */
export function addWinnings(coins: number, payout: number): number {
  return coins + Math.min(payout, Math.max(0, MAX_COINS - coins));
}

/** Columns of each Game Corner that hold slot machines; the other machines are card tables. */
export const SLOT_MACHINE_COLUMNS: Readonly<Record<string, readonly number[]>> = {
  celadon_game_corner: [7, 12, 13, 18],
  goldenrod_game_corner: [6, 7, 12],
};
/** The machine of each Game Corner whose script always takes the lucky table. */
export const ALWAYS_LUCKY_SLOTS: Readonly<Record<string, string>> = {
  celadon_game_corner: '7,10',
  goldenrod_game_corner: '7,7',
};

export function isSlotMachineTile(mapId: string, x: number): boolean {
  return SLOT_MACHINE_COLUMNS[mapId]?.includes(x) ?? false;
}

/** The other machines are lucky one time in six (`random 6` in the map scripts). */
export function rollLuckySlot(mapId: string, x: number, y: number, random: () => number = Math.random): boolean {
  return ALWAYS_LUCKY_SLOTS[mapId] === `${x},${y}` || Math.floor(random() * 6) === 0;
}

/**
 * Goldenrod's slot machines (its script's bg_events in columns 6, 7 and 12). They are served
 * from here because the map file does not list them (see OPEN_ITEMS.md).
 */
export function scriptedSlotMachine(mapId: string, x: number, y: number) {
  if (mapId !== 'goldenrod_game_corner' || !isSlotMachineTile(mapId, x) || y < 6 || y > 11) return undefined;
  return { x, y, speaker: '🎰 SLOT MACHINE', action: 'GAME_CORNER_MACHINE', pages: ['A slot machine!'] };
}
