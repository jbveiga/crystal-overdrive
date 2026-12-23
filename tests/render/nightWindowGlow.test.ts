import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { Container, Graphics, Texture } from 'pixi.js';
import type { MapData } from '../../src/types/game';
import { followsClock } from '../../src/world/map/clockMaps';
import { OverworldTileLayerRenderer } from '../../src/render/OverworldTileLayerRenderer';

const ROOT = path.resolve(__dirname, '../..');
const WORLD_MAPS_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const TILE_SIZE = 32;

const MART_SIGN_TILES = new Set(['jt_18_19_17_17', 'jt_m_18_19_17_17']);

function loadPaletteMap(tilesetName: string): string[] {
  const txt = fs.readFileSync(
    path.join(RAW_DIR, `gfx__tilesets__${tilesetName}_palette_map.asm`),
    'utf8'
  );
  const pals: string[] = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/tilepal\s+\d+,\s*(.+)/);
    if (m) {
      const items = m[1]
        .split(';')[0]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      pals.push(...items);
    }
  }
  return pals;
}

function renderAndCountGlows(map: MapData, isNight: boolean): Array<{ x: number; y: number; tileName: string }> {
  const mapContainer = new Container();
  OverworldTileLayerRenderer.renderMapChunk({
    map,
    offsetTileX: 0,
    offsetTileY: 0,
    isNight,
    tileSize: TILE_SIZE,
    tileTextures: new Map<string, Texture>(),
    waterAnimFrames: new Map(),
    waterAnimStep: 0,
    mapContainer,
    animatedWaterSprites: [],
    isClockMap: true,
    resolveTileTexture: () => Texture.WHITE,
  });

  const glows: Array<{ x: number; y: number; tileName: string }> = [];
  for (const child of mapContainer.children) {
    // Whirlpools are wrapped in a Container; night glow rects are direct Graphics children.
    if (child instanceof Graphics) {
      const b = child.bounds;
      const tx = Math.floor(b.minX / TILE_SIZE);
      const ty = Math.floor(b.minY / TILE_SIZE);
      const tileName = map.tileMap?.[ty * map.width + tx] ?? '';
      glows.push({ x: tx, y: ty, tileName });
    }
  }
  mapContainer.destroy({ children: true });
  return glows;
}

describe('night glow overlay on clock maps', () => {
  const worldMaps = JSON.parse(fs.readFileSync(WORLD_MAPS_PATH, 'utf8')) as MapData[];
  const clockMaps = worldMaps.filter((m) => followsClock(m.id));

  it('draws no glow on any roof, park gate, or port water tile across all 76 clock maps', () => {
    expect(clockMaps.length).toBe(76);

    const expectedSignMaps = new Map<string, number>();
    const unexpectedGlows: string[] = [];

    for (const map of clockMaps) {
      const tileMap = map.tileMap || [];
      let signCount = 0;
      for (const t of tileMap) {
        if (MART_SIGN_TILES.has(t)) signCount++;
      }
      if (signCount > 0) expectedSignMaps.set(map.id, signCount);

      const nightGlows = renderAndCountGlows(map, true);
      const dayGlows = renderAndCountGlows(map, false);

      expect(dayGlows.length).toBe(0);
      expect(nightGlows.length).toBe(signCount);

      for (const g of nightGlows) {
        if (!MART_SIGN_TILES.has(g.tileName)) {
          unexpectedGlows.push(`${map.id} (${g.x},${g.y}): ${g.tileName}`);
        }
      }
    }

    expect(unexpectedGlows).toEqual([]);
    // Specifically confirm Route 39 (user screenshot) has zero night glow rects.
    const route39 = clockMaps.find((m) => m.id === 'route_39');
    expect(route39).toBeDefined();
    expect(renderAndCountGlows(route39!, true)).toEqual([]);

    // Confirm all 7 maps with Poké Mart signs still keep their glow.
    expect([...expectedSignMaps.keys()].sort()).toEqual([
      'azalea_town',
      'blackthorn_city',
      'cherrygrove_city',
      'ecruteak_city',
      'goldenrod_city',
      'olivine_city',
      'violet_city',
    ]);
  });

  it('matches pokecrystal palette maps: old substring patterns on clock maps are ROOF/RED/WATER, not YELLOW windows', () => {
    const palMaps: Record<string, string[]> = {
      johto: loadPaletteMap('johto'),
      johto_modern: loadPaletteMap('johto_modern'),
      kanto: loadPaletteMap('kanto'),
      battle_tower_outside: loadPaletteMap('battle_tower_outside'),
      park: loadPaletteMap('park'),
      port: loadPaletteMap('port'),
    };

    const legacyPatterns = ['10_11', '11_12', '18_19'];
    const nonSignTiles = new Set<string>();
    for (const map of clockMaps) {
      for (const t of map.tileMap || []) {
        if (!t || MART_SIGN_TILES.has(t)) continue;
        if (legacyPatterns.some((p) => t.includes(p))) nonSignTiles.add(t);
      }
    }

    expect(nonSignTiles.size).toBeGreaterThan(0);

    for (const tileName of nonSignTiles) {
      let tileset: string;
      let rest: string;
      if (tileName.startsWith('jt_m_')) {
        tileset = 'johto_modern';
        rest = tileName.slice(5);
      } else if (tileName.startsWith('jt_')) {
        tileset = 'johto';
        rest = tileName.slice(3);
      } else if (tileName.startsWith('bto_')) {
        tileset = 'battle_tower_outside';
        rest = tileName.slice(4);
      } else if (tileName.startsWith('kt_')) {
        tileset = 'kanto';
        rest = tileName.slice(3);
      } else if (tileName.startsWith('park_')) {
        tileset = 'park';
        rest = tileName.slice(5);
      } else if (tileName.startsWith('in_port_')) {
        tileset = 'port';
        rest = tileName.slice(8);
      } else {
        throw new Error(`Unexpected clock-map tile prefix: ${tileName}`);
      }

      const hexParts = rest.split('_').slice(0, 4);
      const pals = palMaps[tileset];
      for (const h of hexParts) {
        const idx = parseInt(h, 16);
        expect(pals[idx]).not.toBe('YELLOW');
      }
    }
  });
});
