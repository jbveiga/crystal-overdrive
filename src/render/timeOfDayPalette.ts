/**
 * @fileoverview Morning, day, and night tile texture resolution for PALETTE_AUTO maps.
 * @module render/timeOfDayPalette
 * @exports periodFolder, tileHasTodVariant, getTodTileUrl, OverworldTodTextureCache
 * @layer render
 * @sections L1-15: Header & Imports | L16-47: Period & Variant Helpers | L48-235: OverworldTodTextureCache
 */

import { Assets, Texture } from 'pixi.js';
import type { TimeOfDay } from '../core/GameClock';
import type { MapData } from '../types/game';
import type { NpcSpriteType } from '../world/GridPhysics';
import { followsClock } from '../world/map/clockMaps';
import { ANIMATED_WATER_TILES } from './tileConstants';

export type TodFolder = 'morn' | 'day' | 'nite';

const OUTDOOR_TOD_PREFIXES = ['jt_', 'bto_', 'kt_', 'park_'];
const INDOOR_CLOCK_PREFIXES = ['in_port_', 'in_tower_'];

export function periodFolder(period: TimeOfDay): TodFolder {
  if (period === 'MORNING') return 'morn';
  if (period === 'NIGHT') return 'nite';
  return 'day';
}

/**
 * Returns true when `public/assets/tiles_tod/<period>/<tileName>.png` exists by construction:
 * - Outdoor-baked tiles (`jt_`, `jt_m_`, `bto_`, `kt_`, `park_`) are already day-baked in `tiles/`,
 *   so only `MORNING` and `NIGHT` have separate variants.
 * - Indoor-baked tiles used on clock maps (`in_port_`, `in_tower_`) have all three periods.
 */
export function tileHasTodVariant(tileName: string, period: TimeOfDay): boolean {
  for (let i = 0; i < INDOOR_CLOCK_PREFIXES.length; i++) {
    if (tileName.startsWith(INDOOR_CLOCK_PREFIXES[i])) return true;
  }
  if (period === 'DAY') return false;
  for (let i = 0; i < OUTDOOR_TOD_PREFIXES.length; i++) {
    if (tileName.startsWith(OUTDOOR_TOD_PREFIXES[i])) return true;
  }
  return false;
}

export function getTodTileUrl(tileName: string, period: TimeOfDay): string | null {
  if (!tileHasTodVariant(tileName, period)) return null;
  return `./assets/tiles_tod/${periodFolder(period)}/${tileName}.png`;
}

export class OverworldTodTextureCache {
  private readonly tiles: Record<TodFolder, Map<string, Texture>> = {
    morn: new Map(),
    day: new Map(),
    nite: new Map(),
  };

  private readonly waterFrames: Record<TodFolder, Map<string, [Texture, Texture, Texture, Texture]>> = {
    morn: new Map(),
    day: new Map(),
    nite: new Map(),
  };

  public hasTile(tileName: string, period: TimeOfDay): boolean {
    if (!tileHasTodVariant(tileName, period)) return true;
    return this.tiles[periodFolder(period)].has(tileName);
  }

  public resolveTile(
    tileName: string,
    period: TimeOfDay,
    isClockMap: boolean,
    baseTextures: Map<string, Texture>
  ): Texture | undefined {
    if (isClockMap && tileHasTodVariant(tileName, period)) {
      const todTex = this.tiles[periodFolder(period)].get(tileName);
      if (todTex) return todTex;
    }
    return baseTextures.get(tileName);
  }

  public resolveWaterFrames(
    tileName: string,
    period: TimeOfDay,
    isClockMap: boolean,
    baseFrames: Map<string, [Texture, Texture, Texture, Texture]>
  ): [Texture, Texture, Texture, Texture] | undefined {
    if (isClockMap && tileHasTodVariant(tileName, period)) {
      const todFrames = this.waterFrames[periodFolder(period)].get(tileName);
      if (todFrames) return todFrames;
    }
    return baseFrames.get(tileName);
  }

  public async loadTile(tileName: string, period: TimeOfDay): Promise<void> {
    if (!tileHasTodVariant(tileName, period)) return;
    const folder = periodFolder(period);
    const tileMap = this.tiles[folder];
    if (tileMap.has(tileName)) return;

    const url = `./assets/tiles_tod/${folder}/${tileName}.png`;
    try {
      const tex = await Assets.load<Texture>(url);
      if (tex) {
        tex.source.scaleMode = 'nearest';
        tileMap.set(tileName, tex);
      }
      if (ANIMATED_WATER_TILES.includes(tileName) && tex) {
        const f1 = await Assets.load<Texture>(`./assets/tiles_tod/${folder}/${tileName}__w1.png`);
        const f2 = await Assets.load<Texture>(`./assets/tiles_tod/${folder}/${tileName}__w2.png`);
        f1.source.scaleMode = 'nearest';
        f2.source.scaleMode = 'nearest';
        this.waterFrames[folder].set(tileName, [tex, f1, f2, f1]);
      }
    } catch (err) {
      console.warn(`Could not load time-of-day tile texture ${url}:`, err);
    }
  }

