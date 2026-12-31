/**
 * New Bark Town to Ecruteak City: every person, trainer, sign added from the original maps,
 * reached with real key presses through the real NPC router and field dispatcher.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalEarlyJohtoNpcs } from '../../src/world/npcs/originalEarlyJohtoNpcs';
import { getNpcsForMap, npcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const added = createOriginalEarlyJohtoNpcs();
const addedList = Object.entries(added).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
const addedSet = new Set(addedList.map((a) => a.npc));

const SIGNS: Record<string, string> = {
  goldenrod_bill_house: '0,1 1,1', charcoal_kiln: '1,1', dance_theater: '5,6 6,6', day_care: '0,1 1,1',
  ecruteak_city: '24,27 30,21', goldenrod_dept_store_1f: '14,0', goldenrod_dept_store_2f: '14,0',
  goldenrod_dept_store_3f: '14,0', goldenrod_dept_store_4f: '14,0', goldenrod_dept_store_5f: '14,0',
  goldenrod_dept_store_6f: '14,0', goldenrod_dept_store_roof: '15,3 15,5 15,6 3,0', goldenrod_game_corner: '12,1',
  goldenrod_happiness_rater: '0,1 1,1', goldenrod_name_rater: '0,1 1,1', goldenrod_pp_speech_house: '0,1 1,1',
  goldenrod_underground: '19,6', kurts_house: '8,0 9,0 5,1 2,1 3,1', ruins_of_alph_aerodactyl_chamber: '2,3 5,3',
  ruins_of_alph_ho_oh_chamber: '2,3 5,3',
  ruins_of_alph_inner_chamber:
    '2,3 5,3 8,3 14,3 17,3 2,8 5,8 8,8 11,8 14,8 17,8 2,13 17,13 2,18 5,18 8,18 11,18 14,18 17,18 2,24 5,24 8,24 11,24 14,24 17,24',
  ruins_of_alph_kabuto_chamber: '2,3 5,3', ruins_of_alph_omanyte_chamber: '2,3 5,3', ruins_of_alph_research_center: '6,5',
};
const signList = Object.entries(SIGNS).flatMap(([mapId, s]) =>
  s.split(' ').map((p) => ({ mapId, x: Number(p.split(',')[0]), y: Number(p.split(',')[1]) }))
);

/** jumpstd bookshelf texts (data/text/std_text.asm), which the map files only name. */
const STD_TEXT = [
  'POKéMON magazines… POKéMON PAL,', 'POKéMON HANDBOOK, POKéMON GRAPH…', 'A whole collection of POKéMON picture books!',
  "It's full of difficult books.", 'There are many academic books.', 'Ancient Ruins… Mysteries of the Ancients…',
  // jumpstd PokecenterSignScript / MartSignScript
  'Heal Your POKéMON! POKéMON CENTER', 'For All Your POKéMON Needs', 'POKéMON MART',
];

