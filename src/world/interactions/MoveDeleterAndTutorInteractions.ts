/**
 * @fileoverview Blackthorn Move Deleter and Goldenrod Game Corner Move Tutor.
 * @module world/interactions/MoveDeleterAndTutorInteractions
 * @role Move forgetting and tutoring, after engine/events/move_deleter.asm, move_tutor.asm,
 *   maps/GoldenrodCity.asm and maps/GoldenrodGameCorner.asm
 * @exports getMoveDeleterAndTutorInteractions, syncMoveTutorPresence, canLearnTutorMove, MOVE_TUTOR_OUTSIDE_FLAG, MOVE_TUTOR_COST, TUTOR_MOVES
 * @layer world
 * @sections Header & Imports | Tutor data & presence | Menu helpers | Move Deleter | Move Tutor | Registrations
 */

import type { PokemonInstance } from '../../types/game';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/worldContext';
import type { GridEntity } from '../GridPhysics';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';
import { gainLearnMoveFriendship } from '../../core/friendship';
import { MOVE_TUTOR_COMPAT } from '../../core/moveTutorCompat.generated';
import { ScriptedWalk } from '../ScriptedWalk';
import { hasCoinCaseItem } from './CeladonPrizeRoomInteractions';

export const MOVE_TUTOR_COST = 4000;
/** Set while the tutor stands outside the Game Corner; unset while they are inside. */
export const MOVE_TUTOR_OUTSIDE_FLAG = 'EVENT_GOLDENROD_MOVE_TUTOR_OUTSIDE';
/** ENGINE_DAILY_MOVE_TUTOR, stored with the date it was set on. */
const TAUGHT_FLAG_PREFIX = 'DAILY_MOVE_TUTOR_';
const WEDNESDAY = 3;
const SATURDAY = 6;

export const TUTOR_MOVES = ['flamethrower', 'thunderbolt', 'icebeam'] as const;
export type TutorMoveId = (typeof TUTOR_MOVES)[number];

const HM_MOVE_IDS: ReadonlySet<string> = new Set([
  'cut', 'fly', 'surf', 'strength', 'flash', 'whirlpool', 'waterfall',
]);

const COMPAT = new Map<string, ReadonlySet<string>>(
  TUTOR_MOVES.map((id) => [id, new Set(MOVE_TUTOR_COMPAT[id].split(','))])
);

export function canLearnTutorMove(speciesId: string, moveId: TutorMoveId): boolean {
  return COMPAT.get(moveId)!.has(speciesId.toLowerCase().replace(/[^a-z0-9]/g, ''));
}

type TutorClock = { getDayOfWeek?: () => number; getDayKey?: () => string };

/** The game clock's day (old real-date flags stay valid when no weekday is simulated). */
const taughtFlag = (clock?: TutorClock): string =>
  TAUGHT_FLAG_PREFIX + (clock?.getDayKey ? clock.getDayKey() : new Date().toDateString());

/** GoldenrodCityMoveTutorCallback / GoldenrodGameCornerMoveTutorCallback, run on map entry. */
export function syncMoveTutorPresence(
  ctx: Pick<NpcInteractionContext, 'storyFlags' | 'inventory'> & { gameClock?: TutorClock }
): void {
  const day = ctx.gameClock?.getDayOfWeek ? ctx.gameClock.getDayOfWeek() : new Date().getDay();
  const outside =
    ctx.storyFlags.has('champion_defeated') &&
    hasCoinCaseItem(ctx) &&
    (day === WEDNESDAY || day === SATURDAY) &&
    !ctx.storyFlags.has(taughtFlag(ctx.gameClock));
  if (outside) ctx.storyFlags.add(MOVE_TUTOR_OUTSIDE_FLAG);
  else ctx.storyFlags.delete(MOVE_TUTOR_OUTSIDE_FLAG);
}

const moveName = (moveId: string): string => {
  try {
    return PokemonFactory.getMoveData(moveId).name.toUpperCase();
  } catch {
    return moveId.toUpperCase();
  }
};

type Say = (pages: string[], next?: () => void) => void;

/** Vertical list; CANCEL and the B button both answer null. */
function choose(
  ctx: NpcInteractionContext,
  speaker: string,
  page: string,
  labels: string[],
  onPick: (index: number | null) => void
): void {
  ctx.openMenuDialogue?.(
    [page],
    speaker,
    [...labels.map((label, i) => ({ label, value: String(i) })), { label: 'CANCEL', value: 'CANCEL' }],
    (value) => onPick(value === null || value === 'CANCEL' ? null : Number(value))
  );
}

