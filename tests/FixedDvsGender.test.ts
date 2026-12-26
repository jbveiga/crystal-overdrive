import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Dex } from '@pkmn/dex';
import { genderFor } from '../src/core/gender';
import { TRAINER_CLASS_DVS, NPC_TRADE_DVS, npcTradeGender } from '../src/core/fixedDvs';
import { ALL_TRAINER_CLASS_IDS } from '../src/battle/ai/trainerClassAttributes';
import { applyTrainerClassGenders } from '../src/battle/TrainerFixedGenders';
import { PokemonFactory } from '../src/battle/PokemonFactory';

const raw = (name: string) => readFileSync(`scripts/pokecrystal_raw/${name}`, 'utf8');
const SPECIES = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
const id = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

describe('trainer class DVs (data/trainers/dvs.asm)', () => {
  const rows = [...raw('data__trainers__dvs.asm').matchAll(/dn\s+(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*;\s*(\w+)/g)];

  it('our table equals the original for all 67 classes, in order', () => {
    expect(rows).toHaveLength(67);
    expect(rows.map((r) => r[5])).toEqual(ALL_TRAINER_CLASS_IDS);
    for (const r of rows) expect(TRAINER_CLASS_DVS[r[5]], r[5]).toEqual([+r[1], +r[2], +r[3], +r[4]]);
  });

  it('every class gives every species the same gender in every battle', () => {
    for (const r of rows) {
      const atk = +r[1];
      for (let battle = 0; battle < 2; battle++) {
        // Fresh Pokémon each battle: the random uid hash would differ if it still decided.
        const team = SPECIES.map((s) => PokemonFactory.create(s.id, 5));
        applyTrainerClassGenders(team, { trainerClass: r[5] });
        team.forEach((mon, i) => expect(mon.gender, `${r[5]} ${SPECIES[i].id}`).toBe(genderFor(SPECIES[i].id, atk)));
      }
    }
  });

  it('keeps Battle Tower teams and unknown trainers as created', () => {
    const [a, b] = [PokemonFactory.create('pidgey', 5), PokemonFactory.create('pidgey', 5)];
    const [ga, gb] = [a.gender, b.gender];
    applyTrainerClassGenders([a], { trainerClass: 'LASS', inBattleTower: true });
    applyTrainerClassGenders([b], { trainerName: 'Zzz Nobody' });
    expect([a.gender, b.gender]).toEqual([ga, gb]);
  });

  it('LASS (Attack DV 5) pidgey is female and RIVAL1 (13) pidgey is male', () => {
    const [l, r] = [PokemonFactory.create('pidgey', 5), PokemonFactory.create('pidgey', 5)];
    applyTrainerClassGenders([l], { trainerClass: 'LASS' });
    applyTrainerClassGenders([r], { trainerName: 'RIVAL', isTrainer: true } as never);
    expect([l.gender, r.gender]).toEqual(['F', 'M']);
  });
});

describe('Odd Eggs (data/events/odd_eggs.asm)', () => {
  const text = raw('data__events__odd_eggs.asm');
  const body = text.slice(text.indexOf('OddEggs:'));
  const species = [...body.matchAll(/^\s+db ([A-Z_]+)\s*$/gm)].map((m) => m[1]).filter((n) => n !== 'NO_ITEM');
  const atks = [...body.matchAll(/dn\s+(\d+),\s*\d+,\s*\d+,\s*\d+\s*;\s*DVs/g)].map((m) => +m[1]);

  it('all 14 eggs hatch with the gender their fixed DVs give, shiny or not', () => {
    expect(species).toHaveLength(14);
    expect(atks).toHaveLength(14);
    species.forEach((name, i) => {
      for (let n = 0; n < 5; n++) {
        const egg = PokemonFactory.createOddEgg(id(name) as never, i % 2 === 1 ? 1 : 0);
        expect(egg.isShiny, name).toBe(i % 2 === 1);
        expect(egg.gender, `${name} #${i}`).toBe(genderFor(id(name), atks[i]));
      }
    });
  });
});

describe('NPC trades (data/events/npc_trades.asm)', () => {
  const rows = [
    ...raw('data__events__npc_trades.asm').matchAll(
      /npctrade \w+,\s*\w+,\s*(\w+),\s*"(\w+)",\s*\$([0-9A-F]{2}),/g
    ),
  ];

  it('every received Pokémon has the original species and Attack DV', () => {
    expect(rows).toHaveLength(7);
    expect(rows.map((r) => r[2]).sort()).toEqual(Object.keys(NPC_TRADE_DVS).sort());
    for (const r of rows) {
      const t = NPC_TRADE_DVS[r[2] as keyof typeof NPC_TRADE_DVS];
      expect(t.speciesId, r[2]).toBe(id(r[1]));
      expect(t.atk, r[2]).toBe(parseInt(r[3], 16) >> 4);
      expect(npcTradeGender(r[2] as never), r[2]).toBe(genderFor(id(r[1]), t.atk));
    }
  });

  it('every trade the game has built gives that gender', () => {
    const sites: Array<[string, string]> = [
      ['VioletAndAzaleaServiceInteractions', 'ROCKY'],
      ['BlackthornGymAndDragonDenInteractions', 'DORIS'],
      ['DaisyAndForestInteractions', 'MAGGIE'],
      ['OlivineAndVictoryRoadQuestInteractions', 'VOLTY'],
      ['GoldenrodExpansionInteractions', 'MUSCLE'],
    ];
    for (const [file, key] of sites) {
      const src = readFileSync(`src/world/interactions/${file}.ts`, 'utf8');
      expect(src, file).toContain(`.gender = npcTradeGender('${key}')`);
    }
  });
});
