import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';

const root = path.resolve(__dirname, '../..');
const parties = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/data__trainers__parties.asm'), 'utf8');

/** KIMONO_GIRL (2..6) in the original: one Eevee evolution each, level 17. */
function originalKimonoGirls(): Record<string, { species: string; level: number }> {
  const block = parties.slice(parties.indexOf('KimonoGirlGroup:'), parties.indexOf('TwinsGroup:'));
  const result: Record<string, { species: string; level: number }> = {};
  for (const m of block.matchAll(/db "(\w+)@", TRAINERTYPE_NORMAL\s+db (\d+), (\w+)\s+db -1/g)) {
    // Entry (1) is NAOKO's three-mon team (Skiploom/Vulpix), unused by the theater; the one-mon entry overwrites nothing else
    result[m[1].toLowerCase()] = { species: m[3].toLowerCase(), level: Number(m[2]) };
  }
  return result;
}

describe('Dance Theater Kimono Girls match parties.asm and maps/DanceTheater.asm', () => {
  const original = originalKimonoGirls();
  const npcs = createNpcsByMap().dance_theater ?? [];
  const girls = ['naoko', 'sayo', 'zuki', 'kuni', 'miki'];

  it.each(girls)('%s fights exactly the original single Eevee evolution, talk-only sight', (name) => {
    const npc = npcs.find((n) => n.id === `kimono_${name}`);
    expect(npc, `kimono_${name} placed`).toBeTruthy();
    const trainer = npc as unknown as { trainerTeam: { speciesId: string; level: number }[]; visionRange: number };
    expect(trainer.trainerTeam).toHaveLength(1);
    expect(trainer.trainerTeam[0].speciesId).toBe(original[name].species);
    expect(trainer.trainerTeam[0].level).toBe(original[name].level);
    expect(trainer.visionRange).toBe(0);
  });

  it('the original lists exactly these five theater girls', () => {
    expect(Object.keys(original).sort()).toEqual([...girls].sort());
  });
});
