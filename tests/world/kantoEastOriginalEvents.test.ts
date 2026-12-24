/**
 * The rest of Kanto against the original maps: every moved and added NPC stands on its original tile,
 * can be walked to from the map's entrances, and answers a real KeyZ press through
 * OverworldTouchAndKeyController and the NPC router.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createOriginalKantoEastNpcs } from '../../src/world/npcs/originalKantoEastNpcs';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { KANTO_EAST_POKEMON_CRIES } from '../../src/world/interactions/KantoTownPokemonInteractions';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { BattleController } from '../../src/battle/BattleController';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));

/** Flags under which every moved NPC is present. */
const FLAGS = ['EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM'];

/** mapId, npcId, original [x, y] */
const MOVED: Array<[string, string, number, number]> = [
  ['route_1', 'route_1_youngster_0', 4, 12],
  ['route_4', 'route_4_lass_1', 9, 8],
  ['route_5_cleanse_tag_house', 'route_5_cleanse_tag_grandma', 2, 5],
  ['route_17', 'route_17_biker_charles', 6, 80],
  ['route_24', 'route_24_rocket_grunt', 8, 7],
  ['route_25', 'route_25_misty', 46, 9],
  ['route_25', 'route_25_misty_date', 46, 10],
  ['route_25', 'route_25_camper_lloyd', 25, 4],
];

const ADDED = Object.entries(createOriginalKantoEastNpcs()).flatMap(([mapId, list]) =>
  list.map((npc) => ({ mapId, npc }))
);

const DIRS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];
const walkable = (m: MapData, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.width && y < m.height && [0, 2].includes(m.collisionGrid[y * m.width + x]);

/** Tiles walkable from any warp or map edge; ledges and water count as walls. */
function reachable(map: MapData, taken: Set<string>): Set<string> {
  const queue: Array<[number, number]> = (map.warps ?? []).map((w) => [w.x, w.y]);
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if ((x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1) && walkable(map, x, y)) queue.push([x, y]);
    }
  }
  const seen = new Set(queue.map(([x, y]) => `${x},${y}`));
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    for (const [, dx, dy] of DIRS) {
      const key = `${x + dx},${y + dy}`;
      if (!seen.has(key) && !taken.has(key) && walkable(map, x + dx, y + dy)) {
        seen.add(key);
        queue.push([x + dx, y + dy]);
      }
    }
  }
  return seen;
}

function pressZAt(mapId: string, x: number, y: number, flags: Set<string>) {
  const map = readMap(mapId);
  const people = getNpcsForMap(mapId, flags);
  const taken = new Set(people.map((n) => `${n.x},${n.y}`));
  const open = reachable(map, taken);
  const side = DIRS.find(([, dx, dy]) => open.has(`${x - dx},${y - dy}`) && !taken.has(`${x - dx},${y - dy}`));
  if (!side) return null;

  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
  });
  const shown: string[] = [];
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const router = createDefaultNpcInteractionRouter();
  const player = { x: x - side[1], y: y - side[2], direction: side[0] };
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
    openChoiceDialogue: (pages: string[], _speaker?: string, _onChoice?: (choice: 'YES' | 'NO') => void) => {
      shown.push(...pages);
    },
    inventory: { badges: [], items: {}, tms: [], keyItems: [] },
    npcsByMap: { [mapId]: people },
    audioManager: { playSfx: () => {} },
    saveCurrentGame: noop,
    showToast: noop,
    renderMap: noop,
    buildTrainerTeamInstances: () => [],
    triggerBattle: noop,
    getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
  };
  let dispatched: string | undefined;
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => false,
    advanceDialogue: () => {},
    onInteract: () => {
      const [, dx, dy] = DIRS.find((d) => d[0] === player.direction)!;
      const target = people.find((n) => n.x === player.x + dx && n.y === player.y + dy);
      if (!target) return;
      dispatched = target.id;
      // A person with no registered handler just says their lines, as main.ts does.
      if (!router.dispatch(target, map, ctx)) ctx.openDialogue(target.pages ?? [], target.speaker);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return { dispatched, shown, ctx };
}

describe('Rest-of-Kanto events match the original maps', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('every moved NPC stands on its original tile, is reachable and answers KeyZ', () => {
    for (const [mapId, npcId, x, y] of MOVED) {
      const npc = getNpcsForMap(mapId, new Set(FLAGS)).find((n) => n.id === npcId);
      expect([npc?.x, npc?.y], npcId).toEqual([x, y]);
      expect(walkable(readMap(mapId), x, y), npcId).toBe(true);
      const result = pressZAt(mapId, x, y, new Set(FLAGS));
      expect(result?.dispatched, npcId).toBe(npcId);
      expect(result?.shown.length, npcId).toBeGreaterThan(0);
    }
  });

  it('every added NPC is reachable, answers KeyZ with its line, and Pokémon cry', () => {
    expect(ADDED.length).toBe(5);
    const cry = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    for (const { mapId, npc } of ADDED) {
      expect(walkable(readMap(mapId), npc.x, npc.y), npc.id).toBe(true);
      cry.mockClear();
      const result = pressZAt(mapId, npc.x, npc.y, new Set());
      expect(result?.dispatched, npc.id).toBe(npc.id);
      expect(result?.shown, npc.id).toEqual(npc.pages);
      const species = KANTO_EAST_POKEMON_CRIES[npc.id];
      expect(cry.mock.calls, npc.id).toEqual(species ? [[species]] : []);
    }
  });

  it('the Clefairy doll leaves as soon as the Lost Item is handed over', () => {
    const flags = new Set(['quest_copycat_doll']);
    const guy = getNpcsForMap('pokemon_fan_club', flags).find((n) => n.id === 'fan_club_clefairy_guy')!;
    const result = pressZAt('pokemon_fan_club', guy.x, guy.y, flags);
    expect(flags.has('got_lost_item_clefairy_doll')).toBe(true);
    const ids = (list: Array<{ id: string }>) => list.map((n) => n.id);
    expect(ids(result!.ctx.npcsByMap.pokemon_fan_club)).not.toContain('pokemon_fan_club_clefairy_doll');
    expect(ids(getNpcsForMap('pokemon_fan_club', flags))).not.toContain('pokemon_fan_club_clefairy_doll');
  });
});
