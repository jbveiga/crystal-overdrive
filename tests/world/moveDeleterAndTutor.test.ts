import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import {
  MOVE_TUTOR_OUTSIDE_FLAG,
  TUTOR_MOVES,
  createDefaultNpcInteractionRouter,
} from '../../src/world/interactions';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { GameClock } from '../../src/core/GameClock';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));
const readRaw = (name: string): string =>
  fs.readFileSync(path.resolve(__dirname, `../../scripts/pokecrystal_raw/${name}`), 'utf8');

/** species -> the original's `tmhm` list */
const TMHM = new Map(
  readRaw('data__pokemon__base_stats__tmhm.asm')
    .trim()
    .split('\n')
    .map((line) => {
      const [species, rest] = line.split(': tmhm');
      return [species, rest.split(',').map((s) => s.trim())] as const;
    })
);
const ASM_NAME = { flamethrower: 'FLAMETHROWER', thunderbolt: 'THUNDERBOLT', icebeam: 'ICE_BEAM' } as const;
const LABEL = ['FLAMETHROWER', 'THUNDERBOLT', 'ICE BEAM'];
const HMS = ['cut', 'fly', 'surf', 'strength', 'flash', 'whirlpool', 'waterfall'];
// 2026-12-23 was a Wednesday, 2026-12-26 a Saturday, 2026-12-24 a Thursday
const WEDNESDAY = new Date(2026, 11, 23, 12);
const THURSDAY = new Date(2026, 11, 24, 12);
const SATURDAY = new Date(2026, 11, 26, 12);

let doc: MockDocument;
let keys: Function[];
let hud: OverworldHUD;
let party: PokemonInstance[];
let inventory: any;
let storyFlags: Set<string>;
let npcsByMap: ReturnType<typeof createNpcsByMap>;
let save: ReturnType<typeof vi.fn>;
let clock: GameClock | undefined;
let player: any;
const router = createDefaultNpcInteractionRouter();

const el = (id: string): any => doc.getElementById(id);
const shown = (id: string): boolean => Boolean(el(id)) && el(id).style.display !== 'none';
const text = (): string => (shown('dialogue-box') ? el('dialogue-text').innerText : '');
const press = (code: string): void =>
  [...keys].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault() {}, stopPropagation() {} }));
const options = (): string[] =>
  shown('dialogue-menu-box')
    ? el('dialogue-menu-box').children.map((btn: any) => btn.children[1].innerText)
    : [];

/** Clicks through pages until a question, a menu or the end; returns every page read. */
function read(): string[] {
  const pages: string[] = [];
  for (let i = 0; i < 30 && shown('dialogue-box'); i++) {
    pages.push(text());
    if (shown('dialogue-menu-box') || shown('dialogue-choice-box')) break;
    el('dialogue-box').click();
  }
  return pages;
}
const yes = (): string[] => (el('dialogue-choice-yes').click(), read());
const no = (): string[] => (el('dialogue-choice-no').click(), read());
const pick = (i: number): string[] => (el(`dialogue-menu-option-${i}`).click(), read());
const cancel = (): string[] => (press('Escape'), read());

function mon(speciesId: string, moves: string[], extra: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    speciesId,
    nickname: speciesId.toUpperCase(),
    level: 20,
    friendship: 70,
    moves: moves.map((moveId) => ({ moveId, currentPp: 5, maxPp: 10 })),
    ...extra,
  } as PokemonInstance;
}
const moveIds = (p: PokemonInstance): string[] => p.moves.map((m) => m.moveId);

function enter(mapId: string): void {
  OverworldWarpAndMapTransitionController.syncMapOverworldItems(
    {
      storyFlags,
      inventory,
      gameClock: clock,
      detectChosenStarterSpecies: () => undefined,
      overworldItemManager: {
        getActiveItemBalls: () => [],
        getFruitTreesForMap: () => [],
        getHarvestedTreeIds: () => [],
      },
      overworldRenderer: {},
    } as any,
    readMap(mapId)
  );
}

