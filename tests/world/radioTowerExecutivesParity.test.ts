import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { createGoldenrodBuildingsAndParkNpcs } from '../../src/world/npcs/goldenrodBuildingsAndParkNpcs';
import {
  handleExecutiveProton,
  handleExecutiveArcherBoss,
} from '../../src/world/interactions/GoldenrodTakeoverInteractions';
import { getMidToLateJohtoQuestInteractions } from '../../src/world/interactions/MidToLateJohtoQuestInteractions';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { MapData, NpcData } from '../../src/world/types';
import type { OverworldGameContext } from '../../src/world/interactions/types';

function normMove(m: string): string {
  const n = m.toLowerCase().replace(/[^a-z0-9]/g, '');
  return n === 'faintattack' ? 'feintattack' : n;
}

function parseAsmExecutive(asmText: string, groupHeader: string, entryComment: string) {
  const gIdx = asmText.indexOf(groupHeader);
  if (gIdx < 0) throw new Error(`Missing ${groupHeader}`);
  const block = asmText.slice(gIdx);
  const eIdx = block.indexOf(entryComment);
  if (eIdx < 0) throw new Error(`Missing ${entryComment}`);
  const lines = block.slice(eIdx).split(/\r?\n/);
  const mons: Array<{ level: number; species: string; moves: string[] }> = [];
  for (const raw of lines.slice(1)) {
    const line = raw.split(';')[0].trim();
    if (!line) continue;
    if (line === 'db -1') break;
    const m = line.match(/^db\s+(\d+),\s*([A-Z0-9_]+),\s*(.+)$/);
    if (m) {
      const level = Number(m[1]);
      const species = m[2].toLowerCase().replace(/[^a-z0-9]/g, '');
      const moves = m[3]
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s && s !== 'NO_MOVE')
        .map(normMove);
      mons.push({ level, species, moves });
    }
  }
  return mons;
}

function makeCtx(withTeamBuilder = true): {
  ctx: OverworldGameContext;
  triggered: Array<{ trainerName: string; team: ReturnType<typeof PokemonFactory.create>[] }>;
} {
  const triggered: Array<{ trainerName: string; team: ReturnType<typeof PokemonFactory.create>[] }> = [];
  const storyFlags = new Set<string>(['pryce_defeated', 'card_key_obtained', 'EVENT_USED_CARD_KEY', 'ariana_defeated']);
  const ctx = {
    playerName: 'GOLD',
    storyFlags,
    defeatedTrainers: new Set<string>(),
    inventory: { money: 0, badges: [], balls: {}, items: {}, berries: {}, tms: [], keyItems: [] },
    missionManager: { checkStoryFlags: vi.fn() },
    audioManager: { playSfx: vi.fn() },
    mapManager: { getCurrentMap: () => null },
    openDialogue: (_pages: string[], _speaker?: string, onComplete?: () => void) => {
      onComplete?.();
    },
    triggerBattle: (_opp: any, opts: any) => {
      triggered.push({ trainerName: opts.trainerName, team: opts.trainerTeam ?? [] });
    },
    saveCurrentGame: vi.fn(),
    showToast: vi.fn(),
    addOverworldItemToInventory: vi.fn(),
    ...(withTeamBuilder
      ? {
          buildTrainerTeamInstances: (npc: NpcData) =>
            (npc.trainerTeam ?? []).map((m) => PokemonFactory.create(m.speciesId, m.level, m.moves)),
        }
      : {}),
  } as unknown as OverworldGameContext;
  return { ctx, triggered };
}

