import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PokemonInstance, StatusCondition } from '../../src/types/game';
import {
  POISON_STEP_INTERVAL,
  applyPoisonStep,
  getPoisonFaintText,
  getPoisonWhiteoutPages,
} from '../../src/core/overworldPoison';
import { applyHealingItem, getHealingItem } from '../../src/core/healingItems';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { installMockDomGlobals, resetDefaultContainers, MockDocument } from '../helpers/MockDomEnv';

const readRaw = (name: string): string =>
  fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw', name), 'utf8');

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    uid: overrides.uid ?? `mon-${Math.random().toString(36).slice(2, 8)}`,
    speciesId: 'bulbasaur',
    nickname: 'BULBASAUR',
    level: 10,
    exp: 0,
    nextLevelExp: 100,
    gender: 'MALE',
    types: ['GRASS', 'POISON'],
    baseStats: { hp: 45, attack: 49, defense: 49, spAttack: 65, spDefense: 65, speed: 45 },
    stats: { hp: 30, attack: 15, defense: 15, spAttack: 18, spDefense: 18, speed: 15 },
    currentHp: 10,
    status: 'NONE',
    sleepTurns: 0,
    friendship: 70,
    moves: [{ moveId: 'tackle', pp: 35, maxPp: 35 }],
    ivs: { hp: 8, attack: 8, defense: 8, spAttack: 8, spDefense: 8, speed: 8 },
    evs: { hp: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 },
    isShiny: false,
    ...overrides,
  } as PokemonInstance;
}

function makeWalkableMap(id = 'new_bark_town') {
  const width = 12;
  const height = 6;
  const tiles = Array.from({ length: height }, () => Array.from({ length: width }, () => 0));
  return {
    id,
    name: 'NEW BARK TOWN',
    width,
    height,
    isOutdoor: true,
    tiles,
    warps: [],
    bgEvents: [],
    connections: {},
  };
}

function makePlayer(): GridEntity {
  return {
    id: 'player',
    x: 1,
    y: 2,
    targetX: 1,
    targetY: 2,
    renderX: 1,
    renderY: 2,
    direction: 'RIGHT',
    isMoving: false,
    progress: 0,
    moveSpeed: 8,
    frame: 0,
    animTimer: 0,
  } as GridEntity;
}

