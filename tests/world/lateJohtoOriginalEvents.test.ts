/**
 * Olivine City to Blackthorn City: every person, trainer and sign added from the original maps,
 * reached with real key presses through the real NPC router and field dispatcher.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createOriginalLateJohtoNpcs } from '../../src/world/npcs/originalLateJohtoNpcs';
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

const added = createOriginalLateJohtoNpcs();
const addedList = Object.entries(added).flatMap(([mapId, list]) => list.map((npc) => ({ mapId, npc })));
const addedSet = new Set(addedList.map((a) => a.npc.id));

const TRANSMITTER =
  '12,4 13,4 14,4 15,4 16,4 17,4 12,5 17,5 12,6 17,6 12,7 17,7 12,8 17,8 12,9 13,9 14,9 15,9 16,9 17,9';
const SIGNS: Record<string, string> = {
  olivine_tims_house: '0,1 1,1', blackthorn_emys_house: '0,1 1,1', route_27_sandstorm_house: '0,1 1,1',
  route_39_farmhouse: '0,1 1,1', cianwood_lugia_speech_house: '0,1 1,1', route_26_heal_house: '0,1 1,1',
  cianwood_pharmacy: '0,1 1,1', lake_of_rage_hidden_power_house: '0,1 1,1', lake_of_rage_magikarp_house: '0,1 1,1',
  move_deleters_house: '0,1 1,1',
  blackthorn_city: '34,24 17,13 7,31 21,3 5,25 16,29 22,29', dragons_den_b1f: '18,24',
  team_rocket_base_b1f: '20,11 21,11 6,1 24,1 24,5 8,15 22,15',
  team_rocket_base_b2f: TRANSMITTER,
  team_rocket_base_b3f: '10,1 11,1 12,1 13,1 4,13 5,13 6,13 7,13',
};
const signList = Object.entries(SIGNS).flatMap(([mapId, s]) =>
  s.split(' ').map((p) => ({ mapId, x: Number(p.split(',')[0]), y: Number(p.split(',')[1]) }))
);

/** jumpstd texts (data/text/std_text.asm), which the map files only name. */
const STD_TEXT = [
  'POKéMON magazines… POKéMON PAL,', 'POKéMON HANDBOOK, POKéMON GRAPH…', 'A whole collection of POKéMON picture books!',
  "It's full of difficult books.", 'For All Your POKéMON Needs', 'POKéMON MART', 'Heal Your POKéMON! POKéMON CENTER',
  'TEAM ROCKET OATH', 'Steal POKéMON for profit!', 'Exploit POKéMON for profit!', 'All POKéMON exist for the glory of TEAM ROCKET!',
];

// Punctuation, spaces and line-break hyphens are ignored.
const letters = (s: string) => s.replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/<PLAY(ER|_G)>/g, 'GOLD').replace(/[^A-Za-zé0-9]/g, '');
const originalText = letters(
  fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw'))
    .filter((f) => /^maps__.*\.asm$/.test(f))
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
  for (const [direction, dx, dy] of DIRS) {
    const px = x - dx;
    const py = y - dy;
    if (walkable(map, px, py) && !taken.has(`${px},${py}`)) return { x: px, y: py, direction };
  }
  return null;
}

