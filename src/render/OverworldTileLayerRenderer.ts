/**
 * @fileoverview OverworldTileLayerRenderer domain module implementation.
 * @module render/OverworldTileLayerRenderer
 * @role Overworld map tile chunk rendering, border trees, and distant texture eviction
 * @exports BASELINE_TILES, OverworldTileLayerRenderer
 * @layer render
 * @sections L1-95: Map Chunk & Connected Map Helpers | L96-260: Tile Eviction & Full Map Rendering
 */

import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { MapData } from '../types/game';

export const BASELINE_TILES = [
  'grass', 'tall_grass', 'tree_tall_0', 'tree_short_0', 'path', 'water',
  'water_edge', 'flower_0', 'flower_red', 'flower_yellow', 'roof', 'wall',
  'door', 'fence_horizontal', 'jt_1e_1f_2e_2f', 'jt_2e_2f_3e_3f',
];

/**
 * Real Poké Mart sign metatiles that receive a soft night glow.
 * Do NOT match substrings like `10_11`, `11_12`, or `18_19` — in Johto/Kanto/Park/Port
 * tilesets those are roof, gate, or water tiles (verified against scripts/pokecrystal_raw).
 */
const NIGHT_GLOW_SIGN_TILES: ReadonlySet<string> = new Set([
  'jt_18_19_17_17',
  'jt_m_18_19_17_17',
]);

export class OverworldTileLayerRenderer {
  public static getConnectedMaps(
    currentMap: MapData,
    lookupMap?: (mapId: string) => MapData | undefined
  ): MapData[] {
    if (!lookupMap || !currentMap.connections) return [];
    const maps: MapData[] = [];
    const conns = currentMap.connections;
    for (const dir of ['WEST', 'EAST', 'NORTH', 'SOUTH'] as const) {
      const c = conns[dir];
      if (c) {
        const m = lookupMap(c.mapId);
        if (m) maps.push(m);
      }
    }
    return maps;
  }

