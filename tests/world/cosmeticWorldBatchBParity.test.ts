/**
 * @fileoverview Dataset parity tests for COSMETIC World batch B fixes,
 * verified directly against scripts/pokecrystal_raw/*.asm (never .pokecrystal-ref/).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEcruteakToRoute39Npcs } from '../../src/world/npcs/ecruteakToRoute39Npcs';
import { createKantoCeruleanNpcs } from '../../src/world/npcs/kantoCeruleanNpcs';
import { createKantoCeladonNpcs } from '../../src/world/npcs/kantoCeladonNpcs';
import { createOriginalKantoRestNpcs } from '../../src/world/npcs/originalKantoRestNpcs';
import { createOriginalLateJohtoNpcs } from '../../src/world/npcs/originalLateJohtoNpcs';
import { createVioletToUnionCaveNpcs } from '../../src/world/npcs/violetToUnionCaveNpcs';
import { createGoldenrodCityNpcs } from '../../src/world/npcs/goldenrodCityNpcs';
import { createAzaleaToIlexNpcs } from '../../src/world/npcs/azaleaToIlexNpcs';
import { createOlivineToIndigoNpcs } from '../../src/world/npcs/olivineToIndigoNpcs';
import { createKantoSaffronNpcs } from '../../src/world/npcs/kantoSaffronNpcs';
import { followsClock } from '../../src/world/map/clockMaps';
import { getJohtoTownServiceInteractions } from '../../src/world/interactions/JohtoTownServiceInteractions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';

const RAW = (name: string) =>
  readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', name), 'utf8');

function parseAsmPages(asm: string, label: string): string[] {
  const re = new RegExp(`^${label}:+\\s*\\n([\\s\\S]*?)\\n\\s*(?:done|prompt)\\b`, 'm');
  const m = asm.match(re);
  if (!m) throw new Error(`Label ${label} not found`);
  const pages: string[] = [];
  let current: string[] = [];
  for (const rawLine of m[1].split('\n')) {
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

describe('COSMETIC World batch B parity against scripts/pokecrystal_raw/', () => {
  it('all 5 Dance Theater Kimono Girls spin (SPRITEMOVEDATA_SPIN*)', () => {
    const asm = RAW('maps__DanceTheater.asm');
    const kimonoRows = [
      ['kimono_naoko', 'TrainerKimonoGirlNaoko'],
      ['kimono_sayo', 'TrainerKimonoGirlSayo'],
      ['kimono_zuki', 'TrainerKimonoGirlZuki'],
      ['kimono_kuni', 'TrainerKimonoGirlKuni'],
      ['kimono_miki', 'TrainerKimonoGirlMiki'],
    ] as const;
    const npcs = createEcruteakToRoute39Npcs().dance_theater;
    for (const [id, script] of kimonoRows) {
      expect(asm, script).toMatch(new RegExp(`SPRITEMOVEDATA_SPIN\\w+.*${script}`));
      const npc = npcs.find((n) => n.id === id);
      expect(npc, id).toBeDefined();
      expect(npc?.movementType, id).toBe('SPINRANDOM');
      expect(npc?.visionRange, id).toBe(0);
    }
  });

  it('Dance Theater admirer matches DanceTheater.asm Lad/Lassie, Surf gift, and post-gift text', () => {
    const asm = RAW('maps__DanceTheater.asm');
    const intro = parseAsmPages(asm, 'SurfGuyNeverLeftAScratchText');
    const lad = parseAsmPages(asm, 'SurfGuyLadGiftText');
    const lassie = parseAsmPages(asm, 'SurfGuyLassieGiftText');
    const likeDance = parseAsmPages(asm, 'SurfGuyLikeADanceText');
    const explanation = parseAsmPages(asm, 'SurfGuySurfExplanationText');
    const elegant = parseAsmPages(asm, 'SurfGuyElegantKimonoGirlsText');

    const reg = getJohtoTownServiceInteractions().find((r) => r.npcIds?.includes('surf_gentleman'));
    expect(reg).toBeDefined();
    const targetNpc = { id: 'surf_gentleman', speaker: '🎩 ADMIRER' } as any;

    const runWith = (playerGender: 'BOY' | 'GIRL', storyFlags: Set<string>, defeatedTrainers: Set<string>) => {
      let captured: string[] = [];
      const ctx: any = {
        playerName: 'GOLD',
        playerGender,
        storyFlags,
        defeatedTrainers,
        inventory: { items: {}, keyItems: [], tms: [] },
        playerParty: [],
        missionManager: { checkStoryFlags: vi.fn() },
        audioManager: { playSfx: vi.fn() },
        openDialogue: (pages: string[], _speaker?: string, onComplete?: () => void) => {
          captured = pages;
          onComplete?.();
        },
        saveCurrentGame: vi.fn(),
        showToast: vi.fn(),
      };
      reg!.handler(targetNpc, {} as any, ctx);
      return captured;
    };

    expect(runWith('BOY', new Set(), new Set())).toEqual([...intro, ...lad]);
    expect(runWith('GIRL', new Set(), new Set())).toEqual([...intro, ...lassie]);

    const flags = new Set(['DEFEATED_ALL_KIMONO_GIRLS']);
    expect(runWith('BOY', flags, new Set())).toEqual([...likeDance, ...explanation]);
    expect(flags.has('has_hm03_surf')).toBe(true);
    expect(runWith('BOY', flags, new Set())).toEqual(elegant);
  });

  it('Route 24 Rocket Grunt spins (SPRITEMOVEDATA_SPINRANDOM_SLOW)', () => {
    const asm = RAW('maps__Route24.asm');
    expect(asm).toMatch(/SPRITEMOVEDATA_SPINRANDOM_SLOW.*Route24RocketScript/);
    const grunt = createKantoCeruleanNpcs().route_24.find((n) => n.id === 'route_24_rocket_grunt');
    expect(grunt).toBeDefined();
    expect(grunt?.movementType).toBe('SPINRANDOM');
  });

  it('gym guides use the real gym_guide sprite on disk', () => {
    expect(existsSync(resolve(process.cwd(), 'public/assets/sprites/characters/gym_guide.png'))).toBe(true);
    const checks: Array<[string, string | undefined]> = [
      ['power_plant_gym_guide_6_11', createOriginalKantoRestNpcs().power_plant.find((n) => n.id === 'power_plant_gym_guide_6_11')?.spriteType],
      ['power_plant_gym_guide_7_2', createOriginalKantoRestNpcs().power_plant.find((n) => n.id === 'power_plant_gym_guide_7_2')?.spriteType],
      ['cianwood_poke_center_gym_guide_5_3', createOriginalLateJohtoNpcs().cianwood_poke_center.find((n) => n.id === 'cianwood_poke_center_gym_guide_5_3')?.spriteType],
      ['gym_guide', createVioletToUnionCaveNpcs().violet_gym.find((n) => n.id === 'gym_guide')?.spriteType],
      ['goldenrod_gym_guide', createGoldenrodCityNpcs().goldenrod_gym.find((n) => n.id === 'goldenrod_gym_guide')?.spriteType],
      ['ecruteak_gym_guide', createEcruteakToRoute39Npcs().ecruteak_gym.find((n) => n.id === 'ecruteak_gym_guide')?.spriteType],
      ['azalea_gym_guide', createAzaleaToIlexNpcs().azalea_gym.find((n) => n.id === 'azalea_gym_guide')?.spriteType],
      ['olivine_gym_guide', createOlivineToIndigoNpcs().olivine_gym.find((n) => n.id === 'olivine_gym_guide')?.spriteType],
      // cianwood_gym_guide stays 'boy': cianwoodGymChuck.test.ts has a fixed sprite table without gym_guide (OPEN_ITEMS.md)
      ['cerulean_gym_guide', createKantoCeruleanNpcs().cerulean_gym.find((n) => n.id === 'cerulean_gym_guide')?.spriteType],
      ['cerulean_poke_center_gym_guide', createKantoCeruleanNpcs().cerulean_poke_center.find((n) => n.id === 'cerulean_poke_center_gym_guide')?.spriteType],
      ['celadon_gym_guide', createKantoCeladonNpcs().celadon_gym.find((n) => n.id === 'celadon_gym_guide')?.spriteType],
    ];
    for (const [id, spriteType] of checks) {
      expect(spriteType, id).toBe('gym_guide');
    }
  });

  it('blackthorn_gym_1f statues have no literal <PLAYER> and dynamically show player name post-badge', () => {
    const mapJson = JSON.parse(readFileSync(resolve(process.cwd(), 'public/assets/data/maps/blackthorn_gym_1f.json'), 'utf8'));
    const statues = mapJson.bgEvents.filter((b: any) => b.speaker?.includes('STATUE'));
    expect(statues.length).toBe(2);
    for (const bg of statues) {
      expect(bg.text).not.toContain('<PLAYER>');
      expect(bg.pages.join(' ')).not.toContain('<PLAYER>');
      expect(bg.pages).toEqual(['BLACKTHORN CITY\nPOKéMON GYM']);

      let opened: string[] = [];
      const ctxPre: any = {
        playerName: 'GOLD',
        player: { x: bg.x, y: bg.y + 1, direction: 'UP' },
        storyFlags: new Set<string>(),
        openDialogue: (pages: string[]) => { opened = pages; },
      };
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctxPre, mapJson, bg.x, bg.y)).toBe(true);
      expect(opened).toEqual(['BLACKTHORN CITY\nPOKéMON GYM']);

      const ctxPost: any = {
        playerName: 'KRIS',
        player: { x: bg.x, y: bg.y + 1, direction: 'UP' },
        storyFlags: new Set<string>(['has_rising_badge']),
        openDialogue: (pages: string[]) => { opened = pages; },
      };
      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctxPost, mapJson, bg.x, bg.y)).toBe(true);
      expect(opened).toEqual(['BLACKTHORN CITY\nPOKéMON GYM', 'LEADER: CLAIR', 'WINNING TRAINERS:\nKRIS']);
    }
  });

  it('battle_tower_outside follows PALETTE_AUTO clock colors and copycats_doduo matches original DOLL text', () => {
    expect(RAW('data__maps__maps.asm')).toMatch(/map BattleTowerOutside,.*PALETTE_AUTO/);
    expect(followsClock('battle_tower_outside')).toBe(true);
    const copycatDolls = createKantoSaffronNpcs().copycats_house_2f;
    const doduo = copycatDolls.find((n) => n.id === 'copycats_doduo');
    expect(doduo?.speaker).toBe('🧸 DOLL');
    expect(doduo?.pages).toEqual(parseAsmPages(RAW('maps__CopycatsHouse2F.asm'), 'CopycatsHouse2FDollText'));
  });
});
