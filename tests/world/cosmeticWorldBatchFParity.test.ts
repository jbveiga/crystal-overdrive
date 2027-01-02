/**
 * @fileoverview Dataset parity tests for COSMETIC World batch F fixes and audits,
 * verified directly against scripts/pokecrystal_raw/*.asm (never .pokecrystal-ref/).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { getGoldenrodAndRoute34Interactions } from '../../src/world/interactions/GoldenrodAndRoute34Interactions';
import { createEcruteakToRoute39Npcs } from '../../src/world/npcs/ecruteakToRoute39Npcs';
import { createOriginalFifthPassJohtoNpcs } from '../../src/world/npcs/originalFifthPassJohtoNpcs';
import { createOriginalFourthPassJohtoNpcs } from '../../src/world/npcs/originalFourthPassJohtoNpcs';
import { createKantoCeruleanNpcs } from '../../src/world/npcs/kantoCeruleanNpcs';
import { createSeaRoutesNpcs } from '../../src/world/npcs/seaRoutesNpcs';

const RAW = (name: string) =>
  readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', name), 'utf8');

const MAP_JSON = (id: string) =>
  JSON.parse(readFileSync(resolve(process.cwd(), 'public/assets/data/maps', `${id}.json`), 'utf8'));

describe('COSMETIC World batch F parity against scripts/pokecrystal_raw/', () => {
  it('all 5 Team Rocket Base B1F security cameras require facing UP (BGEVENT_UP)', () => {
    const asm = RAW('maps__TeamRocketBaseB1F.asm');
    const cameras: Array<[number, number]> = [
      [24, 1],
      [6, 1],
      [8, 15],
      [22, 15],
      [24, 5],
    ];
    const mapJson = MAP_JSON('team_rocket_base_b1f');
    for (const [x, y] of cameras) {
      expect(asm, `camera (${x},${y})`).toMatch(
        new RegExp(`bg_event\\s+${x},\\s+${y},\\s+BGEVENT_UP,\\s+TeamRocketBaseB1FSecurityCamera`)
      );
      expect(
        mapJson.bgEvents.some((b: any) => b.x === x && b.y === y),
        `map JSON bgEvent (${x},${y})`
      ).toBe(true);

      for (const dir of ['DOWN', 'LEFT', 'RIGHT'] as const) {
        const openDialogue = vi.fn();
        const ctx: any = {
          playerName: 'GOLD',
          player: { x, y, direction: dir },
          storyFlags: new Set<string>(),
          inventory: { items: {}, keyItems: [], tms: [] },
          openDialogue,
        };
        expect(
          FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, mapJson, x, y),
          `(${x},${y}) facing ${dir}`
        ).toBe(false);
        expect(openDialogue).not.toHaveBeenCalled();
      }

      const openDialogueUp = vi.fn();
      const ctxUp: any = {
        playerName: 'GOLD',
        player: { x, y: y + 1, direction: 'UP' },
        storyFlags: new Set<string>(),
        inventory: { items: {}, keyItems: [], tms: [] },
        openDialogue: openDialogueUp,
      };
      expect(
        FieldObstacleDispatcher.handleFieldAndBgInteraction(ctxUp, mapJson, x, y),
        `(${x},${y}) facing UP`
      ).toBe(true);
      expect(openDialogueUp).toHaveBeenCalledTimes(1);
      expect(openDialogueUp.mock.calls[0][0]).toEqual([
        'It\'s a PERSIAN statue…',
        'Its eyes are oddly shiny.',
      ]);
    }
  });

  it('Ruins of Alph Kabuto Chamber right wall (4,0) shows hole text once opened', () => {
    const asm = RAW('maps__RuinsOfAlphKabutoChamber.asm');
    expect(asm).toMatch(/RuinsOfAlphKabutoChamberWallHoleText:\s*\n\s*text "There's a big hole"\s*\n\s*line "in the wall!"/);
    const mapJson = MAP_JSON('ruins_of_alph_kabuto_chamber');

    const runWith = (flags: string[]) => {
      let opened: string[] = [];
      const ctx: any = {
        playerName: 'GOLD',
        player: { x: 4, y: 1, direction: 'UP' },
        storyFlags: new Set<string>(flags),
        inventory: { items: {}, keyItems: [], tms: [] },
        openDialogue: (pages: string[]) => { opened = pages; },
      };
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, mapJson, 4, 0)).toBe(true);
      return opened;
    };

    expect(runWith([])).toEqual(['Patterns appeared on the walls…']);
    expect(runWith(['EVENT_WALL_OPENED_IN_KABUTO_CHAMBER'])).toEqual(["There's a big hole\nin the wall!"]);
    expect(runWith(['ruins_kabuto_vault_opened'])).toEqual(["There's a big hole\nin the wall!"]);
  });

  it('Goldenrod Cooltrainer F2 uses GoldenrodCityCooltrainerF2Text_GotRadioCard once player has Radio Card', () => {
    const asm = RAW('maps__GoldenrodCity.asm');
    expect(asm).toMatch(/GoldenrodCityCooltrainerF2Text_GotRadioCard:\s*\n\s*text "Oh, your #GEAR"\s*\n\s*line "works as a radio!"/);

    const npc = createOriginalFourthPassJohtoNpcs().goldenrod_city.find(
      (n) => n.id === 'origciv_goldenrod_cooltrainer_f_2'
    );
    expect(npc).toBeDefined();

    const reg = getGoldenrodAndRoute34Interactions().find(
      (r) => r.npcIds?.includes('origciv_goldenrod_cooltrainer_f_2')
    );
    expect(reg).toBeDefined();

    const runWith = (flags: string[]) => {
      let opened: string[] = [];
      const ctx: any = {
        storyFlags: new Set<string>(flags),
        openDialogue: (pages: string[]) => { opened = pages; },
      };
      reg!.handler(npc!, {} as any, ctx);
      return opened;
    };

    expect(runWith([])).toEqual(npc!.pages);
    for (const flag of ['has_radio_card', 'ENGINE_RADIO_CARD', 'HAS_RADIO_CARD']) {
      expect(runWith([flag]), flag).toEqual(['Oh, your POKéGEAR\nworks as a radio!']);
    }
  });

  it('Tin Tower 1F NPCs and Whirl Island Lugia match original coordinates and movement types', () => {
    const asm = RAW('maps__TinTower1F.asm');
    const tinNpcs = [
      ...createEcruteakToRoute39Npcs().tin_tower_1f,
      ...createOriginalFifthPassJohtoNpcs().tin_tower_1f,
    ];
    const expected: Array<[string, number, number, string, string]> = [
      ['suicune_altar', 9, 9, 'SPRITEMOVEDATA_STILL', 'STILL'],
      ['tin_tower_1f_raikou', 7, 9, 'SPRITEMOVEDATA_STILL', 'STILL'],
      ['tin_tower_1f_entei', 12, 9, 'SPRITEMOVEDATA_STILL', 'STILL'],
      ['tin_tower_eusine', 8, 3, 'SPRITEMOVEDATA_SPINRANDOM_SLOW', 'SPINRANDOM'],
      ['wise_trio_gaku', 5, 9, 'SPRITEMOVEDATA_SPINRANDOM_SLOW', 'SPINRANDOM'],
      ['wise_trio_masa', 11, 11, 'SPRITEMOVEDATA_SPINRANDOM_SLOW', 'SPINRANDOM'],
      ['wise_trio_koji', 14, 6, 'SPRITEMOVEDATA_SPINRANDOM_SLOW', 'SPINRANDOM'],
      ['tin_tower_1f_sage_4', 4, 2, 'SPRITEMOVEDATA_WALK_UP_DOWN', 'WALK_UP_DOWN'],
      ['tin_tower_sage', 9, 1, 'SPRITEMOVEDATA_STANDING_DOWN', 'STILL'],
      ['tin_tower_1f_sage_6', 14, 2, 'SPRITEMOVEDATA_WALK_LEFT_RIGHT', 'WALK_LEFT_RIGHT'],
    ];

    for (const [id, x, y, asmMove, gameMove] of expected) {
      expect(asm, `${id} asm`).toMatch(new RegExp(`object_event\\s+${x},\\s+${y},\\s+\\w+,\\s+${asmMove}`));
      const npc = tinNpcs.find((n) => n.id === id);
      expect(npc, id).toBeDefined();
      expect([npc!.x, npc!.y], `${id} coords`).toEqual([x, y]);
      if (id === 'suicune_altar' || id === 'tin_tower_1f_raikou' || id === 'tin_tower_1f_entei') {
        expect(npc!.movementType ?? 'STILL', `${id} movement`).toBe(gameMove);
      } else {
        expect(npc!.movementType, `${id} movement`).toBe(gameMove);
      }
    }

    const lugia = createSeaRoutesNpcs().whirl_island_lugia_chamber.find((n) => n.id === 'whirl_island_lugia');
    expect(lugia).toBeDefined();
    expect([lugia!.x, lugia!.y]).toEqual([9, 5]);
    expect(createKantoCeruleanNpcs().route_24.find((n) => n.id === 'route_24_rocket_grunt')?.movementType).toBe('SPINRANDOM');
  });

  it('Pewter/Viridian gym statues and DifficultBookshelfText are vendored in scripts/pokecrystal_raw/', () => {
    expect(RAW('maps__PewterGym.asm')).toMatch(/bg_event\s+2,\s+11,\s+BGEVENT_READ,\s+PewterGymStatue/);
    expect(RAW('maps__PewterGym.asm')).toMatch(/bg_event\s+7,\s+11,\s+BGEVENT_READ,\s+PewterGymStatue/);
    expect(RAW('maps__ViridianGym.asm')).toMatch(/bg_event\s+3,\s+13,\s+BGEVENT_READ,\s+ViridianGymStatue/);
    expect(RAW('maps__ViridianGym.asm')).toMatch(/bg_event\s+6,\s+13,\s+BGEVENT_READ,\s+ViridianGymStatue/);
    expect(RAW('data__text__std_text.asm')).toMatch(/DifficultBookshelfText:\s*\n\s*text "It's full of"\s*\n\s*line "difficult books\."/);
    expect(MAP_JSON('pewter_gym').bgEvents.length).toBe(2);
    expect(MAP_JSON('viridian_gym').bgEvents.length).toBe(2);
  });
});
