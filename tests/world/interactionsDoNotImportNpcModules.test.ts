import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

/**
 * Regression guard: on 2026-12-19 an interaction handler imported the dialogue text from
 * `src/world/npcs/kantoPewterNpcs.ts`. All tests and `tsc` passed, but the production bundle
 * evaluated `npcsByMap` before `makeNpc` existed ("Cannot access 'makeNpc' before
 * initialization") and the game never booted. Only `npm run smoke` caught it.
 * Interaction modules must not import NPC definition modules.
 */
describe('interaction modules stay out of the NPC definition modules', () => {
  const dir = path.resolve(__dirname, '../../src/world/interactions');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.ts'));

  it('finds interaction files to check', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files)('%s has no value import from ../npcs/', (file) => {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    const bad = src
      .split('\n')
      .filter((l) => /^\s*(import|export)\b(?!\s+type\b).*from\s+['"]\.\.\/npcs\//.test(l) || /^\}\s*from\s+['"]\.\.\/npcs\//.test(l));
    expect(bad).toEqual([]);
  });
});
