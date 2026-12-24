import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';
import { Assets, Sprite, Texture, TextureSource } from 'pixi.js';
import { npcsByMap, getNpcsForMap } from '../../src/world/npcData';
import {
  NPC_SHEET_PATHS,
  OverworldNpcAndItemSprites,
  type CharacterFrames,
} from '../../src/render/OverworldNpcAndItemSprites';
import type { MapData } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const RAW = path.join(ROOT, 'scripts/pokecrystal_raw');
const raw = (name: string) => fs.readFileSync(path.join(RAW, name), 'utf8');

// Original map file that places each sprite; its object_event names the palette.
const ORIGINAL_MAP: Record<string, string> = {
  ho_oh: 'maps__TinTowerRoof.asm',
  lugia: 'maps__WhirlIslandLugiaChamber.asm',
};

const placed = Object.entries(npcsByMap).flatMap(([mapId, npcs]) =>
  npcs.filter((n) => n.spriteType in ORIGINAL_MAP).map((npc) => ({ mapId, npc }))
);

/** Day colours 1-3 of an NPC palette, as 8-bit RGB (colour 0 is transparent). */
function dayColours(name: string): number[][] {
  const day = raw('gfx__overworld__npc_sprites.pal').split('; day')[1].split('; nite')[0];
  const line = day.split('\n').find((l) => l.trim().endsWith(`; ${name}`))!;
  const nums = line.split(';')[0].replace('RGB', '').split(',').map(Number);
  return [3, 6, 9].map((i) => nums.slice(i, i + 3).map((v) => Math.round((v * 255) / 31)));
}

describe('Ho-Oh and Lugia overworld sprites come from the original', () => {
  it('both are placed on their original map', () => {
    expect(placed.map((p) => `${p.mapId}:${p.npc.spriteType}`).sort()).toEqual([
      'tin_tower_roof:ho_oh',
      'whirl_island_lugia_chamber:lugia',
    ]);
  });

  it.each(placed)('$mapId draws its own icon, frame for frame', ({ npc }) => {
    const sprite = npc.spriteType;
    const event = raw(ORIGINAL_MAP[sprite])
      .split('\n')
      .find((l) => l.includes(`SPRITE_${sprite.toUpperCase()},`))!;
    const palette = event.match(/PAL_NPC_(\w+)/)![1].toLowerCase();
    const colours = dayColours(palette);

    const icon = PNG.sync.read(fs.readFileSync(path.join(RAW, `gfx__icons__${sprite}.png`)));
    const sheet = PNG.sync.read(fs.readFileSync(path.join(ROOT, 'public', NPC_SHEET_PATHS[sprite])));
    expect([sheet.width, sheet.height]).toEqual([144, 32]);

    let wrong = 0;
    for (let frame = 0; frame < 9; frame++) {
      const iconFrame = frame < 3 ? 0 : 1;
      for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 16; x++) {
          const got = Array.from(sheet.data.subarray((y * 144 + frame * 16 + x) * 4).subarray(0, 4));
          let want = [0, 0, 0, 0];
          if (y >= 16) {
            const grey = icon.data[((iconFrame * 16 + y - 16) * 16 + x) * 4];
            // Source greys 255/170/85/0 are GBC colours 0-3.
            const index = 3 - Math.round(grey / 85);
            if (index > 0) want = [...colours[index - 1], 255];
          }
          if (got.join() !== want.join()) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
  });

  it.each(placed)('$mapId puts that sheet on its map cell', async ({ mapId, npc }) => {
    // One distinct texture per requested path, so the drawn sprite names its file.
    const sheets = new Map<string, Texture>();
    const load = vi.spyOn(Assets, 'load').mockImplementation((async (url: string) => {
      const sheet = new Texture({ source: new TextureSource({ width: 144, height: 32 }) });
      sheets.set(url, sheet);
      return sheet;
    }) as never);
    const npcFrames = new Map<string, CharacterFrames>();
    const lookupMapNpcs = (id: string) => getNpcsForMap(id, new Set());
    for (const visible of lookupMapNpcs(mapId)) {
      await OverworldNpcAndItemSprites.ensureNpcSpriteLoaded(visible.spriteType, npcFrames);
    }

    const npcSprites = new Map<string, Sprite>();
    OverworldNpcAndItemSprites.spawnMapNpcs({
      currentRenderedMap: { id: mapId } as MapData,
      lookupMapNpcs,
      tileSize: 64,
      npcFrames,
      playerFrames: OverworldNpcAndItemSprites.extractCharacterFrames(Texture.WHITE),
      npcSprites,
      activeNpcSpriteList: [],
      npcGrassMasks: new Map(),
      activeNpcGrassMaskList: [],
      isEntityOnTallGrass: () => false,
    });
    load.mockRestore();

    const drawn = npcSprites.get(npc.id)!;
    const sheet = sheets.get(`./assets/sprites/characters/${npc.spriteType}.png`)!;
    expect(drawn.texture.source).toBe(sheet.source);
    expect(drawn.texture.frame.x).toBe(0);
    expect([drawn.x, drawn.y]).toEqual([(npc.renderX + 0.5) * 64, (npc.renderY + 0.85) * 64]);
  });
});
