import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  FORCE_SWITCH_MOVE_IDS,
  FORCE_SWITCH_SELF_STATUS_IDS,
  rollLevelEscapeSuccess,
  type BattleSpecialType,
} from '../../src/battle/state/ForceSwitchAndTeleportMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const readRaw = (name: string) => fs.readFileSync(path.join(RAW_DIR, name), 'utf8');

function makeMon(speciesId: string, level: number, moves: string[], hpOverride?: number) {
  const mon = PokemonFactory.create(speciesId, level, moves);
  if (hpOverride !== undefined) {
    mon.currentHp = hpOverride;
  }
  return mon;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Force switch & Teleport moves (pokecrystal parity)', () => {
  it('keeps ForceSwitchAndTeleportMoves.ts free of PixiJS and DOM imports', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../src/battle/state/ForceSwitchAndTeleportMoves.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/pixi\.js|@pixi\/|document\.|window\.|HTMLElement/);
  });

  it('matches vendored pokecrystal move definitions, scripts, and battle texts', () => {
    const movesAsm = readRaw('data__moves__moves.asm');
    expect(movesAsm).toMatch(/move WHIRLWIND,\s+EFFECT_FORCE_SWITCH,\s+0,\s+NORMAL,\s+100,\s+20,\s+0/);
    expect(movesAsm).toMatch(/move ROAR,\s+EFFECT_FORCE_SWITCH,\s+0,\s+NORMAL,\s+100,\s+20,\s+0/);
    expect(movesAsm).toMatch(/move TELEPORT,\s+EFFECT_TELEPORT,\s+0,\s+PSYCHIC_TYPE,\s+100,\s+20,\s+0/);

    const effectsAsm = readRaw('data__moves__effects.asm');
    expect(effectsAsm).toMatch(/ForceSwitch:[\s\S]*?checkhit[\s\S]*?forceswitch/);
    expect(effectsAsm).toMatch(/Teleport:\s*\n\s*checkobedience\s*\n\s*usedmovetext\s*\n\s*doturn\s*\n\s*teleport\s*\n\s*endmove/);

    const battleText = readRaw('data__text__battle.asm');
    expect(battleText).toContain('FledFromBattleText::');
    expect(battleText).toContain('line "fled from battle!"');
    expect(battleText).toContain('FledInFearText:');
    expect(battleText).toContain('line "fled in fear!"');
    expect(battleText).toContain('BlownAwayText:');
    expect(battleText).toContain('line "was blown away!"');
    expect(battleText).toContain('DraggedOutText:');
    expect(battleText).toContain('line "was dragged out!"');

    const teleportAsm = readRaw('engine__battle__move_effects__teleport.asm');
    expect(teleportAsm).toContain('BATTLETYPE_FORCESHINY');
    expect(teleportAsm).toContain('BATTLETYPE_TRAP');
    expect(teleportAsm).toContain('BATTLETYPE_CELEBI');
    expect(teleportAsm).toContain('BATTLETYPE_SUICUNE');
    expect(teleportAsm).toContain('SUBSTATUS_CANT_RUN');

    expect(FORCE_SWITCH_MOVE_IDS).toEqual(new Set(['roar', 'whirlwind']));
    expect(FORCE_SWITCH_SELF_STATUS_IDS).toEqual(new Set(['teleport']));
  });

  it('implements the Gen 2 level escape roll formula accurately', () => {
    expect(rollLevelEscapeSuccess(20, 20, () => 0)).toBe(true);
    expect(rollLevelEscapeSuccess(25, 20, () => 0)).toBe(true);
    // attacker 10 < defender 40 -> range = 51, threshold = floor(40 / 4) = 10
    expect(rollLevelEscapeSuccess(10, 40, () => 0)).toBe(false); // roll 0 < 10
    expect(rollLevelEscapeSuccess(10, 40, () => 9 / 51)).toBe(false); // roll 9 < 10
    expect(rollLevelEscapeSuccess(10, 40, () => 10 / 51)).toBe(true); // roll 10 >= 10
  });

  describe.each([
    { moveId: 'roar', wildText: (name: string) => `${name} fled in fear!` },
    { moveId: 'whirlwind', wildText: (name: string) => `${name} was blown away!` },
    { moveId: 'teleport', wildText: (_: string, user: string) => `${user} fled from battle!` },
  ])('$moveId in wild battles (player & AI)', ({ moveId, wildText }) => {
    it('ends a wild battle on player use when user level >= foe level', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const player = makeMon('growlithe', 20, [moveId]);
      const enemy = makeMon('rattata', 15, ['tackle']);
      const sm = new BattleStateMachine(player, enemy, false);
      sm.playerParty = [player];

      const res = sm.executeRound({ type: 'FIGHT', moveId });
      expect(res.isBattleOver).toBe(true);
      expect(res.winner).toBe('NONE');
      const runnerId = moveId === 'teleport' ? player.uid : enemy.uid;
      expect(res.events.some((e) => e.type === 'FLEE' && e.runnerId === runnerId && e.success)).toBe(true);
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === wildText(enemy.nickname, player.nickname))).toBe(true);
    });

    it('ends a wild battle on AI use when AI level >= player level', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const player = makeMon('rattata', 15, ['splash']);
      const enemy = makeMon('growlithe', 20, [moveId]);
      const sm = new BattleStateMachine(player, enemy, false);
      sm.playerParty = [player];

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
      expect(res.isBattleOver).toBe(true);
      expect(res.winner).toBe('NONE');
      const runnerId = moveId === 'teleport' ? enemy.uid : player.uid;
      expect(res.events.some((e) => e.type === 'FLEE' && e.runnerId === runnerId && e.success)).toBe(true);
      expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === wildText(player.nickname, enemy.nickname))).toBe(true);
    });

    it('fails when lower-level user rolls below floor(defenderLevel / 4) (both player & AI)', () => {
      // rng 0.0 -> roll = 0 < floor(40 / 4) = 10 -> fails (and hits accuracy since 0 <= 1.0)
      vi.spyOn(Math, 'random').mockReturnValue(0.0);

      const pLow = makeMon('abra', 10, [moveId]);
      const eHigh = makeMon('snorlax', 40, ['splash']);
      const smPlayer = new BattleStateMachine(pLow, eHigh, false);
      const resPlayer = smPlayer.executeRound({ type: 'FIGHT', moveId });
      expect(resPlayer.isBattleOver).toBe(false);
      expect(resPlayer.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

      const pHigh = makeMon('snorlax', 40, ['splash']);
      const eLow = makeMon('abra', 10, [moveId]);
      const smAi = new BattleStateMachine(pHigh, eLow, false);
      const resAi = smAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
      expect(resAi.isBattleOver).toBe(false);
      expect(resAi.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
    });

    it('works in roaming beast encounters without marking defeat (winner: NONE)', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const player = makeMon('typhlosion', 45, [moveId]);
      const raikou = makeMon('raikou', 40, ['roar']);
      const smP = new BattleStateMachine(player, raikou, true);
      const resP = smP.executeRound({ type: 'FIGHT', moveId });
      expect(resP.isBattleOver).toBe(true);
      expect(resP.winner).toBe('NONE');

      const player2 = makeMon('rattata', 30, ['splash']);
      const entei = makeMon('entei', 40, [moveId]);
      const smAi = new BattleStateMachine(player2, entei, true);
      const resAi = smAi.executeRound({ type: 'FIGHT', moveId: 'splash' });
      expect(resAi.isBattleOver).toBe(true);
      expect(resAi.winner).toBe('NONE');
    });

    it.each(['FORCESHINY', 'TRAP', 'CELEBI', 'SUICUNE'] as BattleSpecialType[])(
      'fails in special battle type %s',
      (battleType) => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const player = makeMon('growlithe', 50, [moveId]);
        const enemy = makeMon('gyarados', 30, ['splash']);
        const sm = new BattleStateMachine(player, enemy, false);
        sm.battleType = battleType;

        const res = sm.executeRound({ type: 'FIGHT', moveId });
        expect(res.isBattleOver).toBe(false);
        expect(res.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);
      }
    );
  });

  it('checks trapping (Mean Look) for Teleport only, not Roar or Whirlwind', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const pTel = makeMon('abra', 30, ['teleport']);
    pTel.isTrapped = true;
    const e1 = makeMon('gastly', 20, ['splash']);
    const smTel = new BattleStateMachine(pTel, e1, false);
    const resTel = smTel.executeRound({ type: 'FIGHT', moveId: 'teleport' });
    expect(resTel.isBattleOver).toBe(false);
    expect(resTel.events.some((e) => e.type === 'MESSAGE' && e.text === 'But it failed!')).toBe(true);

    for (const moveId of ['roar', 'whirlwind']) {
      const p = makeMon('growlithe', 30, [moveId]);
      const e = makeMon('gastly', 20, ['splash']);
      e.isTrapped = true;
      const sm = new BattleStateMachine(p, e, false);
      const res = sm.executeRound({ type: 'FIGHT', moveId });
      expect(res.isBattleOver).toBe(true);
      expect(res.winner).toBe('NONE');
    }
  });

  describe('Trainer battles', () => {
    it('always fails Teleport for both player and AI', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const p = makeMon('abra', 50, ['teleport']);
      const e = makeMon('kadabra', 10, ['teleport']);
      const sm = new BattleStateMachine(p, e, false);
      sm.playerParty = [p];
      sm.enemyParty = [e];

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'teleport' });
      expect(res.isBattleOver).toBe(false);
      const failMsgs = res.events.filter((ev) => ev.type === 'MESSAGE' && ev.text === 'But it failed!');
      expect(failMsgs.length).toBe(2);
    });

    it('drags out a random alive enemy Pokémon on player Roar/Whirlwind, resets state, and applies Spikes', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const p = makeMon('arcanine', 40, ['roar', 'whirlwind']);
      const e1 = makeMon('pidgeot', 40, ['splash']);
      e1.statStages!.atk = 3;
      e1.isTrapped = true;
      const e2 = makeMon('rhydon', 40, ['splash']);
      const sm = new BattleStateMachine(p, e1, false);
      sm.playerParty = [p];
      sm.enemyParty = [e1, e2];
      sm.sides.enemy.spikes = true;
      getVolatile(sm.volatiles, e1.uid).confusionTurns = 3;

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'roar' });
      expect(res.isBattleOver).toBe(false);
      expect(sm.enemyPokemon).toBe(e2);
      expect(e1.statStages!.atk).toBe(0);
      expect(e1.isTrapped).toBe(false);
      expect(sm.volatiles.get(e1.uid)?.confusionTurns ?? 0).toBe(0);
      expect(res.events.some((ev) => ev.type === 'SWITCH' && ev.newPokemon === e2)).toBe(true);
      expect(res.events.some((ev) => ev.type === 'MESSAGE' && ev.text === `${e2.nickname} was dragged out!`)).toBe(true);
      expect(e2.currentHp).toBeLessThan(e2.stats.hp);
    });

    it('drags out a random alive player Pokémon on AI Roar/Whirlwind and applies Spikes', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const p1 = makeMon('pikachu', 40, ['splash']);
      p1.statStages!.spe = 2;
      const p2 = makeMon('snorlax', 40, ['splash']);
      const e = makeMon('houndoom', 40, ['whirlwind']);
      const sm = new BattleStateMachine(p1, e, false);
      sm.playerParty = [p1, p2];
      sm.enemyParty = [e];
      sm.sides.player.spikes = true;

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'splash' });
      expect(res.isBattleOver).toBe(false);
      expect(sm.playerPokemon).toBe(p2);
      expect(p1.statStages!.spe).toBe(0);
      expect(res.events.some((ev) => ev.type === 'SWITCH' && ev.newPokemon === p2)).toBe(true);
      expect(res.events.some((ev) => ev.type === 'MESSAGE' && ev.text === `${p2.nickname} was dragged out!`)).toBe(true);
      expect(p2.currentHp).toBeLessThan(p2.stats.hp);
    });

    it('fails Roar/Whirlwind when target has no other alive non-egg Pokémon', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const p = makeMon('arcanine', 40, ['roar']);
      const e1 = makeMon('pidgeot', 40, ['splash']);
      const eEgg = makeMon('togepi', 1, ['splash']);
      eEgg.isEgg = true;
      const eFainted = makeMon('rattata', 10, ['tackle'], 0);
      const sm = new BattleStateMachine(p, e1, false);
      sm.playerParty = [p];
      sm.enemyParty = [e1, eEgg, eFainted];

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'roar' });
      expect(sm.enemyPokemon).toBe(e1);
      expect(res.events.some((ev) => ev.type === 'MESSAGE' && ev.text === 'But it failed!')).toBe(true);
    });

    it('fails Roar/Whirlwind in a trainer battle when the user moves first (both sides use Roar)', () => {
      // Force player to go first when both have priority -6 and same speed (rng < 0.5)
      vi.spyOn(Math, 'random').mockReturnValue(0.1);
      const p1 = makeMon('arcanine', 40, ['roar']);
      const p2 = makeMon('pikachu', 40, ['tackle']);
      const e1 = makeMon('houndoom', 40, ['roar']);
      const e2 = makeMon('rhydon', 40, ['tackle']);
      const sm = new BattleStateMachine(p1, e1, false);
      sm.playerParty = [p1, p2];
      sm.enemyParty = [e1, e2];

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'roar' });
      // Player went first -> fails. Enemy went second -> drags out p2!
      expect(sm.enemyPokemon).toBe(e1);
      expect(sm.playerPokemon).toBe(p2);
      expect(res.events.some((ev) => ev.type === 'MESSAGE' && ev.text === 'But it failed!')).toBe(true);
      expect(res.events.some((ev) => ev.type === 'MESSAGE' && ev.text === `${p2.nickname} was dragged out!`)).toBe(true);
    });

    it('KOs a dragged-out Pokémon when Spikes depletes its remaining HP', () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      const p = makeMon('arcanine', 40, ['roar']);
      const e1 = makeMon('pidgeot', 40, ['splash']);
      const e2 = makeMon('rhydon', 40, ['splash'], 1);
      const sm = new BattleStateMachine(p, e1, false);
      sm.playerParty = [p];
      sm.enemyParty = [e1, e2];
      sm.sides.enemy.spikes = true;

      const res = sm.executeRound({ type: 'FIGHT', moveId: 'roar' });
      expect(e2.currentHp).toBe(0);
      expect(res.isBattleOver).toBe(true);
      expect(res.winner).toBe('PLAYER');
      expect(res.events.some((ev) => ev.type === 'FAINT' && ev.targetId === e2.uid)).toBe(true);
    });
  });

  it('enforces accuracy/Protect/semi-invulnerability rules (Whirlwind hits Flying; Teleport bypasses Protect)', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    // Whirlwind hits Flying target, Roar misses Flying target
    const pW = makeMon('pidgeot', 40, ['whirlwind']);
    const eFly = makeMon('fearow', 30, ['splash']);
    const smW = new BattleStateMachine(pW, eFly, false);
    getVolatile(smW.volatiles, eFly.uid).semiInvulnerable = 'FLYING';
    expect(smW.executeRound({ type: 'FIGHT', moveId: 'whirlwind' }).isBattleOver).toBe(true);

    const pR = makeMon('arcanine', 40, ['roar']);
    const eFly2 = makeMon('fearow', 30, ['splash']);
    const smR = new BattleStateMachine(pR, eFly2, false);
    getVolatile(smR.volatiles, eFly2.uid).semiInvulnerable = 'FLYING';
    const resR = smR.executeRound({ type: 'FIGHT', moveId: 'roar' });
    expect(resR.isBattleOver).toBe(false);
    expect(resR.events.some((ev) => ev.type === 'MISS')).toBe(true);

    // Protect blocks Roar/Whirlwind, but Teleport bypasses Protect
    const pProt = makeMon('arcanine', 40, ['roar']);
    const eProt = makeMon('snorlax', 30, ['protect']);
    const smProt = new BattleStateMachine(pProt, eProt, false);
    const resProt = smProt.executeRound({ type: 'FIGHT', moveId: 'roar' });
    expect(resProt.isBattleOver).toBe(false);
    expect(resProt.events.some((ev) => ev.type === 'MESSAGE' && ev.text.includes('PROTECTING itself'))).toBe(true);

    const pTel = makeMon('abra', 40, ['teleport']);
    const eProt2 = makeMon('snorlax', 30, ['protect']);
    const smTel = new BattleStateMachine(pTel, eProt2, false);
    const resTel = smTel.executeRound({ type: 'FIGHT', moveId: 'teleport' });
    expect(resTel.isBattleOver).toBe(true);
    expect(resTel.winner).toBe('NONE');
  });

  it.each([
    { moveId: 'roar', expectedText: (p: string, e: string) => `${e} fled in fear!` },
    { moveId: 'whirlwind', expectedText: (p: string, e: string) => `${e} was blown away!` },
    { moveId: 'teleport', expectedText: (p: string, _e: string) => `${p} fled from battle!` },
  ])('executes $moveId end-to-end through rendered BattleHUD FIGHT -> move button click', ({ moveId, expectedText }) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    const container = doc.getElementById('battle-hud-container')!;
    const hud = new BattleHUD('battle-hud-container');
    const player = makeMon('arcanine', 35, [moveId]);
    const enemy = makeMon('rattata', 15, ['tackle']);
    const sm = new BattleStateMachine(player, enemy, false);
    sm.playerParty = [player];

    let lastResult: ReturnType<BattleStateMachine['executeRound']> | null = null;
    hud.initBattle(player, enemy, {
      onMoveSelected: (id) => {
        lastResult = sm.executeRound({ type: 'FIGHT', moveId: id });
      },
      onPokemonSelected: () => {},
      onBagSelected: () => {},
      onRunSelected: () => {},
    });

    const fightBtn = container.querySelector('#btn-fight') ?? doc.getElementById('btn-fight');
    expect(fightBtn).not.toBeNull();
    fightBtn!.click();

    const moveBtn = container.querySelector('#move-btn-0') ?? doc.getElementById('move-btn-0');
    expect(moveBtn).not.toBeNull();
    moveBtn!.click();

    expect(lastResult).not.toBeNull();
    expect(lastResult!.isBattleOver).toBe(true);
    expect(lastResult!.winner).toBe('NONE');
    expect(lastResult!.events.some((ev) => ev.type === 'MESSAGE' && ev.text === expectedText(player.nickname, enemy.nickname))).toBe(true);
  });
});
