import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { Direction } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';

const root = path.resolve(__dirname, '../..');
const raw = (file: string) => fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', file));
const allMaps: MapData[] = JSON.parse(
  fs.readFileSync(path.join(root, 'public/assets/data/world_maps.json'), 'utf8')
);
const outside = allMaps.find((m) => m.id === 'battle_tower_outside')!;
const isWalkableCode = (c: number) => c === 0 || c === 2;

/** Tile-name prefix -> original tileset, for the prefixes that are not `in_<tileset>`. */
const PREFIX_TILESET: Record<string, string> = {
  jt: 'johto',
  jt_m: 'johto_modern',
  kt: 'kanto',
  park: 'park',
  bto: 'battle_tower_outside',
};

/** True when all four 8x8 tiles are $14 and the original tileset colours $14 as water. */
function isWaterTile(name: string): boolean {
  if (name === 'water') return true;
  const match = /^(.+?)_14_14_14_14/.exec(name);
  if (!match) return false;
  const tileset = PREFIX_TILESET[match[1]] ?? match[1].replace(/^in_/, '');
  const palettes = raw(`gfx__tilesets__${tileset}_palette_map.asm`)
    .toString()
    .split('\n')
    .filter((line) => line.trim().startsWith('tilepal 0,'))
    .flatMap((line) => line.replace(/.*tilepal 0,/, '').split(',').map((s) => s.trim()));
  return palettes[0x14] === 'WATER';
}

/**
 * Walkable cells drawn as open water that are not fixed here (see OPEN_ITEMS.md):
 * - national_park: the fountain; park_collision.asm marks blocks $33/$3f LONG_GRASS.
 * - union_cave_b2f: the Friday Lapras cell, opened on purpose by the map generator.
 */
const KNOWN_WALKABLE_WATER = [
  'national_park 16,18',
  'national_park 16,19',
  'national_park 19,18',
  'national_park 19,19',
  'union_cave_b2f 11,31',
];

describe('walkable cells are never drawn as water (every map in world_maps.json)', () => {
  it('only the listed cells are walkable water', () => {
    const found: string[] = [];
    const cache = new Map<string, boolean>();
    for (const map of allMaps) {
      (map.tileMap ?? []).forEach((name, i) => {
        if (!isWalkableCode(map.collisionGrid[i])) return;
        if (!cache.has(name)) cache.set(name, isWaterTile(name));
        if (cache.get(name)) found.push(`${map.id} ${i % map.width},${Math.floor(i / map.width)}`);
      });
    }
    expect(found.sort()).toEqual(KNOWN_WALKABLE_WATER);
  });
});

describe('Battle Tower Outside is drawn from TILESET_BATTLE_TOWER_OUTSIDE', () => {
  const blk = raw('maps__BattleTowerOutside.blk');
  const meta = raw('data__tilesets__battle_tower_outside_metatiles.bin');
  const collisions = raw('data__tilesets__battle_tower_outside_collision.asm')
    .toString()
    .split('\n')
    .filter((line) => line.trim().startsWith('tilecoll'))
    .map((line) =>
      line
        .split(';')[0]
        .replace('tilecoll', '')
        .split(',')
        .map((s) => s.trim())
        .map((t) => (/^(FLOOR|DOOR|WARP_CARPET_DOWN)$/.test(t) ? 0 : t === 'TALL_GRASS' ? 2 : 1))
    );

  it('matches the original blocks cell by cell, in art and collision', () => {
    const warps = new Set((outside.warps ?? []).map((w) => `${w.x},${w.y}`));
    const wrong: string[] = [];
    for (let y = 0; y < outside.height; y++) {
      for (let x = 0; x < outside.width; x++) {
        const block = blk[(y >> 1) * (outside.width / 2) + (x >> 1)];
        const quad = (y % 2) * 2 + (x % 2);
        const start = (y % 2) * 8 + (x % 2) * 2;
        const hex = [0, 1, 4, 5]
          .map((o) => meta[block * 16 + start + o].toString(16).padStart(2, '0'))
          .join('_');
        const name = outside.tileMap![y * outside.width + x];
        if (name.replace(/_ci$/, '') !== `bto_${hex}`) wrong.push(`art ${x},${y} ${name}`);
        const expected = warps.has(`${x},${y}`) ? 0 : collisions[block][quad];
        if (outside.collisionGrid[y * outside.width + x] !== expected) wrong.push(`collision ${x},${y}`);
        if (!fs.existsSync(path.join(root, 'public/assets/tiles', `${name}.png`))) wrong.push(`missing ${name}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it.each([8, 9])('arrow keys walk column %i from the gate to the tower door and back', (column) => {
    const listeners: Record<string, ((e: unknown) => void)[]> = {};
    const globals = globalThis as unknown as Record<string, unknown>;
    const previousWindow = globals.window;
    globals.window = {
      addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
    };
    try {
      const controller = new OverworldTouchAndKeyController({
        rootElement: { querySelector: () => null } as unknown as HTMLElement,
        isDialogueOpen: () => false,
        isVisible: () => true,
      });
      controller.initDOM();
      const key = (type: 'keydown' | 'keyup', code: string) =>
        listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: () => {} }));

      const player: GridEntity = {
        id: 'player', x: column, y: 20, targetX: column, targetY: 20, renderX: column, renderY: 20,
        direction: 'UP', isMoving: false, isJumping: false, progress: 0, isPlayer: true,
      };
      const walk = (code: string, goalY: number) => {
        key('keydown', code);
        for (let tick = 0; tick < 200 && !(player.y === goalY && !player.isMoving); tick++) {
          // Let go once the last step has started, or the held key chains into one more.
          if (player.targetY === goalY) key('keyup', code);
          const held: Direction | null = controller.getHeldDirection();
          GridPhysics.updateEntity(
            player,
            0.05,
            held,
            (x, y) => isWalkableCode(outside.collisionGrid[y * outside.width + x]),
            (x, y) => outside.collisionGrid[y * outside.width + x]
          );
        }
        key('keyup', code);
        expect([player.x, player.y]).toEqual([column, goalY]);
      };

      walk('ArrowUp', 9);
      walk('ArrowDown', 20);
    } finally {
      globals.window = previousWindow;
    }
  });
});
