/**
 * @fileoverview Parity tests for `ReturnShuckie` (`engine__events__shuckle.asm` & `maps__ManiasHouse.asm`).
 */
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import {
  evaluateReturnShuckie,
  getOlivineAndVictoryRoadQuestInteractions,
} from '../../src/world/interactions/OlivineAndVictoryRoadQuestInteractions';
import { PokemonFactory } from '../../src/battle/PokemonFactory';

const rawDir = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const shuckleAsm = fs.readFileSync(path.join(rawDir, 'engine__events__shuckle.asm'), 'utf8');
const maniaAsm = fs.readFileSync(path.join(rawDir, 'maps__ManiasHouse.asm'), 'utf8');

function getManiaHandler() {
  const entry = getOlivineAndVictoryRoadQuestInteractions().find(
    (r) => r.npcIds?.includes('cianwood_kirk') || r.actions?.includes('MANIA_SHUCKLE_EVENT')
  );
  if (!entry) throw new Error('MANIA_SHUCKLE_EVENT registration not found');
  return entry.handler;
}

function makeShuckie(overrides: Record<string, unknown> = {}) {
  const mon = PokemonFactory.create('shuckle', 20, ['constrict', 'bide', 'encore', 'safeguard']);
  mon.nickname = 'SHUCKIE';
  mon.heldItem = 'berry';
  mon.originalTrainer = 'KIRK';
  mon.otId = '518';
  mon.friendship = 70;
  return Object.assign(mon, overrides);
}

describe('ReturnShuckie parity (engine__events__shuckle.asm & maps__ManiasHouse.asm)', () => {
  it('matches original MANIA_OT_ID (00518) and friendship threshold (150)', () => {
    expect(shuckleAsm).toMatch(/DEF MANIA_OT_ID EQU 00518/);
    expect(shuckleAsm).toMatch(/cp 150/);
    expect(maniaAsm).toMatch(/EVENT_MANIA_TOOK_SHUCKIE_OR_LET_YOU_KEEP_HIM/);
  });

  it.each([
    {
      name: 'wrong species / not in party',
      party: () => [PokemonFactory.create('rattata', 5, ['tackle'])],
      expected: 'SHUCKIE_WRONG_MON',
    },
    {
      name: 'wrong OT ID',
      party: () => [makeShuckie({ otId: '12345' }), PokemonFactory.create('rattata', 5, ['tackle'])],
      expected: 'SHUCKIE_WRONG_MON',
    },
    {
      name: 'fainted Shuckie',
      party: () => [makeShuckie({ currentHp: 0 }), PokemonFactory.create('rattata', 5, ['tackle'])],
      expected: 'SHUCKIE_FAINTED',
    },
    {
      name: 'happiness >= 150 (lets player keep)',
      party: () => [makeShuckie({ friendship: 150 }), PokemonFactory.create('rattata', 5, ['tackle'])],
      expected: 'SHUCKIE_HAPPY',
    },
    {
      name: 'canon MANIA OT with low happiness returns',
      party: () => [makeShuckie({ originalTrainer: 'MANIA', friendship: 149 }), PokemonFactory.create('rattata', 5, ['tackle'])],
      expected: 'SHUCKIE_RETURNED',
    },
    {
      name: 'only mon in party guards against softlock',
      party: () => [makeShuckie({ friendship: 70 })],
      expected: 'SHUCKIE_LAST_MON',
    },
  ])('evaluateReturnShuckie: $name', ({ party, expected }) => {
    expect(evaluateReturnShuckie(party()).result).toBe(expected);
  });

  it('keeps same-day message on the day Shuckie was received, then asks to return on a later day', () => {
    const handler = getManiaHandler();
    const storyFlags = new Set<string>();
    const playerParty: any[] = [PokemonFactory.create('cyndaquil', 20, ['ember'])];
    let currentDay = 1;
    let lastPages: string[] = [];
    let choiceAnswer: string | null = 'NO';
    const saveCurrentGame = vi.fn();

    const makeCtx = () =>
      ({
        storyFlags,
        playerParty,
        playerName: 'Gold',
        gameClock: { getDayOfWeek: () => currentDay, getDayKey: () => `2026-12-0${currentDay}` },
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        openDialogue: (pages: string[], _speaker: string, cb?: () => void) => {
          lastPages = pages;
          cb?.();
        },
        openChoiceDialogue: (_pages: string[], _speaker: string, cb?: (choice: string | null) => void) => {
          cb?.(choiceAnswer);
        },
        saveCurrentGame,
        showToast: vi.fn(),
      }) as any;

    const npc = { id: 'cianwood_kirk', speaker: '🐢 KIRK' } as any;
    const map = { id: 'manias_house' } as any;

    // Day 1: receive Shuckie
    handler(npc, map, makeCtx());
    expect(playerParty).toHaveLength(2);
    expect(storyFlags.has('received_shuckie')).toBe(true);

    // Same day: tells player to take good care of it
    handler(npc, map, makeCtx());
    expect(lastPages[0]).toContain('Take good care of it');

    // Day 2, player says NO: refused dialogue, Shuckie stays
    currentDay = 2;
    choiceAnswer = 'NO';
    handler(npc, map, makeCtx());
    expect(lastPages[0]).toContain('same as being robbed');
    expect(playerParty).toHaveLength(2);

    // Day 2, player says YES with low happiness (70 < 150): Shuckie returned
    choiceAnswer = 'YES';
    handler(npc, map, makeCtx());
    expect(lastPages[0]).toContain('Thank you!');
    expect(playerParty).toHaveLength(1);
    expect(storyFlags.has('EVENT_MANIA_TOOK_SHUCKIE_OR_LET_YOU_KEEP_HIM')).toBe(true);
    expect(storyFlags.has('returned_shuckie')).toBe(true);

    // Post-event: happiness speech
    handler(npc, map, makeCtx());
    expect(lastPages[0]).toContain('happiness is being with a person');
  });

  it('lets the player keep Shuckie when happiness >= 150 and sets completion flag', () => {
    const handler = getManiaHandler();
    const shuckie = makeShuckie({ friendship: 150 });
    const playerParty: any[] = [PokemonFactory.create('cyndaquil', 20, ['ember']), shuckie];
    const storyFlags = new Set<string>(['received_shuckie', 'EVENT_GOT_SHUCKIE']);
    let lastPages: string[] = [];

    const ctx = {
      storyFlags,
      playerParty,
      playerName: 'Gold',
      gameClock: { getDayOfWeek: () => 3, getDayKey: () => '2026-12-03' },
      openDialogue: (pages: string[], _speaker: string, cb?: () => void) => {
        lastPages = pages;
        cb?.();
      },
      openChoiceDialogue: (_pages: string[], _speaker: string, cb?: (choice: string | null) => void) => {
        cb?.('YES');
      },
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    } as any;

    handler({ id: 'cianwood_kirk', speaker: '🐢 KIRK' } as any, { id: 'manias_house' } as any, ctx);
    expect(playerParty).toHaveLength(2);
    expect(lastPages.join(' ')).toContain('should keep it');
    expect(storyFlags.has('EVENT_MANIA_TOOK_SHUCKIE_OR_LET_YOU_KEEP_HIM')).toBe(true);
    expect(storyFlags.has('returned_shuckie')).toBe(false);
  });
});
