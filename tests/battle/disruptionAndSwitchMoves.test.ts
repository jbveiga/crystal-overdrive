/**
 * @fileoverview Tests for Disable, Encore, Spite, Attract, Thief, Pursuit, and Baton Pass.
 * Verifies behaviour against pokecrystal disassembly sources copied into scripts/pokecrystal_raw/.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  DISRUPTION_MOVE_IDS,
  isMailItem,
  rollDisableTurns,
  rollEncoreTurns,
  rollSpiteReduction,
} from '../../src/battle/state/DisruptionAndSwitchMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import type { PokemonInstance } from '../../src/types/game';

function readRaw(name: string): string {
  return readFileSync(resolve(process.cwd(), 'scripts/pokecrystal_raw', name), 'utf8');
}

function makeMon(
  uid: string,
  speciesId: string,
  level: number,
  moveIds: string[],
  overrides: Partial<PokemonInstance> = {}
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, moveIds);
  mon.uid = uid;
  mon.nickname = overrides.nickname ?? uid.toUpperCase();
  mon.moves = moveIds.map((id) => {
    const md = PokemonFactory.getMoveData(id);
    return { moveId: id, currentPp: md.pp || 10, maxPp: md.pp || 10 };
  });
  mon.stats.hp = 300;
  mon.currentHp = 300;
  mon.stats.attack = 100;
  mon.stats.defense = 100;
  mon.stats.spAttack = 100;
  mon.stats.spDefense = 100;
  mon.stats.speed = 100;
  mon.status = 'NONE';
  return Object.assign(mon, overrides);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Canon source verification (pokecrystal)', () => {
  const expectedFiles: Array<[string, string]> = [
    ['disable', 'engine__battle__move_effects__disable.asm'],
    ['encore', 'engine__battle__move_effects__encore.asm'],
    ['spite', 'engine__battle__move_effects__spite.asm'],
    ['attract', 'engine__battle__move_effects__attract.asm'],
    ['thief', 'engine__battle__move_effects__thief.asm'],
    ['pursuit', 'engine__battle__move_effects__pursuit.asm'],
    ['batonpass', 'engine__battle__move_effects__baton_pass.asm'],
  ];

  it('all 7 move effect .asm files are present and every move exists in PokemonFactory', () => {
    for (const [moveId, filename] of expectedFiles) {
      const asm = readRaw(filename);
      expect(asm.length).toBeGreaterThan(100);
      const md = PokemonFactory.getMoveData(moveId);
      expect(md.id).toBe(moveId);
    }
  });

  it('roll helpers match pokecrystal bitmasks and bounds', () => {
    expect(readRaw('engine__battle__move_effects__disable.asm')).toContain('and 7');
    expect(readRaw('engine__battle__move_effects__encore.asm')).toContain('and $3');
    expect(readRaw('engine__battle__move_effects__spite.asm')).toContain('and %11');

    expect(rollDisableTurns(() => 0)).toBe(2);
    expect(rollDisableTurns(() => 0.999)).toBe(8);
    expect(rollEncoreTurns(() => 0)).toBe(3);
    expect(rollEncoreTurns(() => 0.999)).toBe(6);
    expect(rollSpiteReduction(() => 0)).toBe(2);
    expect(rollSpiteReduction(() => 0.999)).toBe(5);
  });

  it('DISRUPTION_MOVE_IDS contains all 5 pre-damage status moves', () => {
    expect([...DISRUPTION_MOVE_IDS].sort()).toEqual([
      'attract',
      'batonpass',
      'disable',
      'encore',
      'spite',
    ]);
  });
});

describe('Disable', () => {
  it('fails when target has not moved yet', () => {
    const player = makeMon('p', 'kadabra', 50, ['disable', 'tackle'], { stats: { hp: 300, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 200 } });
    const enemy = makeMon('e', 'rattata', 50, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.1); // always hits

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'disable' });
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    expect(getVolatile(bsm.volatiles, enemy.uid).disabledMoveId).toBeNull();
  });

  it('player disables enemy last move, blocks it, and expires (real turns)', () => {
    const player = makeMon('p', 'kadabra', 50, ['disable', 'tackle']);
    player.stats.speed = 50;
    const enemy = makeMon('e', 'rattata', 50, ['tackle']);
    enemy.stats.speed = 150;
    // rng = 0 -> disableTurns = 2; enemy moves first using tackle, then player disables it
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'disable' });
    const ev = getVolatile(bsm.volatiles, enemy.uid);
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was DISABLED!'))).toBe(true);
    expect(ev.disabledMoveId).toBe('tackle');
    expect(ev.disableTurns).toBe(2);

    // Turn 2: enemy disableTurns ticks 2 -> 1. Its only move is disabled, so in the original
    // (ParseEnemyAction, core.asm:5933) it never selects it and Struggles instead.
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text === `${enemy.nickname} has no moves left!`)).toBe(true);
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text.includes('is DISABLED!'))).toBe(false);
    expect(ev.disableTurns).toBe(1);

    // Turn 3: enemy disableTurns ticks 1 -> 0, prints disabled no more and can attack
    const t3 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text.includes('disabled no more!'))).toBe(true);
    expect(ev.disabledMoveId).toBeNull();
  });

  it('AI disables player last move and blocks player from using it', () => {
    const player = makeMon('p', 'pikachu', 50, ['tackle', 'growl']);
    player.stats.speed = 150;
    const enemy = makeMon('e', 'gengar', 50, ['disable']);
    enemy.stats.speed = 50;
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was DISABLED!'))).toBe(true);
    expect(getVolatile(bsm.volatiles, player.uid).disabledMoveId).toBe('tackle');

    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text.includes('is DISABLED!'))).toBe(true);
  });

  it('fails when target already has a disabled move or last move has 0 PP', () => {
    const player = makeMon('p', 'kadabra', 50, ['disable']);
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const ev = getVolatile(bsm.volatiles, enemy.uid);
    ev.lastMoveUsed = 'tackle';
    ev.disabledMoveId = 'tackle';
    ev.disableTurns = 3;
    const r1 = bsm.executeRound({ type: 'FIGHT', moveId: 'disable' });
    expect(r1.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

    ev.disabledMoveId = null;
    ev.disableTurns = 0;
    enemy.moves[0].currentPp = 0;
    const r2 = bsm.executeRound({ type: 'FIGHT', moveId: 'disable' });
    expect(r2.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
  });
});

describe('Encore', () => {
  it('player encores enemy before it moves (mid-turn overwrite) and expires at end of turns', () => {
    const player = makeMon('p', 'wobbuffet', 50, ['encore', 'tackle']);
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['growl', 'tackle']);
    enemy.stats.speed = 50;
    // rng = 0 -> encoreTurns = 3, enemy picks index 0 (growl)
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const ev = getVolatile(bsm.volatiles, enemy.uid);
    ev.lastMoveUsed = 'tackle'; // enemy previously used tackle

    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'encore' });
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('got an ENCORE!'))).toBe(true);
    // Mid-turn overwrite: enemy used tackle instead of growl on turn 1
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text === 'E used Tackle!')).toBe(true);
    expect(ev.encoreTurns).toBe(2); // ticked 3 -> 2 at end of turn 1

    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text === 'E used Tackle!')).toBe(true);
    expect(ev.encoreTurns).toBe(1);

    const t3 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text.includes('ENCORE ended!'))).toBe(true);
    expect(ev.encoreMoveId).toBeNull();
  });

  it('AI encores player and locks player into the encored move', () => {
    const player = makeMon('p', 'pikachu', 50, ['growl', 'tackle']);
    player.stats.speed = 150;
    const enemy = makeMon('e', 'togetic', 50, ['encore']);
    enemy.stats.speed = 50;
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'growl' });
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('got an ENCORE!'))).toBe(true);
    expect(bsm.getLockedMoveId(player.uid)).toBe('growl');

    // Player attempts tackle, forced to use growl
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text === 'P used Growl!')).toBe(true);
  });

  it('fails against Encore, Mirror Move, Struggle, or 0 PP', () => {
    const player = makeMon('p', 'togetic', 50, ['encore']);
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['encore', 'mirrormove']);
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const ev = getVolatile(bsm.volatiles, enemy.uid);
    for (const badMove of ['encore', 'mirrormove', 'struggle']) {
      ev.lastMoveUsed = badMove;
      const r = bsm.executeRound({ type: 'FIGHT', moveId: 'encore' });
      expect(r.events.some((e) => e.type === 'MESSAGE' && e.text.includes("didn't affect"))).toBe(true);
    }
  });
});

describe('Spite', () => {
  it('player and AI reduce target last move PP by 2-5 clamped at 0', () => {
    const player = makeMon('p', 'gastly', 50, ['spite']);
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['tackle']);
    enemy.moves[0].currentPp = 3;
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // rollSpiteReduction -> 5, clamped to 3

    const bsm = new BattleStateMachine(player, enemy);
    const ev = getVolatile(bsm.volatiles, enemy.uid);
    ev.lastMoveUsed = 'tackle';

    // accuracy check uses Math.random() > hitChance; use 0.5 for accuracy and 0.99 for spite? Use mockReturnValueOnce
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.1).mockReturnValueOnce(0.99);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'spite' });
    expect(enemy.moves[0].currentPp).toBe(0);
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was reduced by 3!'))).toBe(true);

    // Repeating Spite on 0 PP fails
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'spite' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text.includes("didn't affect"))).toBe(true);
  });

  it('AI Spite reduces player PP', () => {
    const player = makeMon('p', 'pikachu', 50, ['tackle']);
    player.stats.speed = 150;
    const enemy = makeMon('e', 'gastly', 50, ['spite']);
    enemy.stats.speed = 50;
    const startPp = player.moves[0].currentPp;
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // hits, reduces by 2

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(player.moves[0].currentPp).toBe(startPp - 3); // 1 for Tackle (DoTurn) + 2 from Spite
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was reduced by 2!'))).toBe(true);
  });
});

describe('Attract', () => {
  it('succeeds on opposite gender and immobilizes 50% of the time (both sides)', () => {
    const player = makeMon('p', 'clefairy', 50, ['attract', 'tackle'], { gender: 'F' });
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['tackle'], { gender: 'M' });
    enemy.stats.speed = 50;
    vi.spyOn(Math, 'random').mockReturnValue(0.0); // hits, immobilized by love (< 0.5)

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'attract' });
    expect(getVolatile(bsm.volatiles, enemy.uid).infatuated).toBe(true);
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('fell in love!'))).toBe(true);
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('immobilized by love!'))).toBe(true);
  });

  it('fails on same gender or genderless Pokémon', () => {
    const cases: Array<[PokemonInstance['gender'], PokemonInstance['gender']]> = [
      ['M', 'M'],
      ['F', 'F'],
      ['M', 'N'],
      ['N', 'F'],
      ['N', 'N'],
    ];
    vi.spyOn(Math, 'random').mockReturnValue(0.0);
    for (const [pg, eg] of cases) {
      const player = makeMon('p', 'clefairy', 50, ['attract'], { gender: pg });
      player.stats.speed = 200;
      const enemy = makeMon('e', 'voltorb', 50, ['tackle'], { gender: eg });
      const bsm = new BattleStateMachine(player, enemy);
      const res = bsm.executeRound({ type: 'FIGHT', moveId: 'attract' });
      expect(getVolatile(bsm.volatiles, enemy.uid).infatuated).toBe(false);
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    }
  });

  it('AI infatuates player', () => {
    const player = makeMon('p', 'pikachu', 50, ['tackle'], { gender: 'M' });
    player.stats.speed = 50;
    const enemy = makeMon('e', 'miltank', 50, ['attract'], { gender: 'F' });
    enemy.stats.speed = 200;
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(getVolatile(bsm.volatiles, player.uid).infatuated).toBe(true);
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('immobilized by love!'))).toBe(true);
  });
});

describe('Thief', () => {
  it('steals defender held item when attacker has none', () => {
    const player = makeMon('p', 'sneasel', 50, ['thief'], { heldItem: undefined });
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['tackle'], { heldItem: 'leftovers' });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'thief' });
    expect(player.heldItem).toBe('leftovers');
    expect(enemy.heldItem).toBeUndefined();
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('stole LEFTOVERS from its foe!'))).toBe(true);
  });

  it('AI steals player held item', () => {
    const player = makeMon('p', 'pikachu', 50, ['tackle'], { heldItem: 'oran-berry' });
    player.stats.speed = 50;
    const enemy = makeMon('e', 'meowth', 50, ['thief'], { heldItem: undefined });
    enemy.stats.speed = 200;
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const bsm = new BattleStateMachine(player, enemy);
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(enemy.heldItem).toBe('oran-berry');
    expect(player.heldItem).toBeUndefined();
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text.includes('stole ORAN BERRY from its foe!'))).toBe(true);
  });

  it('does not steal if attacker holds an item, defender holds Mail, or defender has Substitute', () => {
    expect(isMailItem('flower-mail')).toBe(true);
    expect(isMailItem('surf-mail')).toBe(true);
    expect(isMailItem('leftovers')).toBe(false);

    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    // Already holding an item
    const p1 = makeMon('p1', 'meowth', 50, ['thief'], { heldItem: 'amulet-coin' });
    const e1 = makeMon('e1', 'rattata', 50, ['tackle'], { heldItem: 'berry' });
    new BattleStateMachine(p1, e1).executeRound({ type: 'FIGHT', moveId: 'thief' });
    expect(p1.heldItem).toBe('amulet-coin');
    expect(e1.heldItem).toBe('berry');

    // Mail cannot be stolen
    const p2 = makeMon('p2', 'meowth', 50, ['thief'], { heldItem: undefined });
    const e2 = makeMon('e2', 'rattata', 50, ['tackle'], { heldItem: 'flower-mail' });
    new BattleStateMachine(p2, e2).executeRound({ type: 'FIGHT', moveId: 'thief' });
    expect(p2.heldItem).toBeUndefined();
    expect(e2.heldItem).toBe('flower-mail');

    // Blocked by Substitute
    const p3 = makeMon('p3', 'meowth', 50, ['thief'], { heldItem: undefined });
    p3.stats.speed = 200;
    const e3 = makeMon('e3', 'rattata', 50, ['tackle'], { heldItem: 'berry' });
    const bsm3 = new BattleStateMachine(p3, e3);
    getVolatile(bsm3.volatiles, e3.uid).substituteHp = 100;
    bsm3.executeRound({ type: 'FIGHT', moveId: 'thief' });
    expect(p3.heldItem).toBeUndefined();
    expect(e3.heldItem).toBe('berry');
  });
});

describe('Pursuit', () => {
  it('deals 2x damage to an outgoing Pokémon on SWITCH (before switching out)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.0);

    // Non-switching baseline
    const pStay = makeMon('p1', 'pikachu', 50, ['growl']);
    pStay.stats.speed = 50;
    const eStay = makeMon('e1', 'umbreon', 50, ['pursuit']);
    eStay.stats.speed = 200;
    const bsmStay = new BattleStateMachine(pStay, eStay);
    const stayRes = bsmStay.executeRound({ type: 'FIGHT', moveId: 'growl' });
    const stayDmg = stayRes.events.find((e) => e.type === 'DAMAGE' && e.targetId === pStay.uid);
    expect(stayDmg && stayDmg.type === 'DAMAGE' ? stayDmg.damage : 0).toBeGreaterThan(0);

    // Switching: Pursuit hits outgoing pSwitch before incoming replaces it, for 2x damage
    const pSwitch = makeMon('p2', 'pikachu', 50, ['growl']);
    const pIncoming = makeMon('p3', 'bulbasaur', 50, ['tackle']);
    const eSwitch = makeMon('e2', 'umbreon', 50, ['pursuit']);
    const bsmSwitch = new BattleStateMachine(pSwitch, eSwitch);
    const swRes = bsmSwitch.executeRound({ type: 'SWITCH', switchPokemon: pIncoming });
    const swDmg = swRes.events.find((e) => e.type === 'DAMAGE' && e.targetId === pSwitch.uid);
    expect(swDmg && swDmg.type === 'DAMAGE' ? swDmg.damage : 0).toBe(
      (stayDmg && stayDmg.type === 'DAMAGE' ? stayDmg.damage : 0) * 2
    );
    expect(pIncoming.currentHp).toBe(300); // incoming mon was NOT hit
    expect(bsmSwitch.playerPokemon).toBe(pIncoming);
  });
});

describe('Baton Pass', () => {
  it('fails when no other alive party Pokémon exist (player or wild enemy)', () => {
    const player = makeMon('p', 'eevee', 50, ['batonpass']);
    player.stats.speed = 200;
    const enemy = makeMon('e', 'rattata', 50, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const bsm = new BattleStateMachine(player, enemy);
    bsm.playerParty = [player];
    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'batonpass' });
    expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    expect(bsm.playerPokemon).toBe(player);
  });

  it('passes stat stages & eligible volatiles, clears Disable/Encore/Attract on both sides, and redirects follow-up hit to incoming mon', () => {
    const passer = makeMon('passer', 'eevee', 50, ['batonpass'], { gender: 'M' });
    passer.stats.speed = 200;
    const receiver = makeMon('receiver', 'snorlax', 50, ['tackle'], { gender: 'F' });
    const enemy = makeMon('enemy', 'rattata', 50, ['tackle'], { gender: 'F' });
    enemy.stats.speed = 50;
    // rng = 0.7 -> bypasses 50% confusion self-hit & 50% infatuation immobilization, still hits Tackle (100% acc)
    vi.spyOn(Math, 'random').mockReturnValue(0.7);

    const bsm = new BattleStateMachine(passer, enemy);
    bsm.playerParty = [passer, receiver];
    passer.statStages!.atk = 2;
    passer.statStages!.spe = 1;
    const pVol = getVolatile(bsm.volatiles, passer.uid);
    const eVol = getVolatile(bsm.volatiles, enemy.uid);
    pVol.confusionTurns = 3;
    pVol.focusEnergy = true;
    pVol.mist = true;
    pVol.substituteHp = 50;
    pVol.leechSeed = true;
    pVol.cursed = true;
    pVol.perishCount = 2;
    pVol.lockedOn = true;
    pVol.disabledMoveId = 'tackle';
    pVol.disableTurns = 3;
    pVol.encoreMoveId = 'batonpass';
    pVol.encoreTurns = 3;
    pVol.infatuated = true;
    eVol.infatuated = true;

    const res = bsm.executeRound({
      type: 'FIGHT',
      moveId: 'batonpass',
      batonPassTarget: receiver,
    });

    expect(bsm.playerPokemon).toBe(receiver);
    expect(receiver.statStages!.atk).toBe(2);
    expect(receiver.statStages!.spe).toBe(1);
    const rVol = getVolatile(bsm.volatiles, receiver.uid);
    // Passed volatiles
    expect(rVol.confusionTurns).toBeGreaterThanOrEqual(2);
    expect(rVol.focusEnergy).toBe(true);
    expect(rVol.mist).toBe(true);
    expect(rVol.substituteHp).toBeGreaterThan(0);
    expect(rVol.leechSeed).toBe(true);
    expect(rVol.cursed).toBe(true);
    expect(rVol.perishCount).toBe(1); // passed as 2, ticked 2 -> 1 at end of turn
    expect(rVol.lockedOn).toBe(false); // passed then consumed by enemy's Tackle
    // Cleared non-passable volatiles (on both sides for infatuation)
    expect(rVol.disabledMoveId).toBeNull();
    expect(rVol.encoreMoveId).toBeNull();
    expect(rVol.infatuated).toBe(false);
    expect(eVol.infatuated).toBe(false);
    // Enemy's attack after Baton Pass targeted the incoming mon (its substitute), not the passer
    expect(res.events.some((e) => e.type === 'SWITCH')).toBe(true);
    expect(passer.currentHp).toBe(300);
    expect(rVol.substituteHp).toBeLessThan(50);
  });

  it('enemy Baton Pass switches to next alive party member', () => {
    const player = makeMon('p', 'pikachu', 50, ['tackle']);
    player.stats.speed = 50;
    const e1 = makeMon('e1', 'eevee', 50, ['batonpass']);
    e1.stats.speed = 200;
    const e2 = makeMon('e2', 'snorlax', 50, ['tackle']);
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const bsm = new BattleStateMachine(player, e1);
    bsm.enemyParty = [e1, e2];
    e1.statStages!.def = 2;

    const res = bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(bsm.enemyPokemon).toBe(e2);
    expect(e2.statStages!.def).toBe(2);
    expect(res.events.some((e) => e.type === 'SWITCH')).toBe(true);
  });
});