// Punctuation, spaces and line-break hyphens are ignored.
const letters = (s: string) => s.replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/[^A-Za-zé0-9]/g, '');
const rawFiles = fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw')).filter((f) => /^maps__.*\.asm$/.test(f));
const originalText = letters(
  rawFiles
    .map((f) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', f), 'utf8'))
    .map((asm) => [...asm.matchAll(/^\s*(?:text|line|cont|para)\s+"(.*)"/gm)].map((m) => m[1].replace(/@/g, '')).join(' '))
    .join(' ')
);
const isOriginal = (page: string) => STD_TEXT.includes(page) || originalText.includes(letters(page));

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

/** A tile the player can stand on next to (x, y), facing it. */
function standAt(map: MapData, x: number, y: number, flags: Set<string> = new Set()) {
  const taken = new Set(getNpcsForMap(map.id, flags).map((n) => `${n.x},${n.y}`));
  for (const [direction, dx, dy] of [DIRS[0], DIRS[1], DIRS[2], DIRS[3]]) {
    const px = x - dx;
    const py = y - dy;
    if (walkable(map, px, py) && !taken.has(`${px},${py}`)) return { x: px, y: py, direction };
  }
  return null;
}

/** Presses Z like the player until the dialogue closes; returns every page shown. Mirrors main.ts handleInteract. */
function playerTalks(map: MapData, stand: { x: number; y: number; direction: Direction }, flags: Set<string>) {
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
  const defeatedTrainers = new Set<string>();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(map.id);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ctx: any = {
    player, mapManager, storyFlags: flags, playerName: 'GOLD', playerParty: [], defeatedTrainers, openDialogue,
    overworldItemManager: new OverworldItemManager(), saveCurrentGame: () => {}, showToast: () => {}, triggerBattle,
    buildTrainerTeamInstances: (t: GridEntity) => BattleController.buildTrainerTeamInstances(t),
    handleTrainerDefeatRewards: () => {}, getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  const onInteract = () => {
    const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
    const target = getNpcsForMap(map.id, flags).find((n) => n.x === player.x + dx && n.y === player.y + dy);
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
  return { talk, triggerBattle };
}

const TAKEOVER_FLAGS = () => new Set(['pryce_defeated']);

describe('Original early-Johto people, signs', () => {
  it('lists what was added', () => {
    expect(addedList.length).toBeGreaterThanOrEqual(70);
    expect(addedList.filter((a) => a.npc.action === 'TRAINER_BATTLE').length).toBeGreaterThanOrEqual(11);
    expect(signList.length).toBeGreaterThanOrEqual(60);
  });

  it('every added person says the original text when the player presses Z next to them; trainers battle first', () => {
    const problems: string[] = [];
    for (const { mapId, npc } of addedList) {
      const label = `${mapId} ${npc.id}`;
      const map = readMap(mapId);
      const flags = npc.id.startsWith('takeover_') ? TAKEOVER_FLAGS() : new Set<string>();
      const stand = standAt(map, npc.x, npc.y, flags);
      if (!stand) {
        problems.push(`${label}: no tile to talk from`);
        continue;
      }
      const game = playerTalks(map, stand, flags);
      const first = game.talk();
      if (npc.action === 'TRAINER_BATTLE') {
        const team = game.triggerBattle.mock.calls[0]?.[1]?.trainerTeam;
        if (team?.length !== npc.trainerTeam!.length) problems.push(`${label}: battle team ${team?.length}`);
        expect(first, label).toEqual(npc.challengePages);
        expect(game.talk(), label).toEqual(npc.pages);
        for (const p of [...npc.challengePages!, ...npc.defeatPages!, ...npc.pages!]) if (!isOriginal(p)) problems.push(`${label}: ${p}`);
      } else {
        expect(first, label).toEqual(npc.pages);
        for (const p of first) if (!isOriginal(p)) problems.push(`${label}: ${p}`);
      }
    }
    vi.unstubAllGlobals();
    expect(problems).toEqual([]);
  });

  it('takeover Rockets and their victims are only there during the Radio Tower takeover', () => {
    for (const { mapId, npc } of addedList.filter((a) => a.npc.id.startsWith('takeover_'))) {
      const present = (f: string[]) => getNpcsForMap(mapId, new Set(f)).some((n) => n.id === npc.id);
      expect([present([]), present(['pryce_defeated']), present(['pryce_defeated', 'radio_tower_liberated'])], npc.id).toEqual([false, true, false]);
    }
  });

  it('trainer parties match data/trainers/parties.asm', () => {
    const parties = fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw/data__trainers__parties.asm'), 'utf8');
    const flat = (s: string) => s.toLowerCase().replace(/_/g, '');
    const originals = parties
      .split(/\n\s*db -1[^\n]*\n/)
      .map((block) => [...block.matchAll(/^\s*db\s+(\d+),\s*([A-Z0-9_]+)/gm)].map((m) => `${flat(m[2])}:${m[1]}`).join(' '));
    for (const { npc } of addedList.filter((a) => a.npc.trainerTeam)) {
      const ours = npc.trainerTeam!.map((p) => `${p.speciesId}:${p.level}`).join(' ');
      expect(originals, `${npc.id} ${ours}`).toContain(ours);
    }
  });

  it('every added sign opens with the original text', () => {
    const problems: string[] = [];
    for (const { mapId, x, y } of signList) {
      const label = `${mapId} ${x},${y}`;
      const map = readMap(mapId);
      // Kurt stands in front of one of his own bookshelves until he leaves for the well, as in the original;
      // the rooftop Super Nerd stands at Binoculars 3 until a sale is on (EVENT_GOLDENROD_SALE_ON).
      const flags = new Set(
        mapId === 'kurts_house'
          ? ['EVENT_KURT_LEFT_FOR_WELL']
          : mapId === 'goldenrod_dept_store_roof'
            ? ['EVENT_GOLDENROD_SALE_ON']
            : []
      );
      const stand = standAt(map, x, y, flags);
      if (!stand) {
        problems.push(`${label}: no tile to read from`);
        continue;
      }
      const shown = playerTalks(map, stand, flags).talk();
      if (!shown.length || !shown.every(isOriginal)) problems.push(`${label}: ${JSON.stringify(shown)}`);
    }
    vi.unstubAllGlobals();
    expect(problems).toEqual([]);
  });

  it('the added people leave every door, person, sign and item as reachable as before, on every map they stand on', () => {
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
      const others = (npcsByMap[mapId] ?? []).filter((n) => !addedSet.has(n));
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
      for (const n of added[mapId]) if (map.warps.some((w) => w.x === n.x && w.y === n.y)) problems.push(`${mapId}: ${n.id} stands on a warp`);
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});
