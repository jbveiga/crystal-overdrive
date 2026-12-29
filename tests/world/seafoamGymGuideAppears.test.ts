import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { applyMapNpcStoryMutations, npcsByMap } from '../../src/world/npcData';

// Original: maps__SeafoamGym.asm:26 `appear SEAFOAMGYM_GYM_GUIDE` runs only after the Blaine battle;
// the guide object (line 170) is hidden by EVENT_SEAFOAM_GYM_GYM_GUIDE until then.
const asm = fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw/maps__SeafoamGym.asm'), 'utf8');

describe('Seafoam Gym Guide appears only after Blaine', () => {
  it('matches the original script', () => {
    expect(asm).toContain('appear SEAFOAMGYM_GYM_GUIDE');
    expect(asm).toMatch(/SeafoamGymGuideScript, EVENT_SEAFOAM_GYM_GYM_GUIDE/);
  });

  const active = (flags: string[]) =>
    applyMapNpcStoryMutations('seafoam_gym', npcsByMap.seafoam_gym.map((n) => ({ ...n })), new Set(flags)).map((n) => n.id);

  it('guide is absent from a new game, Blaine is present', () => {
    const ids = active([]);
    expect(ids).not.toContain('seafoam_gym_boy_1');
    expect(ids).toContain('seafoam_gym_boy_0');
  });

  it('guide appears once Blaine is defeated', () => {
    expect(active(['blaine_defeated'])).toContain('seafoam_gym_boy_1');
  });
});
