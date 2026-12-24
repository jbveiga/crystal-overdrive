/**
 * Pallet, Viridian, Pewter, Cerulean, Saffron and Celadon area events against the original maps:
 * every moved/added NPC and every added bgEvent reached with real KeyZ presses through
 * OverworldTouchAndKeyController, the NPC router and FieldObstacleDispatcher.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap, getNpcsForMap } from '../../src/world/npcData';
import { createOriginalKantoTownNpcs } from '../../src/world/npcs/originalKantoTownNpcs';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { KANTO_TOWN_POKEMON_CRIES } from '../../src/world/interactions/KantoTownPokemonInteractions';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { BattleController } from '../../src/battle/BattleController';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

const POWER = 'EVENT_RESTORED_POWER_TO_KANTO';

/** mapId, npcId, original [x, y] */
const MOVED_NPCS: Array<[string, string, number, number]> = [
  ['celadon_city', 'celadon_city_gramps_1', 14, 16],
  ['oaks_lab', 'oaks_lab_oak', 4, 2],
  ['mr_psychics_house', 'mr_psychic', 5, 3],
  ['copycats_house_2f', 'copycats_doduo', 6, 4],
  ['saffron_gym', 'saffron_gym_guide', 9, 14],
];

const ADDED = Object.entries(createOriginalKantoTownNpcs()).flatMap(([mapId, list]) =>
  list.map((npc) => ({ mapId, npc }))
);

const column = (x: number, ys: number[]): Array<[number, number]> => ys.map((y) => [x, y]);
const ROWS = [6, 7, 8, 9, 10, 11];
const MACHINES: Array<[number, number]> = [
  ...column(1, ROWS),
  ...column(6, [6, 7, 8, 10, 11]),
  ...column(7, ROWS),
  ...column(12, ROWS),
  ...column(13, ROWS),
  ...column(18, [6, 7, 9, 10, 11]),
];

const DIRS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

function pressZAt(mapId: string, x: number, y: number, flags: Set<string> = new Set(), items: Record<string, number> = {}) {
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, flags);
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  let stand: { x: number; y: number; direction: Direction } | null = null;
  // Distance 2 is talking across a counter.
  for (const distance of [1, 2]) {
    for (const [direction, dx, dy] of DIRS) {
      const px = x - dx * distance;
      const py = y - dy * distance;
      const counterOk = distance === 1 || people.some((n) => n.x === x && n.y === y && n.talkAcrossCounter);
      if (!stand && counterOk && walkable(map, px, py) && !taken.has(`${px},${py}`)) stand = { x: px, y: py, direction };
    }
  }
  if (!stand) return null;

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });
  const shown: string[] = [];
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const router = createDefaultNpcInteractionRouter();
  const player = { ...stand };
  const openMart = vi.fn();
  const noop = vi.fn();
  const ctx: any = {
    player,
    mapManager,
    storyFlags: flags,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: new Set(),
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      shown.push(...pages);
      done?.();
    },
    openMart,
    inventory: { badges: [], items, tms: [], keyItems: items.coin_case ? ['coin_case'] : [] },
    npcsByMap: {},
    audioManager: { playSfx: () => {} },
    missionManager: { checkStoryFlags: noop, completeMission: noop, startMission: noop },
    overworldItemManager: new OverworldItemManager(),
    saveCurrentGame: () => {},
    showToast: noop,
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  let dispatched: string | undefined;
  let bgHandled = false;
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => false,
    advanceDialogue: () => {},
    onInteract: () => {
      const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
      let target = people.find((n) => n.x === player.x + dx && n.y === player.y + dy);
      target ??= people.find((n) => n.talkAcrossCounter && n.x === player.x + 2 * dx && n.y === player.y + 2 * dy);
      if (target) {
        dispatched = target.id;
        // A person with no registered handler just says their lines, as main.ts does.
        if (!router.dispatch(target, map, ctx)) ctx.openDialogue(target.pages ?? [], target.speaker);
      } else {
        bgHandled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, player.x + dx, player.y + dy);
      }
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { dispatched, bgHandled, shown, openMart };
}

