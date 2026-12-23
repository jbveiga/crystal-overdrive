import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { GameClock } from '../../src/core/GameClock';
import { followsClock } from '../../src/world/map/clockMaps';
import {
  OverworldTodTextureCache,
  periodFolder,
  tileHasTodVariant,
} from '../../src/render/timeOfDayPalette';
import { OverworldRenderer } from '../../src/render/OverworldRenderer';
import { OverworldParticleAndVfxPool } from '../../src/render/OverworldParticleAndVfxPool';

const ROOT = path.resolve(__dirname, '../..');
const RAW = path.join(ROOT, 'scripts/pokecrystal_raw');
const TOD_DIR = path.join(ROOT, 'public/assets/tiles_tod');
const TILES_DIR = path.join(ROOT, 'public/assets/tiles');
const WORLD_MAPS_PATH = path.join(ROOT, 'public/assets/data/world_maps.json');

const BORDER_TILES = ['jt_1e_1f_2e_2f', 'jt_2e_2f_3e_3f'];
const UNUSED_OR_MERGED_AUTO_MAPS = new Set(['nationalparkbugcontest', 'safarizonebeta']);

function parsePaletteAutoMaps(): Set<string> {
  const asm = fs.readFileSync(path.join(RAW, 'data__maps__maps.asm'), 'utf8');
  const set = new Set<string>();
  for (const line of asm.split('\n')) {
    const m = line.match(/^\s*map\s+(\w+),(?:[^,]*,){5}\s*PALETTE_AUTO\b/);
    if (m) set.add(m[1].toLowerCase());
  }
  return set;
}

function parsePalLines(fileName: string): number[][][] {
  const rgb = (c: number[]) => c.map((v) => Math.round((v * 255) / 31));
  return fs
    .readFileSync(path.join(RAW, fileName), 'utf8')
    .split('\n')
    .filter((l) => /^\s*RGB /.test(l))
    .map((l) => {
      const nums = l
        .split(';')[0]
        .replace(/^\s*RGB /, '')
        .split(',')
        .map(Number);
      const colors: number[][] = [];
      for (let i = 0; i < nums.length; i += 3) {
        colors.push(rgb(nums.slice(i, i + 3)));
      }
      return colors;
    });
}

function readUniqueRgb(pngPath: string): Set<string> {
  const png = PNG.sync.read(fs.readFileSync(pngPath));
  const out = new Set<string>();
  for (let i = 0; i < png.data.length; i += 4) {
    out.add(`${png.data[i]},${png.data[i + 1]},${png.data[i + 2]}`);
  }
  return out;
}

