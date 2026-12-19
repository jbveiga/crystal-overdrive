import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { Dex } from '@pkmn/dex';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { CatchCalculator, MOON_STONE_EVOLVERS } from '../../src/battle/CatchCalculator';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { MapManager } from '../../src/world/MapManager';
import { createVioletToUnionCaveNpcs } from '../../src/world/npcs/violetToUnionCaveNpcs';

const repoRoot = path.resolve(__dirname, '../..');
const npcsDir = path.join(repoRoot, 'src/world/npcs');
const partiesAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__trainers__parties.asm');
const nationalParkPath = path.join(repoRoot, 'public/assets/data/maps/national_park.json');

/**
 * Existing non-canonical trainer species IDs pinned by tests/MapData.test.ts:607
 * (`expect(mainSrc).toContain("speciesId: 'hoot-hoot', level: 10")`).
 */
const PINNED_NON_CANONICAL_TRAINER_SPECIES = [
  'newBarkToSproutTowerNpcs.ts:sprout_tower_3f:sage_troy:trainerTeam[1]:hoot-hoot->hoothoot',
  'newBarkToSproutTowerNpcs.ts:sprout_tower_3f:elder_li:trainerTeam[2]:hoot-hoot->hoothoot',
];

/**
 * Pre-existing invalid move typo discovered during this dataset-wide scan:
 * `src/world/npcs/goldenrodCityNpcs.ts:147` (Cooltrainer Kate's Cloyster).
 */
const KNOWN_INVALID_TRAINER_MOVES = [
  'goldenrodCityNpcs.ts:route_34:cooltrainer_kate:Move "spikedepp" does not exist in Dex.',
];

async function loadAllNpcModuleEntries(): Promise<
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

  // Guard against silently skipping NPC modules if export naming changes.
  expect(factoryModuleCount).toBeGreaterThanOrEqual(15);
  return entries;
}

function parseFirstTrainerParty(
  asm: string,
  groupHeader: string,
  trainerLabel: string
): Array<{ level: number; species: string }> {
  const groupIdx = asm.indexOf(groupHeader);
  if (groupIdx === -1) throw new Error(`Missing group header: ${groupHeader}`);
  const groupSlice = asm.slice(groupIdx);
  const labelIdx = groupSlice.indexOf(trainerLabel);
  if (labelIdx === -1) throw new Error(`Missing trainer label: ${trainerLabel}`);
  const lines = groupSlice.slice(labelIdx).split('\n');
  const mons: Array<{ level: number; species: string }> = [];
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('db -1')) break;
    const match = trimmed.match(/^db\s+(\d+),\s+([A-Z0-9_]+)/);
    if (match) {
      mons.push({ level: Number(match[1]), species: match[2] });
    }
  }
  return mons;
}

function expectedCaptureValue(mon: PokemonInstance, ballMultiplier: number): number {
  const hpMax = mon.stats.hp;
  const hpCurr = mon.currentHp;
  const numerator = (3 * hpMax - 2 * hpCurr) * mon.catchRate * ballMultiplier;
  return Math.min(255, Math.floor(numerator / (3 * hpMax)));
}

