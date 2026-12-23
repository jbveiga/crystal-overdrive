import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, Direction, PokemonInstance } from '../../src/types/game';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import {
  FISHING_DATA,
  getFishingGroupForMap,
  rollFishing,
  type FishingRod,
} from '../../src/world/fishingData';
import {
  FISHING_DIALOGUE,
  FISHING_ROD_KEY_ITEMS,
  FISHING_WAIT_MS,
  parseFishingRodKeyItem,
  isFacingWaterTile,
  handleFishingRodUse,
} from '../../src/world/interactions/FishingInteractions';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');

function createTestMap(id: string, waterAtFacing: boolean): MapData {
  // 3x3 map: player stands at (1, 1) facing UP toward (1, 0)
  return {
    id,
    name: id.toUpperCase(),
    width: 3,
    height: 3,
    tileset: 'johto',
    tileMap: Array(9).fill('grass'),
    collisionGrid: [
      0, waterAtFacing ? 3 : 0, 0,
      0, 0, 0,
      0, 0, 0,
    ],
    warps: [],
    npcs: [],
    connections: {},
    bgEvents: [],
    itemBalls: [],
    fruitTrees: [],
  } as unknown as MapData;
}

function getAllRodButtons(doc: MockDocument): any[] {
  const modal = doc.getElementById('bag-modal');
  if (!modal) return [];
  return modal.querySelectorAll('.use-fishing-rod-btn');
}

function findRealShoreMap(): string {
  for (const [mapId, group] of Object.entries(FISHING_DATA.maps)) {
    if (group === 'shore') {
      const full = path.join(repoRoot, 'public/assets/data/maps', `${mapId}.json`);
      if (fs.existsSync(full)) return mapId;
    }
  }
  throw new Error('Expected at least one shore fishing map in public/assets/data/maps');
}

function findNoneFishingMaps(): string[] {
  return Object.entries(FISHING_DATA.maps)
    .filter(([, group]) => group === 'none')
    .map(([mapId]) => mapId);
}

