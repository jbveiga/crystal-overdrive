/**
 * @fileoverview PixiJS v8 overworld renderer handling tile textures, character sprites, and camera tracking.
 * @module render/OverworldRenderer
 * @role Overworld Scene Renderer
 * @exports OverworldRenderer, ANIMATED_WATER_TILES, NPC_SHEET_PATHS, CharacterFrames
 * @layer render
 * @sections L1-7: Micro-Header & Types | L8-374: Core Implementation | L375-748: Public Interface & Exports
 */

import { Application, Container, Sprite, Texture, Assets, Graphics, loadTextures } from 'pixi.js';
import type { MapData, Direction, OverworldItemBall, OverworldFruitTree } from '../types/game';
import type { GridEntity, NpcSpriteType } from '../world/GridPhysics';
import {
  AssetManifestQueue,
  type ManifestQueueOptions,
} from '../core/AssetManifestQueue';
import type { TimeOfDay } from '../core/GameClock';
import { followsClock } from '../world/map/clockMaps';
import { ANIMATED_WATER_TILES } from './tileConstants';
import { OverworldTodTextureCache } from './timeOfDayPalette';
import {
  OverworldNpcAndItemSprites,
  NPC_SHEET_PATHS,
  type CharacterFrames,
} from './OverworldNpcAndItemSprites';
import { OverworldParticleAndVfxPool } from './OverworldParticleAndVfxPool';
import { attachHealMachine, type HealMachineTargets } from './HealMachineEffect';
import { BASELINE_TILES, OverworldTileLayerRenderer } from './OverworldTileLayerRenderer';

export { ANIMATED_WATER_TILES, NPC_SHEET_PATHS, type CharacterFrames };

export class OverworldRenderer {
  public app!: Application;
  private stageContainer!: Container; private mapContainer!: Container; private itemBallContainer!: Container; private entityContainer!: Container; private foregroundContainer!: Container;
  private playerShadow!: Graphics; private playerSprite!: Sprite; private playerGrassMask!: Graphics;
  private itemBallGraphics: Map<string, Container> = new Map();
  private npcSprites: Map<string, Sprite> = new Map();
  private activeNpcSpriteList: Sprite[] = [];
  private npcGrassMasks: Map<string, Graphics> = new Map();
  private activeNpcGrassMaskList: Graphics[] = [];
  private particlePoolAndVfx!: OverworldParticleAndVfxPool;
  private currentRenderedMap: MapData | null = null;
  private tileSize: number = 64;