describe('time-of-day colors (PALETTE_AUTO)', () => {
  it('followsClock matches every PALETTE_AUTO entry in scripts/pokecrystal_raw/data__maps__maps.asm across all 364 maps', () => {
    const autoMaps = parsePaletteAutoMaps();
    expect(autoMaps.size).toBe(78);

    const worldMaps = JSON.parse(fs.readFileSync(WORLD_MAPS_PATH, 'utf8')) as Array<{ id: string }>;
    expect(worldMaps.length).toBe(364);

    const matchedAuto: string[] = [];
    const mismatched: string[] = [];

    for (const m of worldMaps) {
      const normalized = m.id.replace(/_/g, '');
      const expected = autoMaps.has(normalized);
      const actual = followsClock(m.id);
      if (expected) matchedAuto.push(m.id);
      if (actual !== expected) mismatched.push(`${m.id}: expected ${expected}, got ${actual}`);
    }

    expect(mismatched).toEqual([]);
    expect(matchedAuto.length).toBe(autoMaps.size - UNUSED_OR_MERGED_AUTO_MAPS.size);

    for (const id of autoMaps) {
      if (UNUSED_OR_MERGED_AUTO_MAPS.has(id)) {
        expect(followsClock(id)).toBe(false);
      } else {
        expect(followsClock(id)).toBe(true);
      }
    }
  });

  it('matches original Crystal hour boundaries for every hour 0..23', () => {
    const clock = new GameClock();
    for (let hour = 0; hour < 24; hour++) {
      clock.setSimulatedHour(hour);
      const expected = hour >= 4 && hour < 10 ? 'MORNING' : hour >= 10 && hour < 18 ? 'DAY' : 'NIGHT';
      expect(clock.getTimeOfDay()).toBe(expected);
    }
    expect(periodFolder('MORNING')).toBe('morn');
    expect(periodFolder('DAY')).toBe('day');
    expect(periodFolder('NIGHT')).toBe('nite');
  });

  it('has generated tiles_tod PNGs for every tile used on every PALETTE_AUTO map', () => {
    const worldMaps = JSON.parse(fs.readFileSync(WORLD_MAPS_PATH, 'utf8')) as Array<{
      id: string;
      tileMap?: string[];
      overlayMap?: string[];
    }>;

    const clockTiles = new Set<string>(BORDER_TILES);
    for (const m of worldMaps) {
      if (!followsClock(m.id)) continue;
      for (const t of m.tileMap || []) if (t) clockTiles.add(t);
      for (const t of m.overlayMap || []) if (t) clockTiles.add(t);
    }

    const missing: string[] = [];
    for (const name of clockTiles) {
      for (const period of ['MORNING', 'DAY', 'NIGHT'] as const) {
        const shouldExist = tileHasTodVariant(name, period);
        const filePath = path.join(TOD_DIR, periodFolder(period), `${name}.png`);
        const exists = fs.existsSync(filePath);
        if (shouldExist !== exists) {
          missing.push(`${period}:${name} expected=${shouldExist} exists=${exists}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('recolored tiles use exact RGB values from bg_tiles.pal and roofs.pal', () => {
    const bg = parsePalLines('gfx__tilesets__bg_tiles.pal');
    const roofs = parsePalLines('gfx__tilesets__roofs.pal');
    const validFor = (rowOffset: number, roofGroup?: number) => {
      const allowed = new Set<string>();
      for (let i = 0; i < 8; i++) {
        for (const c of bg[rowOffset * 8 + i]) allowed.add(c.join(','));
      }
      // Overworld water ($28 morn/day, $29 nite)
      for (const c of bg[rowOffset === 2 ? 41 : 40]) allowed.add(c.join(','));
      if (roofGroup !== undefined) {
        for (const c of roofs[roofGroup * 2 + (rowOffset === 2 ? 1 : 0)]) allowed.add(c.join(','));
      }
      return allowed;
    };

    const mornAllowed = validFor(0);
    const niteAllowed = validFor(2);
    const borderTile = 'jt_1e_1f_2e_2f';

    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'morn', `${borderTile}.png`))) {
      expect(mornAllowed.has(rgb)).toBe(true);
    }
    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'nite', `${borderTile}.png`))) {
      expect(niteAllowed.has(rgb)).toBe(true);
    }

    // Battle Tower Outside uses Cianwood roof group (22)
    const btoMorn = validFor(0, 22);
    const btoNite = validFor(2, 22);
    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'morn', 'bto_00_a1_b1_b2.png'))) {
      expect(btoMorn.has(rgb)).toBe(true);
    }
    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'nite', 'bto_00_a1_b1_b2.png'))) {
      expect(btoNite.has(rgb)).toBe(true);
    }

    // Celadon Kanto roof uses group 21
    const cdMorn = validFor(0, 21);
    const cdNite = validFor(2, 21);
    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'morn', 'kt_05_06_15_16_cd.png'))) {
      expect(cdMorn.has(rgb)).toBe(true);
    }
    for (const rgb of readUniqueRgb(path.join(TOD_DIR, 'nite', 'kt_05_06_15_16_cd.png'))) {
      expect(cdNite.has(rgb)).toBe(true);
    }

    // Base day tile exists untouched in tiles/
    expect(fs.existsSync(path.join(TILES_DIR, `${borderTile}.png`))).toBe(true);
  });

  it('swaps clock-map sprite textures once per period change, never on indoor maps or repeat calls', () => {
    const texDay = { id: 'day' } as any;
    const texMorn = { id: 'morn' } as any;
    const texNite = { id: 'nite' } as any;
    const waterDay: any = [texDay, texDay, texDay, texDay];
    const waterMorn: any = [texMorn, texMorn, texMorn, texMorn];
    const waterNite: any = [texNite, texNite, texNite, texNite];

    const cache = new OverworldTodTextureCache();
    (cache as any).tiles.morn.set('jt_1e_1f_2e_2f', texMorn);
    (cache as any).tiles.nite.set('jt_1e_1f_2e_2f', texNite);
    (cache as any).tiles.morn.set('jt_14_14_14_14', texMorn);
    (cache as any).tiles.nite.set('jt_14_14_14_14', texNite);
    (cache as any).waterFrames.morn.set('jt_14_14_14_14', waterMorn);
    (cache as any).waterFrames.nite.set('jt_14_14_14_14', waterNite);

    const tileSprite = { texture: texDay };
    const waterSprite = { texture: texDay };
    const baseTextures = new Map([['jt_1e_1f_2e_2f', texDay]]);
    const baseWater = new Map([['jt_14_14_14_14', waterDay]]);
    const renderedClockTiles = [{ sprite: tileSprite as any, tileName: 'jt_1e_1f_2e_2f' }];
    const animatedWaterSprites = [{ sprite: waterSprite as any, frames: waterDay, tileName: 'jt_14_14_14_14' }];

    const swapSpy = vi.spyOn(cache, 'swapRenderedTextures');
    const loadSpy = vi.fn().mockResolvedValue(undefined);

    const fakeRenderer = Object.create(OverworldRenderer.prototype);
    fakeRenderer.todCache = cache;
    fakeRenderer.activeTimeOfDay = 'DAY';
    fakeRenderer.pendingTodLoadPeriod = null;
    fakeRenderer.currentRenderedMap = { id: 'new_bark_town' };
    fakeRenderer.renderedClockTiles = renderedClockTiles;
    fakeRenderer.animatedWaterSprites = animatedWaterSprites;
    fakeRenderer.waterAnimState = { timer: 0, step: 0 };
    fakeRenderer.tileTextures = baseTextures;
    fakeRenderer.waterAnimFrames = baseWater;
    fakeRenderer.ensureMapTilesLoaded = loadSpy;

    // Repeat DAY call: strict no-op
    fakeRenderer.setTimeOfDay('DAY');
    expect(swapSpy).not.toHaveBeenCalled();
    expect(loadSpy).not.toHaveBeenCalled();

    // DAY -> NIGHT: swaps immediately in place
    fakeRenderer.setTimeOfDay('NIGHT');
    expect(swapSpy).toHaveBeenCalledTimes(1);
    expect(tileSprite.texture).toBe(texNite);
    expect(waterSprite.texture).toBe(texNite);
    expect(animatedWaterSprites[0].frames).toBe(waterNite);
    expect(loadSpy).not.toHaveBeenCalled();

    // Repeat NIGHT call: strict no-op
    fakeRenderer.setTimeOfDay('NIGHT');
    expect(swapSpy).toHaveBeenCalledTimes(1);

    // NIGHT -> MORNING: swaps immediately
    fakeRenderer.setTimeOfDay('MORNING');
    expect(swapSpy).toHaveBeenCalledTimes(2);
    expect(tileSprite.texture).toBe(texMorn);
    expect(waterSprite.texture).toBe(texMorn);

    // Indoor map: never swaps textures
    const indoorSprite = { texture: texDay };
    fakeRenderer.currentRenderedMap = { id: 'players_house_1f' };
    fakeRenderer.renderedClockTiles = [{ sprite: indoorSprite as any, tileName: 'in_players_house_00_00_00_00' }];
    fakeRenderer.setTimeOfDay('NIGHT');
    expect(swapSpy).toHaveBeenCalledTimes(2);
    expect(indoorSprite.texture).toBe(texDay);
  });

  it('OverworldParticleAndVfxPool.updateAmbientLighting hides legacy overlay without clearing/redrawing', () => {
    const pool = new OverworldParticleAndVfxPool(64);
    const clearSpy = vi.fn();
    const rectSpy = vi.fn();
    const overlay = { visible: true, clear: clearSpy, rect: rectSpy };
    (pool as any).ambientOverlay = overlay;

    pool.updateAmbientLighting('NIGHT', true);
    expect(overlay.visible).toBe(false);
    expect(clearSpy).not.toHaveBeenCalled();
    expect(rectSpy).not.toHaveBeenCalled();

    // Calling again is a complete no-op
    pool.updateAmbientLighting('MORNING', true);
    expect(overlay.visible).toBe(false);
    expect(clearSpy).not.toHaveBeenCalled();
  });
});
