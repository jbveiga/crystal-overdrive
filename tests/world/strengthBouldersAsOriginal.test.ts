import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap, applyMapNpcStoryMutations, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';
import { DIRS, DELTA, opposite } from './playthroughNavigator';

const root = process.cwd();
const asmPath = (f: string) => path.join(root, 'scripts/pokecrystal_raw', f);
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps', `${id}.json`), 'utf8'));

/** Every map with SPRITE_BOULDER objects in the original (any movement type) and our map id. */
const ALL_ORIGINAL: Array<[string, string]> = [
  ['maps__BlackthornGym2F.asm', 'blackthorn_gym_2f'],
  ['maps__BurnedTowerB1F.asm', 'burned_tower_b1f'],
  ['maps__CianwoodGym.asm', 'cianwood_gym'],
  ['maps__IcePathB1F.asm', 'ice_path_b1f'],
  ['maps__IcePathB2FMahoganySide.asm', 'ice_path_b2f_mahogany_side'],
  ['maps__MountMortar1FInside.asm', 'mount_mortar_1f_inside'],
  ['maps__MountMortarB1F.asm', 'mount_mortar_b1f'],
  ['maps__SlowpokeWellB1F.asm', 'slowpoke_well_b1f'],
  ['maps__UnionCaveB1F.asm', 'union_cave_b1f'],
  ['maps__WhirlIslandB1F.asm', 'whirl_island_b1f'],
];

const asmBoulders = (asm: string) =>
  [...fs.readFileSync(asmPath(asm), 'utf8').matchAll(
    /object_event\s+(\d+),\s*(\d+),\s*SPRITE_BOULDER,\s*(\w+),.*?,\s*(\w+),\s*(-1|\w+)\s*$/gm
  )].map((m) => ({ x: Number(m[1]), y: Number(m[2]), move: m[3], flag: m[5] }));

const isBoulderNpc = (n: { spriteType?: string; id: string }) =>
  n.spriteType === 'boulder' && /_boulder(_\d+)?$/.test(n.id);

describe('Boulders as the original: every SPRITE_BOULDER object, no more and no fewer', () => {
  it.each(ALL_ORIGINAL)('%s → %s has exactly the original boulders', (asm, mapId) => {
    const ours = createNpcsByMap()[mapId].filter(isBoulderNpc).map((n) => `${n.x},${n.y}`).sort();
    expect(ours).toEqual(asmBoulders(asm).map((b) => `${b.x},${b.y}`).sort());
  });

  it('no other map of ours has a Strength boulder the original lacks', () => {
    const known = new Set(ALL_ORIGINAL.map(([, m]) => m));
    const extra = Object.entries(createNpcsByMap())
      .filter(([mapId, npcs]) => !known.has(mapId) && npcs.some((n) => isBoulderNpc(n) && n.action === 'STRENGTH_BOULDER'))
      .map(([mapId]) => mapId);
    expect(extra).toEqual([]);
  });

  it('the Strength boulders (moving type) are the ones our game lets the player push', () => {
    for (const [asm, mapId] of ALL_ORIGINAL) {
      const original = asmBoulders(asm);
      const pushable = original.filter((b) => b.move === 'SPRITEMOVEDATA_STRENGTH_BOULDER').length;
      const ours = createNpcsByMap()[mapId].filter(
        (n) => isBoulderNpc(n) && !n.id.startsWith('ice_path_b2f_boulder_')
      ).length;
      expect(ours, mapId).toBe(pushable);
    }
  });
});