  // Textures
  private tileTextures: Map<string, Texture> = new Map();
  private waterAnimFrames: Map<string, [Texture, Texture, Texture, Texture]> = new Map();
  private animatedWaterSprites: Array<{ sprite: Sprite; frames: [Texture, Texture, Texture, Texture]; tileName?: string }> = [];
  private renderedClockTiles: Array<{ sprite: Sprite; tileName: string }> = [];
  private todCache: OverworldTodTextureCache = new OverworldTodTextureCache();
  private activeTimeOfDay: TimeOfDay = 'DAY';
  private pendingTodLoadPeriod: TimeOfDay | null = null;
  private caveLighting: 'normal' | 'dark' | 'lit' = 'normal';
  private animatedWhirlpools: Array<{ container: Container; speed: number }> = [];
  private cachedLookupMap?: (mapId: string) => MapData | undefined;
  private waterAnimState = { timer: 0, step: 0 };
  private goldFrames!: CharacterFrames; private krisFrames!: CharacterFrames; private playerFrames!: CharacterFrames;
  private npcFrames: Map<NpcSpriteType, CharacterFrames> = new Map();
  private loadingNpcPromises: Map<NpcSpriteType, Promise<void>> = new Map();
  private fruitTreeTexture: Texture | null = null;
  private lookupMapNpcs?: (mapId: string) => GridEntity[];
  private lastCullState = { camX: Number.NaN, camY: Number.NaN, screenW: 0, screenH: 0 };
  private readonly boundEnsureNpcSpriteLoaded = (st: NpcSpriteType): Promise<void> => this.ensureNpcSpriteLoaded(st); private readonly boundIsEntityOnTallGrass = (e: GridEntity): boolean => this.isEntityOnTallGrass(e);
  private cullFrustumOpts: Parameters<OverworldParticleAndVfxPool['cullFrustumTilesAndItems']>[0] | null = null;
  private npcUpdateOpts: Parameters<typeof OverworldNpcAndItemSprites.updateNpcSprites>[0] | null = null;
  public async init(
    containerElement: HTMLElement,
    queueOptions?: ManifestQueueOptions
  ): Promise<void> {
    if (loadTextures?.config) {
      loadTextures.config.preferWorkers = false;
      loadTextures.config.preferCreateImageBitmap = false;
    }
    const target = containerElement || (typeof document !== 'undefined' ? (document.getElementById('canvas-container') || document.getElementById('game-container') || document.body) : null);
    this.app = new Application();
    await this.app.init({
      resizeTo: target || undefined,
      backgroundColor: 0x0f172a,
      resolution: (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1,
      autoDensity: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    if (this.app?.canvas) {
      this.app.canvas.id = 'game-canvas';
    }
    if (target && this.app?.canvas) {
      target.appendChild(this.app.canvas);
    }
    this.stageContainer = new Container(); this.stageContainer.eventMode = 'none';
    this.mapContainer = new Container(); this.mapContainer.eventMode = 'none';
    this.itemBallContainer = new Container(); this.itemBallContainer.eventMode = 'none';
    this.entityContainer = new Container(); this.entityContainer.eventMode = 'none';
    this.foregroundContainer = new Container(); this.foregroundContainer.eventMode = 'none';

    this.stageContainer.addChild(this.mapContainer, this.itemBallContainer, this.entityContainer, this.foregroundContainer);
    this.app.stage.addChild(this.stageContainer);

    this.particlePoolAndVfx = new OverworldParticleAndVfxPool(this.tileSize);
    this.particlePoolAndVfx.init(this.app, this.foregroundContainer, this.app.stage);

    await this.loadAssets(queueOptions);
    this.createPlayerSprite();
  }

  public ensureNpcSpriteLoaded(spriteType: NpcSpriteType): Promise<void> {
    return OverworldNpcAndItemSprites.ensureNpcSpriteLoaded(
      spriteType,
      this.npcFrames,
      this.loadingNpcPromises,
      (frames) => {
        if (spriteType === 'kris') this.krisFrames = frames;
      }
    );
  }

  public async warmNpcSpriteTypes(spriteTypes: NpcSpriteType[]): Promise<void> {
    if (!this.app || !spriteTypes?.length) return;
    for (let i = 0; i < spriteTypes.length; i++) await this.ensureNpcSpriteLoaded(spriteTypes[i]);
  }

  public setNpcLookup(lookupMapNpcs: (mapId: string) => GridEntity[]): void {
    this.lookupMapNpcs = lookupMapNpcs;
  }

  public async ensureMapNpcSpritesLoaded(
    npcs: GridEntity[],
    queueOptions?: ManifestQueueOptions
  ): Promise<void> {
    await OverworldNpcAndItemSprites.ensureMapNpcSpritesLoaded({
      npcs,
      npcFrames: this.npcFrames,
      ensureNpcSpriteLoaded: (st) => this.ensureNpcSpriteLoaded(st),
      queueOptions,
    });
  }

  public hasNpcSpriteLoaded(spriteType: NpcSpriteType): boolean {
    return this.npcFrames.has(spriteType);
  }

  public hasSpawnedNpcSprite(npcId: string): boolean {
    return this.npcSprites.has(npcId);
  }

  public getSpawnedNpcSpriteCount(): number {
    return this.npcSprites.size;
  }

  private async loadAssets(queueOptions?: ManifestQueueOptions): Promise<void> {
    const manifest = new AssetManifestQueue();
    for (const name of BASELINE_TILES) {
      manifest.enqueue({
        id: `baseline_tile:${name}`,
        label: `Loading tile ${name}.png`,
        category: 'TILE_TEXTURE',
        execute: async () => {
          const tex = await Assets.load<Texture>(`./assets/tiles/${name}.png`);
          if (tex) {
            tex.source.scaleMode = 'nearest';
            this.tileTextures.set(name, tex);
          }
          if (ANIMATED_WATER_TILES.includes(name) && tex) {
            const f1 = await Assets.load<Texture>(`./assets/tiles/${name}__w1.png`);
            const f2 = await Assets.load<Texture>(`./assets/tiles/${name}__w2.png`);
            f1.source.scaleMode = 'nearest';
            f2.source.scaleMode = 'nearest';
            this.waterAnimFrames.set(name, [tex, f1, f2, f1]);
          }
        },
      });
    }

    OverworldNpcAndItemSprites.enqueueBaselineCharacterSprites(manifest, (type, frames) => {
      if (type === 'gold') { this.goldFrames = frames; this.playerFrames = frames; }
      else if (type === 'kris') { this.krisFrames = frames; this.npcFrames.set('kris', frames); }
      else if (type === 'boy') { this.npcFrames.set('boy', frames); }
      else if (type === 'lapras') { this.npcFrames.set('lapras', frames); }
    });

    manifest.enqueue({
      id: 'sprite:fruit_tree_64',
      label: 'Loading sprite fruit_tree_64.png',
      category: 'CHARACTER_SPRITE',
      execute: async () => {
        try {
          const tex = await Assets.load<Texture>('./assets/sprites/fruit_tree_64.png');
          tex.source.scaleMode = 'nearest';
          this.fruitTreeTexture = tex;
        } catch {
          this.fruitTreeTexture = null;
        }
      },
    });

    await manifest.run(queueOptions);
  }

  public setPlayerGender(gender: 'BOY' | 'GIRL'): void {
    this.playerFrames = gender === 'GIRL' && this.krisFrames ? this.krisFrames : this.goldFrames;
  }

  private createPlayerSprite(): void {
    const scale = 3;
    this.playerShadow = new Graphics();
    this.playerShadow.ellipse(0, 0, 14, 6).fill({ color: 0x000000, alpha: 0.35 });
    this.playerShadow.visible = false;
    this.entityContainer.addChild(this.playerShadow);

    this.playerSprite = new Sprite(this.playerFrames.downStand);
    this.playerSprite.anchor.set(0.5, 0.85);
    this.playerSprite.scale.set(scale, scale);
    this.entityContainer.addChild(this.playerSprite);

    this.playerGrassMask = OverworldNpcAndItemSprites.createGrassWadingGraphic(this.tileSize);
    this.playerGrassMask.visible = false;
    this.foregroundContainer.addChild(this.playerGrassMask);
  }

  public getTimeOfDayTint(): { period: 'MORNING' | 'DAY' | 'NIGHT'; tint: number } { return this.particlePoolAndVfx.getTimeOfDayTint(); }
  public spawnGrassRustle(tileX: number, tileY: number): void { this.particlePoolAndVfx.spawnGrassRustle(tileX, tileY); }
  public playCutSlashEffect(tileX: number, tileY: number): void { this.particlePoolAndVfx.playCutSlashEffect(tileX, tileY); }
  public spawnBoulderDust(boulder: GridEntity, direction: Direction): void { this.particlePoolAndVfx.spawnBoulderDust(boulder, direction); }
  public getParticlePoolStats(): { active: number; available: number; total: number } { return this.particlePoolAndVfx.getParticlePoolStats(); }
  public attachHealMachine(...to: HealMachineTargets): void { attachHealMachine(this.foregroundContainer, ...to); }
  public playFlashEffect(durationMs: number = 380): Promise<void> { return this.particlePoolAndVfx.playFlashEffect(durationMs); }
  public showExclamationBubble(npc: GridEntity, durationMs: number = 600): Promise<void> { return this.particlePoolAndVfx.showEmotionBubble(npc, '!', durationMs); }

  public showEmotionBubble(
    npc: GridEntity,
    emotion: '!' | '?' | '♥' | '...' = '!',
    durationMs: number = 600
  ): Promise<void> {
    return this.particlePoolAndVfx.showEmotionBubble(npc, emotion, durationMs);
  }

  public getFadeOverlayAlpha(): number {
    return this.particlePoolAndVfx.getFadeOverlayAlpha();
  }

  public isFadeOverlayVisible(): boolean {
    return this.particlePoolAndVfx.isFadeOverlayVisible();
  }

  public hasTileTexture(name: string): boolean {
    return this.tileTextures.has(name);
  }

  public getTileTexture(name: string): Texture | undefined {
    return this.tileTextures.get(name);
  }

  public hasWaterAnimFrames(name: string): boolean {
    return this.waterAnimFrames.has(name);
  }

  public getWaterAnimFrames(name: string): [Texture, Texture, Texture, Texture] | undefined {
    return this.waterAnimFrames.get(name);
  }

  public playDoorwayFade(onMidpoint: () => void | Promise<void>, durationMs: number = 160): Promise<void> {
    return this.particlePoolAndVfx.playDoorwayFade(onMidpoint, durationMs);
  }

  private getConnectedMaps(currentMap: MapData, lookupMap?: (mapId: string) => MapData | undefined): MapData[] {
    return OverworldTileLayerRenderer.getConnectedMaps(currentMap, lookupMap);
  }

  private renderMapChunk(map: MapData, offsetTileX: number, offsetTileY: number, isNight: boolean = false): void {
    const isClockMap = followsClock(map.id);
    const period = this.activeTimeOfDay;
    OverworldTileLayerRenderer.renderMapChunk({
      map,
      offsetTileX,
      offsetTileY,
      isNight,
      tileSize: this.tileSize,
      tileTextures: this.tileTextures,
      waterAnimFrames: this.waterAnimFrames,
      waterAnimStep: this.waterAnimState.step,
      mapContainer: this.mapContainer,
      animatedWaterSprites: this.animatedWaterSprites,
      animatedWhirlpools: this.animatedWhirlpools,
      isClockMap,
      resolveTileTexture: isClockMap
        ? (tileName) => this.todCache.resolveTile(tileName, period, true, this.tileTextures)
        : undefined,
      resolveWaterFrames: isClockMap
        ? (tileName) => this.todCache.resolveWaterFrames(tileName, period, true, this.waterAnimFrames)
        : undefined,
      renderedClockTiles: isClockMap ? this.renderedClockTiles : undefined,
    });
  }

  public async ensureMapTilesLoaded(
    map: MapData,
    lookupMap?: (mapId: string) => MapData | undefined,
    queueOptions?: ManifestQueueOptions
  ): Promise<void> {
    const period = this.activeTimeOfDay;
    const mapsToScan = [map, ...this.getConnectedMaps(map, lookupMap)];
    const { tileNamesToLoad, todTilesToLoad, missingSpriteTypes } = this.todCache.collectMissingForMaps(
      mapsToScan, period, this.tileTextures, this.npcFrames, this.lookupMapNpcs
    );

    if (tileNamesToLoad.size === 0 && todTilesToLoad.size === 0 && missingSpriteTypes.length === 0) return;

    const manifest = new AssetManifestQueue();
    for (const name of tileNamesToLoad) {
      manifest.enqueue({
        id: `map_tile:${name}`,
        label: `Loading tile ${name}.png`,
        category: 'TILE_TEXTURE',
        execute: async () => {
          try {
            const tex = await Assets.load<Texture>(`./assets/tiles/${name}.png`);
            if (tex) {
              tex.source.scaleMode = 'nearest';
              this.tileTextures.set(name, tex);
            }
            if (ANIMATED_WATER_TILES.includes(name) && tex) {
              const f1 = await Assets.load<Texture>(`./assets/tiles/${name}__w1.png`);
              const f2 = await Assets.load<Texture>(`./assets/tiles/${name}__w2.png`);
              f1.source.scaleMode = 'nearest';
              f2.source.scaleMode = 'nearest';
              this.waterAnimFrames.set(name, [tex, f1, f2, f1]);
            }
          } catch (err) {
            console.warn(`Could not load tile texture ./assets/tiles/${name}.png:`, err);
          }
        },
      });
    }

    for (const name of todTilesToLoad) {
      manifest.enqueue({
        id: `tod_tile:${period}:${name}`,
        label: `Loading ${period.toLowerCase()} tile ${name}.png`,
        category: 'TILE_TEXTURE',
        execute: async () => {
          await this.todCache.loadTile(name, period);
        },
      });
    }

    for (const spriteType of missingSpriteTypes) {
      manifest.enqueue({
        id: `npc_sprite:${spriteType}`,
        label: `Loading NPC sprite ${spriteType}`,
        category: 'CHARACTER_SPRITE',
        execute: async () => {
          await this.ensureNpcSpriteLoaded(spriteType);
        },
      });
    }

    await manifest.run(queueOptions);
  }

  public evictDistantTileTextures(currentMap: MapData, lookupMap?: (mapId: string) => MapData | undefined): number {
    this.evictDistantNpcSprites();
    return OverworldTileLayerRenderer.evictDistantTileTextures({
      currentMap,
      lookupMap,
      tileTextures: this.tileTextures,
      waterAnimFrames: this.waterAnimFrames,
      onActiveTileNames: this.todCache
        ? (activeTileNames) => this.todCache.evictUnused(activeTileNames)
        : undefined,
    });
  }

  public spawnMapNpcs(npcs?: GridEntity[], lookupMap?: (mapId: string) => MapData | undefined): void {
    OverworldNpcAndItemSprites.spawnMapNpcs({
      npcs,
      lookupMap,
      currentRenderedMap: this.currentRenderedMap,
      lookupMapNpcs: this.lookupMapNpcs,
      tileSize: this.tileSize,
      npcFrames: this.npcFrames,
      playerFrames: this.playerFrames,
      npcSprites: this.npcSprites,
      activeNpcSpriteList: this.activeNpcSpriteList,
      npcGrassMasks: this.npcGrassMasks,
      activeNpcGrassMaskList: this.activeNpcGrassMaskList,
      entityContainer: this.entityContainer,
      foregroundContainer: this.foregroundContainer,
      isEntityOnTallGrass: (entity) => this.isEntityOnTallGrass(entity),
    });
  }

  public evictDistantNpcSprites(activeWorldNpcs?: GridEntity[]): number {
    return OverworldNpcAndItemSprites.evictDistantNpcSprites({
      activeWorldNpcs,
      npcSprites: this.npcSprites,
      activeNpcSpriteList: this.activeNpcSpriteList,
      npcGrassMasks: this.npcGrassMasks,
      activeNpcGrassMaskList: this.activeNpcGrassMaskList,
    });
  }

  public renderMap(map: MapData, lookupMap?: (mapId: string) => MapData | undefined): void {
    if (lookupMap) {
      this.cachedLookupMap = lookupMap;
    }
    const oldChildren = this.mapContainer.removeChildren();
    for (let i = 0; i < oldChildren.length; i++) {
      oldChildren[i].destroy({ children: true, texture: false });
    }
    this.animatedWaterSprites.length = 0;
    this.animatedWhirlpools.length = 0;
    this.renderedClockTiles.length = 0;
    this.currentRenderedMap = map;
    this.tileSize = map.tileSize;
    this.lastCullState.camX = Number.NaN;
    this.lastCullState.camY = Number.NaN;

    this.spawnMapNpcs(undefined, lookupMap);

    if (map.tileMap) {
      const connected = this.getConnectedMaps(map, lookupMap);
      const hasMissing = [map, ...connected].some((m) => m.tileMap?.some((n) => n && !this.tileTextures.has(n)));
      if (hasMissing) {
        console.warn(
          `[OverworldRenderer] renderMap invoked with unbuffered textures for map "${map.id}". Caller should await ensureMapTilesLoaded(map) before calling renderMap.`
        );
        this.ensureMapTilesLoaded(map, lookupMap).then(() => {
          if (this.currentRenderedMap === map) {
            this.renderMap(map, lookupMap);
          }
        });
      }
    }

    const grassTex = this.tileTextures.get('grass') || Texture.WHITE;
    const isOutdoor = Object.keys(map.connections || {}).length > 0;
    const isClockMap = followsClock(map.id);
    this.mapContainer.tint = 0xffffff;
    const isNight = isClockMap && this.activeTimeOfDay === 'NIGHT';

    if (map.tileMap && map.tileMap.length === map.width * map.height) {
      if (isOutdoor) {
        const treeTallTex = this.tileTextures.get('tree_tall_0') || Texture.WHITE;
        const treeTopName = 'jt_1e_1f_2e_2f';
        const treeBotName = 'jt_2e_2f_3e_3f';
        const treeTopTex =
          (isClockMap
            ? this.todCache.resolveTile(treeTopName, this.activeTimeOfDay, true, this.tileTextures)
            : this.tileTextures.get(treeTopName)) || treeTallTex;
        const treeBotTex =
          (isClockMap
            ? this.todCache.resolveTile(treeBotName, this.activeTimeOfDay, true, this.tileTextures)
            : this.tileTextures.get(treeBotName)) || treeTallTex;
        const padX = 16;
        const padY = 12;

        const westConn = map.connections.WEST && lookupMap ? lookupMap(map.connections.WEST.mapId) : undefined;
        const eastConn = map.connections.EAST && lookupMap ? lookupMap(map.connections.EAST.mapId) : undefined;
        const northConn = map.connections.NORTH && lookupMap ? lookupMap(map.connections.NORTH.mapId) : undefined;
        const southConn = map.connections.SOUTH && lookupMap ? lookupMap(map.connections.SOUTH.mapId) : undefined;

        const westOff = map.connections.WEST?.offset ?? 0;
        const eastOff = map.connections.EAST?.offset ?? 0;
        const northOff = map.connections.NORTH?.offset ?? 0;
        const southOff = map.connections.SOUTH?.offset ?? 0;

        for (let ty = -padY; ty < map.height + padY; ty++) {
          for (let tx = -padX; tx < map.width + padX; tx++) {
            if (tx >= 0 && tx < map.width && ty >= 0 && ty < map.height) continue;
            if (westConn && tx >= -westConn.width && tx < 0 && ty >= westOff && ty < westOff + westConn.height) continue;
            if (eastConn && tx >= map.width && tx < map.width + eastConn.width && ty >= eastOff && ty < eastOff + eastConn.height) continue;
            if (northConn && tx >= northOff && tx < northOff + northConn.width && ty >= -northConn.height && ty < 0) continue;
            if (southConn && tx >= southOff && tx < southOff + southConn.width && ty >= map.height && ty < map.height + southConn.height) continue;

            const isEvenY = ((ty % 2) + 2) % 2 === 0;
            const borderSprite = new Sprite(isEvenY ? treeTopTex : treeBotTex);
            borderSprite.position.set(tx * this.tileSize, ty * this.tileSize);
            borderSprite.width = this.tileSize;
            borderSprite.height = this.tileSize;
            this.mapContainer.addChild(borderSprite);
            if (isClockMap) {
              this.renderedClockTiles.push({
                sprite: borderSprite,
                tileName: isEvenY ? treeTopName : treeBotName,
              });
            }
          }
        }

        if (westConn && map.connections.WEST) this.renderMapChunk(westConn, -westConn.width, westOff, isNight);
        if (eastConn && map.connections.EAST) this.renderMapChunk(eastConn, map.width, eastOff, isNight);
        if (northConn && map.connections.NORTH) this.renderMapChunk(northConn, northOff, -northConn.height, isNight);
        if (southConn && map.connections.SOUTH) this.renderMapChunk(southConn, southOff, map.height, isNight);
      }

      this.renderMapChunk(map, 0, 0, isNight);
      return;
    }

    OverworldTileLayerRenderer.renderFallbackProceduralMap({
      map,
      tileSize: this.tileSize,
      tileTextures: this.tileTextures,
      mapContainer: this.mapContainer,
    });
  }

  public getTileCollisionAt(tx: number, ty: number): number {
    const map = this.currentRenderedMap;
    if (!map) return 1;
    if (tx >= 0 && tx < map.width && ty >= 0 && ty < map.height) {
      return map.collisionGrid[ty * map.width + tx] ?? 1;
    }
    const lookup = this.cachedLookupMap;
    if (lookup && map.connections) {
      if (tx < 0 && map.connections.WEST) {
        const west = lookup(map.connections.WEST.mapId);
        if (west) {
          const wtx = tx + west.width;
          const wty = ty - (map.connections.WEST.offset ?? 0);
          if (wtx >= 0 && wtx < west.width && wty >= 0 && wty < west.height) {
            return west.collisionGrid[wty * west.width + wtx] ?? 1;
          }
        }
      } else if (tx >= map.width && map.connections.EAST) {
        const east = lookup(map.connections.EAST.mapId);
        if (east) {
          const etx = tx - map.width;
          const ety = ty - (map.connections.EAST.offset ?? 0);
          if (etx >= 0 && etx < east.width && ety >= 0 && ety < east.height) {
            return east.collisionGrid[ety * east.width + etx] ?? 1;
          }
        }
      } else if (ty < 0 && map.connections.NORTH) {
        const north = lookup(map.connections.NORTH.mapId);
        if (north) {
          const ntx = tx - (map.connections.NORTH.offset ?? 0);
          const nty = ty + north.height;
          if (ntx >= 0 && ntx < north.width && nty >= 0 && nty < north.height) {
            return north.collisionGrid[nty * north.width + ntx] ?? 1;
          }
        }
      } else if (ty >= map.height && map.connections.SOUTH) {
        const south = lookup(map.connections.SOUTH.mapId);
        if (south) {
          const stx = tx - (map.connections.SOUTH.offset ?? 0);
          const sty = ty - map.height;
          if (stx >= 0 && stx < south.width && sty >= 0 && sty < south.height) {
            return south.collisionGrid[sty * south.width + stx] ?? 1;
          }
        }
      }
    }
    const clampedX = Math.max(0, Math.min(map.width - 1, tx));
    const clampedY = Math.max(0, Math.min(map.height - 1, ty));
    return map.collisionGrid[clampedY * map.width + clampedX] ?? 1;
  }

  private isEntityOnTallGrass(entity: GridEntity): boolean {
    const map = this.currentRenderedMap;
    if (!map || entity.isJumping) return false;
    const tx = Math.round(entity.renderX), ty = Math.round(entity.renderY);
    const col = this.getTileCollisionAt(tx, ty);
    if (col === 2) return true;
    if (entity.isMoving) {
      const origCol = this.getTileCollisionAt(entity.x, entity.y);
      const targetCol = this.getTileCollisionAt(entity.targetX, entity.targetY);
      if (origCol === 2 && targetCol === 2) return true;
    }
    return false;
  }

  public isEntityOnWater(entity: GridEntity): boolean {
    const map = this.currentRenderedMap;
    if (!map || entity.isJumping) return false;
    const tx = Math.round(entity.renderX), ty = Math.round(entity.renderY);
    const col = this.getTileCollisionAt(tx, ty);
    if (col === 3) return true;
    // Prevent 1-frame mid-step border flicker when moving between water tiles across connected map borders
    if (entity.isMoving) {
      const origCol = this.getTileCollisionAt(entity.x, entity.y);
      const targetCol = this.getTileCollisionAt(entity.targetX, entity.targetY);
      if (origCol === 3 && targetCol === 3) return true;
    }
    return false;
  }

  public update(player: GridEntity, npcs: GridEntity[] = [], dtWorld: number = 0): void {
    const scale = 3;

    this.particlePoolAndVfx.updateAnimatedWater(this.animatedWaterSprites, dtWorld, this.waterAnimState);
    if (this.animatedWhirlpools.length > 0 && dtWorld > 0) {
      for (let i = 0; i < this.animatedWhirlpools.length; i++) {
        this.animatedWhirlpools[i].container.rotation += dtWorld * this.animatedWhirlpools[i].speed;
      }
    }
    if (dtWorld > 0) {
      this.particlePoolAndVfx.updateParticles(dtWorld);
    }

    const playerPxX = (player.renderX + 0.5) * this.tileSize;
    const playerPxY = (player.renderY + 0.85) * this.tileSize;
    const jumpArcOffset = player.isJumping ? Math.sin(player.progress * Math.PI) * 30 : 0;

    if (player.isJumping) {
      this.playerShadow.visible = true;
      this.playerShadow.position.set(playerPxX, playerPxY - 4);
    } else {
      this.playerShadow.visible = false;
    }

    this.playerSprite.position.set(playerPxX, playerPxY - jumpArcOffset);
    const activePlayerFrames =
      (this.isEntityOnWater(player) && this.npcFrames.get('lapras')) || this.playerFrames;
    const playerTex = OverworldNpcAndItemSprites.getFrameForEntity(
      activePlayerFrames,
      player.direction,
      player.isMoving,
      player.progress
    );
    this.playerSprite.texture = playerTex;

    if (player.direction === 'RIGHT') {
      this.playerSprite.scale.set(-scale, scale);
    } else {
      this.playerSprite.scale.set(scale, scale);
    }

    if (this.isEntityOnTallGrass(player)) {
      this.playerGrassMask.visible = true;
      this.playerGrassMask.position.set(playerPxX, playerPxY);
    } else {
      this.playerGrassMask.visible = false;
    }

    const screenWidth = this.app.screen.width;
    const screenHeight = this.app.screen.height;
    const stageScale = screenWidth < 640 ? Math.min(1.0, Math.max(0.72, screenWidth / 520)) : 1.0;
    this.stageContainer.scale.set(stageScale);

    const cameraTargetX = screenWidth / 2 - (player.renderX + 0.5) * this.tileSize * stageScale;
    const cameraTargetY = screenHeight / 2 - (player.renderY + 0.5) * this.tileSize * stageScale;
    this.stageContainer.position.set(cameraTargetX, cameraTargetY);

    if (!this.cullFrustumOpts) {
      this.cullFrustumOpts = {
        mapContainer: this.mapContainer,
        itemBallContainer: this.itemBallContainer,
        cameraTargetX,
        cameraTargetY,
        stageScale,
        screenWidth,
        screenHeight,
        tileSize: this.tileSize,
        lastCullState: this.lastCullState,
      };
    } else {
      const c = this.cullFrustumOpts; // containers and lastCullState are stable after init
      c.cameraTargetX = cameraTargetX; c.cameraTargetY = cameraTargetY;
      c.stageScale = stageScale; c.screenWidth = screenWidth; c.screenHeight = screenHeight; c.tileSize = this.tileSize;
    }
    this.particlePoolAndVfx.cullFrustumTilesAndItems(this.cullFrustumOpts);

    if (!this.npcUpdateOpts) {
      this.npcUpdateOpts = {
        npcs,
        cameraTargetX,
        cameraTargetY,
        stageScale,
        screenWidth,
        screenHeight,
        tileSize: this.tileSize,
        activeNpcSpriteList: this.activeNpcSpriteList,
        activeNpcGrassMaskList: this.activeNpcGrassMaskList,
        npcFrames: this.npcFrames,
        playerFrames: this.playerFrames,
        npcSprites: this.npcSprites,
        npcGrassMasks: this.npcGrassMasks,
        entityContainer: this.entityContainer,
        foregroundContainer: this.foregroundContainer,
        ensureNpcSpriteLoaded: this.boundEnsureNpcSpriteLoaded,
        isEntityOnTallGrass: this.boundIsEntityOnTallGrass,
      };
    } else {
      const o = this.npcUpdateOpts; // lists, maps and containers are stable after init
      o.npcs = npcs; o.cameraTargetX = cameraTargetX; o.cameraTargetY = cameraTargetY;
      o.stageScale = stageScale; o.screenWidth = screenWidth; o.screenHeight = screenHeight;
      o.tileSize = this.tileSize; o.playerFrames = this.playerFrames;
    }
    OverworldNpcAndItemSprites.updateNpcSprites(this.npcUpdateOpts);
  }

  /** Dark caves hide the map (people and item balls stay visible, as in the original); FLASH shows it in night colours. */
  public setCaveLighting(lighting: 'normal' | 'dark' | 'lit'): void {
    if (lighting !== this.caveLighting) {
      this.caveLighting = lighting;
      this.mapContainer.visible = lighting !== 'dark';
      this.app.renderer.background.color = lighting === 'dark' ? 0x080810 : 0x0f172a;
    }
    // Set on every call: renderMap() resets the tint of a newly drawn map.
    if (lighting === 'lit') this.mapContainer.tint = 0x9aa8f8;
  }

  public getTimeOfDay(): TimeOfDay {
    return this.activeTimeOfDay;
  }

  public setTimeOfDay(timeOfDay: TimeOfDay): void {
    if (timeOfDay === this.activeTimeOfDay) return;
    this.activeTimeOfDay = timeOfDay;
    const map = this.currentRenderedMap;
    if (!map || !followsClock(map.id)) return;
    const swap = () => this.todCache.swapRenderedTextures(
      timeOfDay, this.renderedClockTiles, this.animatedWaterSprites,
      this.waterAnimState.step, this.tileTextures, this.waterAnimFrames
    );
    swap();
    if (this.pendingTodLoadPeriod !== timeOfDay &&
      this.todCache.hasMissingForPeriod(timeOfDay, this.renderedClockTiles, this.animatedWaterSprites)) {
      this.pendingTodLoadPeriod = timeOfDay;
      void this.ensureMapTilesLoaded(map, this.cachedLookupMap).then(() => {
        if (this.pendingTodLoadPeriod === timeOfDay) this.pendingTodLoadPeriod = null;
        if (this.activeTimeOfDay === timeOfDay && this.currentRenderedMap === map) swap();
      });
    }
  }

  public updateAmbientLighting(timeOfDay: 'MORNING' | 'DAY' | 'NIGHT', isOutdoor: boolean): void {
    this.particlePoolAndVfx.updateAmbientLighting(timeOfDay, isOutdoor);
    this.setTimeOfDay(timeOfDay);
  }

  public renderOverworldItems(
    itemBalls: OverworldItemBall[],
    fruitTrees: OverworldFruitTree[],
    pickedTreeIds: Set<string>
  ): void {
    OverworldNpcAndItemSprites.renderOverworldItems({
      itemBalls, fruitTrees, pickedTreeIds, tileSize: this.tileSize,
      itemBallContainer: this.itemBallContainer, itemBallGraphics: this.itemBallGraphics,
      fruitTreeTexture: this.fruitTreeTexture || undefined,
    });
  }

  public removeItemBall(flagOrId: string): void {
    OverworldNpcAndItemSprites.removeItemBall(flagOrId, this.itemBallGraphics);
  }
}