  public static renderMapChunk(opts: {
    map: MapData;
    offsetTileX: number;
    offsetTileY: number;
    isNight: boolean;
    tileSize: number;
    tileTextures: Map<string, Texture>;
    waterAnimFrames: Map<string, [Texture, Texture, Texture, Texture]>;
    waterAnimStep: number;
    mapContainer: Container;
    animatedWaterSprites: Array<{ sprite: Sprite; frames: [Texture, Texture, Texture, Texture]; tileName?: string }>;
    animatedWhirlpools?: Array<{ container: Container; speed: number }>;
    isClockMap?: boolean;
    resolveTileTexture?: (tileName: string) => Texture | undefined;
    resolveWaterFrames?: (tileName: string) => [Texture, Texture, Texture, Texture] | undefined;
    renderedClockTiles?: Array<{ sprite: Sprite; tileName: string }>;
  }): void {
    const {
      map,
      offsetTileX,
      offsetTileY,
      isNight,
      tileSize,
      tileTextures,
      waterAnimFrames,
      waterAnimStep,
      mapContainer,
      animatedWaterSprites,
      animatedWhirlpools,
      isClockMap = false,
      resolveTileTexture,
      resolveWaterFrames,
      renderedClockTiles,
    } = opts;

    const isOutdoor = Object.keys(map.connections || {}).length > 0;
    const grassTex = tileTextures.get('grass') || Texture.WHITE;
    if (!map.tileMap || map.tileMap.length !== map.width * map.height) return;

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const index = y * map.width + x;
        const tileName = map.tileMap[index];
        const px = (x + offsetTileX) * tileSize;
        const py = (y + offsetTileY) * tileSize;

        const isOpaqueTile =
          tileName === 'water' ||
          tileName.startsWith('jt_') ||
          tileName.startsWith('in_') ||
          tileName.startsWith('kt_');

        if (!isOpaqueTile && isOutdoor) {
          const baseSprite = new Sprite(grassTex);
          baseSprite.position.set(px, py);
          baseSprite.width = tileSize;
          baseSprite.height = tileSize;
          mapContainer.addChild(baseSprite);
        }

        const waterFrames = resolveWaterFrames
          ? resolveWaterFrames(tileName)
          : waterAnimFrames.get(tileName);
        const resolvedTex = waterFrames
          ? waterFrames[waterAnimStep]
          : resolveTileTexture
            ? resolveTileTexture(tileName)
            : tileTextures.get(tileName);

        const tex = resolvedTex || (isOutdoor ? grassTex : Texture.WHITE);
        const featureSprite = new Sprite(tex);
        featureSprite.position.set(px, py);
        featureSprite.width = tileSize;
        featureSprite.height = tileSize;
        mapContainer.addChild(featureSprite);

        if (waterFrames) {
          animatedWaterSprites.push({
            sprite: featureSprite,
            frames: waterFrames,
            tileName: isClockMap ? tileName : undefined,
          });
        } else if (isClockMap && renderedClockTiles) {
          renderedClockTiles.push({ sprite: featureSprite, tileName });
        }

        // Active Moving Whirlpool Vortex Overlay (Ticket 7: Animated churning whirlpools)
        const isWhirlpoolTile =
          map.collisionGrid[index] === 1 &&
          (tileName.includes('whirlpool') ||
            (map.id === 'route_41' &&
              ((x === 12 && y === 17) ||
                (x === 36 && y === 19) ||
                (x === 12 && y === 37) ||
                (x === 36 && y === 45))));

        if (isWhirlpoolTile) {
          const wpContainer = new Container();
          wpContainer.position.set(px + tileSize / 2, py + tileSize / 2);
          const vortex = new Graphics();
          vortex.circle(0, 0, tileSize * 0.44).fill({ color: 0x1d4ed8, alpha: 0.85 });
          vortex.circle(0, 0, tileSize * 0.30).fill({ color: 0x1e40af, alpha: 0.9 });
          vortex.circle(0, 0, tileSize * 0.16).fill({ color: 0x0f172a, alpha: 0.95 });
          for (let arm = 0; arm < 4; arm++) {
            const rot = (arm * Math.PI) / 2;
            const cos = Math.cos(rot);
            const sin = Math.sin(rot);
            vortex
              .moveTo(cos * 4, sin * 4)
              .quadraticCurveTo(
                -sin * tileSize * 0.35 + cos * tileSize * 0.2,
                cos * tileSize * 0.35 + sin * tileSize * 0.2,
                -sin * tileSize * 0.42,
                cos * tileSize * 0.42
              )
              .stroke({ color: 0x93c5fd, width: 3.5, alpha: 0.9 });
          }
          wpContainer.addChild(vortex);
          mapContainer.addChild(wpContainer);
          animatedWhirlpools?.push({ container: wpContainer, speed: 4.8 });
        }

        if (isNight && NIGHT_GLOW_SIGN_TILES.has(tileName)) {
          const glow = new Graphics();
          glow.rect(px + 8, py + 12, tileSize - 16, tileSize - 24).fill({
            color: 0xfde047,
            alpha: 0.22,
          });
          mapContainer.addChild(glow);
        }

        if (map.overlayMap && map.overlayMap[index]) {
          const overlayName = map.overlayMap[index]!;
          const overlayTex = resolveTileTexture
            ? resolveTileTexture(overlayName)
            : tileTextures.get(overlayName);
          if (overlayTex) {
            const overlaySprite = new Sprite(overlayTex);
            overlaySprite.position.set(px, py);
            overlaySprite.width = tileSize;
            overlaySprite.height = tileSize;
            mapContainer.addChild(overlaySprite);
            if (isClockMap && renderedClockTiles) {
              renderedClockTiles.push({ sprite: overlaySprite, tileName: overlayName });
            }
          }
        }
      }
    }
  }

  public static evictDistantTileTextures(opts: {
    currentMap: MapData;
    lookupMap?: (mapId: string) => MapData | undefined;
    tileTextures: Map<string, Texture>;
    waterAnimFrames: Map<string, [Texture, Texture, Texture, Texture]>;
    onActiveTileNames?: (activeTileNames: Set<string>) => void;
  }): number {
    const { currentMap, lookupMap, tileTextures, waterAnimFrames, onActiveTileNames } = opts;
    const activeTileNames = new Set<string>(BASELINE_TILES);

    const mapsToScan: MapData[] = [currentMap, ...this.getConnectedMaps(currentMap, lookupMap)];
    if (lookupMap && currentMap.warps) {
      for (let i = 0; i < currentMap.warps.length; i++) {
        const wm = lookupMap(currentMap.warps[i].targetMapId);
        if (wm) mapsToScan.push(wm);
      }
    }
    for (let mIdx = 0; mIdx < mapsToScan.length; mIdx++) {
      const m = mapsToScan[mIdx];
      if (m.tileMap) {
        for (let i = 0; i < m.tileMap.length; i++) {
          if (m.tileMap[i]) activeTileNames.add(m.tileMap[i]);
        }
      }
      if (m.overlayMap) {
        for (let i = 0; i < m.overlayMap.length; i++) {
          if (m.overlayMap[i]) activeTileNames.add(m.overlayMap[i]!);
        }
      }
    }

    onActiveTileNames?.(activeTileNames);

    let evictedCount = 0;
    const toEvict: string[] = [];
    for (const tileName of tileTextures.keys()) {
      if (!activeTileNames.has(tileName)) toEvict.push(tileName);
    }

    for (let i = 0; i < toEvict.length; i++) {
      const name = toEvict[i];
      const tex = tileTextures.get(name);
      if (tex) {
        tex.destroy(true);
        tileTextures.delete(name);
        Assets.unload(`./assets/tiles/${name}.png`).catch(() => {});
        evictedCount++;
      }
      if (waterAnimFrames.has(name)) {
        const frames = waterAnimFrames.get(name)!;
        frames[1].destroy(true);
        frames[2].destroy(true);
        waterAnimFrames.delete(name);
        Assets.unload(`./assets/tiles/${name}__w1.png`).catch(() => {});
        Assets.unload(`./assets/tiles/${name}__w2.png`).catch(() => {});
      }
    }

    return evictedCount;
  }

  public static renderFallbackProceduralMap(opts: {
    map: MapData;
    tileSize: number;
    tileTextures: Map<string, Texture>;
    mapContainer: Container;
  }): void {
    const { map, tileSize, tileTextures, mapContainer } = opts;
    const grassTex = tileTextures.get('grass') || Texture.WHITE;
    const tallGrassTex = tileTextures.get('tall_grass') || grassTex;
    const pathTex = tileTextures.get('path') || grassTex;
    const waterTex = tileTextures.get('water') || Texture.WHITE;
    const treeTallTex = tileTextures.get('tree_tall_0') || Texture.WHITE;
    const treeShortTex = tileTextures.get('tree_short_0') || treeTallTex;
    const roofTex = tileTextures.get('roof') || treeTallTex;
    const wallTex = tileTextures.get('wall') || treeTallTex;
    const doorTex = tileTextures.get('door') || pathTex;
    const flowerTex = tileTextures.get('flower_0') || grassTex;

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const index = y * map.width + x;
        const collision = map.collisionGrid[index];
        const px = x * tileSize;
        const py = y * tileSize;

        const baseSprite = new Sprite(grassTex);
        baseSprite.position.set(px, py);
        baseSprite.width = tileSize;
        baseSprite.height = tileSize;
        mapContainer.addChild(baseSprite);

        let featureTex: Texture | null = null;
        if (collision === 1) {
          featureTex = treeTallTex;
          if (map.id === 'new_bark_town' || map.id === 'cherrygrove_city') {
            if (y >= 2 && y <= 3 && ((x >= 2 && x <= 3) || (x >= 11 && x <= 13))) featureTex = roofTex;
            else if (y === 4 && ((x >= 2 && x <= 3) || (x >= 11 && x <= 13))) featureTex = wallTex;
            else if ((x === 5 || x === 6) && (y === 5 || y === 6)) featureTex = treeShortTex;
          }
        } else if (collision === 2) featureTex = tallGrassTex;
        else if (collision === 3) featureTex = waterTex;
        else if (map.warps.some((w) => w.x === x && w.y === y)) featureTex = doorTex;
        else if (
          (map.id === 'route_29' && (y === 4 || y === 5)) ||
          (map.id === 'new_bark_town' && (y === 6 || y === 7 || x === 8))
        ) {
          featureTex = pathTex;
        } else if ((x + y * 7) % 11 === 0) featureTex = flowerTex;

        if (featureTex) {
          const s = new Sprite(featureTex);
          s.position.set(px, py);
          s.width = tileSize;
          s.height = tileSize;
          mapContainer.addChild(s);
        }
      }
    }
  }
}
