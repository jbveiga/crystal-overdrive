/**
 * @fileoverview Dataset parity for COSMETIC batch G (QA / Hygiene area) against scripts/pokecrystal_raw/.
 * Rows verified: NPC movement (people who stand still in the original must not wander) and the
 * Lake of Rage Lance position.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createNpcsByMap } from '../../src/world/npcData';
import { ORIGINAL_STILL_NPC_COORDS } from '../../src/world/npcs/originalStillNpcs';

const rawDir = resolve(process.cwd(), 'scripts/pokecrystal_raw');
const rawFiles = new Map<string, string>();
for (const f of readdirSync(rawDir)) {
  const m = f.match(/^maps__(.+)\.asm$/);
  if (m) rawFiles.set(m[1].toLowerCase(), f);
}

function originalMoveData(mapId: string): Map<string, string> {
  const file = rawFiles.get(mapId.replace(/_/g, ''));
  const out = new Map<string, string>();
  if (!file) return out;
  for (const line of readFileSync(resolve(rawDir, file), 'utf8').split('\n')) {
    const m = line.match(/object_event\s+(\d+),\s*(\d+),\s*\w+,\s*(SPRITEMOVEDATA_\w+)/);
    if (m) out.set(`${m[1]},${m[2]}`, m[3]);
  }
  return out;
}

describe('cosmetic batch G parity (QA / Hygiene)', () => {
  const npcsByMap = createNpcsByMap() as Record<string, Array<{ id: string; x: number; y: number; wanders?: boolean; movementType?: string }>>;

  it('every NPC that stands still in the original (all maps) does not wander here', () => {
    const offenders: string[] = [];
    let checked = 0;
    for (const mapId of Object.keys(npcsByMap)) {
      const orig = originalMoveData(mapId);
      for (const n of npcsByMap[mapId]) {
        const md = orig.get(`${n.x},${n.y}`);
        if (!md || !/STILL|STANDING/.test(md)) continue;
        checked++;
        if (n.wanders) offenders.push(`${mapId}:${n.id}@${n.x},${n.y} ${n.movementType}`);
      }
    }
    expect(checked).toBeGreaterThan(300);
    expect(offenders).toEqual([]);
  });

  it('the pinned table only lists coordinates that really are still in the original', () => {
    for (const [mapId, coords] of Object.entries(ORIGINAL_STILL_NPC_COORDS)) {
      const orig = originalMoveData(mapId);
      for (const c of coords) expect(orig.get(c), `${mapId}@${c}`).toMatch(/STILL|STANDING/);
    }
  });

  it('Lance at the Lake of Rage stands on the original tile (21,28) facing up', () => {
    const raw = readFileSync(resolve(rawDir, 'maps__LakeOfRage.asm'), 'utf8');
    expect(raw).toMatch(/object_event 21, 28, SPRITE_LANCE, SPRITEMOVEDATA_STANDING_UP/);
    const lance = npcsByMap.lake_of_rage.find((n) => n.id === 'lake_of_rage_lance');
    expect([lance?.x, lance?.y]).toEqual([21, 28]);
    expect(lance?.wanders).toBe(false);
  });
});
