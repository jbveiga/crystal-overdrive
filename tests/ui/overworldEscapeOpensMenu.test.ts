import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { NamingModalUI } from '../../src/ui/NamingModalUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import { KurtCraftingManager } from '../../src/world/KurtCraftingManager';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

function createInventory(): BagInventory {
  return {
    money: 5000,
    badges: ['zephyr_badge'],
    balls: { 'poke-ball': 5 },
    items: { potion: 3 },
    keyItems: ['town_map'],
    tms: ['tm31'],
    berries: { red_apricorn: 3, blu_apricorn: 2 },
  };
}

function createKeyEvent(code: string, options: { key?: string; repeat?: boolean; shiftKey?: boolean } = {}): KeyboardEvent {
  let defaultPrevented = false;
  let propagationStopped = false;
  return {
    key: options.key ?? code,
    code,
    repeat: options.repeat ?? false,
    shiftKey: options.shiftKey ?? false,
    get defaultPrevented() {
      return defaultPrevented;
    },
    preventDefault() {
      defaultPrevented = true;
    },
    stopPropagation() {
      propagationStopped = true;
    },
    get propagationStopped() {
      return propagationStopped;
    },
  } as unknown as KeyboardEvent;
}

describe('Overworld Escape opens Start Menu without double-toggling or reopening after modal close', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let registry: OverworldModalRegistry;
  let overworldHUD: OverworldHUD;
  let partyUI: PartyManagementUI;
  let bagUI: BagAndMartUI;
  let missionLogUI: MissionLogUI;
  let namingModalUI: NamingModalUI;
  let boxManager: BoxManager;
  let dayCareManager: DayCareManager;
  let missionManager: MissionManager;
  let kurtCraftingManager: KurtCraftingManager;
  let inventory: BagInventory;
  let playerParty: ReturnType<typeof PokemonFactory.create>[];
  let gameState: 'TITLE' | 'OVERWORLD' | 'BATTLE';
  let isCutsceneLocked: boolean;

  const dispatchKey = (code: string, options: { key?: string; repeat?: boolean; shiftKey?: boolean } = {}) => {
    const e = createKeyEvent(code, options);
    // Snapshot listeners because modal handlers may detach themselves during dispatch
    for (const listener of [...keyListeners]) {
      listener(e);
    }
    return e;
  };

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;

    const origCreateElement = doc.createElement.bind(doc);
    doc.createElement = (tagName: string) => {
      const el = origCreateElement(tagName) as ReturnType<typeof origCreateElement> & {
        dataset?: Record<string, string>;
        parentNode?: unknown;
        removeChild?: (child: unknown) => unknown;
      };
      if (!el.dataset) el.dataset = {};
      if (!('parentNode' in el)) {
        Object.defineProperty(el, 'parentNode', {
          get() {
            return el.parent;
          },
          configurable: true,
        });
      }
      if (!el.removeChild) {
        el.removeChild = (child: any) => {
          const idx = el.children.indexOf(child);
          if (idx >= 0) {
            el.children.splice(idx, 1);
            child.parent = null;
          }
          return child;
        };
      }
      return el;
    };
    resetDefaultContainers(doc);

    gameState = 'OVERWORLD';
    isCutsceneLocked = false;
    inventory = createInventory();
    playerParty = [PokemonFactory.create('cyndaquil', 10)];
    boxManager = new BoxManager();
    dayCareManager = new DayCareManager();
    missionManager = new MissionManager();
    kurtCraftingManager = new KurtCraftingManager();

    // Register listeners in the exact same order as src/main.ts:
    // 1. BagAndMartUI & PartyManagementUI (boot-time)
    bagUI = new BagAndMartUI('modal-container', inventory, playerParty, vi.fn());
    partyUI = new PartyManagementUI('modal-container', playerParty, vi.fn());
    missionLogUI = new MissionLogUI('modal-container', missionManager);
    namingModalUI = new NamingModalUI('overworld-hud-container');

    registry = new OverworldModalRegistry({
      containerId: 'modal-container',
      dayCareManager,
      kurtCraftingManager,
      bugContestManager: {
        getTopLeaderboard: () => [],
        getPersonalBestRecord: () => null,
        recordCatch: () => ({ promptSwap: false }),
        swapSpecimen: vi.fn(),
        keepCurrentSpecimen: vi.fn(),
        state: { ballsRemaining: 20, timeRemainingSec: 1200, bestCaughtPokemon: null },
      },
      stadiumArenaManager: {},
      audioManager: {
        isMuted: () => false,
        getBgmVolume: () => 0.7,
        getSfxVolume: () => 0.8,
        isChiptuneMode: () => false,
        toggleMute: () => false,
        setBgmVolume: vi.fn(),
        setSfxVolume: vi.fn(),
        setChiptuneMode: vi.fn(),
      },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      gameOptions: {
        bgmVolume: 0.7,
        soundVolume: 0.8,
        battleAnimations: true,
        battleStyle: 'SHIFT',
        textSpeed: 'MID',
        touchControlStyle: 'DPAD',
        expShare: 'CAPPED',
        autoHm: true,
        lowHpBeepEnabled: true,
      },
      displayThemeManager: {
        isCrtEnabled: () => false,
        getPalette: () => 'CLASSIC',
        toggleCrtScanlines: () => false,
        setPalette: (p: string) => p,
      },
      mapManager: {
        getCurrentMap: () => ({ id: 'new_bark_town', name: 'New Bark Town' }),
        getEncounterRateMode: () => 'STANDARD',
        setEncounterRateMode: vi.fn(),
        setSurfEnabled: vi.fn(),
      },
      missionManager,
      roamingManager: { getAllRoamers: () => [] },
      inventory,
      playerParty,
      storyFlags: new Set(['has_map_card']),
      visitedMaps: new Set(['new_bark_town']),
      seenSpecies: new Set(['cyndaquil']),
      playerName: 'GOLD',
      initialMapId: 'new_bark_town',
      getCaughtSpeciesSet: () => new Set(['cyndaquil']),
      getPlayTimeSeconds: () => 120,
      getOverworldHUD: () => overworldHUD,
      getPartyUI: () => partyUI,
      getBagUI: () => bagUI,
      getMissionLogUI: () => missionLogUI,
      getNamingModalUI: () => namingModalUI,
      saveCurrentGame: vi.fn(),
      launchStadiumChallenge: vi.fn(),
      cyclePlayerSpeed: () => 1,
      cycleBattleSpeed: () => 1,
      setBattleSpeed: vi.fn(),
      cycleTextSpeed: () => 'MID',
      setTextSpeed: vi.fn(),
    });

    const isAnyOverworldModalOpen = () => registry.isAnyModalOpen(() => gameState);
    const {
      boxManagementUI,
      townMapUI,
      ruinsPuzzleModalUI,
      dayCareModalUI,
      deptStoreElevatorUI,
      radioTowerQuizUI,
      startMenuUI,
    } = registry;

    // 2. OverworldHUD / OverworldTouchAndKeyController (boot-time, before main.ts)
    overworldHUD = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {
        if (dayCareModalUI.isOpen()) return dayCareModalUI.close();
        if (ruinsPuzzleModalUI.isOpen()) return ruinsPuzzleModalUI.close();
        if (boxManagementUI.isOpen()) return boxManagementUI.close();
        if (townMapUI.isOpen()) return townMapUI.close();
        if (deptStoreElevatorUI.isOpen()) return deptStoreElevatorUI.close();
        if (radioTowerQuizUI.isOpen()) return radioTowerQuizUI.close();
        if (registry.isKurtCraftingOpen()) return registry.closeKurtCrafting();
        if (missionLogUI.isOpen()) return missionLogUI.hide();
        if (partyUI.isOpen()) return partyUI.hide();
        if (bagUI.isOpen()) return bagUI.hide();
        startMenuUI.toggle();
      },
      isModalOpen: isAnyOverworldModalOpen,
    });
    overworldHUD.show();

    // 3. src/main.ts keydown listener (registered after OverworldHUD)
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (gameState === 'OVERWORLD') {
        if (e.defaultPrevented) return;
        if (townMapUI.isOpen()) return townMapUI.handleKeyDown(e);
        if (missionLogUI.isOpen()) return missionLogUI.handleKeyDown(e);
        if (startMenuUI.isOpen()) return startMenuUI.handleKeyDown(e);
        if (!isAnyOverworldModalOpen() && !overworldHUD.isDialogueOpen() && !isCutsceneLocked && !e.repeat) {
          if (startMenuUI.handleOverworldShortcutKey(e.code, e.shiftKey)) e.preventDefault();
        }
      }
    });
  });

  afterEach(() => {
    keyListeners.length = 0;
  });

  it('opens Start Menu on Escape in the overworld and stays open, then closes on the second Escape', () => {
    expect(registry.startMenuUI.isOpen()).toBe(false);

    const openEvent = dispatchKey('Escape');
    expect(openEvent.defaultPrevented).toBe(true);
    expect(registry.startMenuUI.isOpen()).toBe(true);

    const closeEvent = dispatchKey('Escape');
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(registry.startMenuUI.isOpen()).toBe(false);
  });

  it('does not open Start Menu on Escape during dialogue, cutscene lock, repeat key, or non-OVERWORLD state', () => {
    // Repeat key
    dispatchKey('Escape', { repeat: true });
    expect(registry.startMenuUI.isOpen()).toBe(false);

    // Cutscene lock
    isCutsceneLocked = true;
    dispatchKey('Escape');
    expect(registry.startMenuUI.isOpen()).toBe(false);
    isCutsceneLocked = false;

    // Dialogue open
    overworldHUD.setTextSpeed('INSTANT');
    overworldHUD.openDialogue(['Hello there!'], 'PROF. ELM');
    expect(overworldHUD.isDialogueOpen()).toBe(true);
    dispatchKey('Escape');
    expect(registry.startMenuUI.isOpen()).toBe(false);
    overworldHUD.advanceDialogue();
    expect(overworldHUD.isDialogueOpen()).toBe(false);

    // Non-OVERWORLD state
    gameState = 'BATTLE';
    dispatchKey('Escape');
    expect(registry.startMenuUI.isOpen()).toBe(false);
  });

  const modalCloseCases: Array<{
    name: string;
    open: () => void;
    isOpen: () => boolean;
    expectClosedAfterOneEscape: boolean;
    expectStartMenuOpenAfterOneEscape: boolean;
  }> = [
    {
      name: 'Party',
      open: () => partyUI.open(),
      isOpen: () => partyUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Bag',
      open: () => bagUI.open('ITEMS'),
      isOpen: () => bagUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Poké Mart',
      open: () => bagUI.openMart('violet_mart'),
      isOpen: () => bagUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: "Box (Bill's PC)",
      open: () => registry.boxManagementUI.open(playerParty, boxManager, {}),
      isOpen: () => registry.boxManagementUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Town Map',
      open: () => registry.townMapUI.open('new_bark_town', ['new_bark_town'], []),
      isOpen: () => registry.townMapUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Mission Log',
      open: () => missionLogUI.open(),
      isOpen: () => missionLogUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Day Care',
      open: () => registry.openDayCareModal(),
      isOpen: () => registry.dayCareModalUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Kurt Crafting',
      open: () =>
        registry.openKurtCraftingModal(
          (id) => inventory.berries?.[id] ?? 0,
          vi.fn(),
          { onOrderPlaced: vi.fn() }
        ),
      isOpen: () => registry.isKurtCraftingOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Ruins Puzzle',
      open: () => registry.ruinsPuzzleModalUI.open({ onSolve: vi.fn(), onClose: vi.fn() }, 'kabuto'),
      isOpen: () => registry.ruinsPuzzleModalUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Dept Store Elevator',
      open: () =>
        registry.deptStoreElevatorUI.open({
          currentMapId: 'goldenrod_dept_store_1f',
          onSelectFloor: vi.fn(),
          onClose: vi.fn(),
        }),
      isOpen: () => registry.deptStoreElevatorUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Radio Tower Quiz',
      open: () => registry.radioTowerQuizUI.open({ onComplete: vi.fn(), onClose: vi.fn() }),
      isOpen: () => registry.radioTowerQuizUI.isOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Naming Modal (forced prompt)',
      open: () => namingModalUI.open({ onConfirm: vi.fn() }, 'SILVER'),
      isOpen: () => namingModalUI.isOpen(),
      expectClosedAfterOneEscape: false,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Bug Contest Specimen Swap',
      open: () => {
        new BugContestSpecimenSwapModal('modal-container', {
          currentSpecimen: PokemonFactory.create('caterpie', 10),
          newCatch: PokemonFactory.create('weedle', 10),
          ballsRemaining: 19,
          timeRemainingSec: 1100,
          onDecision: vi.fn(),
        });
      },
      isOpen: () => Boolean(doc.getElementById('bug-contest-swap-modal-overlay')),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
    {
      name: 'Pokégear',
      open: () => overworldHUD.openPokegear(),
      isOpen: () => overworldHUD.isPokegearOpen(),
      expectClosedAfterOneEscape: true,
      expectStartMenuOpenAfterOneEscape: false,
    },
  ];

  it.each(modalCloseCases)(
    'one Escape closes only $name and does not open the Start Menu',
    ({ open, isOpen, expectClosedAfterOneEscape, expectStartMenuOpenAfterOneEscape }) => {
      open();
      expect(isOpen()).toBe(true);
      expect(registry.startMenuUI.isOpen()).toBe(false);

      dispatchKey('Escape');

      expect(isOpen()).toBe(!expectClosedAfterOneEscape);
      expect(registry.startMenuUI.isOpen()).toBe(expectStartMenuOpenAfterOneEscape);
    }
  );

  it.each([
    { name: 'Pokédex', openSubmodal: () => registry.startMenuUI.openPokedex() },
    { name: 'Trainer Card', openSubmodal: () => registry.startMenuUI.openTrainerCard() },
    { name: 'Settings', openSubmodal: () => registry.startMenuUI.openSettings() },
  ])(
    'one Escape on Start Menu $name submodal returns to Start Menu drawer without closing the menu',
    ({ openSubmodal }) => {
      registry.startMenuUI.open();
      openSubmodal();
      expect(registry.startMenuUI.isOpen()).toBe(true);

      dispatchKey('Escape');
      expect(registry.startMenuUI.isOpen()).toBe(true);

      dispatchKey('Escape');
      expect(registry.startMenuUI.isOpen()).toBe(false);
    }
  );
});
