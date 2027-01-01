/**
 * @fileoverview COSMETIC batch H (UI/HUD + Radio/Pokégear/Audio triage rows).
 * - The Pokédex original data is present in scripts/pokecrystal_raw/ (all 251 dex entries).
 * - The Box "Release" button can show its JS hover colours (no inline !important on them).
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const rawDir = resolve(process.cwd(), 'scripts/pokecrystal_raw');

describe('cosmetic batch H parity (UI / Radio)', () => {
  it('original Pokédex entries exist for all 251 species', () => {
    const entries = readdirSync(rawDir).filter((f) => /^data__pokemon__dex_entries__.+\.asm$/.test(f));
    expect(entries.length).toBeGreaterThanOrEqual(251);
    expect(readdirSync(rawDir)).toContain('data__events__pokedex_ratings.asm');
  });

  it('#box-release-btn inline style leaves background/color/border overridable by hover', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/ui/BoxManagementUI.ts'), 'utf8');
    const start = src.indexOf('<button id="box-release-btn"');
    expect(start).toBeGreaterThan(0);
    const tag = src.slice(start, src.indexOf('</button>', start));
    for (const prop of ['background', 'color', 'border']) {
      expect(tag).toMatch(new RegExp(`${prop}:[^;]*;`));
      expect(tag).not.toMatch(new RegExp(`(^|\\s)${prop}:[^;]*!important`));
    }
  });
});