  public collectMissingForMaps(
    mapsToScan: MapData[],
    period: TimeOfDay,
    baseTextures: Map<string, Texture>,
    npcFrames: Map<NpcSpriteType, unknown>,
    lookupMapNpcs?: (mapId: string) => Array<{ spriteType?: NpcSpriteType }>
  ): { tileNamesToLoad: Set<string>; todTilesToLoad: Set<string>; missingSpriteTypes: NpcSpriteType[] } {
    const tileNamesToLoad = new Set<string>();
    const todTilesToLoad = new Set<string>();
    const missingSpriteTypes: NpcSpriteType[] = [];

    for (let mIdx = 0; mIdx < mapsToScan.length; mIdx++) {
      const m = mapsToScan[mIdx];
      const isClock = followsClock(m.id);
      if (isClock && Object.keys(m.connections || {}).length > 0) {
        if (tileHasTodVariant('jt_1e_1f_2e_2f', period) && !this.hasTile('jt_1e_1f_2e_2f', period)) {
          todTilesToLoad.add('jt_1e_1f_2e_2f');
        }
        if (tileHasTodVariant('jt_2e_2f_3e_3f', period) && !this.hasTile('jt_2e_2f_3e_3f', period)) {
          todTilesToLoad.add('jt_2e_2f_3e_3f');
        }
      }
      const scanList = (list?: Array<string | null | undefined>) => {
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          const name = list[i];
          if (!name) continue;
          if (!baseTextures.has(name)) tileNamesToLoad.add(name);
          if (isClock && tileHasTodVariant(name, period) && !this.hasTile(name, period)) {
            todTilesToLoad.add(name);
          }
        }
      };
      scanList(m.tileMap);
      scanList(m.overlayMap);
      if (lookupMapNpcs) {
        const npcs = lookupMapNpcs(m.id);
        for (let j = 0; j < npcs.length; j++) {
          const st = npcs[j].spriteType || 'boy';
          if (!npcFrames.has(st) && !missingSpriteTypes.includes(st)) {
            missingSpriteTypes.push(st);
          }
        }
      }
    }

    return { tileNamesToLoad, todTilesToLoad, missingSpriteTypes };
  }

  public hasMissingForPeriod(
    period: TimeOfDay,
    clockTiles: Array<{ sprite: { texture: Texture }; tileName: string }>,
    waterEntries: Array<{ sprite: { texture: Texture }; frames: [Texture, Texture, Texture, Texture]; tileName?: string }>
  ): boolean {
    for (let i = 0; i < clockTiles.length; i++) {
      if (!this.hasTile(clockTiles[i].tileName, period)) return true;
    }
    for (let i = 0; i < waterEntries.length; i++) {
      const tn = waterEntries[i].tileName;
      if (tn && !this.hasTile(tn, period)) return true;
    }
    return false;
  }

  public swapRenderedTextures(
    period: TimeOfDay,
    clockTiles: Array<{ sprite: { texture: Texture }; tileName: string }>,
    waterEntries: Array<{ sprite: { texture: Texture }; frames: [Texture, Texture, Texture, Texture]; tileName?: string }>,
    waterStep: number,
    baseTextures: Map<string, Texture>,
    baseWaterFrames: Map<string, [Texture, Texture, Texture, Texture]>
  ): void {
    for (let i = 0; i < clockTiles.length; i++) {
      const entry = clockTiles[i];
      const tex = this.resolveTile(entry.tileName, period, true, baseTextures);
      if (tex) entry.sprite.texture = tex;
    }
    for (let i = 0; i < waterEntries.length; i++) {
      const entry = waterEntries[i];
      if (!entry.tileName) continue;
      const frames = this.resolveWaterFrames(entry.tileName, period, true, baseWaterFrames);
      if (frames) {
        entry.frames = frames;
        entry.sprite.texture = frames[waterStep];
      }
    }
  }

  public evictUnused(activeTileNames: Set<string>): void {
    const folders: TodFolder[] = ['morn', 'day', 'nite'];
    for (let f = 0; f < folders.length; f++) {
      const folder = folders[f];
      const tileMap = this.tiles[folder];
      const waterMap = this.waterFrames[folder];
      const toEvict: string[] = [];
      for (const name of tileMap.keys()) {
        if (!activeTileNames.has(name)) toEvict.push(name);
      }
      for (let i = 0; i < toEvict.length; i++) {
        const name = toEvict[i];
        const tex = tileMap.get(name);
        if (tex) {
          tex.destroy(true);
          tileMap.delete(name);
          Assets.unload(`./assets/tiles_tod/${folder}/${name}.png`).catch(() => {});
        }
        const frames = waterMap.get(name);
        if (frames) {
          frames[1].destroy(true);
          frames[2].destroy(true);
          waterMap.delete(name);
          Assets.unload(`./assets/tiles_tod/${folder}/${name}__w1.png`).catch(() => {});
          Assets.unload(`./assets/tiles_tod/${folder}/${name}__w2.png`).catch(() => {});
        }
      }
    }
  }
}
