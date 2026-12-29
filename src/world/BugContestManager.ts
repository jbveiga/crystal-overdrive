/**
 * @fileoverview BugContestManager domain module implementation.
 * @module world/BugContestManager
 * @role BugContestManager Component
 * @exports SudowoodoObstacle, getSudowoodoObstacle, BugContestState
 * @layer world
 * @sections L1-15: Micro-Header & Imports | L16-150: Scoring & Records | L150-400: Manager
 */

/**
 * BugContestManager.ts
 * Pure TypeScript domain logic for the National Park Bug-Catching Contest and Sudowoodo Obstacle (Ticket Sprint 15 / TICKET-WORLD-ROUTE35-NATIONAL-PARK-01).
 * Zero DOM or PixiJS dependencies.
 */
import type { PokemonInstance } from '../types/game';
import { CANONICAL_BUG_CONTEST_WINNERS } from './bugContestWinners';

export interface SudowoodoObstacle {
  x: number;
  y: number;
  isCleared: boolean;
}

export function getSudowoodoObstacle(storyFlags: Set<string>): SudowoodoObstacle {
  return {
    x: 35,
    y: 9,
    isCleared: storyFlags.has('sudowoodo_cleared') || storyFlags.has('EVENT_FOUGHT_SUDOWOODO'),
  };
}

export interface BugContestState {
  isActive: boolean;
  ballsRemaining: number;
  bestCaughtPokemon?: PokemonInstance;
  timeRemainingSec: number;
}

export interface BugContestJudgeResult {
  rank: number;
  score: number;
  grade: string;
  prizeItem: string;
  prizeName: string;
  bestPokemon?: PokemonInstance;
  isNewPersonalBest?: boolean;
}

export interface BugContestLeaderboardEntry {
  id: string;
  trainerName: string;
  speciesId: string;
  level: number;
  score: number;
  grade: string;
  rank: number;
  prizeName: string;
  timestamp: number;
  isPlayer: boolean;
}

const NPC_CLASS_LABELS: Record<string, string> = {
  BUG_CATCHER: 'BUG CATCHER',
  COOLTRAINERM: 'COOLTRAINER',
  POKEFANM: 'POKéFAN',
  CAMPER: 'CAMPER',
  PICNICKER: 'PICNICKER',
  YOUNGSTER: 'YOUNGSTER',
  SCHOOLBOY: 'SCHOOLBOY',
};
const NPC_ENTRY_LEVEL = 12; // the original table stores no level; display only

/**
 * The original's NPC results: 10 contestants x 3 entries (`data__events__bug_contest_winners.asm`
 * via `CANONICAL_BUG_CONTEST_WINNERS`), best score first.
 */
export const DEFAULT_NPC_CONTEST_RECORDS: BugContestLeaderboardEntry[] = CANONICAL_BUG_CONTEST_WINNERS.flatMap(
  (c) =>
    c.entries.map((e, i) => ({
      id: `npc_${c.label.replace('BugContestant_', '').toLowerCase()}_${i + 1}`,
      trainerName: `${NPC_CLASS_LABELS[c.trainerClass] ?? c.trainerClass} ${c.trainerId.replace('BUG_CATCHER_', '')}`,
      speciesId: e.speciesId,
      level: NPC_ENTRY_LEVEL,
      score: e.score,
      grade: getJudgeGrade(e.score),
      rank: 1,
      prizeName: '',
      timestamp: 1000000000000,
      isPlayer: false,
    }))
).sort((x, y) => y.score - x.score);

/** Original `ContestScore` for a Pokémon in `wContestMon*`; `ivs` hold twice the DV. */
export function calculateJudgeScore(pkmn?: PokemonInstance): number {
  if (!pkmn?.speciesId) return 0;
  const st = pkmn.stats;
  const maxHp = st?.hp || pkmn.baseStats?.hp || 30;
  const currentHp = Math.min(maxHp, Math.max(0, pkmn.currentHp ?? maxHp));
  const dvBit1 = (iv: number | undefined): number => (((iv ?? 15) >> 1) & 2) >> 1;
  const dvBonus =
    16 * dvBit1(pkmn.ivs?.defense) + 8 * dvBit1(pkmn.ivs?.attack) +
    4 * dvBit1(pkmn.ivs?.spAttack) + dvBit1(pkmn.ivs?.speed);
  return (
    maxHp * 4 + (st?.attack ?? 0) + (st?.defense ?? 0) + (st?.speed ?? 0) +
    (st?.spAttack ?? 0) + (st?.spDefense ?? 0) + dvBonus + (currentHp >> 3) + (pkmn.heldItem ? 1 : 0)
  );
}

