/**
 * Pallet, Viridian, Pewter, Cerulean, Saffron and Celadon areas: every person, trainer and sign added from the
 * original maps, reached with real key presses through the real NPC router and field dispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalKantoWestNpcs } from '../../src/world/npcs/originalKantoWestNpcs';
import { getNpcsForMap, npcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { BattleController } from '../../src/battle/BattleController';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const added = createOriginalKantoWestNpcs();
const addedList = Object.entries(added).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
const addedSet = new Set(addedList.map((a) => a.npc));

const SIGNS: Record<string, string> = {
  celadon_cafe: '5,0', celadon_city: '11,31 13,9 19,21 23,21 29,21 30,9 6,9', celadon_dept_store_1f: '14,0',
  celadon_dept_store_2f: '14,0', celadon_dept_store_3f: '14,0', celadon_dept_store_4f: '14,0',
  celadon_dept_store_5f: '14,0', celadon_dept_store_6f: '14,0', celadon_game_corner: '15,0 9,0 18,8',
  celadon_mansion_1f: '0,3 2,3 5,8', celadon_mansion_2f: '0,3 2,3 5,8', celadon_mansion_3f: '1,3 1,6 4,3 5,8',
  celadon_mansion_roof: '6,1', cerulean_city: '11,29 14,29 20,21 23,23 23,7 25,17 26,29 27,25',
  copycats_house_2f: '0,1 1,1', fighting_dojo: '4,0 5,0', mount_moon_square: '17,7', mr_psychics_house: '0,1 1,1',
  oaks_lab: '0,1 0,7 1,7 2,7 3,7 4,0 5,0 6,1 6,7 7,1 7,7 8,1 8,7 9,1 9,3 9,7',
  pewter_city: '11,17 14,25 15,9 19,29 24,17 25,23 33,19', pewter_snooze_house: '0,1 1,1',
  reds_house_1f: '0,1 1,1 2,1', reds_house_2f: '0,1 3,5', route_16: '5,5', route_16_fuchsia_speech_house: '0,1 1,1',
  route_22: '15,7', route_25: '45,5', route_3: '49,13', route_4: '3,7', route_5: '10,11 17,17',
  route_5_cleanse_tag_house: '0,1 1,1', route_6: '19,5', route_7: '5,11 6,9', route_8: '10,5 11,7', route_9: '15,7',
  saffron_city: '10,29 11,5 15,21 21,5 25,29 25,5 26,11 33,5', trainer_house_1f: '5,0 7,0 7,10',
  viridian_city: '17,17 19,1 21,15 24,25 27,7 30,19',
};
const signList = Object.entries(SIGNS).flatMap(([mapId, s]) =>
  s.split(' ').map((p) => ({ mapId, x: Number(p.split(',')[0]), y: Number(p.split(',')[1]) }))
);

/** jumpstd texts (data/text/std_text.asm), which the map files only name. */
const STD_TEXT = [
  'A whole collection of POKéMON picture books!', "It's full of difficult books.",
  'Heal Your POKéMON! POKéMON CENTER', 'For All Your POKéMON Needs', 'POKéMON MART',
];

// Punctuation, spaces and line-break hyphens are ignored.
const letters = (s: string) =>
  s.replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/<PLAY_G>|<PLAYER>|{PLAYER}|GOLD/g, '').replace(/[^A-Za-zé0-9]/g, '');