describe('Radio Tower 4F/5F executives parity vs pokecrystal asm', () => {
  const asmPath = path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__trainers__parties.asm');
  const asm = fs.readFileSync(asmPath, 'utf8');
  const npcs = createGoldenrodBuildingsAndParkNpcs();

  const TABLE = [
    {
      mapId: 'radio_tower_4f' as const,
      npcId: 'executive_proton_radio_4f',
      trainerClass: 'EXECUTIVEM',
      groupHeader: 'ExecutiveMGroup:',
      entryComment: '; EXECUTIVEM (2)',
    },
    {
      mapId: 'radio_tower_5f' as const,
      npcId: 'executive_ariana_radio_3f',
      trainerClass: 'EXECUTIVEF',
      groupHeader: 'ExecutiveFGroup:',
      entryComment: '; EXECUTIVEF (1)',
    },
    {
      mapId: 'radio_tower_5f' as const,
      npcId: 'archer_radio_3f',
      trainerClass: 'EXECUTIVEM',
      groupHeader: 'ExecutiveMGroup:',
      entryComment: '; EXECUTIVEM (1)',
    },
    {
      mapId: 'radio_tower_5f' as const,
      npcId: 'petrel_radio_5f',
      trainerClass: 'EXECUTIVEM',
      groupHeader: 'ExecutiveMGroup:',
      entryComment: '; EXECUTIVEM (3)',
    },
  ];

  it.each(TABLE)(
    '$mapId/$npcId matches $entryComment trainerClass, species, levels, and moves',
    ({ mapId, npcId, trainerClass, groupHeader, entryComment }) => {
      const npc = npcs[mapId].find((n) => n.id === npcId);
      expect(npc, `${mapId}/${npcId}`).toBeDefined();
      expect(npc!.trainerClass).toBe(trainerClass);

      const expected = parseAsmExecutive(asm, groupHeader, entryComment);
      const team = npc!.trainerTeam ?? [];
      expect(team.length).toBe(expected.length);
      expect(npc!.trainerPokemon?.speciesId).toBe(expected[0].species);
      expect(npc!.trainerPokemon?.level).toBe(expected[0].level);

      for (let i = 0; i < expected.length; i++) {
        expect(team[i].speciesId).toBe(expected[i].species);
        expect(team[i].level).toBe(expected[i].level);
        expect((team[i].moves ?? []).map(normMove).sort()).toEqual([...expected[i].moves].sort());
        expect(Dex.species.get(team[i].speciesId).exists).toBe(true);
        for (const mv of team[i].moves ?? []) {
          expect(Dex.moves.get(mv).exists, `${npcId} move ${mv}`).toBe(true);
        }
      }
    }
  );

  it('triggers canonical teams through interaction handlers and fallback paths', () => {
    const map = {} as MapData;
    const proton = npcs.radio_tower_4f.find((n) => n.id === 'executive_proton_radio_4f')!;
    const archer = npcs.radio_tower_5f.find((n) => n.id === 'archer_radio_3f')!;
    const petrel = npcs.radio_tower_5f.find((n) => n.id === 'petrel_radio_5f')!;
    const fakeDirectorRule = getMidToLateJohtoQuestInteractions().find((r) =>
      r.actions?.includes('FAKE_DIRECTOR_EVENT')
    )!;

    // Fallback path (no buildTrainerTeamInstances)
    const fallbackProton = makeCtx(false);
    handleExecutiveProton(proton, map, fallbackProton.ctx);
    expect(fallbackProton.triggered[0].team.map((m) => `${m.speciesId}:${m.level}`)).toEqual(['golbat:36']);

    const fallbackArcher = makeCtx(false);
    handleExecutiveArcherBoss(archer, map, fallbackArcher.ctx);
    expect(fallbackArcher.triggered[0].team.map((m) => `${m.speciesId}:${m.level}`)).toEqual([
      'houndour:33',
      'koffing:33',
      'houndoom:35',
    ]);

    // Normal handler path for Petrel (6 Pokemon)
    const petrelRun = makeCtx(true);
    fakeDirectorRule.handler(petrel, map, petrelRun.ctx);
    expect(petrelRun.triggered[0].team.map((m) => `${m.speciesId}:${m.level}`)).toEqual([
      'koffing:30',
      'koffing:30',
      'koffing:30',
      'weezing:32',
      'koffing:30',
      'koffing:30',
    ]);
  });
});
