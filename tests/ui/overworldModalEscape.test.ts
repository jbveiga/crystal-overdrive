import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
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

function createEscapeEvent(): KeyboardEvent {
  return {
    key: 'Escape',
    code: 'Escape',
    repeat: false,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as KeyboardEvent;
}

describe('Overworld modal Escape handling and movement lock cleanup', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let registry: OverworldModalRegistry;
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

  const dispatchEscape = () => {
    const e = createEscapeEvent();
    // Snapshot listeners because handlers may unregister themselves during dispatch
    for (const listener of [...keyListeners]) {
      listener(e);
    }
    // Mirror src/main.ts StartMenuUI dispatch
    if (registry.startMenuUI.isOpen()) {
      registry.startMenuUI.handleKeyDown(e);
    }
    return e;
  };

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;
    // PartyManagementUI assigns card.dataset.slotIndex; BugContestSpecimenSwapModal uses parentNode.removeChild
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

    inventory = createInventory();
    playerParty = [PokemonFactory.create('cyndaquil', 10)];
    boxManager = new BoxManager();
    dayCareManager = new DayCareManager();
    missionManager = new MissionManager();
    kurtCraftingManager = new KurtCraftingManager();

    partyUI = new PartyManagementUI('modal-container', playerParty, vi.fn());
    bagUI = new BagAndMartUI('modal-container', inventory, playerParty, vi.fn());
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
      getOverworldHUD: () => ({
        isGamepadActive: () => false,
        getTouchControlStyle: () => 'DPAD',
        showToast: vi.fn(),
        openDialogue: vi.fn(),
        updateMuteDisplay: vi.fn(),
        toggleGamepad: () => false,
        toggleTouchControlStyle: () => 'DPAD',
      }),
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
  });

  afterEach(() => {
    keyListeners.length = 0;
  });

  const modalCases: Array<{
    name: string;
    open: () => void;
    isOpen: () => boolean;
    escapePresses: number;
    expectClosed: boolean;
    expectModalOpenBefore: boolean;
    expectModalOpenAfter: boolean;
  }> = [
    {
      name: 'Start Menu',
      open: () => registry.startMenuUI.open(),
      isOpen: () => registry.startMenuUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Pokédex (Start Menu submodal)',
      open: () => {
        registry.startMenuUI.open();
        registry.startMenuUI.openPokedex();
      },
      isOpen: () => registry.startMenuUI.isOpen(),
      escapePresses: 2,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Trainer Card (Start Menu submodal)',
      open: () => {
        registry.startMenuUI.open();
        registry.startMenuUI.openTrainerCard();
      },
      isOpen: () => registry.startMenuUI.isOpen(),
      escapePresses: 2,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Settings (Start Menu submodal)',
      open: () => {
        registry.startMenuUI.open();
        registry.startMenuUI.openSettings();
      },
      isOpen: () => registry.startMenuUI.isOpen(),
      escapePresses: 2,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Party',
      open: () => partyUI.open(),
      isOpen: () => partyUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Bag',
      open: () => bagUI.open('ITEMS'),
      isOpen: () => bagUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Poké Mart',
      open: () => bagUI.openMart('violet_mart'),
      isOpen: () => bagUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: "Box (Bill's PC)",
      open: () => registry.boxManagementUI.open(playerParty, boxManager, {}),
      isOpen: () => registry.boxManagementUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Town Map (PokéGear)',
      open: () => registry.townMapUI.open('new_bark_town', ['new_bark_town'], []),
      isOpen: () => registry.townMapUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Mission Log',
      open: () => missionLogUI.open(),
      isOpen: () => missionLogUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Day Care',
      open: () => registry.openDayCareModal(),
      isOpen: () => registry.dayCareModalUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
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
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Ruins Puzzle',
      open: () => registry.ruinsPuzzleModalUI.open({ onSolve: vi.fn(), onClose: vi.fn() }, 'kabuto'),
      isOpen: () => registry.ruinsPuzzleModalUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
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
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Radio Tower Quiz',
      open: () => registry.radioTowerQuizUI.open({ onComplete: vi.fn(), onClose: vi.fn() }),
      isOpen: () => registry.radioTowerQuizUI.isOpen(),
      escapePresses: 1,
      expectClosed: true,
      expectModalOpenBefore: true,
      expectModalOpenAfter: false,
    },
    {
      name: 'Naming Modal (forced rival prompt)',
      open: () => namingModalUI.open({ onConfirm: vi.fn() }, 'SILVER'),
      isOpen: () => namingModalUI.isOpen(),
      escapePresses: 1,
      expectClosed: false,
      expectModalOpenBefore: true,
      expectModalOpenAfter: true,
    },
  ];

  it.each(modalCases)(
    '$name responds to Escape cleanly and updates isAnyModalOpen',
    ({ open, isOpen, escapePresses, expectClosed, expectModalOpenBefore, expectModalOpenAfter }) => {
      open();
      expect(isOpen()).toBe(true);
      expect(registry.isAnyModalOpen(() => 'OVERWORLD')).toBe(expectModalOpenBefore);

      for (let i = 0; i < escapePresses; i++) {
        dispatchEscape();
      }

      expect(isOpen()).toBe(!expectClosed);
      expect(registry.isAnyModalOpen(() => 'OVERWORLD')).toBe(expectModalOpenAfter);
    }
  );

  it('Bug Contest Specimen Swap defaults to keep and closes on Escape', () => {
    const onDecision = vi.fn();
    new BugContestSpecimenSwapModal('modal-container', {
      currentSpecimen: PokemonFactory.create('caterpie', 10),
      newCatch: PokemonFactory.create('weedle', 10),
      ballsRemaining: 19,
      timeRemainingSec: 1100,
      onDecision,
    });

    expect(doc.getElementById('bug-contest-swap-modal-overlay')).not.toBeNull();
    dispatchEscape();
    expect(onDecision).toHaveBeenCalledWith('keep');
    expect(doc.getElementById('bug-contest-swap-modal-overlay')).toBeNull();
  });
});