describe('Ice Path: the four boulders on B2F appear only when the matching B1F boulder fell', () => {
  const b2f = asmBoulders('maps__IcePathB2FMahoganySide.asm');
  it.each(b2f.map((b, i) => ({ ...b, n: i + 1 })))('B2F boulder $n at ($x,$y)', ({ n, flag }) => {
    expect(flag).toBe(`EVENT_BOULDER_IN_ICE_PATH_${n}A`);
    const npcs = createNpcsByMap();
    const onB1 = npcs.ice_path_b1f.find((x) => x.id === `ice_path_b1f_boulder_${n}`)!;
    const onB2 = npcs.ice_path_b2f_mahogany_side.find((x) => x.id === `ice_path_b2f_boulder_${n}`)!;
    const fresh = new Set<string>();
    const fallen = new Set<string>([`EVENT_BOULDER_IN_ICE_PATH_${n}`]);
    expect(isNpcActiveForStoryFlags(onB1.id, fresh)).toBe(true);
    expect(isNpcActiveForStoryFlags(onB2.id, fresh)).toBe(false);
    expect(isNpcActiveForStoryFlags(onB1.id, fallen)).toBe(false);
    expect(isNpcActiveForStoryFlags(onB2.id, fallen)).toBe(true);
  });
});

describe('Boulders go back to their start when the map is entered again (original: objects reload)', () => {
  it.each(ALL_ORIGINAL.filter(([, m]) => m !== 'ice_path_b2f_mahogany_side'))('%s', (_asm, mapId) => {
    const npcs = createNpcsByMap();
    const boulders = npcs[mapId].filter(isBoulderNpc);
    const start = boulders.map((b) => [b.x, b.y]);
    for (const b of boulders) Object.assign(b, { x: b.x + 1, y: b.y, gridX: b.x + 1, targetX: b.x + 1, renderX: b.x + 1 });
    applyMapNpcStoryMutations(mapId, npcs[mapId], new Set<string>(), new Set<string>());
    expect(boulders.map((b) => [b.x, b.y])).toEqual(start);
    expect(boulders.every((b) => b.renderX === b.x && b.gridX === b.x)).toBe(true);
  });
});

describe('Ice Path B2F boulders: A says the original text, from every side, through the Enter key', () => {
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

  const text = fs
    .readFileSync(asmPath('maps__IcePathB2FMahoganySide.asm'), 'utf8')
    .match(/IcePathB2FMahoganySideBoulderText:\s*text "([^"]*)"\s*line "([^"]*)"/)!;
  const original = `${text[1]} ${text[2]}`.replace(/\s+/g, ' ');

  it.each([1, 2, 3, 4])('boulder %i', (n) => {
    const map = loadMap('ice_path_b2f_mahogany_side');
    const npcs = createNpcsByMap().ice_path_b2f_mahogany_side;
    const boulder = npcs.find((x) => x.id === `ice_path_b2f_boulder_${n}`)!;
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    const router = createDefaultNpcInteractionRouter();
    for (const dir of DIRS) {
      const flags = new Set<string>();
      onA = () => {
        router.dispatch(boulder, map, {
          playerName: 'GOLD',
          playerParty: [PokemonFactory.create('machoke', 30, ['strength'])],
          inventory: { balls: {}, items: {}, tms: ['HM04'], badges: ['plain'] },
          player: { x: boulder.x - DELTA[dir][0], y: boulder.y - DELTA[dir][1], direction: dir },
          storyFlags: flags, mapManager, getOppositeDirection: opposite,
          npcsByMap: { [map.id]: npcs },
          openDialogue: (p: string[], s?: string, done?: () => void) => hud.openDialogue(p, s, done),
          showToast: () => {}, renderMap: () => {}, saveCurrentGame: () => {},
        } as any);
      };
      const ev = { type: 'keydown', key: 'Enter', code: 'Enter', repeat: false, preventDefault() {}, stopPropagation() {} };
      for (const fn of [...keys]) fn(ev);
      vi.advanceTimersByTime(5000);
      const shown = String((doc.getElementById('dialogue-text') as any)?.innerText || '');
      expect(shown.replace(/\s+/g, ' ')).toContain(original);
      expect(flags.has('BIKEFLAGS_STRENGTH_ACTIVE')).toBe(false);
      for (let i = 0; i < 4 && hud.isDialogueOpen(); i++) for (const fn of [...keys]) fn(ev);
    }
  });
});
