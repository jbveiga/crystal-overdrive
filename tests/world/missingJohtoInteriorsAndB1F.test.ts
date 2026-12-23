import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap } from '../../src/world/npcData';
import { DEPT_STORE_FLOORS } from '../../src/ui/DeptStoreElevatorUI';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';
import { getGoldenrodExpansionInteractions } from '../../src/world/interactions/GoldenrodExpansionInteractions';
import type { MapData } from '../../src/types/game';
import type { InteractionContext } from '../../src/world/interactions/NpcInteractionRouter';

const ROOT = path.resolve(__dirname, '../..');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const TILES_DIR = path.join(ROOT, 'public/assets/tiles');
const BUNDLE_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');

const NEW_MAPS: Array<{
  id: string;
  width: number;
  height: number;
  expectedNpcCount: number;
}> = [
  { id: 'ecruteak_lugia_speech_house', width: 8, height: 8, expectedNpcCount: 2 },
  { id: 'goldenrod_happiness_rater', width: 8, height: 8, expectedNpcCount: 3 },
  { id: 'goldenrod_pp_speech_house', width: 8, height: 8, expectedNpcCount: 2 },
  { id: 'ilex_forest_azalea_gate', width: 10, height: 8, expectedNpcCount: 2 },
  { id: 'goldenrod_dept_store_b1f', width: 20, height: 18, expectedNpcCount: 4 },
];

const DOOR_PAIRS: Array<{
  fromMap: string;
  fromX: number;
  fromY: number;
  toMap: string;
  toX: number;
  toY: number;
}> = [
  // Ecruteak Lugia Speech House
  { fromMap: 'ecruteak_city', fromX: 5, fromY: 21, toMap: 'ecruteak_lugia_speech_house', toX: 3, toY: 7 },
  { fromMap: 'ecruteak_lugia_speech_house', fromX: 3, fromY: 7, toMap: 'ecruteak_city', toX: 5, toY: 21 },
  { fromMap: 'ecruteak_lugia_speech_house', fromX: 4, fromY: 7, toMap: 'ecruteak_city', toX: 5, toY: 21 },
  // Goldenrod Happiness Rater
  { fromMap: 'goldenrod_city', fromX: 31, fromY: 21, toMap: 'goldenrod_happiness_rater', toX: 2, toY: 7 },
  { fromMap: 'goldenrod_happiness_rater', fromX: 2, fromY: 7, toMap: 'goldenrod_city', toX: 31, toY: 21 },
  { fromMap: 'goldenrod_happiness_rater', fromX: 3, fromY: 7, toMap: 'goldenrod_city', toX: 31, toY: 21 },
  // Goldenrod PP Speech House
  { fromMap: 'goldenrod_city', fromX: 33, fromY: 9, toMap: 'goldenrod_pp_speech_house', toX: 2, toY: 7 },
  { fromMap: 'goldenrod_pp_speech_house', fromX: 2, fromY: 7, toMap: 'goldenrod_city', toX: 33, toY: 9 },
  { fromMap: 'goldenrod_pp_speech_house', fromX: 3, fromY: 7, toMap: 'goldenrod_city', toX: 33, toY: 9 },
  // Ilex Forest <-> Azalea Gate
  { fromMap: 'ilex_forest', fromX: 3, fromY: 42, toMap: 'ilex_forest_azalea_gate', toX: 0, toY: 4 },
  { fromMap: 'ilex_forest', fromX: 3, fromY: 43, toMap: 'ilex_forest_azalea_gate', toX: 0, toY: 5 },
  { fromMap: 'ilex_forest_azalea_gate', fromX: 0, fromY: 4, toMap: 'ilex_forest', toX: 3, toY: 42 },
  { fromMap: 'ilex_forest_azalea_gate', fromX: 0, fromY: 5, toMap: 'ilex_forest', toX: 3, toY: 43 },
  { fromMap: 'ilex_forest_azalea_gate', fromX: 9, fromY: 4, toMap: 'azalea_town', toX: 2, toY: 10 },
  { fromMap: 'ilex_forest_azalea_gate', fromX: 9, fromY: 5, toMap: 'azalea_town', toX: 2, toY: 11 },
  { fromMap: 'azalea_town', fromX: 2, fromY: 10, toMap: 'ilex_forest_azalea_gate', toX: 9, toY: 4 },
  { fromMap: 'azalea_town', fromX: 2, fromY: 11, toMap: 'ilex_forest_azalea_gate', toX: 9, toY: 5 },
  // Goldenrod Dept. Store B1F <-> Underground Warehouse & Elevator
  { fromMap: 'goldenrod_underground_warehouse', fromX: 18, fromY: 1, toMap: 'goldenrod_dept_store_b1f', toX: 17, toY: 2 },
  { fromMap: 'goldenrod_dept_store_b1f', fromX: 17, fromY: 2, toMap: 'goldenrod_underground_warehouse', toX: 18, toY: 1 },
  { fromMap: 'goldenrod_dept_store_b1f', fromX: 9, fromY: 4, toMap: 'goldenrod_dept_store_elevator', toX: 1, toY: 5 },
  { fromMap: 'goldenrod_dept_store_b1f', fromX: 10, fromY: 4, toMap: 'goldenrod_dept_store_elevator', toX: 2, toY: 5 },
];

function readMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8')) as MapData;
}

describe('Missing Johto Interiors & Goldenrod Dept. Store B1F', () => {
  const bundle = JSON.parse(fs.readFileSync(BUNDLE_PATH, 'utf8')) as MapData[];
  const bundleById = new Map(bundle.map((m) => [m.id, m]));
  const npcsByMap = createNpcsByMap();

  it.each(NEW_MAPS)(
    'validates map structure, tiles, BGM, and bundle presence for $id',
    ({ id, width, height, expectedNpcCount }) => {
      const map = readMap(id);
      expect(map.id).toBe(id);
      expect(map.width).toBe(width);
      expect(map.height).toBe(height);
      expect(map.collisionGrid.length).toBe(width * height);
      expect(map.tileMap?.length).toBe(width * height);
      expect(bundleById.has(id)).toBe(true);
      expect(MAP_BGM_TABLE[id]).toBeTruthy();

      for (const tile of map.tileMap ?? []) {
        expect(fs.existsSync(path.join(TILES_DIR, `${tile}.png`)), `Missing tile ${tile}.png`).toBe(true);
      }

      const npcs = npcsByMap[id] ?? [];
      expect(npcs.length).toBe(expectedNpcCount);
      for (const npc of npcs) {
        const cell = map.collisionGrid[npc.y * map.width + npc.x];
        expect([0, 2]).toContain(cell);
      }
    }
  );

  it.each(DOOR_PAIRS)(
    'walks through real warp $fromMap ($fromX,$fromY) -> $toMap ($toX,$toY)',
    ({ fromMap, fromX, fromY, toMap, toX, toY }) => {
      const manager = new MapManager();
      const src = readMap(fromMap);
      const dst = readMap(toMap);
      manager.registerMap(src);
      manager.registerMap(dst);
      manager.setCurrentMap(fromMap);

      const warp = manager.checkWarp({ x: fromX, y: fromY });
      expect(warp).toBeTruthy();
      expect(warp?.targetMapId).toBe(toMap);
      expect(warp?.targetX).toBe(toX);
      expect(warp?.targetY).toBe(toY);

      const targetCell = dst.collisionGrid[toY * dst.width + toX];
      expect([0, 2]).toContain(targetCell);
    }
  );

  it('points Goldenrod Dept Store Elevator B1F to goldenrod_dept_store_b1f', () => {
    const b1f = DEPT_STORE_FLOORS.find((f) => f.id === 'b1f');
    expect(b1f?.mapId).toBe('goldenrod_dept_store_b1f');
  });

  it('verifies Goldenrod Dept Store B1F Layout 1 opening at (10,8) is walkable', () => {
    const map = readMap('goldenrod_dept_store_b1f');
    for (const [x, y] of [
      [10, 8],
      [11, 8],
      [10, 9],
      [11, 9],
    ]) {
      expect(map.collisionGrid[y * map.width + x]).toBe(0);
    }
  });

  it.each([
    [255, 'It looks really happy! It must love you a lot.'],
    [250, 'It looks really happy! It must love you a lot.'],
    [249, 'I get the feeling that it really trusts you.'],
    [200, 'I get the feeling that it really trusts you.'],
    [199, "It's friendly toward you. It looks sort of happy."],
    [150, "It's friendly toward you. It looks sort of happy."],
    [149, "It's quite cute."],
    [100, "It's quite cute."],
    [99, "You should treat it better. It's not used to you."],
    [50, "You should treat it better. It's not used to you."],
    [49, "It doesn't seem to like you at all. It looks mean."],
    [0, "It doesn't seem to like you at all. It looks mean."],
  ])('rates lead Pokémon friendship %i with canonical pokecrystal line', (friendship, expectedLine) => {
    const entry = getGoldenrodExpansionInteractions().find((i) =>
      i.actions?.includes('GOLDENROD_HAPPINESS_RATER')
    );
    expect(entry).toBeDefined();

    let capturedPages: string[] = [];
    const ctx = {
      playerParty: [{ speciesId: 'pikachu', name: 'Pikachu', nickname: 'SPARKY', friendship }],
      openDialogue: (pages: string[]) => {
        capturedPages = pages;
      },
    } as unknown as InteractionContext;

    const npc = npcsByMap.goldenrod_happiness_rater.find(
      (n) => n.id === 'goldenrod_happiness_rater_teacher'
    )!;
    const handled = entry!.handler(npc, readMap('goldenrod_happiness_rater'), ctx);
    expect(handled).toBe(true);
    expect(capturedPages).toContain('Oh? Let me see your SPARKY…');
    expect(capturedPages).toContain(expectedLine);
  });
});
