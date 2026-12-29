/**
 * @fileoverview Canonical pokecrystal Bug-Catching Contest NPC winners table.
 * @module world/bugContestWinners
 * @role Pure data module mirroring scripts/pokecrystal_raw/data__events__bug_contest_winners.asm
 * @exports CanonicalBugContestEntry, CanonicalBugContestant, CANONICAL_BUG_CONTEST_WINNERS
 * @layer world
 */

export interface CanonicalBugContestEntry {
  speciesId: string;
  score: number;
}

export interface CanonicalBugContestant {
  label: string;
  trainerClass: string;
  trainerId: string;
  entries: readonly [
    CanonicalBugContestEntry,
    CanonicalBugContestEntry,
    CanonicalBugContestEntry,
  ];
}

/**
 * Exact 10 NPC contestants from `scripts/pokecrystal_raw/data__events__bug_contest_winners.asm`
 * in `BugContestantPointers` order (indices 1..10 after the player slot).
 */
export const CANONICAL_BUG_CONTEST_WINNERS: readonly CanonicalBugContestant[] = [
  {
    label: 'BugContestant_BugCatcherDon',
    trainerClass: 'BUG_CATCHER',
    trainerId: 'DON',
    entries: [
      { speciesId: 'kakuna', score: 300 },
      { speciesId: 'metapod', score: 285 },
      { speciesId: 'caterpie', score: 226 },
    ],
  },
  {
    label: 'BugContestant_BugCatcherEd',
    trainerClass: 'BUG_CATCHER',
    trainerId: 'ED',
    entries: [
      { speciesId: 'butterfree', score: 286 },
      { speciesId: 'butterfree', score: 251 },
      { speciesId: 'caterpie', score: 237 },
    ],
  },
  {
    label: 'BugContestant_CooltrainerMNick',
    trainerClass: 'COOLTRAINERM',
    trainerId: 'NICK',
    entries: [
      { speciesId: 'scyther', score: 357 },
      { speciesId: 'butterfree', score: 349 },
      { speciesId: 'pinsir', score: 368 },
    ],
  },
  {
    label: 'BugContestant_PokefanMWilliam',
    trainerClass: 'POKEFANM',
    trainerId: 'WILLIAM',
    entries: [
      { speciesId: 'pinsir', score: 332 },
      { speciesId: 'butterfree', score: 324 },
      { speciesId: 'venonat', score: 321 },
    ],
  },
  {
    label: 'BugContestant_BugCatcherBenny',
    trainerClass: 'BUG_CATCHER',
    trainerId: 'BUG_CATCHER_BENNY',
    entries: [
      { speciesId: 'butterfree', score: 318 },
      { speciesId: 'weedle', score: 295 },
      { speciesId: 'caterpie', score: 285 },
    ],
  },
  {
    label: 'BugContestant_CamperBarry',
    trainerClass: 'CAMPER',
    trainerId: 'BARRY',
    entries: [
      { speciesId: 'pinsir', score: 366 },
      { speciesId: 'venonat', score: 329 },
      { speciesId: 'kakuna', score: 314 },
    ],
  },
  {
    label: 'BugContestant_PicnickerCindy',
    trainerClass: 'PICNICKER',
    trainerId: 'CINDY',
    entries: [
      { speciesId: 'butterfree', score: 341 },
      { speciesId: 'metapod', score: 301 },
      { speciesId: 'caterpie', score: 264 },
    ],
  },
  {
    label: 'BugContestant_BugCatcherJosh',
    trainerClass: 'BUG_CATCHER',
    trainerId: 'JOSH',
    entries: [
      { speciesId: 'scyther', score: 326 },
      { speciesId: 'butterfree', score: 292 },
      { speciesId: 'metapod', score: 282 },
    ],
  },
  {
    label: 'BugContestant_YoungsterSamuel',
    trainerClass: 'YOUNGSTER',
    trainerId: 'SAMUEL',
    entries: [
      { speciesId: 'weedle', score: 270 },
      { speciesId: 'pinsir', score: 282 },
      { speciesId: 'caterpie', score: 251 },
    ],
  },
  {
    label: 'BugContestant_SchoolboyKipp',
    trainerClass: 'SCHOOLBOY',
    trainerId: 'KIPP',
    entries: [
      { speciesId: 'venonat', score: 267 },
      { speciesId: 'paras', score: 254 },
      { speciesId: 'kakuna', score: 259 },
    ],
  },
] as const;
