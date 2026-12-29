import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';

const ARIANA = 'executive_ariana_radio_3f';
const ARCHER = 'archer_radio_3f';
const load = (m: string) => JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${m}.json`), 'utf8'));

describe('Radio Tower executive layout: Ariana & Archer on 5F (original maps__RadioTower5F.asm)', () => {
  const npcs = createNpcsByMap();

  it('both executives live on 5F (not 3F) on original tiles and walkable positions clear of warps', () => {
    expect(npcs.radio_tower_3f.some((n: any) => /ariana|archer/.test(n.id))).toBe(false);
    const map = load('radio_tower_5f');
    const occupied = new Set([...map.warps.map((w: any) => `${w.x},${w.y}`)]);
    const expected: Record<string, [number, number, string]> = {
      [ARIANA]: [17, 2, 'LEFT'],
      [ARCHER]: [13, 5, 'LEFT'],
    };
    for (const id of [ARIANA, ARCHER]) {
      const n: any = npcs.radio_tower_5f.find((x: any) => x.id === id)!;
      expect(n).toBeDefined();
      expect([n.x, n.y, n.direction]).toEqual(expected[id]);
      expect([0, 2]).toContain(map.collisionGrid[n.y * map.width + n.x]);
      expect(occupied.has(`${n.x},${n.y}`)).toBe(false);
    }
  });

  it('they only appear once the Card Key shutter has been opened, and vanish when defeated/liberated', () => {
    const none = new Set<string>();
    expect(isNpcActiveForStoryFlags(ARIANA, none)).toBe(false);
    expect(isNpcActiveForStoryFlags(ARCHER, none)).toBe(false);
    // Having the key alone is not enough: the shutter must be opened
    const key = new Set(['card_key_obtained']);
    expect(isNpcActiveForStoryFlags(ARIANA, key)).toBe(false);
    expect(isNpcActiveForStoryFlags(ARCHER, key)).toBe(false);
    const open = new Set(['card_key_obtained', 'EVENT_USED_CARD_KEY']);
    expect(isNpcActiveForStoryFlags(ARIANA, open)).toBe(true);
    expect(isNpcActiveForStoryFlags(ARCHER, open)).toBe(true);
    expect(isNpcActiveForStoryFlags(ARIANA, new Set([...open, 'ariana_defeated']))).toBe(false);
    expect(isNpcActiveForStoryFlags(ARIANA, new Set([...open, 'radio_tower_liberated']))).toBe(false);
    expect(isNpcActiveForStoryFlags(ARCHER, new Set([...open, 'radio_tower_liberated']))).toBe(false);
  });

  it('keeps canonical teams: Ariana (Arbok, Vileplume, Murkrow) and Archer (Houndour, Koffing, Houndoom)', () => {
    const species = (id: string) => (npcs.radio_tower_5f.find((x: any) => x.id === id) as any).trainerTeam.map((p: any) => p.speciesId);
    expect(species(ARIANA)).toEqual(['arbok', 'vileplume', 'murkrow']);
    expect(species(ARCHER)).toEqual(['houndour', 'koffing', 'houndoom']);
  });
});