describe('FishingInteractions (canonical pokecrystal fishing rod flow)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let party: PokemonInstance[];
  let inventory: BagInventory;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
    hud.setTextSpeed('INSTANT');
    party = [PokemonFactory.create('totodile', 12)];
    inventory = {
      money: 3000,
      badges: [],
      balls: { 'poke-ball': 5 },
      items: {},
      keyItems: ['old_rod', 'good_rod', 'super_rod'],
      tms: [],
      berries: {},
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces layer purity (zero PixiJS, DOM, or npc module imports)', () => {
    const filePath = path.join(repoRoot, 'src/world/interactions/FishingInteractions.ts');
    const source = fs.readFileSync(filePath, 'utf8');
    expect(source).not.toMatch(/from\s+['"](pixi\.js|@pixi\/)/);
    expect(source).not.toMatch(/\b(document|window|HTMLElement)\b/);
    expect(source).not.toMatch(/world\/npcs\//);
  });

  it('normalizes all three rod key item IDs and rejects non-rod items', () => {
    const cases: Array<[string, FishingRod | null]> = [
      ['old_rod', 'old'],
      ['OLD ROD', 'old'],
      ['old-rod', 'old'],
      ['good_rod', 'good'],
      ['good-rod', 'good'],
      ['super_rod', 'super'],
      ['super-rod', 'super'],
      ['itemfinder', null],
      ['silver_wing', null],
    ];
    for (const [input, expected] of cases) {
      expect(parseFishingRodKeyItem(input), input).toBe(expected);
    }
  });

  it('renders clickable CAST ROD buttons for all 3 rods in BagAndMartUI and hides bag on click', () => {
    const onUseRod = vi.fn();
    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    bagUI.setOnUseFishingRod(onUseRod);

    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.open('ITEMS');
      expect(bagUI.isOpen()).toBe(true);

      const buttons = getAllRodButtons(doc);
      expect(buttons.length).toBe(3);

      const btn = buttons.find((b) => b.getAttribute('data-rod') === rod);
      expect(btn, `button for ${rod} rod`).toBeDefined();
      expect(btn.style.pointerEvents).not.toBe('none');
      expect(btn.textContent).toBe('CAST ROD');

      btn.click();
      expect(bagUI.isOpen()).toBe(false);
      expect(onUseRod).toHaveBeenCalledWith(rod);
    }
  });

  it('shows "Looks like there\'s nothing here." for all 3 rods when facing land or surfing', () => {
    const triggerBattle = vi.fn(async () => {});
    const landMap = createTestMap(findRealShoreMap(), false);
    const waterMap = createTestMap(findRealShoreMap(), true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };

    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    bagUI.setOnUseFishingRod((rod) => {
      handleFishingRodUse(
        rod,
        {
          player,
          currentMap: landMap,
          getTimeOfDay: () => 'DAY',
          openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
          triggerBattle,
        },
        { waitMs: 0 }
      );
    });

    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      const textEl = doc.getElementById('dialogue-text');
      expect(textEl?.innerText).toBe(FISHING_DIALOGUE.NOTHING_HERE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }

    // Also fails when surfing on water
    expect(isFacingWaterTile(waterMap, player)).toBe(true);
    handleFishingRodUse(
      'super',
      {
        player,
        currentMap: waterMap,
        isSurfEnabled: () => true,
        getTimeOfDay: () => 'DAY',
        openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
        triggerBattle,
      },
      { waitMs: 0 }
    );
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NOTHING_HERE);
    expect(triggerBattle).not.toHaveBeenCalled();
  });

  it('shows "Not even a nibble." on every map with fishing group "none" and unlisted maps', () => {
    const noneMaps = findNoneFishingMaps();
    expect(noneMaps.length).toBeGreaterThan(0);

    const testMaps = [...noneMaps, 'unlisted_test_map'];
    const triggerBattle = vi.fn(async () => {});
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const bagUI = new BagAndMartUI('modal-container', inventory, party);

    for (const mapId of testMaps) {
      const group = getFishingGroupForMap(mapId);
      expect(group === 'none' || group === null).toBe(true);

      const map = createTestMap(mapId, true);
      bagUI.setOnUseFishingRod((rod) => {
        handleFishingRodUse(
          rod,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'DAY',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng: () => 0 }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === 'super');
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText, mapId).toBe(FISHING_DIALOGUE.NO_BITE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }
  });

  it('triggers wild battle from rollFishing on bite and shows "Not even a nibble." on miss for all 3 rods', async () => {
    const mapId = findRealShoreMap();
    const map = createTestMap(mapId, true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const triggerBattle = vi.fn(async () => {});

    // 1. Test no-bite (biteRoll = 90 >= 51) for all 3 rods
    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.setOnUseFishingRod((r) => {
        handleFishingRodUse(
          r,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'DAY',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng: () => 0.9 }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NO_BITE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }

    // 2. Test bite (biteRoll = floor(0.1 * 256) = 25 < 128, tableRoll = floor(0.95 * 256) = 243) for all 3 rods
    for (const rod of rods) {
      triggerBattle.mockClear();
      let calls = 0;
      const rng = () => (calls++ === 0 ? 0.1 : 0.95);
      const expected = rollFishing(mapId, rod, Math.floor(0.95 * 256), 'NIGHT', Math.floor(0.1 * 256));
      expect(expected).not.toBeNull();

      bagUI.setOnUseFishingRod((r) => {
        handleFishingRodUse(
          r,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'NIGHT',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.BITE);
      expect(triggerBattle).not.toHaveBeenCalled();

      // Advance dialogue via real click to start wild battle
      doc.getElementById('dialogue-box')!.click();
      expect(triggerBattle).toHaveBeenCalledTimes(1);
      const [wildMon, opts] = triggerBattle.mock.calls[0] as unknown as [PokemonInstance, { isRoamer?: boolean }];
      expect(wildMon.speciesId).toBe(expected!.speciesId);
      expect(wildMon.level).toBe(expected!.level);
      expect(opts.isRoamer).toBe(false);
    }
  });

  it('schedules a short wait scaled by player speed before resolving a cast', () => {
    const map = createTestMap(findRealShoreMap(), true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    const triggerBattle = vi.fn(async () => {});

    handleFishingRodUse(
      'old',
      {
        player,
        currentMap: map,
        getTimeOfDay: () => 'DAY',
        getSpeedMultiplier: () => 2,
        openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
        triggerBattle,
      },
      {
        rng: () => 0.9,
        schedule: (fn, ms) => scheduled.push({ fn, ms }),
      }
    );

    expect(scheduled.length).toBe(1);
    expect(scheduled[0].ms).toBe(Math.round(FISHING_WAIT_MS / 2));
    expect(doc.getElementById('dialogue-text')?.innerText).toBeFalsy();

    scheduled[0].fn();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NO_BITE);
  });

  it('locks player on cast and releases lock on every path (including errors) for all 3 rods', () => {
    const rods = Object.values(FISHING_ROD_KEY_ITEMS);
    const shoreMap = createTestMap(findRealShoreMap(), true);
    const noneMap = createTestMap(findNoneFishingMaps()[0], true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };

    type OutcomeCase = {
      name: string;
      map: MapData;
      rng: () => number;
      getTimeOfDay?: () => 'DAY';
      expectedDialogue?: string;
      expectThrowInResolve?: boolean;
      expectThrowInSchedule?: boolean;
    };

    const cases: OutcomeCase[] = [
      { name: 'bite', map: shoreMap, rng: () => 0.1, expectedDialogue: FISHING_DIALOGUE.BITE },
      { name: 'no-bite miss', map: shoreMap, rng: () => 0.9, expectedDialogue: FISHING_DIALOGUE.NO_BITE },
      { name: 'none map', map: noneMap, rng: () => 0.1, expectedDialogue: FISHING_DIALOGUE.NO_BITE },
      {
        name: 'error inside resolveCast',
        map: shoreMap,
        rng: () => {
          throw new Error('rng boom');
        },
        expectThrowInResolve: true,
      },
      {
        name: 'sync error in schedule',
        map: shoreMap,
        rng: () => 0.1,
        expectThrowInSchedule: true,
      },
    ];

    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    for (const rod of rods) {
      for (const tc of cases) {
        let locked = false;
        const lockEvents: boolean[] = [];
        const scheduled: Array<() => void> = [];
        const triggerBattle = vi.fn(async () => {});

        bagUI.setOnUseFishingRod((usedRod) => {
          handleFishingRodUse(
            usedRod,
            {
              player,
              currentMap: tc.map,
              getTimeOfDay: tc.getTimeOfDay ?? (() => 'DAY'),
              isCutsceneLocked: () => locked,
              setCutsceneLocked: (val) => {
                locked = val;
                lockEvents.push(val);
              },
              openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
              triggerBattle,
            },
            {
              rng: tc.rng,
              schedule: (fn) => {
                if (tc.expectThrowInSchedule) {
                  throw new Error('schedule boom');
                }
                scheduled.push(fn);
              },
            }
          );
        });

        bagUI.open('ITEMS');
        const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
        expect(btn, `${rod} / ${tc.name}`).toBeDefined();

        if (tc.expectThrowInSchedule) {
          expect(() => btn.click(), `${rod} / ${tc.name}`).toThrow('schedule boom');
          expect(locked, `${rod} / ${tc.name} unlocked after schedule throw`).toBe(false);
          expect(lockEvents).toEqual([true, false]);
          continue;
        }

        btn.click();
        expect(locked, `${rod} / ${tc.name} locked during wait`).toBe(true);
        expect(lockEvents, `${rod} / ${tc.name}`).toEqual([true]);
        expect(scheduled.length).toBe(1);

        if (tc.expectThrowInResolve) {
          expect(() => scheduled[0](), `${rod} / ${tc.name}`).toThrow('rng boom');
          expect(locked, `${rod} / ${tc.name} unlocked after resolve throw`).toBe(false);
          expect(lockEvents).toEqual([true, false]);
          continue;
        }

        scheduled[0]();
        expect(locked, `${rod} / ${tc.name} unlocked when dialogue opens`).toBe(false);
        expect(lockEvents).toEqual([true, false]);
        expect(doc.getElementById('dialogue-text')?.innerText, `${rod} / ${tc.name}`).toBe(tc.expectedDialogue);
        doc.getElementById('dialogue-box')!.click();
      }
    }
  });

  it('blocks menu, movement, interact, and second cast via real keydown events during the wait, then restores them', () => {
    const env = installMockDomGlobals();
    const localDoc = env.doc;
    resetDefaultContainers(localDoc);

    let gameState: 'TITLE' | 'OVERWORLD' | 'BATTLE' = 'OVERWORLD';
    let isCutsceneLocked = false;
    let interactCount = 0;
    const scheduled: Array<() => void> = [];

    const player = {
      id: 'player',
      x: 1,
      y: 1,
      targetX: 1,
      targetY: 1,
      renderX: 1,
      renderY: 1,
      direction: 'UP' as Direction,
      isMoving: false,
      progress: 0,
      isPlayer: true,
    };
    const map = createTestMap(findRealShoreMap(), true);

    const handleInteract = () => {
      if (gameState !== 'OVERWORLD' || isCutsceneLocked || player.isMoving || localHud.isDialogueOpen()) return;
      interactCount += 1;
    };

    const startMenuUI = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'CHRIS',
        getBadges: () => [],
        getMoney: () => 3000,
        getPlayTimeSeconds: () => 0,
        getSeenCount: () => 0,
        getCaughtCount: () => 0,
        getSeenSpeciesSet: () => new Set(),
        getCaughtSpeciesSet: () => new Set(),
        getMapName: () => map.name,
        getTimeOfDay: () => 'DAY',
        getParty: () => party,
        getInventory: () => inventory,
        isMuted: () => false,
        getBgmVolume: () => 0.6,
        getSoundVolume: () => 0.8,
        getPlayerSpeed: () => 1,
        getBattleSpeed: () => 1,
        getTextSpeed: () => 'INSTANT',
        getBattleAnimations: () => true,
        getBattleStyle: () => 'SHIFT',
      } as any,
      {
        onOpenParty: () => {},
        onOpenBag: () => {},
        onOpenPokegear: () => {},
        onOpenMissions: () => {},
        onSaveGame: async () => {},
      }
    );

    const localHud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => startMenuUI.toggle(),
      onInteract: handleInteract,
      isModalOpen: () => startMenuUI.isOpen(),
    });
    localHud.setTextSpeed('INSTANT');
    localHud.show();

    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    bagUI.setOnUseFishingRod((rod) => {
      handleFishingRodUse(
        rod,
        {
          player,
          currentMap: map,
          getTimeOfDay: () => 'DAY',
          isCutsceneLocked: () => isCutsceneLocked,
          setCutsceneLocked: (locked) => {
            isCutsceneLocked = locked;
          },
          openDialogue: (pages, speaker, onComplete) => localHud.openDialogue(pages, speaker, onComplete),
          triggerBattle: vi.fn(async () => {}),
        },
        {
          rng: () => 0.9,
          schedule: (fn) => scheduled.push(fn),
        }
      );
    });

    // Mirror src/main.ts overworld keydown handler
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (gameState !== 'OVERWORLD' || e.defaultPrevented) return;
      if (startMenuUI.isOpen()) return startMenuUI.handleKeyDown(e);
      if (!startMenuUI.isOpen() && !localHud.isDialogueOpen() && !isCutsceneLocked && !e.repeat) {
        if (startMenuUI.handleOverworldShortcutKey(e.code, e.shiftKey)) e.preventDefault();
      }
    });

    const dispatchKey = (type: 'keydown' | 'keyup', code: string, key: string = code) => {
      const ev = {
        key,
        code,
        repeat: false,
        shiftKey: false,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
        target: localDoc.body,
      } as unknown as KeyboardEvent;
      const listeners = type === 'keydown' ? [...env.keyListeners] : [];
      if (type === 'keydown') {
        for (const l of listeners) l(ev);
      } else {
        window.dispatchEvent?.({ ...ev, type } as any);
      }
      return ev;
    };

    const tick = () => {
      OverworldTickerCoordinator.updateOverworldTick(0.016, {
        getGameState: () => gameState,
        isCutsceneLocked: () => isCutsceneLocked,
        isDialogueOpen: () => localHud.isDialogueOpen(),
        isMenuOpen: () => startMenuUI.isOpen(),
        isAnyModalOpen: () => startMenuUI.isOpen() || bagUI.isOpen(),
        player,
        mapManager: {
          getCurrentMap: () => map,
          isCurrentMapOutdoor: () => true,
          getTileType: (x: number, y: number) => map.collisionGrid[y * map.width + x] ?? 1,
          isWalkable: (x: number, y: number) => map.collisionGrid[y * map.width + x] === 0,
          isSurfEnabled: () => false,
          checkWarp: () => undefined,
          decrementRepelStep: () => false,
          rollWildEncounter: () => null,
        } as any,
        overworldItemManager: {
          getCollectedFlags: () => new Set(),
          getActiveItemBallFlagAt: () => null,
          isSolidObstacle: () => false,
        } as any,
        gameClock: {
          playerSpeed: 1,
          getTimeOfDay: () => 'DAY',
          tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        } as any,
        storyFlags: new Set(),
        visitedMaps: new Set([map.id]),
        roamingManager: { getAllRoamers: () => [] } as any,
        missionManager: {} as any,
        itemfinderHUD: { isActive: () => false } as any,
        overworldHUD: localHud,
        audioManager: { playSfx: vi.fn() },
        overworldRenderer: {
          updateAmbientLighting: vi.fn(),
          spawnGrassRustle: vi.fn(),
          updatePlayerPosition: vi.fn(),
          setPlayerDirection: vi.fn(),
          setPlayerMoving: vi.fn(),
          updateNpcs: vi.fn(),
        },
        getActiveMapNpcs: () => [],
        populateWorldNpcs: () => [],
        handleMapTransition: vi.fn(),
        executeWarpTransition: vi.fn(async () => {}),
        runTrainerSightSequence: vi.fn(async () => {}),
        triggerSlowpokeWellGruntIntercept: vi.fn(async () => {}),
        triggerBeastsAwakeningCutscene: vi.fn(),
        triggerBurnedTowerRivalBattle: vi.fn(),
        triggerCherrygroveRivalAmbush: vi.fn(),
        triggerAzaleaRivalAmbush: vi.fn(),
        saveCurrentGame: vi.fn(),
        triggerWildEncounter: vi.fn(async () => {}),
        addPlayTimeDelta: vi.fn(),
        isSurfEnabled: () => false,
      });
    };

    // Cast via real Bag button click for each rod in FISHING_ROD_KEY_ITEMS
    for (const rod of Object.values(FISHING_ROD_KEY_ITEMS)) {
      scheduled.length = 0;
      interactCount = 0;
      player.x = 1;
      player.y = 1;
      player.targetX = 1;
      player.targetY = 1;
      player.direction = 'UP';
      player.isMoving = false;
      player.progress = 0;

      bagUI.open('ITEMS');
      const rodBtn = getAllRodButtons(localDoc).find((b) => b.getAttribute('data-rod') === rod);
      expect(rodBtn, `rod button for ${rod}`).toBeDefined();
      rodBtn.click();

      expect(isCutsceneLocked, `${rod}: locked during wait`).toBe(true);
      expect(scheduled.length, `${rod}: single wait scheduled`).toBe(1);

      // 1. Menu shortcut (KeyM) does nothing during wait
      dispatchKey('keydown', 'KeyM', 'm');
      expect(startMenuUI.isOpen(), `${rod}: KeyM blocked during wait`).toBe(false);

      // 2. Interact (Enter) does nothing during wait
      dispatchKey('keydown', 'Enter', 'Enter');
      expect(interactCount, `${rod}: Enter interact blocked during wait`).toBe(0);

      // 3. Movement (ArrowDown -> walkable tile (1,2)) does nothing during wait
      dispatchKey('keydown', 'ArrowDown', 'ArrowDown');
      for (let i = 0; i < 10; i++) tick();
      expect(player.isMoving, `${rod}: movement blocked during wait`).toBe(false);
      expect(player.y, `${rod}: y unchanged during wait`).toBe(1);

      // 4. Second cast during wait does nothing and keeps lock active
      handleFishingRodUse(
        rod,
        {
          player,
          currentMap: map,
          getTimeOfDay: () => 'DAY',
          isCutsceneLocked: () => isCutsceneLocked,
          setCutsceneLocked: (locked) => {
            isCutsceneLocked = locked;
          },
          openDialogue: (pages, speaker, onComplete) => localHud.openDialogue(pages, speaker, onComplete),
          triggerBattle: vi.fn(async () => {}),
        },
        {
          rng: () => 0.1,
          schedule: (fn) => scheduled.push(fn),
        }
      );
      expect(scheduled.length, `${rod}: second cast ignored`).toBe(1);
      expect(isCutsceneLocked, `${rod}: still locked after ignored second cast`).toBe(true);

      // Resolve cast wait -> result dialogue opens, lock released
      scheduled[0]();
      expect(isCutsceneLocked, `${rod}: unlocked once dialogue opens`).toBe(false);
      expect(localDoc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NO_BITE);

      // Dismiss dialogue via real click
      localDoc.getElementById('dialogue-box')!.click();
      expect(localHud.isDialogueOpen()).toBe(false);

      // Verify controls work again after wait + dialogue
      dispatchKey('keydown', 'Enter', 'Enter');
      expect(interactCount, `${rod}: Enter interact restored`).toBe(1);

      dispatchKey('keydown', 'KeyM', 'm');
      expect(startMenuUI.isOpen(), `${rod}: KeyM menu restored`).toBe(true);
      startMenuUI.closeAll();

      // Movement works again (ArrowDown still held)
      dispatchKey('keydown', 'ArrowDown', 'ArrowDown');
      for (let i = 0; i < 10; i++) tick();
      expect(player.isMoving || player.targetY === 2, `${rod}: movement restored`).toBe(true);

      // Turn back toward water and verify casting again works
      player.x = 1;
      player.y = 1;
      player.targetX = 1;
      player.targetY = 1;
      player.direction = 'UP';
      player.isMoving = false;
      player.progress = 0;
      bagUI.open('ITEMS');
      const rodBtnAgain = getAllRodButtons(localDoc).find((b) => b.getAttribute('data-rod') === rod);
      rodBtnAgain.click();
      expect(scheduled.length, `${rod}: second cast allowed after completion`).toBe(2);
      expect(isCutsceneLocked, `${rod}: re-locked on next cast`).toBe(true);
      scheduled[1]();
      expect(isCutsceneLocked, `${rod}: unlocked again`).toBe(false);
      localDoc.getElementById('dialogue-box')!.click();
    }
  });
});
