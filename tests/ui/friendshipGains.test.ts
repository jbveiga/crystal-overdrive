import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { GameClock } from '../../src/core/GameClock';
import { StadiumArenaManager } from '../../src/battle/StadiumArenaManager';
import { DayCareManager }from '../../src/world/DayCareManager';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const speciesId = (asmName: string) => Dex.species.get(asmName.replace(/_/g, '')).id;

/** Every EVOLVE_HAPPINESS line of the original: [from, time of day, to]. */
const EVOLUTIONS = fs
  .readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__pokemon__evos_attacks.asm'), 'utf8')
  .split(/^(?=\w+EvosAttacks:)/m)
  .flatMap((block) =>
    [...block.matchAll(/^\s*db EVOLVE_HAPPINESS, (TR_\w+), (\w+)/gm)].map(
      ([, time, to]) => [speciesId(block.slice(0, block.indexOf('EvosAttacks:'))), time, speciesId(to)] as const
    )
  );

let battleHUD: BattleHUD;

beforeEach(() => {
  const { doc } = installMockDomGlobals();
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
  battleHUD = new BattleHUD('battle-hud-container');
  vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
  vi.spyOn(battleHUD, 'showPartyMenu').mockImplementation(() => {});
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => vi.restoreAllMocks());

/** Starts a real battle and picks the first move from the FIGHT menu. */
async function fight(party: PokemonInstance[], foe: PokemonInstance, hour = 12, doubleConfig?: object) {
  const noop = vi.fn();
  const anim = vi.fn(async () => {});
  const gameClock = new GameClock();
  gameClock.setSimulatedHour(hour);
  const done = vi.fn();
  const ctx = {
    setGameState: noop,
    overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
    itemfinderHUD: { suspend: noop, resume: noop },
    player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
    audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty: party,
    playerBox: [],
    battleHUD,
    battleRenderer: {
      setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
      animateFaint: anim, animateStatChange: anim, endBattle: noop,
    },
    inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
    gameClock,
    gameOptions: {},
    eventBus: { emit: noop },
    mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [] },
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: noop,
    playEvolutionScene: vi.fn(async (_p: PokemonInstance, targetSpecies: string) => ({ evolved: true, targetSpecies })),
    openMoveReplacementModal: vi.fn(async () => null),
  };
  await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, {
    onBattleEnd: done,
    doubleConfig: doubleConfig as any,
  });
  const root = (battleHUD as any).rootElement;
  root.querySelector('#btn-fight').click();
  root.querySelector('#move-btn-0').click();
  return { done, ctx };
}

async function until(condition: () => boolean) {
  for (let i = 0; i < 50 && !condition(); i++) await new Promise((r) => setTimeout(r, 0));
  expect(condition()).toBe(true);
}

/** Wins a real battle with the lead one EXP short of the next level. */
async function winOneLevel(lead: PokemonInstance, hour = 12) {
  lead.moves = [PokemonFactory.createMoveInstance('shadowball')];
  lead.exp = lead.nextLevelExp! - 1;
  const level = lead.level;
  const foe = PokemonFactory.create('magikarp', 2, ['splash']);
  foe.currentHp = 1;
  const { done, ctx } = await fight([lead], foe, hour);
  await until(() => done.mock.calls.length > 0);
  expect(lead.level).toBe(level + 1);
  return ctx;
}

function mon(id: string, friendship: number, level = 20) {
  const p = PokemonFactory.create(id, level, ['splash']);
  p.friendship = friendship;
  return p;
}

/** Walks on the real overworld ticker, counting on the real Day-Care step counter. */
function walk(party: PokemonInstance[], dayCare: DayCareManager, steps: number) {
  const mapManager = new MapManager();
  const size = 20 * 10;
  mapManager.registerMap({
    id: 'new_bark_town', name: 'Test', width: 20, height: 10, tilesetId: 'johto',
    tiles: new Array(size).fill(0), collisionGrid: new Array(size).fill(0),
    warps: [], connections: [], bgEvents: [],
  });
  mapManager.setCurrentMap('new_bark_town');
  const player = {
    id: 'player', x: 5, y: 5, gridX: 5, gridY: 5, renderX: 5, renderY: 5, targetX: 5, targetY: 5,
    direction: 'RIGHT', isMoving: false, progress: 0, speed: 4, spriteType: 'boy',
  };
  let held = 'RIGHT';
  const noop = () => {};
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player,
    mapManager,
    gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => 'DAY' },
    overworldRenderer: {
      updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop,
      updatePlayerSprite: noop, updateNpcSprites: noop,
    },
    overworldHUD: {
      getHeldDirection: () => held, consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: noop, isDialogueOpen: () => false, showToast: noop,
    },
    getActiveMapNpcs: () => [],
    populateWorldNpcs: noop,
    handleMapTransition: noop,
    addPlayTimeDelta: noop,
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    storyFlags: new Set<string>(),
    itemfinderHUD: { isActive: () => false },
    dayCareManager: dayCare,
    playerParty: party,
    seenSpecies: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    inventory: { balls: {}, items: {} },
    bugContestManager: { state: { isActive: false } },
  };
  const end = dayCare.getState().stepCounter + steps;
  for (let i = 0; i < steps * 20 && dayCare.getState().stepCounter < end; i++) {
    if (!player.isMoving && player.x >= 17) held = 'LEFT';
    if (!player.isMoving && player.x <= 2) held = 'RIGHT';
    OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
  }
  expect(dayCare.getState().stepCounter).toBe(end);
}

