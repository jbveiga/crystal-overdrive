import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import {
  BATTLE_TOWER_POOL,
  BATTLE_TOWER_STREAK,
  handleBattleTowerReceptionist,
} from '../../src/world/interactions/BattleTowerInteractions';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const CORE = fs.readFileSync(
  path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__battle__core.asm'),
  'utf8'
);

const tick = () => new Promise((r) => setTimeout(r, 0));

let battleHUD: BattleHUD;
let messages: string[];

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
  messages = [];
  vi.spyOn(battleHUD, 'showMessage').mockImplementation(async (text: string) => {
    (battleHUD as any).actionMenu.style.display = 'none';
    messages.push(text);
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

function makeCtx(party: PokemonInstance[], initialMoney: number) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  const healPlayerParty = vi.fn(() => {
    for (const p of party) p.currentHp = p.stats.hp;
  });
  const respawnAtLastPokecenter = vi.fn(async () => {});
  const overworldHUD = { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop };
  const audioManager = { playBattleBgm: noop, restoreOverworldBgm: noop };
  return {
    setGameState: noop,
    overworldHUD,
    itemfinderHUD: { suspend: noop, resume: noop },
    player: { isMoving: false, progress: 0, x: 5, y: 4, direction: 'UP' },
    audioManager,
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty: party,
    playerBox: [],
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop,
      startBattle: anim,
      animateAttack: anim,
      animateDamage: anim,
      animateFaint: anim,
      animateStatChange: anim,
      animateSendOutNextPokemon: anim,
      animateSwitchPlayerPokemon: anim,
      endBattle: noop,
    },
    inventory: { money: initialMoney, items: {}, balls: {}, badges: [], berries: {} },
    gameClock: new GameClock(),
    gameOptions: { expShare: 'ALL' },
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'battle_tower_lobby' }) },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    healPlayerParty,
    respawnAtLastPokecenter,
    playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => ({ evolved: true, targetSpecies: to })),
    openMoveReplacementModal: vi.fn(async () => null),
  };
}

async function driveBattle(
  ctx: ReturnType<typeof makeCtx>,
  opponent: PokemonInstance,
  options: TriggerBattleOptions
) {
  let doneResult: any = null;
  const origEnd = options.onBattleEnd;
  await BattleSessionController.runBattleSession(
    ctx as unknown as BattleSessionContext,
    opponent,
    {
      ...options,
      onBattleEnd: async (res) => {
        doneResult = res;
        if (origEnd) await origEnd(res);
      },
    }
  );
  const hud = battleHUD as any;
  let nextReplacementIdx = 1;
  for (let i = 0; i < 200 && !doneResult; i++) {
    if (hud.partyMenu.style.display === 'grid') {
      const target = ctx.playerParty[nextReplacementIdx];
      if (target) {
        const button = [...hud.partyMenu.children].find((b: any) =>
          b.innerHTML.includes(target.nickname)
        );
        if (button) {
          button.click();
          nextReplacementIdx++;
        }
      }
    } else if (hud.actionMenu.style.display === 'grid') {
      hud.rootElement.querySelector('#btn-fight').click();
      hud.rootElement.querySelector('#move-btn-0').click();
    }
    await tick();
  }
  expect(doneResult, messages.slice(-6).join(' | ')).not.toBeNull();
  return doneResult;
}

