/**
 * @fileoverview Snapshot of what the running battle session is doing, for the debug hook and live-run dumps.
 * @module battle/state/BattleSessionDebug
 * @layer battle
 */

export interface BattleDebugSnapshot {
  active: boolean;
  turn: number;
  /** Last HUD messages shown (newest last). */
  lastMessages: string[];
  /** Label of the promise the battle session is currently awaiting (null when idle or waiting for input). */
  awaiting: string | null;
  /** Why the session was forced back to the overworld, when an error was caught. */
  lastError: string | null;
}

const MAX_MESSAGES = 8;
const snapshot: BattleDebugSnapshot = {
  active: false,
  turn: 0,
  lastMessages: [],
  awaiting: null,
  lastError: null,
};

export const BattleSessionDebug = {
  begin(): void {
    snapshot.active = true;
    snapshot.turn = 0;
    snapshot.lastMessages = [];
    snapshot.awaiting = null;
    snapshot.lastError = null;
  },
  end(): void {
    snapshot.active = false;
    snapshot.awaiting = null;
  },
  setTurn(turn: number): void {
    snapshot.turn = turn;
  },
  setAwaiting(label: string | null): void {
    snapshot.awaiting = label;
  },
  /** Tracks what promise the battle code is awaiting until it settles. */
  async awaitStep<T>(label: string, promise: Promise<T>): Promise<T> {
    const prev = snapshot.awaiting;
    snapshot.awaiting = label;
    try {
      return await promise;
    } finally {
      if (snapshot.awaiting === label) {
        snapshot.awaiting = prev;
      }
    }
  },
  message(text: string): void {
    snapshot.lastMessages.push(text);
    if (snapshot.lastMessages.length > MAX_MESSAGES) snapshot.lastMessages.shift();
  },
  error(e: unknown): void {
    snapshot.lastError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  },
  get(): BattleDebugSnapshot {
    return { ...snapshot, lastMessages: [...snapshot.lastMessages] };
  },
};