const originalText = letters(
  fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw'))
    .filter((f) => /^maps__.*\.asm$/.test(f))
    .map((f) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', f), 'utf8'))
    // The Australian variant of one Celadon sign is left out.
    .map((asm) => asm.replace(/if DEF\(_CRYSTAL_AU\)[\s\S]*?\nelse\n/g, ''))
    .map((asm) => [...asm.matchAll(/^\s*(?:text|line|cont|para)\s+"(.*)"/gm)].map((m) => m[1].replace(/@/g, '')).join(' '))
    .join(' ')
);
const isOriginal = (page: string) => STD_TEXT.includes(page) || originalText.includes(letters(page));

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

/** A tile the player can talk from: next to (x, y), or across a counter. */
function standAt(map: MapData, x: number, y: number, far = false) {
  const taken = new Set(getNpcsForMap(map.id, new Set()).map((n) => `${n.x},${n.y}`));
  for (const reach of far ? [1, 2] : [1]) {
    for (const [direction, dx, dy] of DIRS) {
      const px = x - dx * reach;
      const py = y - dy * reach;
      if (walkable(map, px, py) && !taken.has(`${px},${py}`)) return { x: px, y: py, direction };
    }
  }
  return null;
}

/** Presses Z like the player until the dialogue closes; returns every page shown. Mirrors main.ts handleInteract. */
function playerTalks(map: MapData, stand: { x: number; y: number; direction: Direction }, flags = new Set<string>()) {
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', { addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn) });

  const shown: string[] = [];
  let queue: string[] = [];
  let done: (() => void) | undefined;
  const openDialogue = (pages: string[], _speaker?: string, onComplete?: () => void) => {
    queue = [...pages];
    done = onComplete;
    shown.push(queue[0]);
  };
  const triggerBattle = vi.fn();
  const openMart = vi.fn();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(map.id);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ctx: any = {
    player, mapManager, storyFlags: flags, playerName: 'GOLD', playerParty: [], defeatedTrainers: new Set<string>(),
    inventory: { items: {}, badges: [], tms: [], money: 0 }, openDialogue, openMart, bagUI: { openMart },
    overworldItemManager: new OverworldItemManager(), saveCurrentGame: () => {}, showToast: () => {}, triggerBattle,
    buildTrainerTeamInstances: (t: GridEntity) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: () => {}, getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  const onInteract = () => {
    const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
    const at = (n: number) => getNpcsForMap(map.id, flags).find((e) => e.x === player.x + n * dx && e.y === player.y + n * dy);
    const across = at(2);
    const target = at(1) ?? (across?.talkAcrossCounter ? across : undefined);
    if (target) router.dispatch(target, map, ctx);
    else FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
  };
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => queue.length > 0,
    advanceDialogue: () => {
      queue.shift();
      if (queue.length) shown.push(queue[0]);
      else done?.();
    },
    onInteract,
  } as any);
  (controller as any).setupControls();
  const pressZ = () => listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  const talk = () => {
    shown.length = 0;
    pressZ();
    for (let i = 0; i < 40 && queue.length; i++) pressZ();
    return [...shown];
  };
  return { talk, triggerBattle, openMart };
}

/** Talks to the added person with this id. */
function meet(id: string, flags = new Set<string>()) {
  const { mapId, npc } = addedList.find((a) => a.npc.id === id)!;
  const map = readMap(mapId);
  return playerTalks(map, standAt(map, npc.x, npc.y, !!npc.talkAcrossCounter)!, flags);
}

/** Reads the tile like the player, returning what is shown. */
function read(mapId: string, x: number, y: number, flags = new Set<string>()) {
  const map = readMap(mapId);
  const stand = standAt(map, x, y);
  return stand ? playerTalks(map, stand, flags).talk() : null;
}