describe('Battle Tower rules (scripts/pokecrystal_raw/engine__battle__core.asm)', () => {
  it('original source skips EXP, prize money, and blackout in Battle Tower', () => {
    const expIdx = CORE.indexOf('GiveExperiencePoints:');
    expect(expIdx).toBeGreaterThan(-1);
    const expBlock = CORE.slice(expIdx, expIdx + 260);
    expect(expBlock).toContain('wInBattleTowerBattle');
    expect(expBlock).toContain('IN_BATTLE_TOWER_BATTLE_F');

    const winBtIdx = CORE.indexOf('.battle_tower\n\tcall BattleWinSlideInEnemyTrainerFrontpic');
    expect(winBtIdx).toBeGreaterThan(-1);
    const winBtBlock = CORE.slice(winBtIdx, winBtIdx + 360);
    expect(winBtBlock).toContain('BATTLETOWERTEXT_LOSS_TEXT');
    expect(winBtBlock).toContain('wPayDayMoney');

    const lostIdx = CORE.indexOf('LostBattle:');
    expect(lostIdx).toBeGreaterThan(-1);
    const lostBlock = CORE.slice(lostIdx, lostIdx + 220);
    expect(lostBlock).toContain('wInBattleTowerBattle');
    expect(lostBlock).toContain('IN_BATTLE_TOWER_BATTLE_F');
  });

  it('receptionist sets inBattleTower: true on every round of the 7-trainer gauntlet', () => {
    const captured: TriggerBattleOptions[] = [];
    const party = [
      PokemonFactory.create('cyndaquil', 30, ['tackle']),
      PokemonFactory.create('totodile', 30, ['scratch']),
      PokemonFactory.create('chikorita', 30, ['tackle']),
    ];
    const ctx: any = {
      playerParty: party,
      storyFlags: new Set<string>(),
      inventory: { items: {} },
      openDialogue: (_l: string[], _s: string, cb?: () => void) => cb?.(),
      showToast: () => {},
      saveCurrentGame: () => {},
      triggerBattle: (_lead: PokemonInstance, opts: TriggerBattleOptions) => {
        captured.push(opts);
        opts.onVictory?.();
      },
    };
    handleBattleTowerReceptionist({ speaker: 'RECEPTIONIST' } as any, {} as any, ctx);
    expect(captured).toHaveLength(BATTLE_TOWER_STREAK);
    for (const opts of captured) {
      expect(opts.isTrainer).toBe(true);
      expect(opts.inBattleTower).toBe(true);
      expect(opts.trainerTeam).toHaveLength(3);
    }
    expect(BATTLE_TOWER_POOL.length).toBeGreaterThanOrEqual(BATTLE_TOWER_STREAK);
  });

  it('real Battle Tower WIN via receptionist awards 0 EXP and 0 prize money', async () => {
    const party = [
      PokemonFactory.create('typhlosion', 50, ['earthquake']),
      PokemonFactory.create('feraligatr', 50, ['surf']),
      PokemonFactory.create('meganium', 50, ['razorleaf']),
    ];
    const expBefore = party.map((p) => p.exp);
    const levelBefore = party.map((p) => p.level);
    const ctx = makeCtx(party, 1000);

    let capturedOpts: TriggerBattleOptions | undefined;
    let capturedLead: PokemonInstance | undefined;
    handleBattleTowerReceptionist({ speaker: 'RECEPTIONIST' } as any, {} as any, {
      ...ctx,
      openDialogue: (_l: string[], _s: string, cb?: () => void) => cb?.(),
      showToast: () => {},
      triggerBattle: (lead: PokemonInstance, opts: TriggerBattleOptions) => {
        capturedLead = lead;
        capturedOpts = opts;
      },
    } as any);

    expect(capturedOpts?.inBattleTower).toBe(true);
    // Weaken opponent team so the player wins deterministically in 3 hits
    for (const foe of capturedOpts!.trainerTeam!) {
      foe.currentHp = 1;
    }

    const res = await driveBattle(ctx, capturedLead!, capturedOpts!);
    expect(res.winner).toBe('PLAYER');
    expect(party.map((p) => p.exp)).toEqual(expBefore);
    expect(party.map((p) => p.level)).toEqual(levelBefore);
    expect(ctx.inventory.money).toBe(1000);
    expect(messages.some((m) => m.includes('gained') && m.includes('EXP'))).toBe(false);
    expect(messages.some((m) => m.includes('for winning!'))).toBe(false);
    expect(messages.some((m) => m.startsWith('You defeated '))).toBe(true);
  });

  it('real Battle Tower LOSS via receptionist deducts $0, does not respawn at Poké Center, and heals party', async () => {
    const party = [
      PokemonFactory.create('rattata', 10, ['splash']),
      PokemonFactory.create('pidgey', 10, ['splash']),
      PokemonFactory.create('caterpie', 10, ['splash']),
    ];
    for (const p of party) {
      p.currentHp = 1;
      p.stats.speed = 1;
    }
    const ctx = makeCtx(party, 5000);

    let capturedOpts: TriggerBattleOptions | undefined;
    let capturedLead: PokemonInstance | undefined;
    handleBattleTowerReceptionist({ speaker: 'RECEPTIONIST' } as any, {} as any, {
      ...ctx,
      openDialogue: (_l: string[], _s: string, cb?: () => void) => cb?.(),
      showToast: () => {},
      triggerBattle: (lead: PokemonInstance, opts: TriggerBattleOptions) => {
        capturedLead = lead;
        capturedOpts = opts;
      },
    } as any);

    expect(capturedOpts?.inBattleTower).toBe(true);
    const res = await driveBattle(ctx, capturedLead!, capturedOpts!);
    expect(res.winner).toBe('ENEMY');
    expect(ctx.inventory.money).toBe(5000);
    expect(ctx.respawnAtLastPokecenter).not.toHaveBeenCalled();
    expect(ctx.healPlayerParty).toHaveBeenCalledTimes(1);
    expect(ctx.overworldHUD.show).toHaveBeenCalled();
    expect(ctx.audioManager.restoreOverworldBgm).toHaveBeenCalled();
    expect(messages.some((m) => m.includes('paid $'))).toBe(false);
    expect(messages.some((m) => m.includes('Your BATTLE TOWER challenge has ended.'))).toBe(true);
  });

  it('normal trainer battle contrast: WIN awards EXP and prize money; LOSS charges fine and respawns', async () => {
    // Win contrast
    const winParty = [PokemonFactory.create('typhlosion', 50, ['earthquake'])];
    const winExpBefore = winParty[0].exp;
    const winCtx = makeCtx(winParty, 1000);
    const weakFoe = PokemonFactory.create('raticate', 50, ['splash']);
    weakFoe.currentHp = 1;
    const winRes = await driveBattle(winCtx, weakFoe, {
      isTrainer: true,
      trainerName: 'YOUNGSTER JOEY',
      trainerTeam: [weakFoe],
    });
    expect(winRes.winner).toBe('PLAYER');
    expect(winParty[0].exp).toBeGreaterThan(winExpBefore);
    expect(winCtx.inventory.money).toBeGreaterThan(1000);
    expect(messages.some((m) => m.includes('gained') && m.includes('EXP'))).toBe(true);
    expect(messages.some((m) => m.includes('for winning!'))).toBe(true);

    // Loss contrast
    messages = [];
    const loseParty = [PokemonFactory.create('rattata', 10, ['splash'])];
    loseParty[0].currentHp = 1;
    loseParty[0].stats.speed = 1;
    const loseCtx = makeCtx(loseParty, 5000);
    const strongFoe = PokemonFactory.create('machoke', 50, ['karatechop']);
    const loseRes = await driveBattle(loseCtx, strongFoe, {
      isTrainer: true,
      trainerName: 'BLACKBELT KEN',
      trainerTeam: [strongFoe],
    });
    expect(loseRes.winner).toBe('ENEMY');
    expect(loseCtx.inventory.money).toBeLessThan(5000);
    expect(loseCtx.respawnAtLastPokecenter).toHaveBeenCalledTimes(1);
    expect(messages.some((m) => m.includes('paid $'))).toBe(true);
  });
});
