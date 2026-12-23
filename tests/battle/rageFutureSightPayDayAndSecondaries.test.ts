import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { BattleSessionController, type BattleSessionContext } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { GameClock } from '../../src/core/GameClock';
import { BattleHUD } from '../../src/ui/BattleHUD';
import type { PokemonInstance } from '../../src/types/game';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

interface RawAsmMove {
  asmName: string;
  moveId: string;
  effect: string;
  power: number;
  type: string;
  accuracy: number;
  pp: number;
  effectChance: number;
}

const ASM_NAME_TO_DEX_ID: Record<string, string> = {
  PSYCHIC_M: 'psychic',
  HI_JUMP_KICK: 'highjumpkick',
  FAINT_ATTACK: 'feintattack',
  VICEGRIP: 'visegrip',
};

function parseMovesAsm(): RawAsmMove[] {
  const filePath = path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__moves__moves.asm');
  const content = fs.readFileSync(filePath, 'utf8');
  const moves: RawAsmMove[] = [];
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(
      /^\s*move\s+(\S+),\s*(\S+),\s*(\d+),\s*(\S+),\s*(\d+),\s*(\d+),\s*(\d+)/
    );
    if (!m) continue;
    const [, asmName, effect, power, type, accuracy, pp, effectChance] = m;
    const moveId = ASM_NAME_TO_DEX_ID[asmName] ?? asmName.toLowerCase().replace(/_/g, '');
    moves.push({
      asmName,
      moveId,
      effect,
      power: Number(power),
      type,
      accuracy: Number(accuracy),
      pp: Number(pp),
      effectChance: Number(effectChance),
    });
  }
  return moves;
}

const ALL_ASM_MOVES = parseMovesAsm();

function makeMon(speciesId: string, level: number, moves: string[], speed?: number): PokemonInstance {
  const p = PokemonFactory.create(speciesId, level, moves);
  if (speed !== undefined) p.stats.speed = speed;
  p.currentHp = p.stats.hp;
  return p;
}

