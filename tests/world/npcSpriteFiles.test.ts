import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap } from '../../src/world/npcData';
import { NPC_SHEET_PATHS } from '../../src/render/OverworldNpcAndItemSprites';

const ROOT = path.resolve(__dirname, '../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

describe('NPC sprite file resolution (dataset-wide)', () => {
  it('every entry in NPC_SHEET_PATHS resolves to an existing file on disk', () => {
    const missing: Array<{ spriteType: string; assetPath: string }> = [];
    for (const [spriteType, assetPath] of Object.entries(NPC_SHEET_PATHS)) {
      const normalized = assetPath.replace(/^\.\//, '');
      const fullPath = path.join(PUBLIC_DIR, normalized);
      if (!fs.existsSync(fullPath)) {
        missing.push({ spriteType, assetPath });
      }
    }
    expect(missing).toEqual([]);
  });

  it('every spriteType used by any NPC across all maps exists in NPC_SHEET_PATHS and on disk', () => {
    const missing: Array<{ mapId: string; npcId: string; spriteType: string }> = [];
    let npcCount = 0;

    for (const [mapId, npcs] of Object.entries(npcsByMap)) {
      for (const npc of npcs) {
        npcCount++;
        const assetPath = NPC_SHEET_PATHS[npc.spriteType];
        if (!assetPath) {
          missing.push({ mapId, npcId: npc.id, spriteType: npc.spriteType });
          continue;
        }
        const normalized = assetPath.replace(/^\.\//, '');
        const fullPath = path.join(PUBLIC_DIR, normalized);
        if (!fs.existsSync(fullPath)) {
          missing.push({ mapId, npcId: npc.id, spriteType: npc.spriteType });
        }
      }
    }

    expect(npcCount).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('extracted original pokecrystal sprites are present as 144x32 PNGs', () => {
    const extracted = [
      'cooltrainer_m.png',
      'clair.png',
      'pryce.png',
      'fairy.png',
      'bird.png',
      'monster.png',
      'gym_guide.png',
    ];
    for (const file of extracted) {
      const fullPath = path.join(PUBLIC_DIR, 'assets/sprites/characters', file);
      expect(fs.existsSync(fullPath), `${file} should exist`).toBe(true);
      const buf = fs.readFileSync(fullPath);
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      expect(width, `${file} width`).toBe(144);
      expect(height, `${file} height`).toBe(32);
    }
  });
});
