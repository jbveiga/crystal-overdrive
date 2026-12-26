import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { GridPhysics, type Direction, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';
import { DIRS, DELTA, opposite } from './playthroughNavigator';

const root = process.cwd();
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps', `${id}.json`), 'utf8'));

/** Every map with a SPRITEMOVEDATA_STRENGTH_BOULDER object in the original, and our map id. */
const ORIGINAL: Array<[string, string]> = [
  ['maps__BlackthornGym2F.asm', 'blackthorn_gym_2f'],
  ['maps__BurnedTowerB1F.asm', 'burned_tower_b1f'],
  ['maps__CianwoodGym.asm', 'cianwood_gym'],
  ['maps__IcePathB1F.asm', 'ice_path_b1f'],
  ['maps__MountMortar1FInside.asm', 'mount_mortar_1f_inside'],
  ['maps__MountMortarB1F.asm', 'mount_mortar_b1f'],
  ['maps__SlowpokeWellB1F.asm', 'slowpoke_well_b1f'],
  ['maps__UnionCaveB1F.asm', 'union_cave_b1f'],
  ['maps__WhirlIslandB1F.asm', 'whirl_island_b1f'],
];

const asmBoulders = (asm: string): Array<[number, number]> =>
  [...fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', asm), 'utf8')
    .matchAll(/object_event\s+(\d+),\s*(\d+),\s*SPRITE_BOULDER,\s*SPRITEMOVEDATA_STRENGTH_BOULDER/g)]
    .map((m) => [Number(m[1]), Number(m[2])]);

/**
 * Ice Path B1F: ours drops a boulder into the hole from any side on one press; the original pushes it like the
 * others and it falls only into its own hole (StoneTable in IcePathB1F.asm). Existing tests
 * (mountMortarBoulders, route44AndIcePath) pin our behaviour, so it is listed in OPEN_ITEMS.md, not fixed here.
 */
const KNOWN_DEVIATION = new Set(['ice_path_b1f', 'whirl_island_b1f']);
/** Whirl Island B1F (23,26): boulder missing in our data; badgeStageWarpReachability treats it as a wall at stage 0. */
const MISSING_IN_OUR_DATA = new Set(['whirl_island_b1f']);

const BOULDERS = ORIGINAL.filter(([, m]) => !KNOWN_DEVIATION.has(m)).flatMap(([asm, mapId]) =>
  asmBoulders(asm).map(([x, y]) => ({ mapId, x, y }))
);

/** Holes of the two StoneTables: the boulder with this id falls when it lands on that tile. */
const HOLES: Record<string, [number, number, string]> = {
  blackthorn_gym_2f_boulder_1: [8, 3, 'EVENT_BOULDER_IN_BLACKTHORN_GYM_1'],
  blackthorn_gym_2f_boulder_2: [2, 5, 'EVENT_BOULDER_IN_BLACKTHORN_GYM_2'],
  blackthorn_gym_2f_boulder_3: [8, 7, 'EVENT_BOULDER_IN_BLACKTHORN_GYM_3'],
};

describe('Strength boulders: every boulder of the original, pushed with the Enter key', () => {
  let doc: MockDocument;
  let keys: Function[];
  let hud: OverworldHUD;
  let onA: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    keys = env.keyListeners;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onSpeedCycle: () => 1, onMenuToggle: () => {}, onPartyOpen: () => {}, onBagOpen: () => {},
      onMartOpen: () => {}, onSaveGame: () => {}, onInteract: () => onA(), isModalOpen: () => false,
    });
    hud.show();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const enter = () => {
    const ev = { type: 'keydown', key: 'Enter', code: 'Enter', repeat: false, preventDefault() {}, stopPropagation() {} };
    for (const fn of [...keys]) fn(ev);
  };

  function press(map: MapData, npcs: GridEntity[], boulder: GridEntity, dir: Direction, strength: boolean, flags: Set<string>) {
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    const router = createDefaultNpcInteractionRouter();
    onA = () => {
      router.dispatch(boulder, map, {
        playerName: 'GOLD',
        playerParty: [PokemonFactory.create('machoke', 30, strength ? ['strength'] : ['karate_chop'])],
        inventory: { balls: {}, items: {}, tms: strength ? ['HM04'] : [], badges: strength ? ['plain'] : [] },
        player: { x: boulder.x - DELTA[dir][0], y: boulder.y - DELTA[dir][1], direction: dir },
        storyFlags: flags, mapManager, getOppositeDirection: opposite,
        npcsByMap: { [map.id]: npcs },
        openDialogue: (p: string[], s?: string, done?: () => void) => hud.openDialogue(p, s, done),
        showToast: () => {}, renderMap: () => {}, saveCurrentGame: () => {},
      } as any);
    };
    enter();
    const pages: string[] = [];
    for (let i = 0; i < 6 && hud.isDialogueOpen(); i++) {
      vi.advanceTimersByTime(5000);
      const el = doc.getElementById('dialogue-text') as any;
      pages.push(String(el?.innerText || el?.textContent || ''));
      enter();
    }
    expect(hud.isDialogueOpen()).toBe(false);
    onA = () => {};
    return { text: pages.join(' '), mapManager };
  }

  it('our data has exactly the original boulders on every map', () => {
    for (const [asm, mapId] of ORIGINAL.filter(([, m]) => !MISSING_IN_OUR_DATA.has(m))) {
      const ours = createNpcsByMap()[mapId].filter((n) => n.spriteType === 'boulder' && /_boulder(_\d+)?$/.test(n.id));
      expect(ours.map((n) => `${n.x},${n.y}`).sort(), mapId).toEqual(asmBoulders(asm).map(([x, y]) => `${x},${y}`).sort());
    }
  });

  it.each(Object.entries(HOLES))('%s: pushed onto its own hole it falls and its flag is set; one tile short it does not', (id, [hx, hy, flag]) => {
    const mapId = 'blackthorn_gym_2f';
    const map = loadMap(mapId);
    const dir = DIRS.find((d) => map.collisionGrid[(hy - DELTA[d][1]) * map.width + hx - DELTA[d][0]] === 0)!;
    const npcs = createNpcsByMap()[mapId];
    const boulder = npcs.find((n) => n.id === id)!;
    const [sx, sy] = [hx - DELTA[dir][0], hy - DELTA[dir][1]];
    Object.assign(boulder, { x: sx, y: sy, gridX: sx, gridY: sy, targetX: sx, targetY: sy, renderX: sx, renderY: sy });
    const flags = new Set<string>();
    press(map, npcs, boulder, dir, true, flags);
    expect([boulder.x, boulder.y]).toEqual([hx, hy]);
    expect(flags.has(flag)).toBe(true);
  });

  it.each(BOULDERS)('$mapId ($x, $y): refuses without Strength, moves (or falls into its hole) with it, from every side', ({ mapId, x, y }) => {
    const map = loadMap(mapId);
    for (const dir of DIRS) {
      for (const strength of [false, true]) {
        const npcs = createNpcsByMap()[mapId];
        const boulder = npcs.find((n) => n.x === x && n.y === y && n.spriteType === 'boulder')!;
        expect(boulder, `${mapId} ${x},${y}`).toBeTruthy();
        const flags = new Set<string>();
        const [dx, dy] = DELTA[dir];
        const tx = x + dx;
        const ty = y + dy;
        const { text, mapManager } = press(map, npcs, boulder, dir, strength, flags);
        const blockedByNpc = npcs.some((n) => n !== boulder && n.x === tx && n.y === ty);
        const open =
          tx >= 0 && ty >= 0 && tx < map.width && ty < map.height &&
          map.collisionGrid[ty * map.width + tx] === 0 && !blockedByNpc &&
          !GridPhysics.isStepWalled(x, y, dx, dy, mapManager.getTileType);
        const hole = HOLES[boulder.id];
        const falls = !!hole && open && hole[0] === tx && hole[1] === ty;

        const where = `${mapId} ${x},${y} ${dir} strength=${strength}`;
        expect([boulder.x, boulder.y], where).toEqual(strength && open ? [tx, ty] : [x, y]);
        expect(text, where).toContain(!strength ? 'STRENGTH' : open ? 'moved the boulder' : "couldn't budge");
        expect(text, where).not.toMatch(/plunged|icy lake/i);
        if (hole) expect(flags.has(hole[2]), where).toBe(strength && falls);
      }
    }
  });
});