describe('Rage, Future Sight, Pay Day, and all 33 secondary-effect moves parity', () => {
  afterEach(() => vi.restoreAllMocks());

  it('matches vendored pokecrystal asm snapshots for rage, future_sight, and pay_day', () => {
    const rageAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__move_effects__rage.asm'),
      'utf8'
    );
    expect(rageAsm).toContain('SUBSTATUS_RAGE');

    const fsAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__move_effects__future_sight.asm'),
      'utf8'
    );
    expect(fsAsm).toContain('wPlayerFutureSightCount');
    expect(fsAsm).toContain('ForesawAttackText');

    const pdAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__move_effects__pay_day.asm'),
      'utf8'
    );
    expect(pdAsm).toContain('wPayDayMoney');
    expect(pdAsm).toContain('CoinsScatteredText');
  });

  it('hydrates exact secondary-effect metadata from data__moves__moves.asm across all 251 moves', () => {
    expect(ALL_ASM_MOVES.length).toBe(251);

    const statusByEffect: Record<string, string> = {
      EFFECT_BURN_HIT: 'BRN',
      EFFECT_FREEZE_HIT: 'FRZ',
      EFFECT_PARALYZE_HIT: 'PAR',
      EFFECT_THUNDER: 'PAR',
      EFFECT_POISON_HIT: 'PSN',
      EFFECT_POISON_MULTI_HIT: 'PSN',
      EFFECT_SACRED_FIRE: 'BRN',
      EFFECT_FLAME_WHEEL: 'BRN',
    };

    const statByEffect: Record<string, { target: 'self' | 'foe'; stat: string; stages: number }> = {
      EFFECT_ACCURACY_DOWN_HIT: { target: 'foe', stat: 'acc', stages: -1 },
      EFFECT_ATTACK_DOWN_HIT: { target: 'foe', stat: 'atk', stages: -1 },
      EFFECT_DEFENSE_DOWN_HIT: { target: 'foe', stat: 'def', stages: -1 },
      EFFECT_SPEED_DOWN_HIT: { target: 'foe', stat: 'spe', stages: -1 },
      EFFECT_SP_DEF_DOWN_HIT: { target: 'foe', stat: 'spd', stages: -1 },
      EFFECT_ATTACK_UP_HIT: { target: 'self', stat: 'atk', stages: 1 },
      EFFECT_DEFENSE_UP_HIT: { target: 'self', stat: 'def', stages: 1 },
    };

    for (const raw of ALL_ASM_MOVES) {
      const md = PokemonFactory.getMoveData(raw.moveId);
      const expectedStatus = statusByEffect[raw.effect];
      if (expectedStatus) {
        expect(md.secondaryStatus, `${raw.asmName} secondaryStatus`).toEqual({
          status: expectedStatus,
          chance: raw.effectChance / 100,
        });
      }
      const expectedStat = statByEffect[raw.effect];
      if (expectedStat) {
        expect(
          md.statChanges && { ...md.statChanges, chance: md.statChanges.chance ?? 1 },
          `${raw.asmName} statChanges`
        ).toEqual({
          ...expectedStat,
          chance: raw.effectChance / 100,
        });
      }
      if (raw.effect === 'EFFECT_ALL_UP_HIT') {
        expect(md.allStatsUpChance).toBe(raw.effectChance / 100);
      }
      if (raw.effect === 'EFFECT_TRI_ATTACK') {
        expect(md.triAttackChance).toBe(raw.effectChance / 100);
      }
      if (raw.effect === 'EFFECT_SACRED_FIRE' || raw.effect === 'EFFECT_FLAME_WHEEL') {
        expect(md.thawsUser).toBe(true);
      }
    }
  });

  it('triggers secondary effects in battle for Lick (vs non-Normal), Ice Beam (FRZ), Flame Wheel (defrost), Tri Attack, and AncientPower', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.05);

    // Lick vs Psychic-type Mew (non-Normal) inflicts PAR
    const lickUser = makeMon('gastly', 50, ['lick'], 200);
    const mew = makeMon('mew', 50, ['tackle'], 10);
    const lickRes = new BattleStateMachine(lickUser, mew, false).executeRound({ type: 'FIGHT', moveId: 'lick' });
    expect(mew.status).toBe('PAR');
    expect(lickRes.events.some((e) => e.type === 'STATUS' && e.status === 'PAR')).toBe(true);

    // Shadow Ball vs Psychic-type Mew (non-Normal) drops Sp. Def by 1
    const sbUser = makeMon('gengar', 50, ['shadowball'], 200);
    const sbTarget = makeMon('mew', 50, ['tackle'], 10);
    sbTarget.stats.hp = 400;
    sbTarget.currentHp = 400;
    new BattleStateMachine(sbUser, sbTarget, false).executeRound({ type: 'FIGHT', moveId: 'shadowball' });
    expect(sbTarget.statStages?.spd).toBe(-1);

    // Ice Beam inflicts FRZ with authentic message
    const iceUser = makeMon('lapras', 50, ['icebeam'], 200);
    const iceFoe = makeMon('snorlax', 50, ['tackle'], 10);
    const iceRes = new BattleStateMachine(iceUser, iceFoe, false).executeRound({ type: 'FIGHT', moveId: 'icebeam' });
    expect(iceFoe.status).toBe('FRZ');
    expect(iceRes.events.some((e) => e.type === 'MESSAGE' && e.text.includes('was frozen solid!'))).toBe(true);

    // Flame Wheel & Sacred Fire defrost the user
    for (const moveId of ['flamewheel', 'sacredfire']) {
      const user = makeMon('cyndaquil', 50, [moveId], 200);
      user.status = 'FRZ';
      const foe = makeMon('snorlax', 50, ['tackle'], 10);
      const res = new BattleStateMachine(user, foe, false).executeRound({ type: 'FIGHT', moveId });
      expect(user.status).toBe('NONE');
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} defrosted!`)).toBe(true);
    }

    // AncientPower raises all 5 stats +1 on attacker
    const apUser = makeMon('mew', 50, ['ancientpower'], 200);
    const apFoe = makeMon('snorlax', 50, ['tackle'], 10);
    new BattleStateMachine(apUser, apFoe, false).executeRound({ type: 'FIGHT', moveId: 'ancientpower' });
    expect(apUser.statStages).toEqual({ atk: 1, def: 1, spa: 1, spd: 1, spe: 1, acc: 0, eva: 0 });

    // Tri Attack inflicts PAR at r=0.05 (floor(0.05*3)=0 -> PAR)
    const taUser = makeMon('porygon', 50, ['triattack'], 200);
    const taFoe = makeMon('snorlax', 50, ['tackle'], 10);
    new BattleStateMachine(taUser, taFoe, false).executeRound({ type: 'FIGHT', moveId: 'triattack' });
    expect(taFoe.status).toBe('PAR');
  });

  it('implements EFFECT_RAGE (SUBSTATUS_RAGE, RAGE building, (counter+1)x damage, reset on other move)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const user = makeMon('charizard', 50, ['rage', 'tackle'], 200);
    const foe = makeMon('snorlax', 50, ['tackle'], 10);
    foe.stats.hp = 600;
    foe.currentHp = 600;

    const bsm = new BattleStateMachine(user, foe, false);
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'rage' });
    const dmg1 = t1.events.find((e) => e.type === 'DAMAGE' && e.targetId === foe.uid) as { damage: number };
    expect(getVolatile(bsm.volatiles, user.uid).rageActive).toBe(true);
    expect(getVolatile(bsm.volatiles, user.uid).rageCounter).toBe(1);
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname}'s RAGE is building!`)).toBe(true);

    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'rage' });
    const dmg2 = t2.events.find((e) => e.type === 'DAMAGE' && e.targetId === foe.uid) as { damage: number };
    expect(dmg2.damage).toBe(dmg1.damage * 2);
    expect(getVolatile(bsm.volatiles, user.uid).rageCounter).toBe(2);

    // Switching to another move clears SUBSTATUS_RAGE and counter
    bsm.executeRound({ type: 'FIGHT', moveId: 'tackle' });
    expect(getVolatile(bsm.volatiles, user.uid).rageActive).toBe(false);
    expect(getVolatile(bsm.volatiles, user.uid).rageCounter).toBe(0);
  });

  it('implements EFFECT_FUTURE_SIGHT (delayed typeless strike after 2 turns, fails while pending)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const user = makeMon('espeon', 50, ['futuresight', 'splash'], 200);
    const darkFoe = makeMon('umbreon', 50, ['splash'], 10);
    darkFoe.stats.hp = 300;
    darkFoe.currentHp = 300;

    const bsm = new BattleStateMachine(user, darkFoe, false);

    // Turn 1: queues Future Sight (count 4 -> 3 at end of turn 1), 0 immediate damage
    const t1 = bsm.executeRound({ type: 'FIGHT', moveId: 'futuresight' });
    expect(darkFoe.currentHp).toBe(300);
    expect(t1.events.some((e) => e.type === 'MESSAGE' && e.text === `${user.nickname} foresaw an attack!`)).toBe(true);
    expect(bsm.sides.player.futureSightTurns).toBe(3);

    // Turn 2: casting again fails; count 3 -> 2
    const t2 = bsm.executeRound({ type: 'FIGHT', moveId: 'futuresight' });
    expect(t2.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    expect(darkFoe.currentHp).toBe(300);
    expect(bsm.sides.player.futureSightTurns).toBe(2);

    // Turn 3: count 2 -> 1 -> strikes Dark-type Umbreon typelessly!
    const t3 = bsm.executeRound({ type: 'FIGHT', moveId: 'splash' });
    expect(t3.events.some((e) => e.type === 'MESSAGE' && e.text === `${darkFoe.nickname} was hit by FUTURE SIGHT!`)).toBe(true);
    expect(darkFoe.currentHp).toBeLessThan(300);
    expect(bsm.sides.player.futureSightTurns).toBe(0);
  });

  it('pays out EFFECT_PAY_DAY coins (doubled by Amulet Coin) through BattleSessionController DOM click', async () => {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    const battleHUD = new BattleHUD('battle-hud-container');
    const messages: string[] = [];
    vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
      messages.push(text);
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);

    const runDomWin = async (withAmuletCoin: boolean) => {
      messages.length = 0;
      const meowth = makeMon('meowth', 50, ['payday'], 200);
      if (withAmuletCoin) meowth.heldItem = 'amulet-coin';
      const foe = makeMon('pidgey', 5, ['tackle'], 10);
      foe.currentHp = 1;
      const inventory = { money: 100, items: {}, balls: {}, badges: [], berries: {} };
      const noop = vi.fn();
      const anim = vi.fn(async () => {});
      const ctx = {
        setGameState: noop,
        overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
        itemfinderHUD: { suspend: noop, resume: noop },
        player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
        audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
        seenSpecies: new Set<string>(),
        caughtSpecies: new Set<string>(),
        playerParty: [meowth],
        playerBox: [],
        battleHUD,
        battleRenderer: {
          setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
          animateFaint: anim, animateStatChange: anim, endBattle: noop,
        },
        inventory,
        gameClock: new GameClock(),
        gameOptions: {},
        eventBus: { emit: noop },
        mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
        storyFlags: new Set<string>(),
        bugContestManager: { state: { isActive: false } },
        roamingManager: { getAllRoamers: () => [] },
        playerName: 'GOLD',
        cycleBattleSpeed: () => 1,
        saveCurrentGame: noop,
        respawnAtLastPokecenter: anim,
        playEvolutionScene: async () => ({ evolved: false }),
      };
      await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {});
      const root = (battleHUD as any).rootElement;
      root.querySelector('#btn-fight').click();
      root.querySelector('#move-btn-0').click();
      for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 0));
      return inventory.money;
    };

    const normalMoney = await runDomWin(false);
    expect(messages).toContain('Coins scattered everywhere!');
    expect(messages).toContain('GOLD picked up $100!');
    expect(normalMoney).toBe(200);

    const doubledMoney = await runDomWin(true);
    expect(messages).toContain('GOLD picked up $200!');
    expect(doubledMoney).toBe(300);
  });
});
