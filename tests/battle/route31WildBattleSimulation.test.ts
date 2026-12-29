import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { BattleSessionDebug } from '../../src/battle/state/BattleSessionDebug';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

interface GrassEncounter {
  speciesId: string;
  minLevel: number;
  maxLevel: number;
  weight: number;
  timeOfDay: string;
}

const route31Json = JSON.parse(
  readFileSync(resolve(__dirname, '../../public/assets/data/maps/route_31.json'), 'utf8')
) as { grassEncounters: GrassEncounter[] };

// Deduplicate real Route 31 species/level pairs from public/assets/data/maps/route_31.json,
// plus Rattata at real early-route levels (Lv. 3–4) as requested.
const ROUTE_31_FOES: Array<{ speciesId: string; level: number; timeOfDay: string }> = [];
const seenKey = new Set<string>();
for (const enc of route31Json.grassEncounters) {
  for (let lv = enc.minLevel; lv <= enc.maxLevel; lv++) {
    const key = `${enc.speciesId}:${lv}`;
    if (!seenKey.has(key)) {
      seenKey.add(key);
      ROUTE_31_FOES.push({ speciesId: enc.speciesId, level: lv, timeOfDay: enc.timeOfDay });
    }
  }
}
for (const lv of [3, 4]) {
  const key = `rattata:${lv}`;
  if (!seenKey.has(key)) {
    seenKey.add(key);
    ROUTE_31_FOES.push({ speciesId: 'rattata', level: lv, timeOfDay: 'DAY' });
  }
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Node clamps setTimeout(0) to >=1 ms, which dominates ~400 battles of message awaits.
// setImmediate yields the same way without the 1 ms floor.
const tick = () => new Promise<void>((r) => setImmediate(r));
const realSetTimeout = globalThis.setTimeout;

describe('Route 31 wild battles through real BattleHUD, OverworldHUD, and BattleSessionController', () => {
  let keydownListeners: Array<(e: any) => void> = [];
  let battleHUD: BattleHUD;
  let overworldHUD: OverworldHUD;
  let origRandom: () => number;

  beforeEach(() => {
    origRandom = Math.random;
    keydownListeners = [];
    // Zero-delay HUD message waits (delays are mocked to 0 below) resolve via setImmediate.
    globalThis.setTimeout = ((cb: (...a: any[]) => void, ms?: number, ...args: any[]) =>
      (ms ?? 0) <= 0 ? (setImmediate(cb, ...args) as any) : realSetTimeout(cb, ms, ...args)) as typeof setTimeout;
    const { doc } = installMockDomGlobals();
    const win = globalThis.window as any;
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    win.addEventListener = (type: string, cb: (e: any) => void) => {
      if (type === 'keydown') keydownListeners.push(cb);
    };
    win.removeEventListener = (type: string, cb: (e: any) => void) => {
      if (type === 'keydown') keydownListeners = keydownListeners.filter((l) => l !== cb);
    };
    win.innerWidth = 1024;
    win.innerHeight = 768;
    resetDefaultContainers(doc);
    overworldHUD = new OverworldHUD('overworld-hud-container');
    battleHUD = new BattleHUD('battle-hud-container');
    battleHUD.setTextSpeed('INSTANT');
    vi.spyOn(battleHUD, 'slideInHealthCard').mockImplementation(() => {});
    // Keep showMessage real except zero out timer delays so 400+ battles run fast
    vi.spyOn(battleHUD, 'getEffectiveCharDelayMs').mockReturnValue(0);
    vi.spyOn(battleHUD, 'getEffectivePostDelayMs').mockReturnValue(0);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    Math.random = origRandom;
    globalThis.setTimeout = realSetTimeout;
    vi.restoreAllMocks();
  });

  function dispatchKey(code: string, key: string): void {
    const ev = {
      code,
      key,
      repeat: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    };
    for (const listener of keydownListeners) listener(ev);
  }

  async function runSeededWildBattle(
    foeSpec: { speciesId: string; level: number },
    seed: number,
    withPendingOverworldChoice: boolean
  ): Promise<{
    completed: boolean;
    gameState: string;
    lastMessages: string[];
    lastError: string | null;
    turn: number;
    awaiting?: string | null;
  }> {
    Math.random = mulberry32(seed);
    const player = PokemonFactory.create('cyndaquil', 6);
    const foe = PokemonFactory.create(foeSpec.speciesId, foeSpec.level);
    const party: PokemonInstance[] = [player];

    if (withPendingOverworldChoice) {
      overworldHUD.openChoiceDialogue(['Want to test?'], 'GUIDE', () => {});
    }

    let gameState = 'OVERWORLD';
    let battleEnded = false;
    const noop = vi.fn();
    const anim = vi.fn(async () => {});

    const ctx = {
      setGameState: (g: string) => { gameState = g; },
      overworldHUD,
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 6, y: 10, direction: 'LEFT' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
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
        animateThrowBall: vi.fn(async () => ({})),
        animateShake: anim,
        endBattle: noop,
      },
      inventory: {
        money: 500,
        items: {},
        balls: { 'poke-ball': 5 },
        badges: [],
        berries: {},
      },
      gameClock: new GameClock(),
      gameOptions: { expShare: 'OFF' },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'route_31' }) },
      boxManager: { deposit: vi.fn(), flatten: () => [], getBox: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      healPlayerParty: noop,
      respawnAtLastPokecenter: vi.fn(async () => { gameState = 'OVERWORLD'; }),
      playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => ({ evolved: false, targetSpecies: to })),
      openMoveReplacementModal: vi.fn(async () => null),
    };

    await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
      onBattleEnd: () => { battleEnded = true; },
    });

    const hud = battleHUD as any;
    for (let step = 0; step < 300 && !battleEnded; step++) {
      const moveLearnModal = hud.container.querySelector('#move-learn-modal');
      if (moveLearnModal) {
        dispatchKey('Escape', 'Escape');
      } else if (hud.fightMenu.style.display === 'grid') {
        dispatchKey('Digit1', '1');
      } else if (hud.actionMenu.style.display === 'grid') {
        dispatchKey('KeyF', 'f');
      } else {
        dispatchKey('Enter', 'Enter');
      }
      await tick();
    }

    const dbg = BattleSessionDebug.get();
    return {
      completed: battleEnded,
      gameState,
      lastMessages: dbg.lastMessages,
      lastError: dbg.lastError,
      turn: dbg.turn,
      awaiting: (dbg as any).awaiting ?? null,
    };
  }

  it('completes 30 seeded wild battles for every Route 31 species/level (plus Rattata) and returns to OVERWORLD', async () => {
    const SEEDS_PER_FOE = 30;
    const hangs: string[] = [];

    for (const foe of ROUTE_31_FOES) {
      for (let i = 0; i < SEEDS_PER_FOE; i++) {
        const seed = 31000 + ROUTE_31_FOES.indexOf(foe) * 1000 + i;
        const withChoice = i % 5 === 0;
        const res = await runSeededWildBattle(foe, seed, withChoice);
        if (!res.completed || res.gameState !== 'OVERWORLD' || BattleSessionDebug.get().active) {
          hangs.push(
            `foe=${foe.speciesId}@Lv${foe.level} seed=${seed} choice=${withChoice} state=${res.gameState} turn=${res.turn} awaiting=${res.awaiting} err=${res.lastError} msgs=${JSON.stringify(res.lastMessages)}`
          );
        }
      }
    }

    expect(hangs).toEqual([]);
  }, 30_000);

  it('records the pending promise label in BattleSessionDebug while a battle await is unsettled', async () => {
    let releaseAttack!: () => void;
    const attackGate = new Promise<void>((resolve) => { releaseAttack = resolve; });

    const player = PokemonFactory.create('cyndaquil', 6);
    const foe = PokemonFactory.create('pidgey', 4);
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    let battleEnded = false;
    let gameState = 'OVERWORLD';

    const ctx = {
      setGameState: (g: string) => { gameState = g; },
      overworldHUD,
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 6, y: 10, direction: 'LEFT' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      playerParty: [player],
      playerBox: [],
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop,
        startBattle: anim,
        animateAttack: vi.fn(() => attackGate),
        animateDamage: anim,
        animateFaint: anim,
        animateStatChange: anim,
        animateSendOutNextPokemon: anim,
        animateSwitchPlayerPokemon: anim,
        animateThrowBall: vi.fn(async () => ({})),
        animateShake: anim,
        endBattle: noop,
      },
      inventory: { money: 500, items: {}, balls: { 'poke-ball': 5 }, badges: [], berries: {} },
      gameClock: new GameClock(),
      gameOptions: { expShare: 'OFF' },
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => ({ id: 'route_31' }) },
      boxManager: { deposit: vi.fn(), flatten: () => [], getBox: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      healPlayerParty: noop,
      respawnAtLastPokecenter: vi.fn(async () => { gameState = 'OVERWORLD'; }),
      playEvolutionScene: vi.fn(async (_p: PokemonInstance, to: string) => ({ evolved: false, targetSpecies: to })),
      openMoveReplacementModal: vi.fn(async () => null),
    };

    await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
      onBattleEnd: () => { battleEnded = true; },
    });

    dispatchKey('KeyF', 'f');
    dispatchKey('Digit1', '1');
    await tick();
    await tick();

    const pending = BattleSessionDebug.get();
    expect(pending.active).toBe(true);
    expect(pending.turn).toBe(1);
    expect(pending.awaiting).toBe('renderer.animateAttack(Normal/Physical)');

    // Release the attack animation and let the battle finish cleanly
    releaseAttack();
    for (let i = 0; i < 120 && !battleEnded; i++) {
      const hud = battleHUD as any;
      if (hud.fightMenu.style.display === 'grid') dispatchKey('Digit1', '1');
      else if (hud.actionMenu.style.display === 'grid') dispatchKey('KeyF', 'f');
      await tick();
    }
    expect(battleEnded).toBe(true);
    expect(gameState).toBe('OVERWORLD');
    expect(BattleSessionDebug.get().awaiting).toBeNull();
    expect(BattleSessionDebug.get().lastMessages.some((m) => m.includes('used Tackle!'))).toBe(true);
  });
});
