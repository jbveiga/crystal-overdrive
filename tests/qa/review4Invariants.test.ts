/**
 * @fileoverview Invariant tests added in Periodic Review 4 (2027-01-01).
 * 1. OverworldRenderer.update() reuses cached options objects and bound callbacks across frames (zero per-frame alloc).
 * 2. All <button> elements across src/ui/ avoid inline !important on background/color/border so hover styles work.
 */
import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { OverworldRenderer } from '../../src/render/OverworldRenderer';
import { OverworldNpcAndItemSprites } from '../../src/render/OverworldNpcAndItemSprites';

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

describe('periodic review 4 invariants', () => {
  it('OverworldRenderer.update reuses cullFrustum and updateNpcSprites options objects and callbacks across frames', () => {
    const renderer = new OverworldRenderer() as any;
    const noopSet = { set: () => {} };
    renderer.app = { screen: { width: 800, height: 600 } };
    renderer.stageContainer = { scale: noopSet, position: noopSet };
    renderer.mapContainer = {};
    renderer.itemBallContainer = {};
    renderer.entityContainer = {};
    renderer.foregroundContainer = {};
    renderer.playerShadow = { visible: false, position: noopSet, scale: noopSet };
    renderer.playerSprite = { position: noopSet, scale: noopSet, texture: null };
    renderer.playerGrassMask = { visible: false, position: noopSet };
    renderer.playerFrames = {};
    renderer.npcFrames = new Map();
    renderer.npcSprites = new Map();
    renderer.npcGrassMasks = new Map();
    renderer.activeNpcSpriteList = [];
    renderer.activeNpcGrassMaskList = [];
    renderer.currentRenderedMap = null;
    renderer.isEntityOnWater = () => false;
    renderer.isEntityOnTallGrass = () => false;

    const cullCalls: any[] = [];
    const npcCalls: any[] = [];
    renderer.particlePoolAndVfx = {
      updateAnimatedWater: () => {},
      updateParticles: () => {},
      cullFrustumTilesAndItems: (opts: any) => cullCalls.push(opts),
    };
    const origUpdateNpcSprites = OverworldNpcAndItemSprites.updateNpcSprites;
    OverworldNpcAndItemSprites.updateNpcSprites = vi.fn((opts: any) => {
      npcCalls.push(opts);
    });
    const origGetFrame = OverworldNpcAndItemSprites.getFrameForEntity;
    OverworldNpcAndItemSprites.getFrameForEntity = () => ({}) as any;

    try {
      const player = {
        x: 5,
        y: 5,
        gridX: 5,
        gridY: 5,
        renderX: 5,
        renderY: 5,
        direction: 'DOWN',
        isMoving: false,
        isJumping: false,
        progress: 0,
      };
      renderer.update(player, [], 0.016);
      const firstCamX = cullCalls[0].cameraTargetX;
      player.renderX = 5.25;
      renderer.update(player, [], 0.016);

      expect(cullCalls).toHaveLength(2);
      expect(npcCalls).toHaveLength(2);
      expect(cullCalls[1]).toBe(cullCalls[0]);
      expect(npcCalls[1]).toBe(npcCalls[0]);
      expect(npcCalls[1].ensureNpcSpriteLoaded).toBe(npcCalls[0].ensureNpcSpriteLoaded);
      expect(npcCalls[1].isEntityOnTallGrass).toBe(npcCalls[0].isEntityOnTallGrass);
      expect(cullCalls[1].cameraTargetX).not.toBe(firstCamX);
    } finally {
      OverworldNpcAndItemSprites.updateNpcSprites = origUpdateNpcSprites;
      OverworldNpcAndItemSprites.getFrameForEntity = origGetFrame;
    }
  });

  it('no <button> inline style in src/ui/ puts !important on background, color, or border', () => {
    const uiDir = resolve(process.cwd(), 'src/ui');
    const files = collectTsFiles(uiDir);
    const offenders: string[] = [];
    const btnTagRe = /<button\b[\s\S]*?>/g;
    const styleAttrRe = /style="([^"]*)"/;
    const impPropRe = /(?:^|;)\s*(background(?:-color)?|color|border(?:-color)?)\s*:[^;]*!important/i;

    expect(files.length).toBeGreaterThan(50);
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;
      while ((match = btnTagRe.exec(src)) !== null) {
        const sm = styleAttrRe.exec(match[0]);
        if (!sm) continue;
        const pm = impPropRe.exec(sm[1]);
        if (pm) {
          offenders.push(`${relative(process.cwd(), file)}: ${pm[0].trim()}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
