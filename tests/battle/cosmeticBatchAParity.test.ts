/**
 * @fileoverview Dataset parity for COSMETIC batch A (Battle area) against scripts/pokecrystal_raw/.
 * Rows verified: Move Deleter sprite, One-hit KO text, Teleport/Belly Drum original-bug notes,
 * and the texts that still differ from the original (pinned by existing tests).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { EAST_JOHTO_GENERATED_NPCS } from '../../src/world/generated-npcs/eastJohtoGeneratedNpcs';

const raw = (f: string) => readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', f), 'utf8');
const src = (f: string) => readFileSync(resolve(process.cwd(), f), 'utf8');

describe('cosmetic batch A parity (Battle)', () => {
  it('Move Deleter uses the original SPRITE_SUPER_NERD with an existing sprite file', () => {
    expect(raw('maps__MoveDeletersHouse.asm')).toMatch(/SPRITE_SUPER_NERD[^\n]*MoveDeleter/);
    const npc = EAST_JOHTO_GENERATED_NPCS.move_deleters_house.find((x) => x.id === 'move_deleters_house_super_nerd_0');
    expect(npc?.sprite).toBe('super_nerd');
    expect(existsSync(resolve(process.cwd(), 'public/assets/sprites/characters/super_nerd.png'))).toBe(true);
  });

  it('one-hit KO text matches OneHitKOText', () => {
    expect(raw('data__text__battle.asm')).toContain('text "It\'s a one-hit KO!"');
    expect(src('src/battle/state/OhkoAndCounterMoves.ts')).toContain('"It\'s a one-hit KO!"');
  });

  it('original bug notes that the code deliberately does not copy are present in the source', () => {
    expect(raw('engine__battle__move_effects__teleport.asm')).toContain('BUG: Wild Pokémon can always Teleport');
    expect(raw('engine__battle__move_effects__belly_drum.asm')).toContain('BUG: Belly Drum sharply boosts Attack even with under 50% HP');
    expect(src('src/battle/state/ForceSwitchAndTeleportMoves.ts')).toContain('intended failure branch');
  });

  it('records the texts that still differ from the original (pinned by existing tests, see triage)', () => {
    const battle = raw('data__text__battle.asm');
    expect(battle).toContain('line "refused the gift!"');
    expect(battle).toMatch(/PlayerHitTimesText:\n\ttext "Hit @"[\s\S]*?text " times!"/);
    expect(battle).toContain('line "unaffected!"');
    expect(src('src/battle/state/MultiHitMoves.ts')).toContain("hitsLanded === 1 ? '' : 's'");
  });
});
