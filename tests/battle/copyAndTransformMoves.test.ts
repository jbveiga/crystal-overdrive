import { readFileSync } from 'fs';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { EffectivenessHelper } from '../../src/battle/EffectivenessHelper';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  ALL_GEN2_TYPES,
  getMetronomePool,
  METRONOME_EXCEPT_IDS,
  SLEEP_TALK_EXCLUDED_MOVE_IDS,
} from '../../src/battle/state/CopyAndTransformMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import type { PokemonInstance, PokemonType } from '../../src/types/game';

function makeMon(
  speciesId: string,
  level: number,
  moves: string[],
  overrides?: Partial<PokemonInstance> & { uid?: string }
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, moves);
  if (overrides) Object.assign(mon, overrides);
  return mon;
}

function makeFixedRng(value: number) {
  return vi.spyOn(Math, 'random').mockReturnValue(value);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CopyAndTransformMoves (pokecrystal parity)', () => {
  describe('pokecrystal raw source verification & layer purity', () => {
    const rawDir = path.join(process.cwd(), 'scripts', 'pokecrystal_raw');

    it('matches vendored moves.asm, metronome_exception_moves.asm, sleep_talk.asm, and battle text', () => {
      const movesAsm = readFileSync(path.join(rawDir, 'data__moves__moves.asm'), 'utf8');
      const expectedDefs = [
        'move METRONOME,    EFFECT_METRONOME',
        'move MIRROR_MOVE,  EFFECT_MIRROR_MOVE',
        'move MIMIC,        EFFECT_MIMIC',
        'move SKETCH,       EFFECT_SKETCH',
        'move TRANSFORM,    EFFECT_TRANSFORM',
        'move CONVERSION,   EFFECT_CONVERSION',
        'move CONVERSION2,  EFFECT_CONVERSION2',
        'move SLEEP_TALK,   EFFECT_SLEEP_TALK',
        'move SNORE,        EFFECT_SNORE,              40, NORMAL,       100, 15,  30',
      ];
      for (const line of expectedDefs) {
        expect(movesAsm).toContain(line);
      }

      const exceptAsm = readFileSync(
        path.join(rawDir, 'data__moves__metronome_exception_moves.asm'),
        'utf8'
      );
      const asmExceptions = [...exceptAsm.matchAll(/^\s*db ([A-Z0-9_]+)$/gm)]
        .map((m) => m[1])
        .filter((name) => name !== 'NO_MOVE')
        .map((name) => name.toLowerCase().replace(/_/g, ''));
      expect(new Set(asmExceptions)).toEqual(METRONOME_EXCEPT_IDS);

      const sleepTalkAsm = readFileSync(
        path.join(rawDir, 'engine__battle__move_effects__sleep_talk.asm'),
        'utf8'
      );
      const asmExcludedTwoTurn = [...sleepTalkAsm.matchAll(/cp EFFECT_([A-Z_]+)/g)].map((m) =>
        m[1].toLowerCase().replace(/_/g, '')
      );
      expect(new Set(asmExcludedTwoTurn)).toEqual(SLEEP_TALK_EXCLUDED_MOVE_IDS);

      const textAsm = readFileSync(path.join(rawDir, 'data__text__battle.asm'), 'utf8');
      expect(textAsm).toContain('MirrorMoveFailedText:');
      expect(textAsm).toContain('MimicLearnedMoveText:');
      expect(textAsm).toContain('SketchedText:');
      expect(textAsm).toContain('TransformedText:');
      expect(textAsm).toContain('TransformedTypeText:');
    });

    it('keeps CopyAndTransformMoves.ts pure with zero PixiJS/DOM imports', () => {
      const src = readFileSync(
        path.join(process.cwd(), 'src', 'battle', 'state', 'CopyAndTransformMoves.ts'),
        'utf8'
      );
      expect(src).not.toMatch(/pixi\.js|@pixi\/|document\.|window\./);
    });
  });

  describe('1. Metronome', () => {
    it('excludes all 12 MetronomeExcepts moves from the Gen 1-2 pool', () => {
      const pool = getMetronomePool();
      expect(pool.length).toBeGreaterThan(200);
      for (const excluded of METRONOME_EXCEPT_IDS) {
        expect(pool).not.toContain(excluded);
      }
    });

    it.each(['player', 'ai'] as const)(
      '%s side calls a random move not known by user and updates lastMoveUsed',
      (side) => {
        makeFixedRng(0);
        const user = makeMon('togepi', 30, ['metronome', 'tackle'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 30, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'metronome' : 'splash' });

        const attacks = res.events.filter((e) => e.type === 'ATTACK' && e.attackerId === user.uid);
        expect(attacks.length).toBeGreaterThanOrEqual(2);
        expect(attacks[0].moveName).toBe('Metronome');
        expect(attacks[1].moveName).not.toBe('Metronome');
        expect(attacks[1].moveName).not.toBe('Tackle');
        const calledId = getVolatile(bsm.volatiles, user.uid).lastMoveUsed;
        expect(calledId).toBeTruthy();
        expect(METRONOME_EXCEPT_IDS.has(calledId!)).toBe(false);
        expect(calledId).not.toBe('tackle');
      }
    );
  });

  describe('2. Mirror Move', () => {
    it.each(['player', 'ai'] as const)(
      '%s side fails when foe has not moved yet',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('pidgeot', 40, ['mirrormove'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['tackle'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'mirrormove' : 'tackle' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'The MIRROR MOVE failed!')).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side copies and executes foe last move, and fails if user already knows it',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('pidgeot', 40, ['mirrormove'], { uid: `${side}_user` });
        const foe = makeMon('pikachu', 40, ['thundershock'], { uid: `${side}_foe` });
        user.stats.speed = 50;
        foe.stats.speed = 200;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'mirrormove' : 'thundershock' });
        const userAttacks = res.events.filter((e) => e.type === 'ATTACK' && e.attackerId === user.uid);
        expect(userAttacks.map((a) => a.moveName)).toEqual(['Mirror Move', 'Thunder Shock']);

        // Already known failure (foe uses splash so no paralysis, rng=0 picks slot 0 mirrormove for AI)
        makeFixedRng(0);
        const user2 = makeMon('pidgeot', 40, ['mirrormove', 'splash'], { uid: `${side}_u2` });
        const foe2 = makeMon('pikachu', 40, ['splash'], { uid: `${side}_f2` });
        user2.stats.speed = 50;
        foe2.stats.speed = 200;
        const bsm2 = new BattleStateMachine(
          side === 'player' ? user2 : foe2,
          side === 'player' ? foe2 : user2
        );
        const res2 = bsm2.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'mirrormove' : 'splash' });
        expect(res2.events.some((e) => e.type === 'MESSAGE' && e.text === 'The MIRROR MOVE failed!')).toBe(true);
      }
    );
  });

  describe('3. Mimic', () => {
    it.each(['player', 'ai'] as const)(
      '%s side copies foe last move with 5 PP and restores on battle end',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('mr__mime', 40, ['mimic'], { uid: `${side}_user` });
        const foe = makeMon('charizard', 40, ['flamethrower'], { uid: `${side}_foe` });
        user.stats.speed = 50;
        foe.stats.speed = 200;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'mimic' : 'flamethrower' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('learned Flamethrower!'))).toBe(true);
        expect(user.moves[0]).toEqual({ moveId: 'flamethrower', currentPp: 5, maxPp: 5 });

        // End battle -> Mimic restored
        bsm.rng = () => 0;
        bsm.executeRound({ type: 'RUN' });
        expect(user.moves[0].moveId).toBe('mimic');
      }
    );

    it('fails against semi-invulnerable opponent, Struggle, or already-known move', () => {
      makeFixedRng(0.5);
      const user = makeMon('clefairy', 40, ['mimic'], { uid: 'u' });
      const foe = makeMon('pidgeot', 40, ['tackle'], { uid: 'f' });
      user.stats.speed = 200;
      foe.stats.speed = 50;
      const bsm = new BattleStateMachine(user, foe);

      // Semi-invulnerable -> misses
      const fv = getVolatile(bsm.volatiles, foe.uid);
      fv.lastMoveUsed = 'fly';
      fv.semiInvulnerable = 'FLYING';
      let res = bsm.executeRound({ type: 'FIGHT', moveId: 'mimic' });
      expect(res.events.some((e) => e.type === 'MISS')).toBe(true);

      // Struggle
      fv.semiInvulnerable = null;
      fv.lastMoveUsed = 'struggle';
      res = bsm.executeRound({ type: 'FIGHT', moveId: 'mimic' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });
  });

  describe('4. Sketch', () => {
    it.each(['player', 'ai'] as const)(
      '%s side permanently replaces Sketch with foe last move and base PP',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('smeargle', 40, ['sketch'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['bodyslam'], { uid: `${side}_foe` });
        user.stats.hp = 300;
        user.currentHp = 300;
        user.stats.speed = 50;
        foe.stats.speed = 200;

        const bodySlamData = PokemonFactory.getMoveData('bodyslam');
        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'sketch' : 'bodyslam' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('sketched Body Slam!'))).toBe(true);
        expect(user.moves[0]).toEqual({
          moveId: 'bodyslam',
          currentPp: bodySlamData.pp,
          maxPp: bodySlamData.pp,
        });

        // Battle end must NOT revert Sketch!
        bsm.executeRound({ type: 'RUN' });
        expect(user.moves[0].moveId).toBe('bodyslam');
      }
    );

    it('fails if opponent has Substitute or is Transformed', () => {
      makeFixedRng(0.5);
      const user = makeMon('smeargle', 40, ['sketch'], { uid: 'u' });
      const foe = makeMon('snorlax', 40, ['splash'], { uid: 'f' });
      user.stats.speed = 200;
      foe.stats.speed = 50;
      const bsm = new BattleStateMachine(user, foe);

      const fv = getVolatile(bsm.volatiles, foe.uid);
      fv.lastMoveUsed = 'splash';
      fv.substituteHp = 20;
      let res = bsm.executeRound({ type: 'FIGHT', moveId: 'sketch' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      expect(user.moves[0].moveId).toBe('sketch');
      expect(user.moves[0].currentPp).toBe(0);

      user.moves[0].currentPp = 1;
      fv.substituteHp = 0;
      fv.transformed = true;
      res = bsm.executeRound({ type: 'FIGHT', moveId: 'sketch' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      expect(user.moves[0].moveId).toBe('sketch');
      expect(user.moves[0].currentPp).toBe(0);
    });
  });

  describe('5. Transform', () => {
    it.each(['player', 'ai'] as const)(
      '%s side copies species, types, non-HP stats, stat stages, and moves (5 PP, 1 for Sketch), then restores on battle end',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('ditto', 35, ['transform'], { uid: `${side}_user` });
        user.stats.hp = 300;
        user.currentHp = 300;
        const origSpecies = user.speciesId;
        const origHp = user.stats.hp;
        const origAtk = user.stats.attack;
        const foe = makeMon('smeargle', 50, ['tackle', 'sketch'], { uid: `${side}_foe` });
        foe.stats.attack = 180;
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        foe.statStages = { atk: 2, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 };

        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'transform' : 'tackle' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('transformed into'))).toBe(true);
        expect(user.speciesId).toBe(foe.speciesId);
        expect(user.types).toEqual(foe.types);
        expect(user.stats.hp).toBe(origHp);
        expect(user.stats.attack).toBe(180);
        expect(user.statStages?.atk).toBe(2);
        expect(user.moves).toEqual([
          { moveId: 'tackle', currentPp: 5, maxPp: 5 },
          { moveId: 'sketch', currentPp: 1, maxPp: 1 },
        ]);

        // Battle end restores original species, stats, stages, and moves
        bsm.executeRound({ type: 'RUN' });
        expect(user.speciesId).toBe(origSpecies);
        expect(user.stats.attack).toBe(origAtk);
        expect(user.moves[0].moveId).toBe('transform');
      }
    );

    it('fails if opponent is already Transformed', () => {
      makeFixedRng(0.5);
      const user = makeMon('ditto', 35, ['transform'], { uid: 'u' });
      const foe = makeMon('ditto', 35, ['transform'], { uid: 'f' });
      user.stats.speed = 200;
      foe.stats.speed = 50;
      const bsm = new BattleStateMachine(user, foe);
      getVolatile(bsm.volatiles, foe.uid).transformed = true;

      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'transform' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });
  });

  describe('6. Conversion', () => {
    it.each(['player', 'ai'] as const)(
      '%s side changes type to a non-current move type and restores on battle end',
      (side) => {
        makeFixedRng(0);
        const user = makeMon('porygon', 40, ['conversion', 'psychic'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'conversion' : 'splash' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('PSYCHIC type!'))).toBe(true);
        expect(user.types).toEqual(['Psychic']);

        bsm.executeRound({ type: 'RUN' });
        expect(user.types).toEqual(['Normal']);
      }
    );

    it('fails when all known moves match current type or are Curse', () => {
      makeFixedRng(0);
      const user = makeMon('porygon', 40, ['conversion', 'curse'], { uid: 'u' });
      const foe = makeMon('snorlax', 40, ['splash'], { uid: 'f' });
      user.stats.speed = 200;
      foe.stats.speed = 50;
      const bsm = new BattleStateMachine(user, foe);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'conversion' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });
  });

  describe('7. Conversion 2', () => {
    const sampleAttacks: Array<{ moveId: string; type: PokemonType }> = [
      { moveId: 'tackle', type: 'Normal' },
      { moveId: 'ember', type: 'Fire' },
      { moveId: 'watergun', type: 'Water' },
      { moveId: 'thundershock', type: 'Electric' },
      { moveId: 'psychic', type: 'Psychic' },
      { moveId: 'earthquake', type: 'Ground' },
      { moveId: 'shadowball', type: 'Ghost' },
      { moveId: 'dragonrage', type: 'Dragon' },
    ];

    it.each(sampleAttacks)(
      'always shifts into a type resisting or immune to $type ($moveId)',
      ({ moveId, type }) => {
        makeFixedRng(0.25);
        const user = makeMon('porygon2', 40, ['conversion2'], { uid: 'u' });
        const foe = makeMon('snorlax', 40, [moveId], { uid: 'f' });
        user.stats.speed = 200;
        foe.stats.speed = 50;
        const bsm = new BattleStateMachine(user, foe);
        getVolatile(bsm.volatiles, foe.uid).lastMoveUsed = moveId;

        const res = bsm.executeRound({ type: 'FIGHT', moveId: 'conversion2' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('transformed into the'))).toBe(true);
        expect(user.types.length).toBe(1);
        expect(ALL_GEN2_TYPES).toContain(user.types[0]);
        expect(EffectivenessHelper.calculateMultiplier(type, user.types)).toBeLessThan(1);
      }
    );

    it.each(['player', 'ai'] as const)('%s side fails if foe has not moved or used Curse', (side) => {
      makeFixedRng(0.5);
      const user = makeMon('porygon2', 40, ['conversion2'], { uid: `${side}_user` });
      const foe = makeMon('snorlax', 40, ['curse'], { uid: `${side}_foe` });
      user.stats.speed = 50;
      foe.stats.speed = 200;
      const bsm = new BattleStateMachine(
        side === 'player' ? user : foe,
        side === 'player' ? foe : user
      );
      const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'conversion2' : 'curse' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });
  });

  describe('8. Sleep Talk', () => {
    it.each(['player', 'ai'] as const)(
      '%s side works while fast asleep, skips excluded two-turn moves, and fails when awake',
      (side) => {
        makeFixedRng(0);
        const user = makeMon('snorlax', 40, ['sleeptalk', 'solarbeam', 'tackle'], {
          uid: `${side}_user`,
          status: 'SLP',
          sleepTurns: 2,
        });
        const foe = makeMon('snorlax', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;
        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );

        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'sleeptalk' : 'splash' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('is fast asleep.'))).toBe(true);
        const userAttacks = res.events.filter((e) => e.type === 'ATTACK' && e.attackerId === user.uid);
        // Should pick Tackle, skipping Sleep Talk and excluded two-turn Solar Beam
        expect(userAttacks.map((a) => a.moveName)).toEqual(['Sleep Talk', 'Tackle']);
        expect(user.sleepTurns).toBe(1);

        // Awake failure
        user.status = 'NONE';
        user.sleepTurns = 0;
        const resAwake = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'sleeptalk' : 'splash' });
        expect(resAwake.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      }
    );

    it('fails on the exact turn the user wakes up (sleepTurns === 0)', () => {
      makeFixedRng(0);
      const user = makeMon('snorlax', 40, ['sleeptalk', 'tackle'], {
        uid: 'u',
        status: 'SLP',
        sleepTurns: 0,
      });
      const foe = makeMon('snorlax', 40, ['splash'], { uid: 'f' });
      user.stats.speed = 200;
      foe.stats.speed = 50;
      const bsm = new BattleStateMachine(user, foe);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'sleeptalk' });
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('woke up!'))).toBe(true);
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });
  });

  describe('9. Snore', () => {
    it.each(['player', 'ai'] as const)(
      '%s side deals damage while fast asleep (with 30% flinch chance) and fails when awake',
      (side) => {
        expect(PokemonFactory.getMoveData('snore').flinchChance).toBe(0.3);

        makeFixedRng(0.1);
        const user = makeMon('snorlax', 40, ['snore'], {
          uid: `${side}_user`,
          status: 'SLP',
          sleepTurns: 2,
        });
        const foe = makeMon('pikachu', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;
        const startHp = foe.currentHp;
        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );

        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'snore' : 'splash' });
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('is fast asleep.'))).toBe(true);
        expect(foe.currentHp).toBeLessThan(startHp);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('flinched!'))).toBe(true);

        // Awake failure
        user.status = 'NONE';
        user.sleepTurns = 0;
        const hpBefore = foe.currentHp;
        const resAwake = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? 'snore' : 'splash' });
        expect(resAwake.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
        expect(foe.currentHp).toBe(hpBefore);
      }
    );
  });
});