describe('Overworld poison (engine/events/poisonstep.asm parity)', () => {
  it('matches original pokecrystal poisonstep.asm, poisonstep_pals.asm, common_2.asm, and happiness_changes.asm', () => {
    const poisonAsm = readRaw('engine__events__poisonstep.asm');
    const palsAsm = readRaw('engine__events__poisonstep_pals.asm');
    const common2 = readRaw('data__text__common_2.asm');
    const happiness = readRaw('data__events__happiness_changes.asm');

    expect(poisonAsm).toContain('and 1 << PSN');
    expect(poisonAsm).toContain('dec bc');
    expect(poisonAsm).toContain('ld [hl], 0');
    expect(poisonAsm).toContain('ld c, HAPPINESS_POISONFAINT');
    expect(poisonAsm).toContain('call PlaySFX');
    expect(poisonAsm).toContain('predef LoadPoisonBGPals');
    expect(poisonAsm).toContain('farsjump OverworldWhiteoutScript');

    expect(palsAsm).toContain('palred 28 + palgreen 21 + palblue 31');

    expect(common2).toMatch(/_PoisonFaintText::[\s\S]*?line "fainted!"/);
    expect(common2).toMatch(/_PoisonWhiteoutText::[\s\S]*?text "<PLAYER> is out of"[\s\S]*?line "useable #MON!"[\s\S]*?para "<PLAYER> whited"[\s\S]*?line "out!"/);

    expect(happiness).toMatch(/db\s+-5,\s+-5,\s+-10\s*;\s*Fainted due to poison/);
    expect(POISON_STEP_INTERVAL).toBe(4);
  });

  const STATUS_TABLE: Array<{ status: StatusCondition | undefined; expectedDamage: number }> = [
    { status: 'PSN', expectedDamage: 1 },
    { status: 'TOX', expectedDamage: 1 },
    { status: 'PAR', expectedDamage: 0 },
    { status: 'SLP', expectedDamage: 0 },
    { status: 'BRN', expectedDamage: 0 },
    { status: 'FRZ', expectedDamage: 0 },
    { status: 'NONE', expectedDamage: 0 },
    { status: undefined, expectedDamage: 0 },
  ];

  it.each(STATUS_TABLE)('on step 4, status=$status takes $expectedDamage damage', ({ status, expectedDamage }) => {
    const mon = makeMon({ status, currentHp: 10 });
    const res = applyPoisonStep([mon], 4);
    expect(mon.currentHp).toBe(10 - expectedDamage);
    expect(res.damaged).toBe(expectedDamage > 0);
    expect(res.fainted).toHaveLength(0);
    expect(res.whitedOut).toBe(false);
  });

  const STEP_TABLE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  it.each(STEP_TABLE)('step %i only damages poisoned Pokémon on multiples of 4', (stepCount) => {
    const mon = makeMon({ status: 'PSN', currentHp: 20 });
    const res = applyPoisonStep([mon], stepCount);
    const shouldHit = stepCount % 4 === 0;
    expect(res.damaged).toBe(shouldHit);
    expect(mon.currentHp).toBe(shouldHit ? 19 : 20);
  });

  it('skips eggs and already-fainted Pokémon even if marked poisoned', () => {
    const egg = makeMon({ isEgg: true, status: 'PSN', currentHp: 10 });
    const fainted = makeMon({ status: 'PSN', currentHp: 0 });
    const res = applyPoisonStep([egg, fainted], 4);
    expect(res.damaged).toBe(false);
    expect(egg.currentHp).toBe(10);
    expect(fainted.currentHp).toBe(0);
  });

  const FRIENDSHIP_TIER_TABLE: Array<{ start: number; expected: number }> = [
    { start: 0, expected: 0 },
    { start: 70, expected: 65 },
    { start: 99, expected: 94 },
    { start: 100, expected: 95 },
    { start: 199, expected: 194 },
    { start: 200, expected: 190 },
    { start: 255, expected: 245 },
  ];

  it.each(FRIENDSHIP_TIER_TABLE)(
    'fainting from poison cures poison and applies HAPPINESS_POISONFAINT ($start -> $expected)',
    ({ start, expected }) => {
      const mon = makeMon({ status: 'PSN', currentHp: 1, friendship: start });
      const ally = makeMon({ status: 'NONE', currentHp: 10 });
      const res = applyPoisonStep([mon, ally], 4);
      expect(res.damaged).toBe(true);
      expect(res.fainted).toEqual([mon]);
      expect(res.whitedOut).toBe(false);
      expect(mon.currentHp).toBe(0);
      expect(mon.status).toBe('NONE');
      expect(mon.friendship).toBe(expected);
    }
  );

  it('marks whitedOut when the last conscious non-egg Pokémon faints from poison (even with an egg in party)', () => {
    const mon1 = makeMon({ nickname: 'CHIKORITA', status: 'PSN', currentHp: 1 });
    const mon2 = makeMon({ nickname: 'PIDGEY', status: 'TOX', currentHp: 1 });
    const egg = makeMon({ isEgg: true, currentHp: 0 });
    const res = applyPoisonStep([mon1, mon2, egg], 8);
    expect(res.damaged).toBe(true);
    expect(res.fainted.map((m) => m.nickname)).toEqual(['CHIKORITA', 'PIDGEY']);
    expect(res.whitedOut).toBe(true);
    expect(mon1.status).toBe('NONE');
    expect(mon2.status).toBe('NONE');
    expect(getPoisonFaintText('CHIKORITA')).toBe('CHIKORITA fainted!');
    expect(getPoisonWhiteoutPages('GOLD')).toEqual([
      'GOLD is out of useable POKéMON!',
      'GOLD whited out!',
    ]);
  });

  const POISON_CURE_ITEMS = ['antidote', 'full-heal', 'full-restore', 'psncureberry', 'pecha-berry', 'heal-powder'];

  it.each(POISON_CURE_ITEMS)('%s cures PSN/TOX so subsequent 4th steps deal no poison damage', (itemId) => {
    const def = getHealingItem(itemId);
    expect(def).toBeDefined();
    for (const status of ['PSN', 'TOX'] as const) {
      const mon = makeMon({ status, currentHp: 10 });
      const cure = applyHealingItem(mon, def!);
      expect(cure.ok).toBe(true);
      expect(mon.status).toBe('NONE');
      const hpAfterCure = mon.currentHp;
      const step = applyPoisonStep([mon], 4);
      expect(step.damaged).toBe(false);
      expect(mon.currentHp).toBe(hpAfterCure);
    }
  });
});