function ask(
  ctx: NpcInteractionContext,
  speaker: string,
  pages: string[],
  onYes: () => void,
  onNo: () => void
): void {
  ctx.openChoiceDialogue?.(pages, speaker, (choice) => (choice === 'YES' ? onYes() : onNo()));
}

const partyLabel = (mon: PokemonInstance): string =>
  mon.isEgg ? 'EGG' : `${mon.nickname} Lv${mon.level}`;

function runMoveDeleter(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  const speaker = npc.speaker || 'MOVE DELETER';
  const say: Say = (pages, next) => ctx.openDialogue(pages, speaker, next);
  const decline = (): void => say(['No? Come visit me\nagain.']);

  const pickMon = (): void =>
    choose(ctx, speaker, 'Which POKéMON?', ctx.playerParty.map(partyLabel), (index) => {
      const mon = index === null ? undefined : ctx.playerParty[index];
      if (!mon) return decline();
      if (mon.isEgg) return say(["An EGG doesn't\nknow any moves!"]);
      if (mon.moves.length <= 1) return say(['That POKéMON knows\nonly one move.']);
      pickMove(mon);
    });

  const pickMove = (mon: PokemonInstance): void =>
    choose(
      ctx,
      speaker,
      'Which move should\nit forget, then?',
      mon.moves.map((m) => `${moveName(m.moveId)}  PP ${m.currentPp}/${m.maxPp}`),
      (slot) => {
        if (slot === null || !mon.moves[slot]) return decline();
        const name = moveName(mon.moves[slot].moveId);
        ask(
          ctx,
          speaker,
          [`Oh, make it forget\n${name}?`],
          () => {
            mon.moves.splice(slot, 1);
            BattleAudio.playMenuSound('CONFIRM');
            ctx.saveCurrentGame();
            say(['Done! Your POKéMON\nforgot the move.']);
          },
          decline
        );
      }
    );

  ask(
    ctx,
    speaker,
    [
      "Um… Oh, yes, I'm\nthe MOVE DELETER.",
      'I can make POKéMON\nforget moves.',
      'Shall I make a\nPOKéMON forget?',
    ],
    pickMon,
    decline
  );
  return true;
}

/** engine/pokemon/learn.asm: fills a free slot, or asks which non-HM move to forget. */
function learnMove(
  ctx: NpcInteractionContext,
  speaker: string,
  mon: PokemonInstance,
  moveId: TutorMoveId,
  onLearned: (pages: string[]) => void,
  onGiveUp: () => void
): void {
  const data = PokemonFactory.getMoveData(moveId);
  const name = data.name.toUpperCase();
  const who = mon.nickname;
  const learned = { moveId: data.id, currentPp: data.pp, maxPp: data.pp };
  const say: Say = (pages, next) => ctx.openDialogue(pages, speaker, next);

  if (mon.moves.length < 4) {
    mon.moves.push(learned);
    onLearned([`${who} learned\n${name}!`]);
    return;
  }

  const askForget = (): void =>
    ask(
      ctx,
      speaker,
      [
        `${who} is\ntrying to learn\n${name}.`,
        `But ${who}\ncan't learn more\nthan four moves.`,
        `Delete an older\nmove to make room\nfor ${name}?`,
      ],
      pickSlot,
      askStop
    );

  const askStop = (): void =>
    ask(
      ctx,
      speaker,
      [`Stop learning\n${name}?`],
      () => say([`${who}\ndid not learn\n${name}.`], onGiveUp),
      askForget
    );

  const pickSlot = (): void =>
    choose(
      ctx,
      speaker,
      'Which move should\nbe forgotten?',
      mon.moves.map((m) => moveName(m.moveId)),
      (slot) => {
        if (slot === null || !mon.moves[slot]) return askStop();
        if (HM_MOVE_IDS.has(mon.moves[slot].moveId)) {
          return say(["HM moves can't be\nforgotten now."], pickSlot);
        }
        const forgotten = moveName(mon.moves[slot].moveId);
        mon.moves[slot] = learned;
        onLearned([`1, 2 and… Poof!`, `${who} forgot\n${forgotten}.`, `And…`, `${who} learned\n${name}!`]);
      }
    );

  askForget();
}