describe('Original Kanto-west people and signs', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('every added person says the original text when the player presses Z next to them', () => {
    const problems: string[] = [];
    for (const { mapId, npc } of addedList.filter((a) => !['OPEN_MART', 'TRAINER_BATTLE'].includes(a.npc.action ?? ''))) {
      const shown = meet(npc.id).talk();
      expect(shown, `${mapId} ${npc.id}`).toEqual(npc.pages);
      for (const p of shown) if (!isOriginal(p)) problems.push(`${npc.id}: ${p}`);
    }
    expect(problems).toEqual([]);
  });

  it('the Cerulean clerk opens the mart across the counter', () => {
    const game = meet('cerulean_mart_clerk_1_3');
    game.talk();
    expect(game.openMart).toHaveBeenCalled();
  });

  it('Picnicker Sharon battles with her original party', () => {
    const game = meet('route_4_picnicker_sharon_21_6');
    const pages = game.talk();
    expect(pages).toEqual(['Um… I…']);
    expect(game.triggerBattle.mock.calls[0][1].trainerTeam.map((p: any) => `${p.speciesId ?? p.species?.id}:${p.level}`))
      .toEqual(['furret:31', 'rapidash:33']);
    expect(game.talk()).toEqual(["……I'll go train some more…"]);
  });

  it("Red's mom, the Viridian gramps and the Cerulean Slowbro follow their scripts", () => {
    const flags = new Set<string>();
    const mom = meet('reds_house_1f_reds_mom_5_3', flags);
    expect(mom.talk()[0]).toBe('Hi!');
    const again = mom.talk();
    expect(again).toHaveLength(1);
    expect(isOriginal(again[0])).toBe(true);

    const back = meet('viridian_city_gramps_30_8', new Set(['blue_met_cinnabar'])).talk();
    expect(back[0]).toBe('Are you going to battle the LEADER?');
    expect(back.every(isOriginal)).toBe(true);

    const cry = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    meet('cerulean_city_slowbro_20_24').talk();
    expect(cry).toHaveBeenCalledWith('slowbro');
  });

  it('every added sign opens with the original text and the player name filled in', () => {
    const problems: string[] = [];
    // Oak's assistant stands on the only tile in front of this shelf. He paces left and right in the original
    // (OaksAssistant1Script, WALK_LEFT_RIGHT); ours stands still (listed in OPEN_ITEMS.md).
    const covered = readMap('oaks_lab').bgEvents!.find((b) => b.x === 1 && b.y === 7)!;
    expect(covered.pages.every(isOriginal)).toBe(true);
    expect(read('oaks_lab', 1, 7)).toBeNull();
    for (const { mapId, x, y } of signList.filter((s) => !(s.mapId === 'oaks_lab' && s.x === 1 && s.y === 7))) {
      const shown = read(mapId, x, y);
      if (!shown?.length || !shown.every(isOriginal) || /[<{]/.test(shown.join(' '))) {
        problems.push(`${mapId} ${x},${y}: ${JSON.stringify(shown)}`);
      }
    }
    expect(problems).toEqual([]);
    expect(read('reds_house_2f', 3, 5)![0]).toContain('GOLD');
  });

  it('the Pewter and Viridian gym statues name the leader, and the player once the gym is beaten', () => {
    for (const [mapId, city, leader, flag, xs] of [
      ['pewter_gym', 'PEWTER CITY', 'BROCK', 'brock_defeated', [2, 7]],
      ['viridian_gym', 'VIRIDIAN CITY', 'BLUE', 'blue_defeated', [3, 6]],
    ] as const) {
      const y = mapId === 'pewter_gym' ? 11 : 13;
      for (const x of xs) {
        expect(read(mapId, x, y)).toEqual([`${city} POKéMON GYM`, `LEADER: ${leader}`, 'WINNING TRAINERS: SILVER']);
        expect(read(mapId, x, y, new Set([flag]))![2]).toBe('WINNING TRAINERS: SILVER, GOLD');
      }
    }
  });

  it('the Celadon prize counter tile greets like the Pokémon vendor', () => {
    expect(read('celadon_game_corner_prize_room', 4, 1)!.slice(0, 2)).toEqual(['Welcome!', 'We exchange your coins for fabulous prizes!']);
  });

  it('every added person and sign can be walked to from a door or a map edge', () => {
    const targets = [
      ...addedList.map(({ mapId, npc }) => ({ mapId, x: npc.x, y: npc.y, far: !!npc.talkAcrossCounter })),
      ...signList.map((s) => ({ ...s, far: false })),
    ];
    const cut: string[] = [];
    for (const { mapId, x, y, far } of targets) {
      const map = readMap(mapId);
      const starts: [number, number][] = map.warps.map((w) => [w.x, w.y]);
      for (let i = 0; i < map.width; i++) starts.push([i, 0], [i, map.height - 1]);
      for (let i = 0; i < map.height; i++) starts.push([0, i], [map.width - 1, i]);
      const stack = starts.filter(([sx, sy]) => walkable(map, sx, sy));
      const seen = new Set(stack.map((s) => s.join(',')));
      while (stack.length) {
        const [cx, cy] = stack.pop()!;
        for (const [, dx, dy] of DIRS) {
          const k = `${cx + dx},${cy + dy}`;
          if (seen.has(k) || !walkable(map, cx + dx, cy + dy)) continue;
          seen.add(k);
          stack.push([cx + dx, cy + dy]);
        }
      }
      const near = DIRS.some(([, dx, dy]) => seen.has(`${x + dx},${y + dy}`) || (far && seen.has(`${x + 2 * dx},${y + 2 * dy}`)));
      if (!near) cut.push(`${mapId} ${x},${y}`);
    }
    expect(cut).toEqual([]);
  });

  it('the added people leave every door, person, sign and item as reachable as before', () => {
    const problems: string[] = [];
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8')).byMap;
    for (const mapId of Object.keys(added)) {
      const map = readMap(mapId);
      const mine = new Set(added[mapId].map((n) => `${n.x},${n.y}`));
      const flood = (start: [number, number], blocked: Set<string>) => {
        const seen = new Set<string>([start.join(',')]);
        const stack = [start];
        while (stack.length) {
          const [x, y] = stack.pop()!;
          for (const [, dx, dy] of DIRS) {
            const k = `${x + dx},${y + dy}`;
            if (seen.has(k) || blocked.has(k) || !walkable(map, x + dx, y + dy)) continue;
            seen.add(k);
            stack.push([x + dx, y + dy]);
          }
        }
        return seen;
      };
      const others = (npcsByMap[mapId] ?? []).filter((n) => !addedSet.has(n) && !added[mapId].some((a) => a.id === n.id));
      const targets = [
        ...map.warps.map((w) => ({ name: 'door', x: w.x, y: w.y, far: false })),
        ...others.map((n) => ({ name: n.id, x: n.x, y: n.y, far: !!n.talkAcrossCounter })),
        ...(map.bgEvents ?? []).map((b) => ({ name: 'sign', x: b.x, y: b.y, far: false })),
        ...(items[mapId]?.itemBalls ?? []).map((i: { x: number; y: number }) => ({ name: 'item', x: i.x, y: i.y, far: false })),
      ];
      const reaches = (seen: Set<string>, t: { name: string; x: number; y: number; far: boolean }) =>
        (t.name === 'door' && seen.has(`${t.x},${t.y}`)) ||
        DIRS.some(([, dx, dy]) => seen.has(`${t.x + dx},${t.y + dy}`) || (t.far && seen.has(`${t.x + 2 * dx},${t.y + 2 * dy}`)));
      const starts: [number, number][] = map.warps.map((w) => [w.x, w.y]);
      for (let x = 0; x < map.width; x++) starts.push([x, 0], [x, map.height - 1]);
      for (let y = 0; y < map.height; y++) starts.push([0, y], [map.width - 1, y]);
      // People who were already there do not count as walls: they may be story gates.
      for (const s of starts.filter(([x, y]) => walkable(map, x, y) && !mine.has(`${x},${y}`))) {
        const before = flood(s, new Set());
        const after = flood(s, mine);
        const lost = [...before].filter((k) => !after.has(k) && !mine.has(k));
        if (lost.length) problems.push(`${mapId}: from ${s} lose ${lost.slice(0, 5)}`);
        for (const t of targets) if (reaches(before, t) && !reaches(after, t)) problems.push(`${mapId}: from ${s} lose ${t.name} ${t.x},${t.y}`);
      }
      for (const n of added[mapId]) {
        if (map.warps.some((w) => w.x === n.x && w.y === n.y)) problems.push(`${mapId}: ${n.id} stands on a warp`);
        if (others.some((o) => o.x === n.x && o.y === n.y)) problems.push(`${mapId}: ${n.id} stands on another person`);
      }
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});