describe('Overworld poison end-to-end via real key presses and rendered DOM', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let keyupListeners: Function[];
  let hud: OverworldHUD;
  let audioSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;
    keyupListeners = (env as any).keyupListeners ?? [];
    resetDefaultContainers(doc);
    audioSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
    vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
    vi.spyOn(GridPhysics, 'checkTrainerLineOfSight').mockReturnValue(null);
    hud = new OverworldHUD('overworld-hud-container', {});
    hud.show();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const pressKey = (key: string) => {
    const evt = { key, code: key, preventDefault: vi.fn(), stopPropagation: vi.fn(), target: doc.body };
    for (const fn of [...keyListeners]) fn(evt);
  };

  const releaseKey = (key: string) => {
    const evt = { key, code: key, preventDefault: vi.fn(), stopPropagation: vi.fn(), target: doc.body };
    for (const fn of [...keyupListeners]) fn(evt);
  };

  function runWalkingHarness(party: PokemonInstance[], money = 1000) {
    const map = makeWalkableMap();
    const player = makePlayer();
    const inventory = { money, badges: [], balls: {}, items: {}, tms: [], berries: {} };
    const respawn = vi.fn(async () => {
      for (const m of party) {
        if (!m.isEgg) {
          m.currentHp = m.stats.hp;
          m.status = 'NONE';
        }
      }
    });
    const save = vi.fn();
    let stepCount = 0;

    const ctx: any = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      setCutsceneLocked: vi.fn(),
      isDialogueOpen: () => hud.isDialogueOpen(),
      isMenuOpen: () => false,
      isAnyModalOpen: () => hud.isDialogueOpen(),
      player,
      playerName: 'GOLD',
      playerParty: party,
      inventory,
      seenSpecies: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      storyFlags: new Set<string>(),
      visitedMaps: new Set<string>([map.id]),
      dayCareManager: { onStepTaken: () => ++stepCount },
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getActiveRoamerOnRoute: () => undefined },
      overworldItemManager: { getVisibleItems: () => [], isSolidObstacle: () => false },
      itemfinderHUD: { isActive: () => false },
      gameClock: {
        tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        getTimeOfDay: () => 'DAY',
        getDayOfWeek: () => 1,
      },
      mapManager: {
        getCurrentMap: () => map,
        isCurrentMapOutdoor: () => true,
        getTileType: () => 0,
        decrementRepelStep: () => ({ active: false, expiredJustNow: false, remaining: 0 }),
        isWalkable: (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height,
        isTileWalkable: (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height,
        isLedgeTile: () => false,
        canHopLedge: () => false,
        isWarpTile: () => false,
        getWarpAt: () => undefined,
        checkWarp: () => undefined,
        getNeighborMapId: () => undefined,
        rollWildEncounter: () => null,
      },
      overworldRenderer: {
        updateAmbientLighting: vi.fn(),
        setCaveLighting: vi.fn(),
        updatePlayer: vi.fn(),
        updateNpcs: vi.fn(),
        spawnGrassRustle: vi.fn(),
        setPlayerWaterState: vi.fn(),
      },
      overworldHUD: hud,
      audioManager: {},
      getActiveMapNpcs: () => [],
      populateWorldNpcs: () => [],
      handleMapTransition: vi.fn(),
      executeWarpTransition: vi.fn(),
      runTrainerSightSequence: vi.fn(),
      triggerSlowpokeWellGruntIntercept: vi.fn(),
      triggerBeastsAwakeningCutscene: vi.fn(),
      triggerBurnedTowerRivalBattle: vi.fn(),
      triggerCherrygroveRivalAmbush: vi.fn(),
      triggerAzaleaRivalAmbush: vi.fn(),
      saveCurrentGame: save,
      triggerWildEncounter: vi.fn(),
      respawnAtLastPokecenter: respawn,
      addPlayTimeDelta: vi.fn(),
      isSurfEnabled: () => false,
    };

    const walkOneStep = () => {
      const before = stepCount;
      pressKey('ArrowRight');
      // Advance enough ticks to complete a single tile step
      for (let i = 0; i < 40 && stepCount === before; i++) {
        OverworldTickerCoordinator.updateOverworldTick(0.02, ctx);
      }
      releaseKey('ArrowRight');
    };

    return { walkOneStep, inventory, respawn, save, getStepCount: () => stepCount, player };
  }

  it('damages 1 HP and flashes on every 4th step, prints faint text, cures poison on faint, and whites out when all faint', () => {
    const mon = makeMon({ nickname: 'BULBASAUR', status: 'PSN', currentHp: 2, friendship: 70 });
    const h = runWalkingHarness([mon], 1000);

    // Steps 1-3: no damage, no poison sound/flash
    for (let s = 1; s <= 3; s++) {
      h.walkOneStep();
      expect(mon.currentHp).toBe(2);
    }
    expect(audioSpy).not.toHaveBeenCalledWith('POISON');

    // Step 4: -1 HP, flash overlay shown with pointer-events: none, POISON SFX played
    h.walkOneStep();
    expect(mon.currentHp).toBe(1);
    expect(mon.status).toBe('PSN');
    expect(audioSpy).toHaveBeenCalledWith('POISON');
    const flash = doc.querySelector('#poison-step-flash-overlay') as HTMLDivElement | null;
    expect(flash).not.toBeNull();
    expect(flash!.style.display).toBe('block');
    expect(flash!.style.pointerEvents).toBe('none');

    // Flash clears after timeout
    vi.advanceTimersByTime(150);
    expect(flash!.style.display).toBe('none');

    // Steps 5-7: still 1 HP
    for (let s = 5; s <= 7; s++) {
      h.walkOneStep();
      expect(mon.currentHp).toBe(1);
    }

    // Step 8: faints from poison, cures status, reduces friendship, opens faint + whiteout dialogue
    h.walkOneStep();
    expect(mon.currentHp).toBe(0);
    expect(mon.status).toBe('NONE');
    expect(mon.friendship).toBe(65);
    expect(hud.isDialogueOpen()).toBe(true);

    vi.advanceTimersByTime(1500);
    const dialogueEl = doc.querySelector('#dialogue-text') as HTMLElement | null;
    const readText = () => dialogueEl?.innerText || dialogueEl?.textContent || '';
    expect(readText()).toContain('BULBASAUR fainted!');

    // Advance through faint -> out of useable POKéMON -> whited out with real Enter key presses
    let guard = 0;
    const seenTexts: string[] = [readText()];
    while (hud.isDialogueOpen() && guard++ < 10) {
      pressKey('Enter');
      vi.advanceTimersByTime(1500);
      seenTexts.push(readText());
    }
    const combined = seenTexts.join('\n');
    expect(combined).toContain('GOLD is out of useable POKéMON!');
    expect(combined).toContain('GOLD whited out!');
    expect(h.inventory.money).toBe(500);
    expect(h.respawn).toHaveBeenCalledTimes(1);
  });

  it('does not white out when another conscious Pokémon remains in the party', () => {
    const poisoned = makeMon({ nickname: 'EKANS', status: 'PSN', currentHp: 1, friendship: 200 });
    const healthy = makeMon({ nickname: 'TOTODILE', status: 'NONE', currentHp: 15 });
    const h = runWalkingHarness([poisoned, healthy], 800);

    for (let s = 1; s <= 4; s++) h.walkOneStep();

    expect(poisoned.currentHp).toBe(0);
    expect(poisoned.status).toBe('NONE');
    expect(poisoned.friendship).toBe(190);
    expect(hud.isDialogueOpen()).toBe(true);

    vi.advanceTimersByTime(1500);
    const dialogueEl = doc.querySelector('#dialogue-text') as HTMLElement | null;
    expect(dialogueEl?.innerText || dialogueEl?.textContent).toContain('EKANS fainted!');

    let guard = 0;
    while (hud.isDialogueOpen() && guard++ < 5) {
      pressKey('Enter');
      vi.advanceTimersByTime(1500);
    }

    expect(h.inventory.money).toBe(800);
    expect(h.respawn).not.toHaveBeenCalled();
    expect(h.save).toHaveBeenCalledTimes(1);
  });
});
