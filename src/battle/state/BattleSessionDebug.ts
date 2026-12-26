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
  /** Why the session was forced back to the overworld, when an error was caught. */
  lastError: string | null;
}

const MAX_MESSAGES = 8;
const snapshot: BattleDebugSnapshot = { active: false, turn: 0, lastMessages: [], lastError: null };

export const BattleSessionDebug = {
  begin(): void {
    snapshot.active = true;
    snapshot.turn = 0;
    snapshot.lastMessages = [];
    snapshot.lastError = null;
  },
  end(): void {
    snapshot.active = false;
  },
  setTurn(turn: number): void {
    snapshot.turn = turn;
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