describe('Kanto town events match the original maps', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('every moved NPC stands on its original walkable tile and answers KeyZ', () => {
    for (const [mapId, npcId, x, y] of MOVED_NPCS) {
      const npc = (npcsByMap[mapId] ?? []).find((n) => n.id === npcId);
      expect([npc?.x, npc?.y], npcId).toEqual([x, y]);
      expect(walkable(readMap(mapId), x, y), npcId).toBe(true);
      const result = pressZAt(mapId, x, y);
      expect(result?.dispatched, npcId).toBe(npcId);
      expect(result?.shown.length, npcId).toBeGreaterThan(0);
    }
  });

  it('every added NPC answers KeyZ with its original line, and Pokémon cry', () => {
    expect(ADDED.length).toBe(14);
    const cry = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    for (const { mapId, npc } of ADDED) {
      expect(walkable(readMap(mapId), npc.x, npc.y), npc.id).toBe(true);
      cry.mockClear();
      const result = pressZAt(mapId, npc.x, npc.y, new Set([POWER]));
      expect(result?.dispatched, npc.id).toBe(npc.id);
      expect(result?.shown, npc.id).toEqual(npc.pages);
      const species = KANTO_TOWN_POKEMON_CRIES[npc.id];
      expect(cry.mock.calls, npc.id).toEqual(species ? [[species]] : []);
    }
    expect(Object.keys(KANTO_TOWN_POKEMON_CRIES).every((id) => ADDED.some((a) => a.npc.id === id))).toBe(true);
  });

  it('the Magnet Train lass and teacher only appear once power is restored', () => {
    const ids = (flags: string[]) => getNpcsForMap('saffron_magnet_train_station', new Set(flags)).map((n) => n.id);
    expect(ids([])).not.toContain('saffron_train_station_lass');
    expect(ids([])).not.toContain('saffron_train_station_teacher');
    expect(ids([POWER])).toEqual(expect.arrayContaining(['saffron_train_station_lass', 'saffron_train_station_teacher']));
  });

  it('every elevator button, vending machine, soda can and gym statue answers KeyZ', () => {
    const signs: Array<[string, number, number, string]> = [
      ...[1, 2, 3, 4, 5, 6].map((n): [string, number, number, string] => [`celadon_dept_store_${n}f`, 3, 0, 'elevator button']),
      ['celadon_game_corner', 6, 9, "It's empty!"],
      ['saffron_gym', 8, 15, 'LEADER: SABRINA'],
    ];
    for (const [mapId, x, y, phrase] of signs) {
      const result = pressZAt(mapId, x, y);
      expect(result?.bgHandled, `${mapId}@${x},${y}`).toBe(true);
      expect(result?.shown.join(' '), `${mapId}@${x},${y}`).toContain(phrase);
    }
    // The original Super Nerd stands at (9,2), in front of the second machine.
    expect(pressZAt('celadon_dept_store_6f', 9, 1)).toBeNull();
    for (const x of [8, 10, 11]) {
      const result = pressZAt('celadon_dept_store_6f', x, 1);
      expect(result?.bgHandled, `vending ${x}`).toBe(true);
      expect(result?.openMart, `vending ${x}`).toHaveBeenCalledTimes(1);
    }
  });

  it('every Game Corner machine checks coins, then the Coin Case, as the original does', () => {
    expect(MACHINES.length).toBe(34);
    for (const [x, y] of MACHINES) {
      const at = `machine ${x},${y}`;
      const press = (items: Record<string, number>) => pressZAt('celadon_game_corner', x, y, new Set(), items)?.shown;
      // An original patron stands or sits in front of these five.
      if (['1,8', '7,10', '12,7', '13,10', '18,7'].includes(`${x},${y}`)) {
        expect(press({}), at).toBeUndefined();
        continue;
      }
      expect(press({}), at).toEqual(['You have no coins.']);
      expect(press({ coins: 50 }), at).toEqual(["You don't have a COIN CASE."]);
      expect(press({ coins: 50, coin_case: 1 })?.[0], at).toMatch(/slot machine|card flip/i);
    }
  });
});
