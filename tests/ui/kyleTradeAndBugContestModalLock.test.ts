import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

function createKeyEvent(key: string, code: string): KeyboardEvent {
  return {
    key,
    code,
    repeat: false,
    defaultPrevented: false,
    preventDefault: vi.fn(function (this: { defaultPrevented: boolean }) {
      this.defaultPrevented = true;
    }),
    stopPropagation: vi.fn(),
  } as unknown as KeyboardEvent;
}

describe('Kyle trade dialog & Bug Contest specimen swap modal lock', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let registry: OverworldModalRegistry;
  let overworldHUD: OverworldHUD;
  let gameState: string;

  const dispatchKey = (key: string, code: string) => {
    const e = createKeyEvent(key, code);
    for (const listener of [...keyListeners]) {
      listener(e);
    }
    return e;
  };

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;

    // BugContestSpecimenSwapModal uses parentNode.removeChild
    const origCreateElement = doc.createElement.bind(doc);
    doc.createElement = (tagName: string) => {
      const el = origCreateElement(tagName) as ReturnType<typeof origCreateElement> & {
        parentNode?: unknown;
        removeChild?: (child: unknown) => unknown;
      };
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

    const closedUI = { isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() };
    registry = new OverworldModalRegistry({
      containerId: 'modal-container',
      dayCareManager: { getSlot: () => null, getAllSlots: () => [] },
      bugContestManager: {
        getTopLeaderboard: () => [],
        getPersonalBestRecord: () => null,
        state: { isActive: true, ballsRemaining: 19, timeRemainingSec: 1100, bestCaughtPokemon: null },
        recordCatch: vi.fn(),
        swapSpecimen: vi.fn(),
        keepCurrentSpecimen: vi.fn(),
      },
      stadiumArenaManager: {},
      audioManager: {
        isMuted: () => false,
        getBgmVolume: () => 0.8,
        getSfxVolume: () => 0.8,
        isChiptuneMode: () => false,
        toggleMute: vi.fn(),
        setBgmVolume: vi.fn(),
        setSfxVolume: vi.fn(),
        setChiptuneMode: vi.fn(),
      },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      gameOptions: { textSpeed: 'MID', autoHm: true },
      displayThemeManager: {
        isCrtEnabled: () => false,
        getPalette: () => 'DEFAULT',
        toggleCrtScanlines: vi.fn(),
        setPalette: vi.fn(),
      },
      mapManager: {
        getCurrentMap: () => ({ id: 'violet_kyles_house', name: "Kyle's House" }),
        getEncounterRateMode: () => 'NORMAL',
        setEncounterRateMode: vi.fn(),
        setSurfEnabled: vi.fn(),
      },
      missionManager: { checkStoryFlags: vi.fn() },
      roamingManager: { getAllRoamers: () => [] },
      inventory: {
        money: 3000,
        badges: [],
        balls: { 'poke-ball': 5 },
        items: {},
        keyItems: [],
        tms: [],
        berries: {},
      },
      playerParty: [PokemonFactory.create('bellsprout', 6)],
      storyFlags: new Set<string>(),
      visitedMaps: new Set<string>(['violet_kyles_house']),
      seenSpecies: new Set<string>(),
      playerName: 'GOLD',
      initialMapId: 'violet_kyles_house',
      getCaughtSpeciesSet: () => new Set<string>(),
      getPlayTimeSeconds: () => 60,
      getOverworldHUD: () => overworldHUD,
      getPartyUI: () => closedUI,
      getBagUI: () => closedUI,
      getMissionLogUI: () => closedUI,
      getNamingModalUI: () => closedUI,
      saveCurrentGame: vi.fn(),
      launchStadiumChallenge: vi.fn(),
      cyclePlayerSpeed: () => 1,
      cycleBattleSpeed: () => 1,
      setBattleSpeed: vi.fn(),
      cycleTextSpeed: () => 'MID',
      setTextSpeed: vi.fn(),
    });

    overworldHUD = new OverworldHUD('overworld-hud-container', {
      onInteract: vi.fn(),
      isModalOpen: () => registry.isAnyModalOpen(() => gameState),
    });
    overworldHUD.show();
  });

  afterEach(() => {
    doc.getElementById('kyle-trade-confirm-modal')?.remove();
    doc.getElementById('bug-contest-swap-modal-overlay')?.remove();
    vi.restoreAllMocks();
  });

  const modalCases = [
    {
      name: "Kyle's Trade Confirm Modal",
      overlayId: 'kyle-trade-confirm-modal',
      open: () => {
        const onConfirm = vi.fn();
        const onCancel = vi.fn();
        registry.openKyleTradeModal({ onConfirm, onCancel });
        return { onConfirm, onDecline: onCancel, expectedDeclineArg: undefined as string | undefined };
      },
    },
    {
      name: 'BugContestSpecimenSwapModal',
      overlayId: 'bug-contest-swap-modal-overlay',
      open: () => {
        const onDecision = vi.fn();
        new BugContestSpecimenSwapModal('modal-container', {
          currentSpecimen: PokemonFactory.create('caterpie', 10),
          newCatch: PokemonFactory.create('weedle', 10),
          ballsRemaining: 19,
          timeRemainingSec: 1100,
          onDecision,
        });
        return { onConfirm: vi.fn(), onDecline: onDecision, expectedDeclineArg: 'keep' };
      },
    },
  ];

  it.each(modalCases)(
    '$name has dialog role/name, counts in isAnyModalOpen(), blocks movement, closes on Escape, and restores movement',
    ({ overlayId, open }) => {
      expect(registry.isAnyModalOpen(() => gameState)).toBe(false);

      const { onConfirm, onDecline, expectedDeclineArg } = open();
      const overlay = doc.getElementById(overlayId);
      expect(overlay).not.toBeNull();
      expect(registry.isAnyModalOpen(() => gameState)).toBe(true);

      // Accessible dialog role and non-empty name via aria-labelledby
      const findDialog = (el: any): any => {
        if (el.getAttribute('role') === 'dialog') return el;
        for (const child of el.children || []) {
          const found = findDialog(child);
          if (found) return found;
        }
        return null;
      };
      const dialog = findDialog(overlay!);
      expect(dialog).not.toBeNull();
      expect(dialog.getAttribute('role')).toBe('dialog');
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      const labelledBy = dialog.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      const titleEl = doc.getElementById(labelledBy!);
      expect(titleEl).not.toBeNull();
      expect((titleEl!.textContent || titleEl!.innerText || '').trim().length).toBeGreaterThan(0);

      // Movement keys are blocked while modal is open
      const moveCodes: Array<[string, string, 'UP' | 'DOWN' | 'LEFT' | 'RIGHT']> = [
        ['ArrowUp', 'ArrowUp', 'UP'],
        ['ArrowDown', 'ArrowDown', 'DOWN'],
        ['ArrowLeft', 'ArrowLeft', 'LEFT'],
        ['ArrowRight', 'ArrowRight', 'RIGHT'],
        ['w', 'KeyW', 'UP'],
        ['s', 'KeyS', 'DOWN'],
        ['a', 'KeyA', 'LEFT'],
        ['d', 'KeyD', 'RIGHT'],
      ];
      for (const [key, code] of moveCodes) {
        dispatchKey(key, code);
        expect(overworldHUD.getHeldDirection()).toBeNull();
      }

      // Escape declines and closes the modal
      dispatchKey('Escape', 'Escape');
      expect(doc.getElementById(overlayId)).toBeNull();
      expect(registry.isAnyModalOpen(() => gameState)).toBe(false);
      expect(onConfirm).not.toHaveBeenCalled();
      if (expectedDeclineArg !== undefined) {
        expect(onDecline).toHaveBeenCalledWith(expectedDeclineArg);
      } else {
        expect(onDecline).toHaveBeenCalledTimes(1);
      }

      // Movement works again after Escape closes the modal
      dispatchKey('ArrowRight', 'ArrowRight');
      expect(overworldHUD.getHeldDirection()).toBe('RIGHT');
    }
  );

  it('Kyle trade Escape calls preventDefault/stopPropagation and cleans up listener after button clicks', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    registry.openKyleTradeModal({ onConfirm, onCancel });

    const escEvent = dispatchKey('Escape', 'Escape');
    expect(escEvent.preventDefault).toHaveBeenCalled();
    expect(escEvent.stopPropagation).toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Pressing Escape again after closing does not re-fire
    dispatchKey('Escape', 'Escape');
    expect(onCancel).toHaveBeenCalledTimes(1);

    // Clicking YES removes listener so subsequent Escape does not fire onCancel
    const onConfirm2 = vi.fn();
    const onCancel2 = vi.fn();
    registry.openKyleTradeModal({ onConfirm: onConfirm2, onCancel: onCancel2 });
    const yesBtn = doc.getElementById('kyle-trade-yes-btn');
    expect(yesBtn).not.toBeNull();
    yesBtn!.click();
    expect(onConfirm2).toHaveBeenCalledTimes(1);
    expect(registry.isAnyModalOpen(() => gameState)).toBe(false);

    dispatchKey('Escape', 'Escape');
    expect(onCancel2).not.toHaveBeenCalled();
  });

  it('reopening Kyle trade modal replaces the previous keydown listener', () => {
    const firstCancel = vi.fn();
    const secondCancel = vi.fn();
    registry.openKyleTradeModal({ onConfirm: vi.fn(), onCancel: firstCancel });
    registry.openKyleTradeModal({ onConfirm: vi.fn(), onCancel: secondCancel });

    dispatchKey('Escape', 'Escape');
    expect(firstCancel).not.toHaveBeenCalled();
    expect(secondCancel).toHaveBeenCalledTimes(1);
    expect(registry.isAnyModalOpen(() => gameState)).toBe(false);
  });
});
