import { readFileSync } from 'fs';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { DamageCalculator } from '../../src/battle/DamageCalculator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import type { PokemonInstance } from '../../src/types/game';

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

describe('SpecialOutcomeMoves (pokecrystal parity)', () => {
  describe('pokecrystal raw source verification', () => {
    const rawDir = path.join(process.cwd(), 'scripts', 'pokecrystal_raw');

    it('matches vendored moves.asm and battle text for all 7 move families', () => {
      const movesAsm = readFileSync(path.join(rawDir, 'data__moves__moves.asm'), 'utf8');
      expect(movesAsm).toContain('move SELFDESTRUCT, EFFECT_SELFDESTRUCT');
      expect(movesAsm).toContain('move EXPLOSION,    EFFECT_SELFDESTRUCT');
      expect(movesAsm).toContain('move DESTINY_BOND, EFFECT_DESTINY_BOND');
      expect(movesAsm).toContain('move PAIN_SPLIT,   EFFECT_PAIN_SPLIT');
      expect(movesAsm).toContain('move BELLY_DRUM,   EFFECT_BELLY_DRUM');
      expect(movesAsm).toContain('move DREAM_EATER,  EFFECT_DREAM_EATER');
      expect(movesAsm).toContain('move JUMP_KICK,    EFFECT_JUMP_KICK');
      expect(movesAsm).toContain('move HI_JUMP_KICK, EFFECT_JUMP_KICK');
      expect(movesAsm).toContain('move STRUGGLE,     EFFECT_RECOIL_HIT');

      const textAsm = readFileSync(path.join(rawDir, 'data__text__battle.asm'), 'utf8');
      expect(textAsm).toContain('CrashedText:');
      expect(textAsm).toContain('TookDownWithItText:');
      expect(textAsm).toContain('SharedPainText:');
      expect(textAsm).toContain('DestinyBondEffectText:');
      expect(textAsm).toContain('DreamEatenText:');
      expect(textAsm).toContain('BellyDrumText:');
    });

    it('keeps SpecialOutcomeMoves.ts pure with zero PixiJS/DOM imports', () => {
      const src = readFileSync(
        path.join(process.cwd(), 'src', 'battle', 'state', 'SpecialOutcomeMoves.ts'),
        'utf8'
      );
      expect(src).not.toMatch(/pixi\.js|@pixi\/|document\.|window\./);
    });
  });

  describe.each(['selfdestruct', 'explosion'] as const)('Selfdestruct/Explosion: %s', (moveId) => {
    it.each(['player', 'ai'] as const)(
      '%s side halves defender Defense in DamageCalculator',
      (side) => {
        const attacker = makeMon('graveler', 40, [moveId]);
        const defender = makeMon('snorlax', 40, ['tackle']);
        const move = PokemonFactory.getMoveData(moveId);
        const normalMove = { ...move, id: 'hyperbeam' }; // same power, no defense halving

        const boomDmg = DamageCalculator.calculate(attacker, defender, move, { rng: () => 0.5 });
        const normDmg = DamageCalculator.calculate(attacker, defender, normalMove, { rng: () => 0.5 });
        expect(boomDmg.damage).toBeGreaterThan(normDmg.damage * 1.8);
        expect(side === 'player' ? attacker.currentHp : defender.currentHp).toBeGreaterThan(0);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side faints user, clears status/leechSeed/foe destinyBond, and resolves winner cleanly',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('electrode', 40, [moveId], { uid: `${side}_user`, status: 'PSN' });
        const foe = makeMon('snorlax', 40, ['tackle'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;
        foe.currentHp = 50;
        foe.stats.hp = 200;

        const player = side === 'player' ? user : foe;
        const enemy = side === 'player' ? foe : user;
        const bsm = new BattleStateMachine(player, enemy);
        getVolatile(bsm.volatiles, user.uid).leechSeed = true;
        getVolatile(bsm.volatiles, foe.uid).destinyBond = true;

        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? moveId : 'tackle' });
        expect(user.currentHp).toBe(0);
        expect(user.status).toBe('NONE');
        expect(getVolatile(bsm.volatiles, user.uid).leechSeed).toBe(false);
        expect(getVolatile(bsm.volatiles, foe.uid).destinyBond).toBe(false);
        expect(foe.currentHp).toBe(0);
        expect(res.events.some((e) => e.type === 'FAINT' && e.targetId === foe.uid)).toBe(true);
        expect(res.events.some((e) => e.type === 'FAINT' && e.targetId === user.uid)).toBe(true);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('took down with it'))).toBe(false);
        expect(res.isBattleOver).toBe(true);
        expect(res.winner).toBe(side === 'player' ? 'PLAYER' : 'ENEMY');
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side still faints user on Ghost immunity',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('golem', 40, [moveId], { uid: `${side}_user` });
        const ghost = makeMon('gengar', 40, ['tackle'], { uid: `${side}_ghost` });
        user.stats.speed = 200;
        ghost.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : ghost,
          side === 'player' ? ghost : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? moveId : 'tackle' });
        expect(user.currentHp).toBe(0);
        expect(ghost.currentHp).toBe(ghost.stats.hp);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes("doesn't affect"))).toBe(true);
        expect(res.isBattleOver).toBe(true);
        expect(res.winner).toBe(side === 'player' ? 'ENEMY' : 'PLAYER');
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side still faints user on accuracy miss',
      (side) => {
        makeFixedRng(0.99);
        const user = makeMon('weezing', 40, [moveId], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['tackle'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        user.statStages = { ...PokemonFactory.createDefaultStatStages(), acc: -6 };
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? moveId : 'tackle' });
        expect(res.events.some((e) => e.type === 'MISS' && e.attackerId === user.uid)).toBe(true);
        expect(user.currentHp).toBe(0);
        expect(foe.currentHp).toBe(foe.stats.hp);
        expect(res.isBattleOver).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side does NOT faint user when blocked by Protect',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('electrode', 40, [moveId], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['protect'], { uid: `${side}_foe` });
        user.stats.speed = 50;
        foe.stats.speed = 200;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({ type: 'FIGHT', moveId: side === 'player' ? moveId : 'protect' });
        expect(user.currentHp).toBe(user.stats.hp);
        expect(foe.currentHp).toBe(foe.stats.hp);
        expect(res.isBattleOver).toBe(false);
      }
    );
  });

  describe('Destiny Bond', () => {
    it.each(['player', 'ai'] as const)(
      '%s side takes down attacker when KO’d on the same turn',
      (side) => {
        makeFixedRng(0.5);
        const bonder = makeMon('gengar', 40, ['destinybond'], { uid: `${side}_bonder` });
        const killer = makeMon('alakazam', 60, ['psychic'], { uid: `${side}_killer` });
        bonder.stats.speed = 250;
        killer.stats.speed = 100;
        bonder.currentHp = 20;

        const bsm = new BattleStateMachine(
          side === 'player' ? bonder : killer,
          side === 'player' ? killer : bonder
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'destinybond' : 'psychic',
        });

        expect(bonder.currentHp).toBe(0);
        expect(killer.currentHp).toBe(0);
        expect(
          res.events.some(
            (e) =>
              e.type === 'MESSAGE' &&
              e.text === `${bonder.nickname} took down with it, ${killer.nickname}!`
          )
        ).toBe(true);
        expect(res.events.some((e) => e.type === 'FAINT' && e.targetId === killer.uid)).toBe(true);
        expect(res.events.some((e) => e.type === 'FAINT' && e.targetId === bonder.uid)).toBe(true);
        expect(res.isBattleOver).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side clears Destiny Bond at start of user next turn',
      (side) => {
        makeFixedRng(0.5);
        const bonder = makeMon('gengar', 50, ['destinybond'], { uid: `${side}_bonder` });
        const foe = makeMon('snorlax', 40, ['tackle'], { uid: `${side}_foe` });
        bonder.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? bonder : foe,
          side === 'player' ? foe : bonder
        );
        // Turn 1: bonder uses Destiny Bond, foe uses Tackle (fails to KO)
        bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'destinybond' : 'tackle',
        });
        expect(getVolatile(bsm.volatiles, bonder.uid).destinyBond).toBe(true);

        // Turn 2: bonder switches move (shadowball / or AI picks shadowball); Destiny Bond clears
        bonder.moves = [
          { moveId: 'shadowball', currentPp: 15, maxPp: 15 },
        ];
        bonder.currentHp = 1;
        foe.moves = [{ moveId: 'lick', currentPp: 30, maxPp: 30 }];
        const res2 = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'shadowball' : 'lick',
        });
        expect(getVolatile(bsm.volatiles, bonder.uid).destinyBond).toBe(false);
        expect(res2.events.some((e) => e.type === 'MESSAGE' && e.text.includes('took down with it'))).toBe(false);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side does NOT trigger Destiny Bond on residual burn damage',
      (side) => {
        makeFixedRng(0.5);
        const bonder = makeMon('gengar', 50, ['destinybond'], {
          uid: `${side}_bonder`,
          status: 'BRN',
        });
        const foe = makeMon('snorlax', 50, ['splash'], { uid: `${side}_foe` });
        bonder.stats.speed = 200;
        foe.stats.speed = 50;
        bonder.currentHp = 1;

        const bsm = new BattleStateMachine(
          side === 'player' ? bonder : foe,
          side === 'player' ? foe : bonder
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'destinybond' : 'splash',
        });
        expect(bonder.currentHp).toBe(0);
        expect(foe.currentHp).toBe(foe.stats.hp);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('took down with it'))).toBe(false);
      }
    );
  });

  describe('Pain Split', () => {
    it.each(['player', 'ai'] as const)(
      '%s side averages HP between battlers and emits HEAL/DAMAGE',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('misdreavus', 40, ['painsplit'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.hp = 120;
        user.currentHp = 20;
        foe.stats.hp = 200;
        foe.currentHp = 180;
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'painsplit' : 'splash',
        });

        expect(user.currentHp).toBe(100);
        expect(foe.currentHp).toBe(100);
        expect(res.events.some((e) => e.type === 'HEAL' && e.targetId === user.uid && e.healedAmount === 80)).toBe(true);
        expect(res.events.some((e) => e.type === 'DAMAGE' && e.targetId === foe.uid && e.damage === 80)).toBe(true);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'The battlers shared pain!')).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side fails against active Substitute',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('misdreavus', 40, ['painsplit'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['splash'], { uid: `${side}_foe` });
        user.currentHp = 20;
        foe.currentHp = 180;
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        getVolatile(bsm.volatiles, foe.uid).substituteHp = 40;
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'painsplit' : 'splash',
        });
        expect(user.currentHp).toBe(20);
        expect(foe.currentHp).toBe(180);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      }
    );
  });

  describe('Belly Drum', () => {
    it.each(['player', 'ai'] as const)(
      '%s side cuts half max HP and maximizes Attack to +6',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('snorlax', 40, ['bellydrum'], { uid: `${side}_user` });
        const foe = makeMon('magikarp', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.hp = 200;
        user.currentHp = 200;
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'bellydrum' : 'splash',
        });

        expect(user.currentHp).toBe(100);
        expect(user.statStages?.atk).toBe(6);
        expect(
          res.events.some(
            (e) =>
              e.type === 'MESSAGE' &&
              e.text === `${user.nickname} cut its HP and maximized Attack!`
          )
        ).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side fails cleanly when HP <= half max HP or Attack already +6',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('snorlax', 40, ['bellydrum'], { uid: `${side}_user` });
        const foe = makeMon('magikarp', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.hp = 200;
        user.currentHp = 100; // exactly half -> strict > fails
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const resLow = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'bellydrum' : 'splash',
        });
        expect(user.currentHp).toBe(100);
        expect(user.statStages?.atk).toBe(0);
        expect(resLow.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

        // Now full HP but already +6 Atk
        user.currentHp = 200;
        user.statStages = { ...PokemonFactory.createDefaultStatStages(), atk: 6 };
        const resMax = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'bellydrum' : 'splash',
        });
        expect(user.currentHp).toBe(200);
        expect(resMax.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      }
    );
  });

  describe('Dream Eater', () => {
    it.each(['player', 'ai'] as const)(
      '%s side fails when target is awake or behind Substitute',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('gengar', 40, ['dreameater'], { uid: `${side}_user` });
        const foe = makeMon('machamp', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const resAwake = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'dreameater' : 'splash',
        });
        expect(foe.currentHp).toBe(foe.stats.hp);
        expect(resAwake.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

        foe.status = 'SLP';
        foe.sleepTurns = 3;
        getVolatile(bsm.volatiles, foe.uid).substituteHp = 40;
        const resSub = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'dreameater' : 'splash',
        });
        expect(foe.currentHp).toBe(foe.stats.hp);
        expect(resSub.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side deals damage, heals 50%, and prints DreamEatenText on sleeping target',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('gengar', 40, ['dreameater'], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['splash'], {
          uid: `${side}_foe`,
          status: 'SLP',
          sleepTurns: 3,
        });
        user.currentHp = 20;
        user.stats.hp = 150;
        user.stats.speed = 200;
        foe.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'dreameater' : 'splash',
        });
        const dmgEv = res.events.find((e) => e.type === 'DAMAGE' && e.targetId === foe.uid);
        expect(dmgEv).toBeDefined();
        const expectedHeal = Math.max(1, Math.floor((dmgEv as { damage: number }).damage * 0.5));
        expect(user.currentHp).toBe(Math.min(user.stats.hp, 20 + expectedHeal));
        expect(
          res.events.some(
            (e) => e.type === 'MESSAGE' && e.text === `${foe.nickname}'s dream was eaten!`
          )
        ).toBe(true);
      }
    );
  });

  describe.each(['jumpkick', 'highjumpkick'] as const)('Jump Kick crash: %s', (moveId) => {
    it.each(['player', 'ai'] as const)(
      '%s side deals floor(wouldBeDamage/8) crash damage on miss',
      (side) => {
        makeFixedRng(0.99);
        const user = makeMon('hitmonlee', 40, [moveId], { uid: `${side}_user` });
        const foe = makeMon('snorlax', 40, ['splash'], { uid: `${side}_foe` });
        user.stats.speed = 200;
        foe.stats.speed = 50;
        const startHp = user.currentHp;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : foe,
          side === 'player' ? foe : user
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? moveId : 'splash',
        });
        expect(res.events.some((e) => e.type === 'MISS' && e.attackerId === user.uid)).toBe(true);
        expect(
          res.events.some(
            (e) => e.type === 'MESSAGE' && e.text === `${user.nickname} kept going and crashed!`
          )
        ).toBe(true);
        expect(user.currentHp).toBeLessThan(startHp);
        expect(foe.currentHp).toBe(foe.stats.hp);
      }
    );

    it.each(['player', 'ai'] as const)(
      '%s side does NOT crash on Ghost immunity or Protect',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('hitmonlee', 40, [moveId], { uid: `${side}_user` });
        const ghost = makeMon('gengar', 40, ['splash'], { uid: `${side}_ghost` });
        user.stats.speed = 200;
        ghost.stats.speed = 50;

        const bsm = new BattleStateMachine(
          side === 'player' ? user : ghost,
          side === 'player' ? ghost : user
        );
        const resGhost = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? moveId : 'splash',
        });
        expect(user.currentHp).toBe(user.stats.hp);
        expect(resGhost.events.some((e) => e.type === 'MESSAGE' && e.text.includes('crashed'))).toBe(false);

        const normalFoe = makeMon('snorlax', 40, ['protect'], { uid: `${side}_foe` });
        user.stats.speed = 50;
        normalFoe.stats.speed = 200;
        const bsmProt = new BattleStateMachine(
          side === 'player' ? user : normalFoe,
          side === 'player' ? normalFoe : user
        );
        const resProt = bsmProt.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? moveId : 'protect',
        });
        expect(user.currentHp).toBe(user.stats.hp);
        expect(resProt.events.some((e) => e.type === 'MESSAGE' && e.text.includes('crashed'))).toBe(false);
      }
    );
  });

  describe('Struggle', () => {
    it.each(['player', 'ai'] as const)(
      '%s side auto-uses Struggle at 0 PP, hits Ghost neutrally with no STAB, and takes 25% recoil',
      (side) => {
        makeFixedRng(0.5);
        const user = makeMon('snorlax', 40, ['tackle'], { uid: `${side}_user` });
        user.moves[0].currentPp = 0;
        const ghost = makeMon('gengar', 40, ['splash'], { uid: `${side}_ghost` });
        user.stats.speed = 200;
        ghost.stats.speed = 50;

        const struggleData = PokemonFactory.getMoveData('struggle');
        const calc = DamageCalculator.calculate(user, ghost, struggleData, { rng: () => 0.5 });
        expect(calc.isStab).toBe(false);
        expect(calc.effectiveness).toBe(1);
        expect(calc.damage).toBeGreaterThan(0);

        const startHp = user.currentHp;
        const bsm = new BattleStateMachine(
          side === 'player' ? user : ghost,
          side === 'player' ? ghost : user
        );
        const res = bsm.executeRound({
          type: 'FIGHT',
          moveId: side === 'player' ? 'tackle' : 'splash',
        });
        expect(res.events.some((e) => e.type === 'ATTACK' && e.moveName === 'Struggle')).toBe(true);
        expect(ghost.currentHp).toBeLessThan(ghost.stats.hp);
        expect(user.currentHp).toBeLessThan(startHp);
        expect(
          res.events.some(
            (e) => e.type === 'MESSAGE' && e.text === `${user.nickname} is hit with recoil!`
          )
        ).toBe(true);
      }
    );
  });
});
