/**
 * Dataset parity test for "Johto map events pass 4":
 * compares our NPC, trainer, and item-ball coordinates/facing/sight ranges directly against
 * scripts/pokecrystal_raw/maps__*.asm across every map touched or verified in this task,
 * and exercises real Z-key player interaction with the added Goldenrod Dept. Store Roof Super Nerd.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap, npcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { Direction, MapData, OverworldItemsDataset } from '../../src/types/game';
import overworldItemsJson from '../../public/assets/data/overworld_items.json';
import { SKIPPED_EVENTS } from './originalMapEventsSkips';

const skippedKeys = new Set(SKIPPED_EVENTS.flatMap((s) => s.keys.map((k) => `${s.mapId}|${k}`)));

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const overworldItems = overworldItemsJson as unknown as OverworldItemsDataset;

interface OrigObj {
  x: number;
  y: number;
  sprite: string;
  moveData: string;
  objectType: string;
  sight: number;
  script: string;
  eventFlag: string;
}

function parseObjectEvents(asmFile: string): OrigObj[] {
  const txt = fs.readFileSync(path.join(RAW_DIR, asmFile), 'utf8');
  const out: OrigObj[] = [];
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(
      /^\s*object_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*-?\d+,\s*-?\d+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([A-Z0-9_]+),\s*(\d+),\s*([A-Za-z0-9_]+),\s*(-1|[A-Z0-9_]+)/
    );
    if (!m) continue;
    out.push({
      x: Number(m[1]),
      y: Number(m[2]),
      sprite: m[3],
      moveData: m[4],
      objectType: m[5],
      sight: Number(m[6]),
      script: m[7],
      eventFlag: m[8],
    });
  }
  return out;
}

const STANDING_DIR: Record<string, Direction> = {
  SPRITEMOVEDATA_STANDING_UP: 'UP',
  SPRITEMOVEDATA_STANDING_DOWN: 'DOWN',
  SPRITEMOVEDATA_STANDING_LEFT: 'LEFT',
  SPRITEMOVEDATA_STANDING_RIGHT: 'RIGHT',
};

const DIRS: Array<[Direction, number, number]> = [
  ['UP', 0, -1],
  ['DOWN', 0, 1],
  ['LEFT', -1, 0],
  ['RIGHT', 1, 0],
];

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));

/** Simulates a player pressing Z to talk/read on (x, y) from (px, py) facing direction. */
function pressZAt(
  map: MapData,
  px: number,
  py: number,
  direction: Direction,
  flags: Set<string>
): string[] {
  const listeners: Array<(e: unknown) => void> = [];
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      if (type === 'keydown') listeners.push(fn);
    },
  });

  const shown: string[] = [];
  let queue: string[] = [];
  let done: (() => void) | undefined;
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(map.id);
  const router = createDefaultNpcInteractionRouter();
  const ctx: any = {
    player: { x: px, y: py, direction },
    mapManager,
    storyFlags: flags,
    playerName: 'GOLD',
    playerParty: [],
    defeatedTrainers: new Set<string>(),
    overworldItemManager: new OverworldItemManager(),
    openDialogue: (pages: string[], _speaker?: string, onComplete?: () => void) => {
      queue = [...pages];
      done = onComplete;
      if (queue.length) shown.push(queue[0]);
    },
    saveCurrentGame: () => {},
    showToast: () => {},
    triggerBattle: () => {},
    buildTrainerTeamInstances: () => [],
    handleTrainerDefeatRewards: () => {},
    getOppositeDirection: (d: Direction) => d,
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
    onInteract: () => {
      const [, dx, dy] = DIRS.find((d) => d[0] === direction)!;
      const target = getNpcsForMap(map.id, flags).find((n) => n.x === px + dx && n.y === py + dy);
      if (target) router.dispatch(target, map, ctx);
      else FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, px + dx, py + dy);
    },
  } as any);
  (controller as any).setupControls();

  const pressZ = () => listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  pressZ();
  for (let i = 0; i < 20 && queue.length; i++) pressZ();
  vi.unstubAllGlobals();
  return shown;
}

