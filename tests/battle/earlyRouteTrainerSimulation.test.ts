import { describe, it, expect } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { npcsByMap } from '../../src/world/npcData';

// The playthrough script lost the Route 30 trainers with a Lv.6 Cyndaquil that always uses its
// first move with PP. This simulates exactly that against every trainer team on the early maps,
// using the real data and the real battle engine, over many seeded runs.
const MAPS = ['route_29', 'route_30', 'route_31', 'sprout_tower_1f', 'sprout_tower_2f', 'sprout_tower_3f'];
const RUNS = 60;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Foe = { speciesId: string; level: number; moves?: string[] };
const trainers: { map: string; id: string; team: Foe[] }[] = [];
for (const map of MAPS) {
  for (const n of (npcsByMap as any)[map] ?? []) {
    const team: Foe[] | undefined = n.trainerTeam ?? (n.trainerPokemon ? [n.trainerPokemon] : undefined);
    if (n.action === 'TRAINER_BATTLE' && team?.length) trainers.push({ map, id: n.trainerId ?? n.id, team });
  }
}

function playerWins(team: Foe[], seed: number, player = PokemonFactory.create('cyndaquil', 6)): boolean {
  const rng = mulberry32(seed);
  for (const foe of team) {
    const enemy = PokemonFactory.create(foe.speciesId, foe.level, foe.moves);
    const b = new BattleStateMachine(player, enemy);
    b.rng = rng;
    for (let turn = 0; turn < 200 && !b.isBattleOver; turn++) {
      const move = player.moves.find((m) => m.currentPp > 0);
      const r = b.executeRound({ type: 'FIGHT', moveId: move ? move.moveId : 'struggle' });
      if (r.isBattleOver) {
        if (r.winner !== 'PLAYER') return false;
        break;
      }
    }
  }
  return player.currentHp > 0;
}

function chainWins(ids: string[], seed: number, level: number): boolean {
  const player = PokemonFactory.create('cyndaquil', level);
  return ids.every((id) => playerWins(trainers.find((t) => t.id === id)!.team, seed, player));
}

// The 3F sages (Troy: Lv.7 Bellsprout + Lv.7 Hoothoot) are meant for a stronger lead than the
// Lv.6 starter; the script grinds to Elder Li's top level (10) before Sprout Tower.
const levelFor = (map: string) => (map === 'sprout_tower_3f' ? 10 : 6);

describe('Cyndaquil (first move with PP) vs early-route trainers, real data and engine', () => {
  it('finds the trainers on the early maps', () => {
    expect(trainers.length).toBeGreaterThanOrEqual(5);
  });

  it.each(trainers.map((t) => [t.map, t.id, t] as const))('%s %s: wins most seeded runs', (_m, _id, t) => {
    let wins = 0;
    const level = levelFor(t.map);
    for (let i = 0; i < RUNS; i++) {
      if (playerWins(t.team, 1000 + i, PokemonFactory.create('cyndaquil', level))) wins++;
    }
    console.log(`SIM Lv.${level} ${t.map} ${t.id}: ${wins}/${RUNS} (${t.team.map((f) => `${f.speciesId} Lv.${f.level}`).join(', ')})`);
    expect(wins / RUNS).toBeGreaterThan(0.6);
  });

  it('chain Joey -> Mikey -> Don without healing: fine at the script grind level (Lv.8)', () => {
    const chain = ['youngster_joey', 'youngster_mikey', 'bug_catcher_don'];
    for (const level of [6, 8]) {
      let wins = 0;
      for (let i = 0; i < RUNS; i++) if (chainWins(chain, 1000 + i, level)) wins++;
      console.log(`SIM chain Lv.${level}: ${wins}/${RUNS}`);
      if (level === 8) expect(wins / RUNS).toBeGreaterThan(0.6);
    }
  });
});
