import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Dex } from '@pkmn/dex';
import type { GridEntity } from '../../src/world/GridPhysics';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import {
  BATTLE_TOWER_POOL,
  buildBattleTowerOpponent,
} from '../../src/world/interactions/BattleTowerInteractions';

const repoRoot = path.resolve(__dirname, '../..');
const npcsDir = path.join(repoRoot, 'src/world/npcs');
const interactionsDir = path.join(repoRoot, 'src/world/interactions');
const partiesAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__trainers__parties.asm');

/**
 * Known non-canonical speciesIds pinned by existing test:
 * tests/MapData.test.ts:607 asserts `speciesId: 'hoot-hoot', level: 10`.
 */
const PINNED_NON_CANONICAL_SPECIES = [
  'newBarkToSproutTowerNpcs.ts:sprout_tower_3f:sage_troy:trainerTeam[1]:hoot-hoot->hoothoot',
  'newBarkToSproutTowerNpcs.ts:sprout_tower_3f:elder_li:trainerTeam[2]:hoot-hoot->hoothoot',
];

async function loadAllNpcTrainers(): Promise<
  Array<{ file: string; mapId: string; npc: GridEntity }>
> {
  const files = fs
    .readdirSync(npcsDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();

  const entries: Array<{ file: string; mapId: string; npc: GridEntity }> = [];
  let factoryModuleCount = 0;

  for (const file of files) {
    const mod = (await import(path.join(npcsDir, file))) as Record<string, unknown>;
    const factories = Object.entries(mod).filter(
      ([name, val]) => /^create[A-Z].*Npcs$/.test(name) && typeof val === 'function'
    );
    if (factories.length === 0) continue;
    factoryModuleCount++;

    for (const [, fn] of factories) {
      const byMap = (fn as () => Record<string, GridEntity[]>)();
      for (const [mapId, list] of Object.entries(byMap)) {
        for (const npc of list) {
          entries.push({ file, mapId, npc });
        }
      }
    }
  }

  expect(factoryModuleCount).toBeGreaterThanOrEqual(15);
  return entries;
}

interface InteractionSpec {
  file: string;
  line: number;
  kind: 'create' | 'inline';
  speciesId: string;
  level: number;
  moves?: string[];
}

function parseMovesLiteral(raw: string): string[] {
  const moves: string[] = [];
  const re = /['"]([a-z0-9_-]+)['"]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    moves.push(m[1]);
  }
  return moves;
}

function extractInteractionSpecs(): InteractionSpec[] {
  const files = fs
    .readdirSync(interactionsDir)
    .filter((f) => f.endsWith('.ts'))
    .sort();
  const specs: InteractionSpec[] = [];

  for (const file of files) {
    const source = fs.readFileSync(path.join(interactionsDir, file), 'utf8');
    const lineOf = (idx: number) => source.slice(0, idx).split('\n').length;

    // 1. PokemonFactory.create('species', level[, ['move1', ...]])
    const createRe =
      /PokemonFactory\.create\(\s*['"]([a-z0-9_-]+)['"]\s*,\s*(\d+|[a-zA-Z_][a-zA-Z0-9_]*)\s*(?:,\s*\[([\s\S]*?)\])?\s*\)/g;
    let m: RegExpExecArray | null;
    while ((m = createRe.exec(source)) !== null) {
      const level = /^\d+$/.test(m[2]) ? Number(m[2]) : 25;
      const moves = m[3] !== undefined ? parseMovesLiteral(m[3]) : undefined;
      specs.push({
        file,
        line: lineOf(m.index),
        kind: 'create',
        speciesId: m[1],
        level,
        moves,
      });
    }

    // 2. Inline { speciesId: '...', level: ..., moves: [...] }
    const inlineRe =
      /speciesId\s*:\s*['"]([a-z0-9_-]+)['"][^{}]*?level\s*:\s*(\d+)(?:[^{}]*?moves\s*:\s*\[([\s\S]*?)\])?/g;
    while ((m = inlineRe.exec(source)) !== null) {
      const moves = m[3] !== undefined ? parseMovesLiteral(m[3]) : undefined;
      specs.push({
        file,
        line: lineOf(m.index),
        kind: 'inline',
        speciesId: m[1],
        level: Number(m[2]),
        moves,
      });
    }
  }

  return specs;
}

describe('Dataset-wide trainer species, move, and battle validation', () => {
  it('resolves every NPC trainer species and move in Dex and builds a working battle across all maps', async () => {
    const allEntries = await loadAllNpcTrainers();
    const playerLead = PokemonFactory.create('cyndaquil', 30);

    const invalidSpecies: string[] = [];
    const nonCanonicalSpecies: string[] = [];
    const invalidMoves: string[] = [];
    const battleErrors: string[] = [];

    let trainerCount = 0;
    let monCount = 0;
    let moveCount = 0;

    for (const { file, mapId, npc } of allEntries) {
      const specs: Array<{ slot: string; speciesId: string; level: number; moves?: string[] }> = [];
      if (npc.trainerPokemon) specs.push({ slot: 'trainerPokemon', ...npc.trainerPokemon });
      if (npc.trainerTeam) {
        npc.trainerTeam.forEach((member, idx) => specs.push({ slot: `trainerTeam[${idx}]`, ...member }));
      }
      if (specs.length === 0) continue;
      trainerCount++;

      for (const spec of specs) {
        monCount++;
        const dexSp = Dex.species.get(spec.speciesId);
        if (!dexSp.exists) {
          invalidSpecies.push(`${file}:${mapId}:${npc.id}:${spec.slot}:${spec.speciesId}`);
        } else if (dexSp.id !== spec.speciesId) {
          nonCanonicalSpecies.push(
            `${file}:${mapId}:${npc.id}:${spec.slot}:${spec.speciesId}->${dexSp.id}`
          );
        }

        if (spec.moves) {
          for (const mv of spec.moves) {
            moveCount++;
            if (!Dex.moves.get(mv).exists) {
              invalidMoves.push(`${file}:${mapId}:${npc.id}:${spec.slot}:${mv}`);
            }
          }
        }
      }

      try {
        const team = BattleController.buildTrainerTeamInstances(npc);
        const expectedLen = npc.trainerTeam && npc.trainerTeam.length > 0 ? npc.trainerTeam.length : 1;
        expect(team).toHaveLength(expectedLen);

        const battle = new BattleStateMachine(
          { ...playerLead, currentHp: playerLead.stats.hp },
          team[0]
        );
        expect(battle.enemyPokemon.speciesId).toBe(team[0].speciesId);
        expect(battle.enemyPokemon.moves.length).toBeGreaterThan(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        battleErrors.push(`${file}:${mapId}:${npc.id}:${msg}`);
      }
    }

    expect(trainerCount).toBeGreaterThan(250);
    expect(monCount).toBeGreaterThan(500);
    expect(moveCount).toBeGreaterThan(1000);
    expect(invalidSpecies).toEqual([]);
    expect(nonCanonicalSpecies).toEqual(PINNED_NON_CANONICAL_SPECIES);
    expect(invalidMoves).toEqual([]);
    expect(battleErrors).toEqual([]);
  });

  it('resolves every species and move in every interaction module and Battle Tower template and builds a battle', () => {
    const playerLead = PokemonFactory.create('cyndaquil', 35);
    const specs = extractInteractionSpecs();
    expect(specs.length).toBeGreaterThan(40);

    const invalidSpecies: string[] = [];
    const invalidMoves: string[] = [];
    const battleErrors: string[] = [];

    for (const spec of specs) {
      const loc = `${spec.file}:${spec.line}`;
      const dexSp = Dex.species.get(spec.speciesId);
      if (!dexSp.exists) {
        invalidSpecies.push(`${loc}:${spec.speciesId}`);
        continue;
      }

      if (spec.moves) {
        for (const mv of spec.moves) {
          if (!Dex.moves.get(mv).exists) {
            invalidMoves.push(`${loc}:${spec.speciesId}:${mv}`);
          }
        }
      }

      try {
        const mon = PokemonFactory.create(spec.speciesId, spec.level, spec.moves);
        const battle = new BattleStateMachine(
          { ...playerLead, currentHp: playerLead.stats.hp },
          mon
        );
        expect(battle.enemyPokemon.speciesId).toBe(dexSp.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        battleErrors.push(`${loc}:${spec.speciesId}:${msg}`);
      }
    }

    for (const tpl of BATTLE_TOWER_POOL) {
      for (const [speciesId, moves] of tpl.team) {
        if (!Dex.species.get(speciesId).exists) {
          invalidSpecies.push(`BattleTower:${tpl.name}:${speciesId}`);
        }
        for (const mv of moves) {
          if (!Dex.moves.get(mv).exists) {
            invalidMoves.push(`BattleTower:${tpl.name}:${speciesId}:${mv}`);
          }
        }
      }
      const team = buildBattleTowerOpponent(tpl, 40);
      expect(team).toHaveLength(tpl.team.length);
      const battle = new BattleStateMachine(
        { ...playerLead, currentHp: playerLead.stats.hp },
        team[0]
      );
      expect(battle.enemyPokemon.moves.length).toBeGreaterThan(0);
    }

    expect(invalidSpecies).toEqual([]);
    expect(invalidMoves).toEqual([]);
    expect(battleErrors).toEqual([]);
  });

  it('matches Cooltrainer Kate on route_34 to pokecrystal parties.asm with valid Gen 2 default moves', async () => {
    const asm = fs.readFileSync(partiesAsmPath, 'utf8');
    const kateIdx = asm.indexOf('; COOLTRAINERF (5)');
    expect(kateIdx).toBeGreaterThan(-1);
    const kateBlock = asm.slice(kateIdx, kateIdx + 160);
    expect(kateBlock).toContain('db "KATE@", TRAINERTYPE_NORMAL');
    expect(kateBlock).toContain('db 26, SHELLDER');
    expect(kateBlock).toContain('db 28, CLOYSTER');

    const { createGoldenrodCityNpcs } = await import('../../src/world/npcs/goldenrodCityNpcs');
    const kate = createGoldenrodCityNpcs().route_34.find((n) => n.id === 'cooltrainer_kate');
    expect(kate).toBeDefined();

    const team = BattleController.buildTrainerTeamInstances(kate!);
    expect(team).toHaveLength(2);
    expect(team.map((p) => ({ speciesId: p.speciesId, level: p.level }))).toEqual([
      { speciesId: 'shellder', level: 26 },
      { speciesId: 'cloyster', level: 28 },
    ]);
    for (const mon of team) {
      expect(mon.moves.map((m) => m.moveId)).toEqual([
        'withdraw',
        'supersonic',
        'aurorabeam',
        'protect',
      ]);
    }

    const battle = new BattleStateMachine(PokemonFactory.create('cyndaquil', 30), team[1]);
    const round = battle.executeRound({ type: 'FIGHT', moveIndex: 0 });
    expect(round.events.length).toBeGreaterThan(0);
  });
});