describe('Johto map events pass 4 dataset parity (scripts/pokecrystal_raw/maps__*.asm)', () => {
  const MAP_CHECKS: Array<{ mapId: string; asmFile: string }> = [
    { mapId: 'route_30', asmFile: 'maps__Route30.asm' },
    { mapId: 'fast_ship_cabins_se_sse_captains_cabin', asmFile: 'maps__FastShipCabins_SE_SSE_CaptainsCabin.asm' },
    { mapId: 'dragons_den_b1f', asmFile: 'maps__DragonsDenB1F.asm' },
    { mapId: 'radio_tower_2f', asmFile: 'maps__RadioTower2F.asm' },
    { mapId: 'team_rocket_base_b2f', asmFile: 'maps__TeamRocketBaseB2F.asm' },
    { mapId: 'team_rocket_base_b3f', asmFile: 'maps__TeamRocketBaseB3F.asm' },
    { mapId: 'tin_tower_1f', asmFile: 'maps__TinTower1F.asm' },
    { mapId: 'union_cave_1f', asmFile: 'maps__UnionCave1F.asm' },
    { mapId: 'union_cave_b1f', asmFile: 'maps__UnionCaveB1F.asm' },
    { mapId: 'union_cave_b2f', asmFile: 'maps__UnionCaveB2F.asm' },
    { mapId: 'goldenrod_dept_store_roof', asmFile: 'maps__GoldenrodDeptStoreRoof.asm' },
  ];

  it.each(MAP_CHECKS)(
    'matches original NPC and trainer coordinates, facing, and sight on $mapId',
    ({ mapId, asmFile }) => {
      const origObjs = parseObjectEvents(asmFile);
      const ourNpcs = npcsByMap[mapId] ?? [];
      const ourItems = overworldItems.byMap[mapId]?.itemBalls ?? [];

      const byCoord = (x: number, y: number) => ourNpcs.filter((n) => n.x === x && n.y === y);

      for (const o of origObjs) {
        // Skip entries already tracked in originalMapEventsSkips.ts (hidden-at-new-game / cutscene-only / sale-off).
        if (skippedKeys.has(`${mapId}|obj:npc@${o.x},${o.y}`)) continue;
        // Skip Fast Ship captain on non-walkable wall tile (3,25) (in originalMapEventsBaseline.json) and alternate-voyage overlapping tiles.
        if (mapId === 'fast_ship_cabins_se_sse_captains_cabin' && o.x === 3 && o.y === 25) continue;
        if (mapId === 'fast_ship_cabins_se_sse_captains_cabin' && o.eventFlag === 'EVENT_FAST_SHIP_PASSENGERS_WESTBOUND' && o.x === 5 && o.y === 5) continue;
        if (mapId === 'fast_ship_cabins_se_sse_captains_cabin' && o.eventFlag === 'EVENT_FAST_SHIP_PASSENGERS_EASTBOUND' && o.x === 5 && o.y === 5) continue;
        // Item balls & fruit trees live in overworld_items.json.
        if (o.objectType === 'OBJECTTYPE_ITEMBALL' || o.script === 'DragonsDenB1FDragonFangScript') {
          expect(
            ourItems.some((b) => b.x === o.x && b.y === o.y),
            `${mapId} missing item ball ${o.script} at (${o.x},${o.y})`
          ).toBe(true);
          continue;
        }
        if (o.sprite === 'SPRITE_FRUIT_TREE') continue;

        const matches = byCoord(o.x, o.y);
        expect(matches.length, `${mapId} missing original object ${o.script} at (${o.x},${o.y})`).toBeGreaterThanOrEqual(1);

        if (o.objectType === 'OBJECTTYPE_TRAINER') {
          const trainer = matches.find((n) => n.action === 'TRAINER_BATTLE');
          if (trainer) {
            expect(trainer.visionRange, `${mapId} ${o.script} visionRange`).toBe(o.sight);
            const expectedDir = STANDING_DIR[o.moveData];
            if (expectedDir) expect(trainer.direction, `${mapId} ${o.script} direction`).toBe(expectedDir);
          }
        }
      }
    }
  );

  it('verifies all named Johto pass 4 entries at their exact canonical coordinates', () => {
    // Route 30 Joey
    const joey = npcsByMap.route_30?.find((n) => n.id === 'youngster_joey');
    expect(joey).toMatchObject({ x: 2, y: 28, direction: 'RIGHT', visionRange: 3 });

    // Fast Ship Twins Meg & Peg
    const meg = npcsByMap.fast_ship_cabins_se_sse_captains_cabin?.find((n) => n.id === 'fast_ship_twin_meg');
    const peg = npcsByMap.fast_ship_cabins_se_sse_captains_cabin?.find((n) => n.id === 'fast_ship_twin_peg');
    expect(meg).toMatchObject({ x: 2, y: 4, direction: 'DOWN', visionRange: 1 });
    expect(peg).toMatchObject({ x: 3, y: 4, direction: 'DOWN', visionRange: 1 });

    // Dragon's Den B1F Dragon Fang
    const fang = overworldItems.byMap.dragons_den_b1f?.itemBalls?.find((b) => b.itemId === 'dragon_fang');
    expect(fang).toMatchObject({ x: 35, y: 16, eventFlag: 'EVENT_DRAGONS_DEN_B1F_DRAGON_FANG' });

    // Radio Tower 2F Black Belts & Buena
    const r2f = npcsByMap.radio_tower_2f ?? [];
    expect(r2f.find((n) => n.id === 'radio_tower_2f_black_belt_blocks_stairs')).toMatchObject({ x: 0, y: 1, direction: 'DOWN' });
    expect(r2f.find((n) => n.id === 'after_tower_black_belt')).toMatchObject({ x: 1, y: 1, direction: 'DOWN' });
    expect(r2f.find((n) => n.id === 'buena')).toMatchObject({ x: 14, y: 5, direction: 'RIGHT' });

    // Rocket Base B2F Voltorbs (both sides) & B3F Lance
    const b2f = npcsByMap.team_rocket_base_b2f ?? [];
    for (const [x, y] of [[7, 5], [7, 7], [7, 9], [22, 5], [22, 7], [22, 9]]) {
      expect(b2f.some((n) => n.x === x && n.y === y), `Rocket Base B2F Voltorb at (${x},${y})`).toBe(true);
    }
    expect(npcsByMap.team_rocket_base_b3f?.find((n) => n.id === 'hideout_b3f_lance')).toMatchObject({ x: 25, y: 14, direction: 'DOWN' });

    // Tin Tower 1F Raikou & Entei
    const tt = npcsByMap.tin_tower_1f ?? [];
    expect(tt.find((n) => n.id === 'tin_tower_1f_raikou')).toMatchObject({ x: 7, y: 9 });
    expect(tt.find((n) => n.id === 'tin_tower_1f_entei')).toMatchObject({ x: 12, y: 9 });
  });

  it('Goldenrod Dept. Store Roof Super Nerd stands at (14,6) with canonical dialogue and hides during EVENT_GOLDENROD_SALE_ON', () => {
    const map = readMap('goldenrod_dept_store_roof');
    const noSale = new Set<string>();
    const saleOn = new Set<string>(['EVENT_GOLDENROD_SALE_ON']);

    const nerd = getNpcsForMap('goldenrod_dept_store_roof', noSale).find((n) => n.id === 'roof_super_nerd');
    expect(nerd).toMatchObject({ x: 14, y: 6, direction: 'RIGHT', spriteType: 'super_nerd' });
    expect(getNpcsForMap('goldenrod_dept_store_roof', saleOn).some((n) => n.id === 'roof_super_nerd')).toBe(false);
    expect(getNpcsForMap('goldenrod_dept_store_roof', saleOn).some((n) => n.id === 'roof_twin')).toBe(false);

    // Real Z-key interaction from (13, 6) facing RIGHT talks to Super Nerd.
    const nerdPages = pressZAt(map, 13, 6, 'RIGHT', noSale);
    expect(nerdPages).toEqual(['Oh, wow!', 'Will you quit bothering me?']);

    // When a sale is on, Super Nerd leaves so the player can read Binoculars 3 at (15, 6) from (14, 6).
    const signPages = pressZAt(map, 14, 6, 'RIGHT', saleOn);
    expect(signPages.join(' ')).toContain('MAGIKARP');
  });
});