/**
 * Original `ComputeAIContestantScores` + `DetermineContestWinners`: each of the 10 contestants
 * scores a random one of its 3 entries plus 0-7; the player (inserted last) wins ties.
 * Returns the player's place: 1-3 win a prize, 4 is the consolation.
 */
export function judgeContestRank(playerScore: number, rng: () => number = Math.random): number {
  let ahead = 0;
  for (const c of CANONICAL_BUG_CONTEST_WINNERS) {
    const score = c.entries[Math.min(2, Math.floor(rng() * 3))].score + Math.min(7, Math.floor(rng() * 8));
    if (score > playerScore) ahead++;
  }
  return Math.min(4, ahead + 1);
}

export function getJudgeGrade(score: number): string {
  // Scaled to the original's score range (NPC entries run 226-368)
  if (score >= 340) return 'GRADE A+';
  if (score >= 300) return 'GRADE A';
  if (score >= 260) return 'GRADE B';
  if (score >= 220) return 'GRADE C';
  return 'GRADE D';
}

/**
 * Bug-Catching Contest is canonically held on Tuesday (2), Thursday (4), and Saturday (6).
 */
export function isContestDay(dayOfWeekIndex: number): boolean {
  return dayOfWeekIndex === 2 || dayOfWeekIndex === 4 || dayOfWeekIndex === 6;
}

export class BugContestManager {
  public static readonly INITIAL_BALLS = 20;
  public static readonly INITIAL_TIME_SECONDS = 1200; // 20 minutes

  public state: BugContestState;
  /** Why the contest just stopped (time up / out of balls) until the results run; null otherwise. */
  public finishReason: 'time' | 'balls' | null = null;
  private fracSec = 0;
  private leaderboard: BugContestLeaderboardEntry[];
  private personalBestScore: number = 0;

  constructor(savedRecords?: BugContestLeaderboardEntry[]) {
    this.state = {
      isActive: false,
      ballsRemaining: 0,
      bestCaughtPokemon: undefined,
      timeRemainingSec: 0,
    };
    this.leaderboard = [...DEFAULT_NPC_CONTEST_RECORDS];
    if (savedRecords && Array.isArray(savedRecords)) {
      this.deserializeRecords(savedRecords);
    }
  }

  public startContest(): BugContestState {
    this.state = {
      isActive: true,
      ballsRemaining: BugContestManager.INITIAL_BALLS,
      bestCaughtPokemon: undefined,
      timeRemainingSec: BugContestManager.INITIAL_TIME_SECONDS,
    };
    this.finishReason = null;
    this.fracSec = 0;
    return { ...this.state };
  }

  /** True while a contest battle is in progress, including the catch made with the last ball. */
  public isContestBattle(): boolean {
    return this.state.isActive || this.finishReason !== null;
  }

  public useBall(): boolean {
    if (!this.state.isActive || this.state.ballsRemaining <= 0) {
      return false;
    }
    this.state.ballsRemaining--;
    if (this.state.ballsRemaining <= 0) {
      // Out of balls ends contest (the catch of that last ball still counts)
      this.state.isActive = false;
      this.finishReason = 'balls';
    }
    return true;
  }

  /** Advances the 20-minute clock by real seconds (no allocation); true when time ran out. */
  public tick(seconds: number = 1): boolean {
    if (!this.state.isActive) return false;
    this.fracSec += seconds;
    const whole = Math.floor(this.fracSec);
    if (whole < 1) return false;
    this.fracSec -= whole;
    this.state.timeRemainingSec = Math.max(0, this.state.timeRemainingSec - whole);
    if (this.state.timeRemainingSec <= 0) {
      this.state.isActive = false;
      this.finishReason = 'time';
      return true; // Timer expired
    }
    return false;
  }

  /** Returns and clears the pending finish reason so the game loop starts the results once. */
  public takeFinishReason(): 'time' | 'balls' | null {
    const r = this.finishReason;
    this.finishReason = null;
    return r;
  }