const visible = (mapId: string) =>
  npcsByMap[mapId].filter((n) => n.id.includes('move_tutor') && isNpcActiveForStoryFlags(n.id, storyFlags));

function talk(mapId: string, npcId: string): string[] {
  const npc = npcsByMap[mapId].find((n) => n.id === npcId)!;
  expect(npc, npcId).toBeTruthy();
  const ctx = {
    playerParty: party,
    inventory,
    storyFlags,
    gameClock: clock,
    player,
    defeatedTrainers: new Set<string>(),
    openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    openChoiceDialogue: (...a: Parameters<OverworldHUD['openChoiceDialogue']>) => hud.openChoiceDialogue(...a),
    openMenuDialogue: (...a: Parameters<OverworldHUD['openMenuDialogue']>) => hud.openMenuDialogue(...a),
    getOppositeDirection: () => 'DOWN',
    saveCurrentGame: save,
    setCutsceneLocked: vi.fn(),
  } as unknown as NpcInteractionContext;
  router.dispatch(npc, readMap(mapId), ctx);
  return read();
}
const deleter = () => talk('move_deleters_house', 'move_deleters_house_super_nerd_0');
const tutor = () => talk('goldenrod_city', 'goldenrod_city_move_tutor');
/** Intro yes, price yes, pick move: leaves the party list open. */
function toTutorParty(move = 0): void {
  tutor();
  yes();
  yes();
  pick(move);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(WEDNESDAY);
  const env = installMockDomGlobals();
  doc = env.doc;
  keys = env.keyListeners;
  resetDefaultContainers(doc);
  hud = new OverworldHUD('overworld-hud-container', {});
  hud.setTextSpeed('INSTANT');
  hud.show();
  party = [];
  inventory = { money: 0, items: { coins: 9000 }, keyItems: ['coin_case'], balls: {}, tms: [], badges: [], berries: {} };
  storyFlags = new Set(['champion_defeated']);
  npcsByMap = createNpcsByMap();
  save = vi.fn();
  clock = undefined;
  player = { x: 12, y: 23, direction: 'UP', isMoving: false, progress: 0 };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Move Deleter (maps__MoveDeletersHouse, move_deleter.asm)', () => {
  const askWhichMove = () => {
    deleter();
    yes();
    pick(0);
  };

  it.each([0, 1, 2, 3])('deletes the move in slot %i with the arrow keys, keeping order and PP', (slot) => {
    party = [mon('pikachu', ['tackle', 'growl', 'thundershock', 'quickattack'])];
    party[0].moves.forEach((m, i) => (m.currentPp = i + 1));
    const before = party[0].moves.map((m) => ({ ...m }));
    expect(deleter().join(' ')).toContain('MOVE DELETER');
    press('Enter'); // yes
    read();
    press('Enter'); // first POKéMON
    read();
    expect(options()).toHaveLength(5);
    for (let i = 0; i < slot; i++) press('ArrowDown');
    press('Enter');
    expect(read().join(' ')).toContain('Oh, make it forget');
    press('Enter');
    expect(read().join(' ')).toContain('forgot the move');
    expect(party[0].moves).toEqual(before.filter((_, i) => i !== slot));
    expect(save).toHaveBeenCalled();
    expect(inventory.items.coins).toBe(9000);
  });

  it.each(HMS)('deletes the HM move %s', (hm) => {
    party = [mon('pikachu', ['tackle', hm])];
    askWhichMove();
    pick(1);
    yes();
    expect(moveIds(party[0])).toEqual(['tackle']);
  });

  it('can be used again straight away (no daily limit)', () => {
    party = [mon('pikachu', ['tackle', 'growl', 'cut'])];
    for (let i = 0; i < 2; i++) {
      askWhichMove();
      pick(0);
      yes();
    }
    expect(moveIds(party[0])).toEqual(['cut']);
  });

  it('changes nothing on every refusal branch', () => {
    const again = 'No? Come visit me\nagain.';
    party = [mon('pikachu', ['tackle', 'growl']), mon('togepi', ['charm'], { isEgg: true }), mon('abra', ['teleport'])];
    const snapshot = JSON.stringify(party);

    deleter();
    expect(no()).toContain(again);
    deleter();
    yes();
    expect(cancel()).toContain(again);
    deleter();
    yes();
    expect(pick(3)).toContain(again); // CANCEL in the party list
    deleter();
    yes();
    expect(pick(1)).toContain("An EGG doesn't\nknow any moves!");
    deleter();
    yes();
    expect(pick(2)).toContain('That POKéMON knows\nonly one move.');
    askWhichMove();
    expect(cancel()).toContain(again);
    askWhichMove();
    pick(0);
    expect(no()).toContain(again);

    expect(JSON.stringify(party)).toBe(snapshot);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('Move Tutor once a day follows the game clock, not the real date', () => {
  it('Wednesday, Saturday, then Wednesday again, with the real date frozen on a Thursday', () => {
    vi.setSystemTime(THURSDAY);
    clock = new GameClock();
    party = [mon('mew', ['tackle'])];
    const where = (): string => (visible('goldenrod_city').length ? 'city' : 'corner');
    const teach = (): void => {
      party[0].moves = [{ moveId: 'tackle', currentPp: 5, maxPp: 10 }];
      expect(tutor().join(' ')).toContain('new move?');
      yes();
      yes();
      pick(0);
      expect(pick(0).join(' ')).toContain('learned');
    };
    const plan: Array<[number, string, boolean]> = [
      [3, 'city', true], // Wednesday: appears, teaches
      [3, 'corner', false], // same simulated day: gone
      [6, 'city', true], // Saturday: a new day, appears again
      [6, 'corner', false],
      [4, 'corner', false], // Thursday: not a tutor day
      [3, 'city', false], // Wednesday again: a new simulated day, appears
    ];
    for (const [day, expected, doTeach] of plan) {
      clock.setSimulatedDayOfWeek(day);
      enter('goldenrod_city');
      enter('goldenrod_game_corner');
      expect(where(), `day ${day}`).toBe(expected);
      if (doTeach) teach();
    }
  });

  it('an old real-date flag still works, and never crashes', () => {
    clock = new GameClock();
    clock.setSimulatedDayOfWeek(3);
    storyFlags.add(`DAILY_MOVE_TUTOR_${WEDNESDAY.toDateString()}`);
    enter('goldenrod_city');
    expect(visible('goldenrod_city')).toHaveLength(1); // old date flag does not block simulated days
    clock.setSimulatedDayOfWeek(undefined);
    vi.setSystemTime(WEDNESDAY);
    enter('goldenrod_city');
    expect(visible('goldenrod_city')).toHaveLength(0); // real-date flag still blocks
  });
});

describe('Move Tutor (maps__GoldenrodCity, move_tutor.asm)', () => {
  it('is outside only after the League, with the Coin Case, on Wednesday or Saturday, once a day', () => {
    for (let day = 0; day < 7; day++) {
      for (const champion of [false, true]) {
        for (const coinCase of [false, true]) {
          for (const taught of [false, true]) {
            const date = new Date(2026, 11, 20 + day, 12); // the 20th is a Sunday
            vi.setSystemTime(date);
            storyFlags = new Set();
            if (champion) storyFlags.add('champion_defeated');
            if (taught) storyFlags.add(`DAILY_MOVE_TUTOR_${date.toDateString()}`);
            inventory.keyItems = coinCase ? ['coin_case'] : [];
            const outside = champion && coinCase && !taught && (day === 3 || day === 6);
            for (const map of ['goldenrod_city', 'goldenrod_game_corner']) {
              enter(map);
              const label = `${map} day ${day} E4 ${champion} case ${coinCase} taught ${taught}`;
              expect(visible('goldenrod_city').length, label).toBe(outside ? 1 : 0);
              expect(visible('goldenrod_game_corner').length, label).toBe(outside ? 0 : 1);
            }
          }
        }
      }
    }
  });

  it('counts the Coin Case picked up from the Underground item ball', () => {
    inventory.keyItems = [];
    const items = fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8');
    expect(items).toMatch(/goldenrod_underground_7_25_coin_case[^}]*"itemId": "coin_case"/);
    OverworldTrainerSightAndTourController.addOverworldItemToInventory('coin_case', inventory, storyFlags, {
      checkStoryFlags() {},
    } as any);
    enter('goldenrod_city');
    expect(visible('goldenrod_city')).toHaveLength(1);
  });

  it('answers a real KeyZ press: the deleter and both places of the tutor', () => {
    const press1 = (mapId: string, npcId: string): string => {
      const npc = npcsByMap[mapId].find((n) => n.id === npcId)!;
      const controller = new OverworldTouchAndKeyController({
        rootElement: {} as HTMLElement,
        isVisible: () => true,
        isDialogueOpen: () => false,
        advanceDialogue: () => {},
        onInteract: () => talk(mapId, npc.id),
      } as any);
      const before = keys.length;
      (controller as any).setupControls();
      keys[before]({ code: 'KeyZ', key: 'z', repeat: false, preventDefault() {} });
      keys.splice(before, 1);
      return el('dialogue-text').innerText;
    };
    expect(press1('move_deleters_house', 'move_deleters_house_super_nerd_0')).toContain('POKéMON forget?');
    expect(press1('goldenrod_city', 'goldenrod_city_move_tutor')).toContain('new move?');
    expect(press1('goldenrod_game_corner', 'goldenrod_game_corner_move_tutor')).toContain('rolling in');
  });

  it('stands on walkable tiles and only talks while inside', () => {
    for (const map of ['goldenrod_city', 'goldenrod_game_corner']) {
      const npc = npcsByMap[map].find((n) => n.id === `${map}_move_tutor`)!;
      const data = readMap(map);
      expect([0, 2]).toContain(data.collisionGrid[npc.y * data.width + npc.x]);
    }
    expect(talk('goldenrod_game_corner', 'goldenrod_game_corner_move_tutor').join(' ')).toContain('coins\nkeep rolling in');
  });

  it('shows ABLE / NOT ABLE for all 251 species and all three moves as the original does', () => {
    const species = [...TMHM.keys()];
    expect(species).toHaveLength(251);
    for (let move = 0; move < TUTOR_MOVES.length; move++) {
      for (let start = 0; start < species.length; start += 6) {
        party = species.slice(start, start + 6).map((id) => mon(id, ['tackle']));
        toTutorParty(move);
        const labels = options().slice(0, -1);
        party.forEach((p, i) => {
          const able = TMHM.get(p.speciesId)!.includes(ASM_NAME[TUTOR_MOVES[move]]);
          expect(labels[i], `${p.speciesId} ${TUTOR_MOVES[move]}`).toBe(
            `${p.nickname} Lv20  ${able ? 'ABLE' : 'NOT ABLE'}`
          );
        });
        cancel();
      }
    }
  });

  it.each([0, 1, 2])('teaches move %i for 4000 coins, then walks into the Game Corner', async (move) => {
    party = [mon('mew', ['tackle'])];
    enter('goldenrod_city');
    expect(tutor().join(' ')).toContain('Should I teach a\nnew move?');
    expect(yes().join(' ')).toContain('COINS: 9000');
    yes();
    expect(options()).toEqual([...LABEL, 'CANCEL']);
    pick(move);
    const pages = pick(0);
    expect(pages.join(' ')).toContain(`MEW learned\n${LABEL[move]}!`);
    expect(pages).toContain('COINS: 5000');
    expect(moveIds(party[0])).toEqual(['tackle', TUTOR_MOVES[move]]);
    const data = PokemonFactory.getMoveData(TUTOR_MOVES[move]);
    expect(party[0].moves[1]).toMatchObject({ currentPp: data.pp, maxPp: data.pp });
    expect(party[0].friendship).toBe(71);
    expect(inventory.items.coins).toBe(5000);
    expect(save).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(visible('goldenrod_city')).toHaveLength(0);
    expect(visible('goldenrod_game_corner')).toHaveLength(1);
    enter('goldenrod_city'); // same day
    expect(visible('goldenrod_city')).toHaveLength(0);
    vi.setSystemTime(SATURDAY);
    enter('goldenrod_city');
    expect(visible('goldenrod_city')).toHaveLength(1);
    expect(storyFlags.has(MOVE_TUTOR_OUTSIDE_FLAG)).toBe(true);
    vi.setSystemTime(THURSDAY);
    enter('goldenrod_city');
    expect(visible('goldenrod_city')).toHaveLength(0);
  });

  it('takes nothing on any refusal branch', () => {
    party = [mon('mew', ['tackle'])];
    const snapshot = JSON.stringify(party);
    tutor();
    expect(no().join(' ')).toContain('Aww…');
    tutor();
    yes();
    expect(no().join(' ')).toContain('Hm, too bad.');
    tutor();
    yes();
    yes();
    expect(cancel()).toContain('B-but…');
    tutor();
    yes();
    yes();
    expect(pick(3)).toContain('B-but…');
    toTutorParty();
    expect(cancel()).toContain('B-but…');
    inventory.items.coins = 3999;
    tutor();
    yes();
    expect(yes().join(' ')).toContain("don't have\nenough coins");
    expect(JSON.stringify(party)).toBe(snapshot);
    expect(inventory.items.coins).toBe(3999);
    expect(save).not.toHaveBeenCalled();
  });

  it('goes back to the party list for an egg, an incompatible or an already taught POKéMON', () => {
    party = [mon('mew', ['flamethrower']), mon('caterpie', ['tackle']), mon('togepi', ['charm'], { isEgg: true })];
    toTutorParty();
    expect(pick(2)).toEqual(['Teach which POKéMON?']);
    expect(pick(1).join(' ')).toContain("FLAMETHROWER is\nnot compatible\nwith CATERPIE. It can't learn\nFLAMETHROWER.");
    expect(options()).toHaveLength(4);
    expect(pick(0)).toContain('MEW knows\nFLAMETHROWER.');
    expect(options()).toHaveLength(4);
    expect(cancel()).toContain('B-but…');
    expect(inventory.items.coins).toBe(9000);
  });

  it.each([0, 1, 2, 3])('forgets the move in slot %i when all four are full', (slot) => {
    party = [mon('mew', ['tackle', 'growl', 'pound', 'swift'])];
    toTutorParty();
    expect(pick(0).join(' ')).toContain('Delete an older');
    expect(yes()).toEqual(['Which move should\nbe forgotten?']);
    expect(pick(slot).join(' ')).toContain('1, 2 and… Poof!');
    const expected = ['tackle', 'growl', 'pound', 'swift'];
    expected[slot] = 'flamethrower';
    expect(moveIds(party[0])).toEqual(expected);
    expect(inventory.items.coins).toBe(5000);
  });

  it.each(HMS)('will not forget the HM move %s', (hm) => {
    party = [mon('mew', ['tackle', hm, 'pound', 'swift'])];
    toTutorParty();
    pick(0);
    yes();
    expect(pick(1)).toContain("HM moves can't be\nforgotten now.");
    expect(moveIds(party[0])).toEqual(['tackle', hm, 'pound', 'swift']);
    expect(options()).toHaveLength(5);
    expect(inventory.items.coins).toBe(9000);
  });

  it('can give up learning and pick again, without paying', () => {
    party = [mon('mew', ['tackle', 'growl', 'pound', 'swift'])];
    toTutorParty();
    pick(0);
    expect(no().join(' ')).toContain('Stop learning\nFLAMETHROWER?');
    expect(no().join(' ')).toContain('Delete an older'); // not stopping: asked again
    yes();
    expect(cancel().join(' ')).toContain('Stop learning');
    expect(yes().join(' ')).toContain('did not learn');
    expect(text()).toBe('Teach which POKéMON?');
    expect(cancel()).toContain('B-but…');
    expect(inventory.items.coins).toBe(9000);
    expect(save).not.toHaveBeenCalled();
  });
});