/** Presses Z like the player until the dialogue closes; returns every page shown. Mirrors main.ts handleInteract. */
function playerTalks(map: MapData, stand: { x: number; y: number; direction: Direction }, flags: Set<string>, badges: string[] = [], defeatedTrainers = new Set<string>()) {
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
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(map.id);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const ctx: any = {
    player, mapManager, storyFlags: flags, playerName: 'GOLD', playerParty: [], defeatedTrainers, openDialogue,
    inventory: { badges, items: {}, tms: [] },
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

const read = (mapId: string, x: number, y: number, flags = new Set<string>(), badges: string[] = []) => {
  const map = readMap(mapId);
  const stand = standAt(map, x, y, flags);
  return stand ? playerTalks(map, stand, flags, badges).talk() : [];
};

describe('Original Olivine-to-Blackthorn people, signs', () => {
  it('every added person says the original text when the player presses Z next to them; trainers battle first', () => {
    expect([addedList.length, addedList.filter((a) => a.npc.action === 'TRAINER_BATTLE').length, signList.length]).toEqual([17, 6, 63]);
    const problems: string[] = [];
    for (const { mapId, npc } of addedList) {
      const label = `${mapId} ${npc.id}`;
      const map = readMap(mapId);
      const stand = standAt(map, npc.x, npc.y);
      if (!stand) {
        problems.push(`${label}: no tile to talk from`);
        continue;
      }
      const game = playerTalks(map, stand, new Set());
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
      // As in the original, the STILL twin covers this shelf.
      if (mapId === 'cianwood_lugia_speech_house' && x === 0) continue;
      // Some tiles are covered by a hideout character until the hideout is cleared.
      const now = read(mapId, x, y);
      const shown = now.length ? now : read(mapId, x, y, new Set(['rocket_base_generator_cleared']));
      if (mapId === 'team_rocket_base_b2f' && !now.length) continue; // checked cleared below
      if (!shown.length || !shown.every(isOriginal)) problems.push(`${mapId} ${x},${y}: ${JSON.stringify(shown)}`);
    }
    vi.unstubAllGlobals();
    expect(problems).toEqual([]);
  });

  it('the hideout grunts leave and the transmitter falls silent once the hideout is cleared', () => {
    const cleared = () => new Set(['rocket_base_generator_cleared']);
    const hideout = addedList.filter((a) => a.npc.id.startsWith('hideout_'));
    expect(hideout.length).toBe(4);
    for (const { mapId, npc } of hideout) {
      expect(getNpcsForMap(mapId, new Set()).some((n) => n.id === npc.id), npc.id).toBe(true);
      expect(getNpcsForMap(mapId, cleared()).some((n) => n.id === npc.id), npc.id).toBe(false);
    }
    for (const p of TRANSMITTER.split(' ')) {
      const [x, y] = p.split(',').map(Number);
      const shown = read('team_rocket_base_b2f', x, y, cleared());
      expect(shown, p).toEqual(['The radio transmitter has finally', 'stopped its evil broadcast.']);
      expect(shown.every(isOriginal)).toBe(true);
    }
    vi.unstubAllGlobals();
  });

  it('Lea and Pia are one battle: after Lea is beaten, Pia only talks', () => {
    const map = readMap('dragons_den_b1f');
    const defeated = new Set<string>();
    const lea = playerTalks(map, standAt(map, 4, 17)!, new Set(), [], defeated);
    lea.talk();
    expect(lea.triggerBattle).toHaveBeenCalledTimes(1);
    const pia = playerTalks(map, standAt(map, 4, 18)!, new Set(), [], defeated);
    expect(pia.talk()).toEqual(["We'll tell on you.", 'MASTER will be angry with you.']);
    expect(pia.triggerBattle).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('the Cianwood Poké Center gym guide congratulates after Chuck', () => {
    for (const [flags, badges] of [[['chuck_defeated'], []], [[], ['storm']]] as const) {
      const shown = read('cianwood_poke_center', 5, 3, new Set(flags), [...badges]);
      expect(shown).toEqual(['GOLD! You won!', 'I could tell by looking at you!']);
    }
    vi.unstubAllGlobals();
  });

  it('the added people leave every door, person, sign and item as reachable as before, in every story state', () => {
    const problems: string[] = [];
    const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8')).byMap;
    for (const flags of [new Set<string>(), new Set(['rocket_base_generator_cleared'])]) {
      for (const mapId of Object.keys(added)) {
        const map = readMap(mapId);
        const mine = new Set(getNpcsForMap(mapId, flags).filter((n) => addedSet.has(n.id)).map((n) => `${n.x},${n.y}`));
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
        const others = (npcsByMap[mapId] ?? []).filter((n) => !addedSet.has(n.id));
        const targets = [
          ...map.warps.map((w) => ({ name: 'door', x: w.x, y: w.y, far: false })),
          ...others.map((n) => ({ name: n.id, x: n.x, y: n.y, far: !!n.talkAcrossCounter })),
          // The original's twin stands in front of the 0,1 shelf.
          ...(map.bgEvents ?? []).filter((b) => !(mapId === 'cianwood_lugia_speech_house' && b.x === 0)).map((b) => ({ name: 'sign', x: b.x, y: b.y, far: false })),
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
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});