  /**
   * Evaluates a newly caught Pokémon in the Bug-Catching Contest.
   * If player has no specimen yet, keeps it automatically without prompting.
   * If player already holds a specimen, signals that a swap decision is required.
   */
  public recordCatch(newCatch: PokemonInstance): { promptSwap: boolean; kept: boolean } {
    if (!this.isContestBattle()) {
      return { promptSwap: false, kept: false };
    }

    if (!this.state.bestCaughtPokemon) {
      this.state.bestCaughtPokemon = newCatch;
      return { promptSwap: false, kept: true };
    }

    // Already holding a specimen; prompt trainer to compare and decide
    return { promptSwap: true, kept: false };
  }

  public swapSpecimen(newCatch: PokemonInstance): void {
    if (this.isContestBattle()) {
      this.state.bestCaughtPokemon = newCatch;
    }
  }

  public keepCurrentSpecimen(): void {
    // Current specimen is preserved, new catch is released back to the park
  }

  public endContest(trainerName: string = 'GOLD', rng: () => number = Math.random): BugContestJudgeResult {
    this.state.isActive = false;
    this.finishReason = null;
    const best = this.state.bestCaughtPokemon;
    const score = calculateJudgeScore(best);
    const grade = getJudgeGrade(score);

    // Original BugContestResultsScript: 1st SUN STONE, 2nd EVERSTONE, 3rd GOLD BERRY, else BERRY
    const rank = judgeContestRank(score, rng);
    const prize = [
      { item: 'berry', name: 'BERRY' },
      { item: 'sun_stone', name: 'SUN STONE' },
      { item: 'everstone', name: 'EVERSTONE' },
      { item: 'goldberry', name: 'GOLD BERRY' },
      { item: 'berry', name: 'BERRY' },
    ][rank];
    const prizeItem = prize.item;
    const prizeName = prize.name;

    let isNewPersonalBest = false;
    if (best && score > 0) {
      if (score > this.personalBestScore) {
        this.personalBestScore = score;
        isNewPersonalBest = true;
      }
      this.recordLeaderboardEntry({
        id: `player_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        trainerName: trainerName.toUpperCase(),
        speciesId: best.speciesId.toLowerCase(),
        level: best.level || 10,
        score,
        grade,
        rank,
        prizeName,
        timestamp: Date.now(),
        isPlayer: true,
      });
    }

    return {
      rank,
      score,
      grade,
      prizeItem,
      prizeName,
      bestPokemon: best,
      isNewPersonalBest,
    };
  }

  public recordLeaderboardEntry(entry: BugContestLeaderboardEntry): void {
    this.leaderboard.push(entry);
    this.leaderboard.sort((a, b) => b.score - a.score);
    // Keep every original NPC record; only the player's ten best entries are kept
    let players = 0;
    this.leaderboard = this.leaderboard.filter((e) => !e.isPlayer || ++players <= 10);
    const maxPlayer = this.leaderboard
      .filter((e) => e.isPlayer)
      .reduce((max, e) => Math.max(max, e.score), 0);
    if (maxPlayer > this.personalBestScore) {
      this.personalBestScore = maxPlayer;
    }
  }

  public getTopLeaderboard(limit: number = 5): BugContestLeaderboardEntry[] {
    return [...this.leaderboard].sort((a, b) => b.score - a.score).slice(0, limit);
  }

  public getPersonalBestScore(): number {
    return this.personalBestScore;
  }

  public getPersonalBestRecord(): BugContestLeaderboardEntry | null {
    const playerEntries = this.leaderboard
      .filter((e) => e.isPlayer)
      .sort((a, b) => b.score - a.score);
    return playerEntries[0] || null;
  }

  public serializeRecords(): BugContestLeaderboardEntry[] {
    return this.leaderboard.filter((e) => e.isPlayer);
  }

  public deserializeRecords(savedPlayerEntries?: BugContestLeaderboardEntry[]): void {
    this.leaderboard = [...DEFAULT_NPC_CONTEST_RECORDS];
    this.personalBestScore = 0;
    if (!savedPlayerEntries || !Array.isArray(savedPlayerEntries)) return;
    for (const entry of savedPlayerEntries) {
      if (entry && typeof entry.score === 'number') {
        this.recordLeaderboardEntry({ ...entry, isPlayer: true });
      }
    }
  }
}
