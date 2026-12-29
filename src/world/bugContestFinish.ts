/**
 * @fileoverview Ends a Bug-Catching Contest by time up or by the last Park Ball: announcement,
 * walk back to the Route 36 gate, then the judging (original BugCatchingContestOverScript /
 * BugCatchingContestOutOfBallsScript -> BugContestResultsWarpScript).
 * @module world/bugContestFinish
 * @layer world
 */
import type { NpcInteractionContext } from '../types/worldContext';
import { runBugContestResults } from './interactions/Route36AndNationalParkInteractions';

export const BUG_CONTEST_END_TEXT: Record<'time' | 'balls', string> = {
  time: 'ANNOUNCER: BEEEEEP! Time\'s up!',
  balls: 'ANNOUNCER: You\'re out of PARK BALLS! The Contest is over!',
};

/** Where the player is put after the announcement (Route 36 gate, beside the west door). */
export const BUG_CONTEST_RESULTS_WARP = {
  x: 0, y: 4, targetMapId: 'route_36_national_park_gate', targetX: 1, targetY: 4, direction: 'RIGHT' as const,
};

export function finishBugContest(
  reason: 'time' | 'balls',
  deps: {
    openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => void;
    executeWarpTransition: (warp: typeof BUG_CONTEST_RESULTS_WARP) => Promise<void> | void;
    getNpcContext: () => NpcInteractionContext;
    destroyHud?: () => void;
  }
): void {
  deps.openDialogue([BUG_CONTEST_END_TEXT[reason]], '📢 ANNOUNCER', () => {
    deps.destroyHud?.();
    void Promise.resolve(deps.executeWarpTransition(BUG_CONTEST_RESULTS_WARP)).then(() => {
      runBugContestResults(deps.getNpcContext());
    });
  });
}