describe('Moon Stone evolvers and trainer species IDs', () => {
  it('resolves every speciesId in every trainer team in src/world/npcs/*.ts to the exact same Dex id', async () => {
    const allEntries = await loadAllNpcModuleEntries();
    const nonCanonical: string[] = [];
    const invalidMoveFailures: string[] = [];
    let checkedSpecs = 0;
    let builtTrainers = 0;

    for (const { file, mapId, npc } of allEntries) {
      const specs: Array<{ slot: string; speciesId: string; level: number; moves?: string[] }> = [];
      if (npc.trainerPokemon) {
        specs.push({ slot: 'trainerPokemon', ...npc.trainerPokemon });
      }
      if (npc.trainerTeam) {
        npc.trainerTeam.forEach((member, idx) => {
          specs.push({ slot: `trainerTeam[${idx}]`, ...member });
        });
      }
      if (specs.length === 0) continue;

      for (const spec of specs) {
        checkedSpecs++;
        // Pass no customMoves so species resolution is verified even for trainers with a move typo.
        const created = PokemonFactory.create(spec.speciesId, spec.level);
        if (created.speciesId !== spec.speciesId) {
          nonCanonical.push(
            `${file}:${mapId}:${npc.id}:${spec.slot}:${spec.speciesId}->${created.speciesId}`
          );
        }
      }

      try {
        const teamInstances = BattleController.buildTrainerTeamInstances(npc);
        expect(teamInstances.length).toBe(
          npc.trainerTeam && npc.trainerTeam.length > 0 ? npc.trainerTeam.length : 1
        );
        builtTrainers++;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        invalidMoveFailures.push(`${file}:${mapId}:${npc.id}:${msg}`);
      }
    }

    expect(checkedSpecs).toBeGreaterThan(500);
    expect(builtTrainers).toBeGreaterThan(100);
    expect(nonCanonical).toEqual(PINNED_NON_CANONICAL_TRAINER_SPECIES);
    expect(invalidMoveFailures).toEqual(KNOWN_INVALID_TRAINER_MOVES);
  });

  it('uses canonical nidoranf/nidoranm for Route 32 Picnicker Liz and Camper Roland matching pokecrystal parties.asm', () => {
    const asm = fs.readFileSync(partiesAsmPath, 'utf8');
    const route32Npcs = createVioletToUnionCaveNpcs().route_32;

    const cases = [
      {
        npcId: 'picnicker_liz',
        groupHeader: 'PicnickerGroup:',
        label: '; PICNICKER (1)',
        asmSpecies: 'NIDORAN_F',
        expectedId: 'nidoranf',
        expectedNickname: 'NIDORAN♀',
        expectedLevel: 9,
      },
      {
        npcId: 'camper_roland',
        groupHeader: 'CamperGroup:',
        label: '; CAMPER (1)',
        asmSpecies: 'NIDORAN_M',
        expectedId: 'nidoranm',
        expectedNickname: 'NIDORAN♂',
        expectedLevel: 9,
      },
    ];

    for (const c of cases) {
      const asmParty = parseFirstTrainerParty(asm, c.groupHeader, c.label);
      expect(asmParty).toEqual([{ level: c.expectedLevel, species: c.asmSpecies }]);

      const npc = route32Npcs.find((n) => n.id === c.npcId);
      expect(npc).toBeDefined();
      expect(npc!.trainerPokemon?.speciesId).toBe(c.expectedId);
      expect(npc!.trainerTeam?.map((m) => m.speciesId)).toEqual([c.expectedId]);

      const builtTeam = BattleController.buildTrainerTeamInstances(npc!);
      expect(builtTeam).toHaveLength(1);
      expect(builtTeam[0].speciesId).toBe(c.expectedId);
      expect(builtTeam[0].nickname).toBe(c.expectedNickname);
      expect(builtTeam[0].level).toBe(c.expectedLevel);
    }
  });

  it('stores only canonical Dex ids in MOON_STONE_EVOLVERS and covers every Gen 2 Moon Stone evolver plus Nidoran', () => {
    const gen2 = Dex.forGen(2);
    const dexMoonStoneEvolvers = new Set<string>();
    for (const sp of gen2.species.all()) {
      if (sp.num < 1 || sp.num > 251) continue;
      for (const evoName of sp.evos || []) {
        const evo = gen2.species.get(evoName);
        if (evo.evoItem === 'Moon Stone') {
          dexMoonStoneEvolvers.add(sp.id);
        }
      }
    }

    expect(Array.from(dexMoonStoneEvolvers).sort()).toEqual([
      'clefairy',
      'jigglypuff',
      'nidorina',
      'nidorino',
    ]);

    for (const id of MOON_STONE_EVOLVERS) {
      const dex = Dex.species.get(id);
      expect(dex.exists).toBe(true);
      expect(dex.id).toBe(id);
    }

    expect(Array.from(MOON_STONE_EVOLVERS).sort()).toEqual([
      'clefairy',
      'jigglypuff',
      'nidoranf',
      'nidoranm',
      'nidorina',
      'nidorino',
    ]);
  });

  it('applies the 4.0x Moon Ball multiplier in CatchCalculator and BattleStateMachine for every Moon Stone evolver', () => {
    const table = [
      { speciesId: 'nidoranf', expected: 4.0 },
      { speciesId: 'nidorina', expected: 4.0 },
      { speciesId: 'nidoranm', expected: 4.0 },
      { speciesId: 'nidorino', expected: 4.0 },
      { speciesId: 'clefairy', expected: 4.0 },
      { speciesId: 'jigglypuff', expected: 4.0 },
      { speciesId: 'pidgey', expected: 1.0 },
      { speciesId: 'rattata', expected: 1.0 },
      { speciesId: 'zubat', expected: 1.0 },
    ];

    for (const row of table) {
      const target = PokemonFactory.create(row.speciesId, 12);
      expect(target.speciesId).toBe(row.speciesId);

      // Keep full HP and a low catchRate so captureValue stays below 255 for comparison.
      const testMon: PokemonInstance = { ...target, catchRate: 45, currentHp: target.stats.hp };
      expect(CatchCalculator.getBallMultiplier('moon-ball', testMon, { turnNumber: 1 })).toBe(
        row.expected
      );

      const moonAttempt = CatchCalculator.attemptCatch('moon-ball', testMon, { turnNumber: 1 }, () => 0.99);
      const pokeAttempt = CatchCalculator.attemptCatch('poke-ball', testMon, { turnNumber: 1 }, () => 0.99);
      expect(moonAttempt.ballMultiplier).toBe(row.expected);
      expect(moonAttempt.captureValue).toBe(expectedCaptureValue(testMon, row.expected));
      expect(pokeAttempt.captureValue).toBe(expectedCaptureValue(testMon, 1.0));

      const battle = new BattleStateMachine(PokemonFactory.create('cyndaquil', 15), target);
      const round = battle.executeRound({ type: 'BAG', ballId: 'moon-ball' });
      expect(round.events.some((e) => e.type === 'THROW_BALL' && e.ballId === 'moon-ball')).toBe(true);
      expect(round.events.some((e) => e.type === 'SHAKE')).toBe(true);
    }

    // Legacy spellings passed directly on a synthetic instance still normalize to canonical ids.
    for (const legacyId of ['nidoran-f', 'nidoran_f', 'nidoran-m', 'nidoran_m']) {
      const synthetic = { ...PokemonFactory.create('nidoranf', 9), speciesId: legacyId };
      expect(CatchCalculator.getBallMultiplier('moon-ball', synthetic, { turnNumber: 1 })).toBe(4.0);
    }
  });

  it('recognizes wild Nidoran♂ and Nidoran♀ rolled from national_park.json as Moon Stone evolvers', () => {
    const nationalPark = JSON.parse(fs.readFileSync(nationalParkPath, 'utf8')) as MapData;
    const manager = new MapManager();
    manager.registerMap(nationalPark);
    manager.setCurrentMap('national_park');

    const rollCases = [
      { timeOfDay: 'MORNING' as const, slotRoll: 0.1, expectedId: 'nidoranm', expectedNick: 'NIDORAN♂' },
      { timeOfDay: 'MORNING' as const, slotRoll: 0.45, expectedId: 'nidoranf', expectedNick: 'NIDORAN♀' },
      { timeOfDay: 'DAY' as const, slotRoll: 0.1, expectedId: 'nidoranf', expectedNick: 'NIDORAN♀' },
      { timeOfDay: 'DAY' as const, slotRoll: 0.45, expectedId: 'nidoranm', expectedNick: 'NIDORAN♂' },
    ];

    for (const rc of rollCases) {
      let call = 0;
      const enc = manager.rollWildEncounter(
        2,
        undefined,
        () => {
          call++;
          return call === 1 ? 0.001 : call === 2 ? rc.slotRoll : 0.5;
        },
        rc.timeOfDay
      );
      expect(enc).not.toBeNull();
      const wild = PokemonFactory.create(enc!.speciesId, enc!.level);
      expect(wild.speciesId).toBe(rc.expectedId);
      expect(wild.nickname).toBe(rc.expectedNick);
      expect(CatchCalculator.getBallMultiplier('moon-ball', wild, { turnNumber: 1 })).toBe(4.0);

      const attempt = CatchCalculator.attemptCatch('moon-ball', wild, { turnNumber: 1 }, () => 0.0);
      expect(attempt.ballMultiplier).toBe(4.0);
      expect(attempt.caught).toBe(true);

      const battle = new BattleStateMachine(PokemonFactory.create('cyndaquil', 15), wild);
      const round = battle.executeRound({ type: 'BAG', ballId: 'moon-ball' });
      expect(round.events.some((e) => e.type === 'THROW_BALL' && e.ballId === 'moon-ball')).toBe(true);
    }
  });
});