/** GoldenrodCityMoveTutor{Enter,WalkAroundPlayerThenEnter}GameCornerMovement, then `disappear`. */
function leaveForGameCorner(npc: GridEntity, ctx: NpcInteractionContext): void {
  const steps =
    ctx.player.direction === 'LEFT'
      ? (['DOWN', 'RIGHT', 'RIGHT', 'UP', 'UP'] as const)
      : (['RIGHT', 'RIGHT', 'UP'] as const);
  void ScriptedWalk.withCutsceneLock(ctx.setCutsceneLocked, ctx.player, async () => {
    await ScriptedWalk.walkPath(npc, steps);
    BattleAudio.playOverworldSound('DOOR');
    ctx.storyFlags.delete(MOVE_TUTOR_OUTSIDE_FLAG);
    ScriptedWalk.snapToTile(npc, npc.originX ?? npc.x, npc.originY ?? npc.y);
    ctx.saveCurrentGame();
  });
}

function runMoveTutor(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  const speaker = npc.speaker || 'MOVE TUTOR';
  const say: Say = (pages, next) => ctx.openDialogue(pages, speaker, next);
  const coins = (): number => ctx.inventory.items?.['coins'] || 0;
  const incompatible = (): void => say(['B-but…']);

  const pickMon = (moveId: TutorMoveId): void => {
    const name = moveName(moveId);
    const labels = ctx.playerParty.map((mon) =>
      mon.isEgg
        ? 'EGG'
        : `${partyLabel(mon)}  ${canLearnTutorMove(mon.speciesId, moveId) ? 'ABLE' : 'NOT ABLE'}`
    );
    const again = (): void => pickMon(moveId);
    choose(ctx, speaker, 'Teach which POKéMON?', labels, (index) => {
      const mon = index === null ? undefined : ctx.playerParty[index];
      if (!mon) return incompatible();
      if (mon.isEgg) {
        BattleAudio.playMenuSound('CANCEL');
        return again();
      }
      if (!canLearnTutorMove(mon.speciesId, moveId)) {
        return say(
          [`${name} is\nnot compatible\nwith ${mon.nickname}.`, `It can't learn\n${name}.`],
          again
        );
      }
      if (mon.moves.some((m) => m.moveId === moveId)) {
        return say([`${mon.nickname} knows\n${name}.`], again);
      }
      learnMove(ctx, speaker, mon, moveId, (pages) => pay(mon, pages), again);
    });
  };

  const pay = (mon: PokemonInstance, learnedPages: string[]): void => {
    gainLearnMoveFriendship(mon);
    if (!ctx.inventory.items) ctx.inventory.items = {};
    ctx.inventory.items['coins'] = coins() - MOVE_TUTOR_COST;
    for (const flag of [...ctx.storyFlags]) {
      if (flag.startsWith(TAUGHT_FLAG_PREFIX)) ctx.storyFlags.delete(flag);
    }
    ctx.storyFlags.add(taughtFlag(ctx.gameClock));
    ctx.saveCurrentGame();
    BattleAudio.playOverworldSound('KEY_ITEM');
    say(
      [
        ...learnedPages,
        "If you understand\nwhat's so amazing",
        "about this move,\nyou've made it as\na trainer.",
        `COINS: ${coins()}`,
        'Wahahah!\nFarewell, kid!',
      ],
      () => leaveForGameCorner(npc, ctx)
    );
  };

  const pickTutorMove = (): void =>
    choose(
      ctx,
      speaker,
      'Which move should\nI teach?',
      TUTOR_MOVES.map(moveName),
      (index) => (index === null ? incompatible() : pickMon(TUTOR_MOVES[index]))
    );

  const askPrice = (): void =>
    ask(
      ctx,
      speaker,
      [`COINS: ${coins()}\nIt will cost you\n4000 coins. Okay?`],
      () => {
        if (coins() < MOVE_TUTOR_COST) {
          return say(["…You don't have\nenough coins here…"]);
        }
        say(["Wahahah! You won't\nregret it!"], pickTutorMove);
      },
      () => say(["Hm, too bad. I'll\nhave to get some\ncash from home…"])
    );

  ask(
    ctx,
    speaker,
    [
      'I can teach your\nPOKéMON amazing',
      "moves if you'd\nlike.",
      'Should I teach a\nnew move?',
    ],
    askPrice,
    () => say(["Aww… But they're\namazing…"])
  );
  return true;
}

export function getMoveDeleterAndTutorInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['move_deleters_house_super_nerd_0'],
      handler: (npc, _map, ctx) => runMoveDeleter(npc, ctx),
    },
    {
      npcIds: ['goldenrod_city_move_tutor'],
      handler: (npc, _map, ctx) => runMoveTutor(npc, ctx),
    },
    {
      npcIds: ['goldenrod_game_corner_move_tutor'],
      handler: (npc, _map, ctx) => {
        ctx.openDialogue(['Wahahah! The coins\nkeep rolling in!'], npc.speaker, () => {
          npc.direction = 'RIGHT';
        });
        return true;
      },
    },
  ];
}
