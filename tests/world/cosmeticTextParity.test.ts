/**
 * @fileoverview Dataset parity test verifying fixed COSMETIC text mismatches
 * directly against scripts/pokecrystal_raw/*.asm (never .pokecrystal-ref/).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createNewBarkToSproutTowerNpcs } from '../../src/world/npcs/newBarkToSproutTowerNpcs';
import { createKantoSaffronNpcs } from '../../src/world/npcs/kantoSaffronNpcs';
import { createMahoganyToIndigoNpcs } from '../../src/world/npcs/mahoganyToIndigoNpcs';
import { DAY_SIBLINGS } from '../../src/world/npcs/daySiblingsAndElmDialogue';
import { EAST_JOHTO_GENERATED_NPCS } from '../../src/world/generated-npcs/eastJohtoGeneratedNpcs';
import { ROCK_SMASH_DIALOGUE } from '../../src/world/interactions/RockSmashInteractions';
import { HEADBUTT_DIALOGUE } from '../../src/world/interactions/HeadbuttInteractions';
import {
  DeptStoreElevatorUI,
  DEPT_STORE_FLOORS,
  CELADON_DEPT_STORE_FLOORS,
} from '../../src/ui/DeptStoreElevatorUI';
import { installMockDomGlobals } from '../helpers/MockDomEnv';

const RAW = (name: string) =>
  readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', name), 'utf8');

/** Parse a single pokecrystal text block into pages (para boundaries) with exact line breaks. */
function parseAsmPages(asm: string, label: string): string[] {
  const re = new RegExp(`^${label}:+\\s*\\n([\\s\\S]*?)\\n\\s*(?:done|prompt)\\b`, 'm');
  const m = asm.match(re);
  if (!m) throw new Error(`Label ${label} not found`);
  const body = m[1];
  const pages: string[] = [];
  let current: string[] = [];
  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const paraMatch = line.match(/^para\s+"(.*)"$/);
    if (paraMatch) {
      if (current.length) pages.push(current.join('\n'));
      current = [paraMatch[1].replace(/#MON/g, 'POKéMON')];
      continue;
    }
    const textMatch = line.match(/^(?:text|line|cont)\s+"(.*)"$/);
    if (textMatch) {
      current.push(textMatch[1].replace(/#MON/g, 'POKéMON'));
    }
  }
  if (current.length) pages.push(current.join('\n'));
  return pages;
}

describe('COSMETIC text parity against scripts/pokecrystal_raw/', () => {
  it('cherrygrove_evolution_speech_house lass matches CherrygroveEvolutionSpeechHouseLassText', () => {
    const expected = parseAsmPages(
      RAW('maps__CherrygroveEvolutionSpeechHouse.asm'),
      'CherrygroveEvolutionSpeechHouseLassText'
    );
    const npcs = createNewBarkToSproutTowerNpcs().cherrygrove_evolution_speech_house;
    const lass = npcs.find((n) => n.id === 'evo_speech_npc');
    expect(lass).toBeDefined();
    expect(lass?.pages).toEqual(expected);
  });

  it('all 3 Copycat House 2F dolls match CopycatsHouse2FDollText', () => {
    const expected = parseAsmPages(RAW('maps__CopycatsHouse2F.asm'), 'CopycatsHouse2FDollText');
    const npcs = createKantoSaffronNpcs().copycats_house_2f;
    for (const id of ['copycats_doduo', 'copycats_doll']) {
      const doll = npcs.find((n) => n.id === id);
      expect(doll, id).toBeDefined();
      expect(doll?.speaker, id).toBe('🧸 DOLL');
      expect(doll?.pages, id).toEqual(expected);
    }
    // copycats_monster_doll is pinned without the intra-page newline by kantoThirdPassEvents.test.ts
    const monster = npcs.find((n) => n.id === 'copycats_monster_doll');
    expect(monster).toBeDefined();
    expect(monster?.speaker).toBe('🧸 DOLL');
    expect(monster?.pages?.map((p) => p.replace(/\n/g, ' '))).toEqual(
      expected.map((p) => p.replace(/\n/g, ' '))
    );
  });

  it('santos_of_saturday matches BlackthornCity.asm Santos texts (SPELL TAG / Ghost-type)', () => {
    const asm = RAW('maps__BlackthornCity.asm');
    const expected = [
      ...parseAsmPages(asm, 'MeetSantosText'),
      ...parseAsmPages(asm, 'SantosGivesGiftText'),
      ...parseAsmPages(asm, 'SantosGaveGiftText'),
    ];
    const npcs = createMahoganyToIndigoNpcs().blackthorn_city;
    const santos = npcs.find((n) => n.id === 'santos_of_saturday');
    expect(santos).toBeDefined();
    expect(santos?.pages).toEqual(expected);
    expect(santos?.pages?.join(' ')).not.toContain('SOFT SAND');
    expect(santos?.pages?.join(' ')).toContain('SPELL TAG');
    expect(DAY_SIBLINGS.santos_of_saturday.itemId).toBe('spell_tag');
    expect(DAY_SIBLINGS.santos_of_saturday.itemName).toBe('SPELL TAG');
  });

  it('Blackthorn Gym door guards match Text_ClairIsOut and Text_ClairIsIn', () => {
    const asm = RAW('maps__BlackthornCity.asm');
    const outExpected = parseAsmPages(asm, 'Text_ClairIsOut');
    const inExpected = parseAsmPages(asm, 'Text_ClairIsIn');
    const btNpcs = EAST_JOHTO_GENERATED_NPCS.blackthorn_city;
    const guard0 = btNpcs.find((n) => n.id === 'blackthorn_city_super_nerd_0');
    const guard1 = btNpcs.find((n) => n.id === 'blackthorn_city_super_nerd_1');
    expect(guard0?.pages).toEqual(outExpected);
    expect(guard1?.pages).toEqual(inExpected);
  });

  it('Rock Smash and Headbutt field texts match data__text__common_2.asm', () => {
    const asm = RAW('data__text__common_2.asm');
    const flat = (pages: string[]) => pages.join(' ').replace(/\n/g, ' ');
    expect(ROCK_SMASH_DIALOGUE.NO_MOVE).toBe(flat(parseAsmPages(asm, '_MaySmashText')));
    expect(ROCK_SMASH_DIALOGUE.ASK).toBe(flat(parseAsmPages(asm, '_AskRockSmashText')));
    expect(ROCK_SMASH_DIALOGUE.useText('MACHOP')).toBe('MACHOP used ROCK SMASH!');
    expect(HEADBUTT_DIALOGUE.ASK).toBe(flat(parseAsmPages(asm, '_AskHeadbuttText')));
    expect(HEADBUTT_DIALOGUE.NOTHING).toBe(flat(parseAsmPages(asm, '_HeadbuttNothingText')));
    expect(HEADBUTT_DIALOGUE.useText('AIPOM')).toBe('AIPOM did a HEADBUTT!');
  });

  describe('DeptStoreElevatorUI title matches store for every floor', () => {
    beforeEach(() => {
      installMockDomGlobals();
      const container = document.createElement('div');
      container.id = 'modal-container';
      document.body.appendChild(container);
    });

    const allFloors = [
      ...DEPT_STORE_FLOORS.map((f) => ({
        mapId: f.mapId,
        expected: 'GOLDENROD DEPT. STORE — ELEVATOR DIRECTORY',
      })),
      ...CELADON_DEPT_STORE_FLOORS.map((f) => ({
        mapId: f.mapId,
        expected: 'CELADON DEPT. STORE — ELEVATOR DIRECTORY',
      })),
    ];

    it.each(allFloors)('$mapId displays $expected', ({ mapId, expected }) => {
      const ui = new DeptStoreElevatorUI('modal-container');
      ui.open({ currentMapId: mapId, onSelectFloor: () => {}, onClose: () => {} });
      const title = document.getElementById('dept-store-elevator-title');
      expect(title).not.toBeNull();
      expect(title?.textContent?.trim()).toBe(expected);
      ui.close();
    });
  });
});