describe('friendship from level ups, walking and fainting', () => {
  it('reads all eight friendship evolutions from the original', () => {
    expect(EVOLUTIONS).toHaveLength(8);
  });

  it.each(EVOLUTIONS)('%s (%s) evolves into %s after a level up in battle takes it to 220', async (from, time, to) => {
    const lead = mon(from, 218);
    const ctx = await winOneLevel(lead, time === 'TR_NITE' ? 23 : 12);
    expect(ctx.playEvolutionScene).toHaveBeenCalledWith(lead, to);
    expect(lead.speciesId).toBe(to);
    expect(lead.friendship).toBe(220);
  });

  it.each(EVOLUTIONS)('%s (%s) does not yet evolve into %s at 219', async (from, time) => {
    const lead = mon(from, 217);
    const ctx = await winOneLevel(lead, time === 'TR_NITE' ? 23 : 12);
    expect(lead.friendship).toBe(219);
    expect(ctx.playEvolutionScene).not.toHaveBeenCalled();
  });

  it.each([[70, 75], [99, 104], [100, 103], [199, 202], [200, 202], [254, 255]])(
    'a level up takes friendship from %i to %i',
    async (before, after) => {
      const lead = mon('rattata', before, 10);
      await winOneLevel(lead);
      expect(lead.friendship).toBe(after);
    }
  );

  it.each([
    [29, 70, 69], [29, 200, 199], [30, 70, 65], [30, 100, 95], [30, 200, 190], [30, 3, 0],
  ])('fainting to a foe %i levels higher takes friendship from %i to %i', async (gap, before, after) => {
    const lead = mon('rattata', before, 5);
    lead.currentHp = 1;
    const bench = mon('pidgey', 70, 5);
    await fight([lead, bench], PokemonFactory.create('snorlax', 5 + gap, ['swift']));
    await until(() => (battleHUD.showPartyMenu as any).mock.calls.length > 0);
    expect(lead.currentHp).toBe(0);
    expect(lead.friendship).toBe(after);
    expect(bench.friendship).toBe(70);
  });

  it('takes no friendship for a faint under Stadium rules', async () => {
    const lead = mon('rattata', 70, 5);
    lead.currentHp = 1;
    const rules = new StadiumArenaManager().getCupById('poke_cup')!;
    await fight([lead, mon('pidgey', 70, 5)], PokemonFactory.create('snorlax', 40, ['swift']), 12, { stadiumRules: rules });
    await until(() => (battleHUD.showPartyMenu as any).mock.calls.length > 0);
    expect(lead.currentHp).toBe(0);
    expect(lead.friendship).toBe(70);
  });

  it('adds one point to every non-egg party member each 128 steps', () => {
    const dayCare = new DayCareManager();
    const fainted = mon('pidgey', 199);
    fainted.currentHp = 0;
    const egg = mon('togepi', 70);
    egg.isEgg = true;
    egg.eggSteps = 9999;
    const party = [mon('rattata', 70), fainted, mon('zubat', 255), egg];
    const values = () => party.map((p) => p.friendship);
    walk(party, dayCare, 127);
    expect(values()).toEqual([70, 199, 255, 70]);
    walk(party, dayCare, 1);
    expect(values()).toEqual([71, 200, 255, 70]);
    walk(party, dayCare, 128);
    expect(values()).toEqual([72, 201, 255, 70]);
  });

  it('walking and then levelling up reaches a friendship evolution', async () => {
    const lead = mon('golbat', 217);
    walk([lead], new DayCareManager(), 128);
    expect(lead.friendship).toBe(218);
    await winOneLevel(lead);
    expect(lead.speciesId).toBe('crobat');
  });
});
