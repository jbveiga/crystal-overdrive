import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NamingModalUI, RIVAL_NAME_PRESETS } from '../../src/ui/NamingModalUI';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { RadioTowerQuizUI, RADIO_TOWER_QUIZ_QUESTIONS } from '../../src/ui/RadioTowerQuizUI';
import {
  DeptStoreElevatorUI,
  DEPT_STORE_FLOORS,
  CELADON_DEPT_STORE_FLOORS,
} from '../../src/ui/DeptStoreElevatorUI';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { MapManager } from '../../src/world/MapManager';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

/**
 * Modals intentionally NOT opened/updated in Batch 2 (tracked in OPEN_ITEMS.md):
 */
export const EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2: ReadonlyArray<{ id: string; file: string; reason: string }> = [
  {
    id: '#release-confirm-card',
    file: 'src/ui/box/BoxStylesAndReleaseModal.ts',
    reason: 'Outside the Batch 2 task file list (nested inside BoxManagementUI release flow).',
  },
  {
    id: '#bug-contest-leaderboard-modal',
    file: 'src/ui/start-menu/StartMenuDomSetup.ts / TrainerCardAndSaveRenderer.ts',
    reason: 'Outside the Batch 2 task list (only Pokédex, Trainer Card, Settings, and Town Map were scoped).',
  },
  {
    id: '#save-confirm-modal',
    file: 'src/ui/start-menu/StartMenuDomSetup.ts / TrainerCardAndSaveRenderer.ts',
    reason: 'Outside the Batch 2 task list.',
  },
  {
    id: '#move-learn-modal',
    file: 'src/ui/battle/BattleMoveMenuAndForgetModal.ts',
    reason: 'Outside the Batch 2 task list (battle sub-modal).',
  },
  {
    id: '#evolution-scene-modal',
    file: 'src/ui/EvolutionSceneUI.ts',
    reason: 'Outside the Batch 2 task list (evolution scene overlay).',
  },
  {
    id: '#starter-choice-modal / #pokegear-modal / #pokecenter-heal-overlay / #field-rest-overlay / #pokemon-trade-overlay',
    file: 'src/ui/OverworldHUDTemplate.ts / src/ui/hud/OverworldCutsceneAndPokegearModals.ts',
    reason: 'Outside the Batch 2 task list (HUD overlays & cutscenes).',
  },
  {
    id: '#kyle-trade-confirm-modal',
    file: 'src/ui/OverworldModalRegistry.ts',
    reason: 'Outside the Batch 2 task list.',
  },
  {
    id: '#title-overwrite-modal / #title-options-modal / #title-save-modal',
    file: 'src/ui/TitleScreenUI.ts / src/ui/title/TitleScreenModalsAndStyles.ts',
    reason: 'Outside the Batch 2 task list (title screen modals).',
  },
];

function isTagContainedInRawHtml(html: string, parentId: string, childId: string): boolean {
  const openTagRegex = /<(\/?)([a-z0-9]+)([^>]*)>/gi;
  const stack: Array<{ tag: string; id: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = openTagRegex.exec(html)) !== null) {
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    const selfClosing = /\/\s*$/.test(attrs) || ['img', 'input', 'br', 'hr', 'meta', 'link'].includes(tag);
    if (isClose) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          stack.splice(i);
          break;
        }
      }
      continue;
    }
    const idMatch = attrs.match(/\bid=(?:"([^"]*)"|'([^']*)')/i);
    const id = idMatch ? (idMatch[1] ?? idMatch[2]) : '';
    if (id === childId) {
      return stack.some((entry) => entry.id === parentId);
    }
    if (!selfClosing) {
      stack.push({ tag, id });
    }
  }
  return false;
}

function resolveDialogAccessibleName(dialog: MockElement, container: MockElement, doc: MockDocument): string {
  const labelledBy = dialog.getAttribute('aria-labelledby')?.trim() ?? '';
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => {
        const target = dialog.querySelector(`#${id}`) || container.querySelector(`#${id}`) || doc.getElementById(id);
        if (!target) return '';
        return (target.innerText || target.textContent || '').trim();
      })
      .filter(Boolean);
    return parts.join(' ');
  }

  return dialog.getAttribute('aria-label')?.trim() ?? '';
}

function getRenderedDialogs(container: MockElement): MockElement[] {
  const dialogs: MockElement[] = [];
  const walk = (el: MockElement): void => {
    if (el.getAttribute('role') === 'dialog') {
      dialogs.push(el);
    }
    for (const child of el.children) {
      walk(child);
    }
  };
  walk(container);
  return dialogs;
}

function assertDialogSemantics(
  container: MockElement,
  doc: MockDocument,
  expectedId: string,
  expectedTitleId: string,
  expectedNameContains: string
): MockElement {
  const dialogs = getRenderedDialogs(container);
  expect(dialogs.length).toBeGreaterThanOrEqual(1);

  const dialog = container.querySelector(`#${expectedId}`);
  expect(dialog, `Expected modal root #${expectedId} to exist in rendered DOM`).not.toBeNull();
  expect(dialog!.getAttribute('role')).toBe('dialog');
  expect(dialog!.getAttribute('aria-modal')).toBe('true');
  expect(dialog!.getAttribute('aria-labelledby')).toBe(expectedTitleId);

  // MockElement.innerHTML flattens sibling tags; verify nesting in raw HTML when flattened.
  const nestedTitle = dialog!.querySelector(`#${expectedTitleId}`);
  const titleEl = nestedTitle || container.querySelector(`#${expectedTitleId}`);
  expect(titleEl, `Expected visible title element #${expectedTitleId}`).not.toBeNull();
  if (!nestedTitle) {
    const rawHtml = (dialog!.parent as unknown as { _innerHTML?: string } | null)?._innerHTML ?? '';
    expect(
      isTagContainedInRawHtml(rawHtml, expectedId, expectedTitleId),
      `Expected #${expectedTitleId} to be nested inside #${expectedId} in rendered HTML`
    ).toBe(true);
  }

  const accessibleName = resolveDialogAccessibleName(dialog!, container, doc);
  expect(accessibleName.length).toBeGreaterThan(0);
  expect(accessibleName).toContain(expectedNameContains);

  return dialog!;
}

function createStartMenu(containerId: string = 'modal-container'): StartMenuUI {
  return new StartMenuUI(
    containerId,
    {
      getTrainerName: () => 'GOLD',
      getMoney: () => 3000,
      getBadges: () => ['zephyr_badge', 'hive_badge'],
      getPartyCount: () => 2,
      getCaughtCount: () => 5,
      getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'sentret', 'totodile', 'chikorita']),
      getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'sentret', 'totodile', 'chikorita', 'hoothoot']),
      getKeyItems: () => ['town_map'],
      getPlayTimeSeconds: () => 1234,
      getMapName: () => 'New Bark Town',
    },
    {
      onOpenParty: () => {},
      onOpenBag: () => {},
      onOpenPokegear: () => {},
      onSaveGame: async () => {},
    }
  );
}

interface ModalVariantCase {
  label: string;
  containerId: string;
  openAndCheck: (doc: MockDocument, container: MockElement) => Promise<() => void> | (() => void);
}

const ELEVATOR_VARIANTS = [
  ...DEPT_STORE_FLOORS.map((floor) => ({
    store: 'Goldenrod',
    mapId: floor.mapId,
    floorId: floor.id,
    viewportWidth: 1280,
  })),
  { store: 'Goldenrod', mapId: DEPT_STORE_FLOORS[0].mapId, floorId: DEPT_STORE_FLOORS[0].id, viewportWidth: 375 },
  ...CELADON_DEPT_STORE_FLOORS.map((floor) => ({
    store: 'Celadon',
    mapId: floor.mapId,
    floorId: floor.id,
    viewportWidth: 1280,
  })),
  { store: 'Celadon', mapId: CELADON_DEPT_STORE_FLOORS[0].mapId, floorId: CELADON_DEPT_STORE_FLOORS[0].id, viewportWidth: 375 },
];

const VARIANT_CASES: ModalVariantCase[] = [
  {
    label: 'NamingModalUI — open, click every preset chip, and confirm',
    containerId: 'overworld-hud-container',
    openAndCheck: (doc, container) => {
      let confirmed = '';
      const ui = new NamingModalUI('overworld-hud-container');
      ui.open({
        onConfirm: (name) => {
          confirmed = name;
        },
      });
      assertDialogSemantics(container, doc, 'rival-naming-card', 'rival-naming-title', "RIVAL'S NAME");

      const presets = container.querySelectorAll('.rival-preset-btn');
      expect(presets.length).toBe(RIVAL_NAME_PRESETS.length);
      for (const presetBtn of presets) {
        presetBtn.click();
        assertDialogSemantics(container, doc, 'rival-naming-card', 'rival-naming-title', "RIVAL'S NAME");
      }

      return () => {
        container.querySelector('#rival-confirm-btn')?.click();
        expect(ui.isOpen()).toBe(false);
        expect(confirmed.length).toBeGreaterThan(0);
      };
    },
  },
  {
    label: 'MoveReplacementModalUI — open with real 4-move Pokémon & cancel',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const pkmn = PokemonFactory.create('cyndaquil', 15);
      while (pkmn.moves.length < 4) {
        pkmn.moves.push({ moveId: 'tackle', currentPp: 35, maxPp: 35 });
      }
      pkmn.moves = pkmn.moves.slice(0, 4);
      const newMove = PokemonFactory.getMoveData('flamethrower');

      const ui = new MoveReplacementModalUI('modal-container');
      const resultPromise = ui.open(pkmn, newMove);
      assertDialogSemantics(container, doc, 'move-replacement-card', 'move-replacement-title', 'LEARN NEW MOVE');

      return async () => {
        container.querySelector('#cancel-replacement-btn')?.click();
        expect(await resultPromise).toBeNull();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'BugContestSpecimenSwapModal — open with real specimens & click keep',
    containerId: 'overworld-hud-container',
    openAndCheck: (doc, container) => {
      const currentSpecimen = PokemonFactory.create('caterpie', 10);
      const newCatch = PokemonFactory.create('scyther', 14);
      let decision: 'keep' | 'replace' | null = null;
      const ui = new BugContestSpecimenSwapModal('overworld-hud-container', {
        currentSpecimen,
        newCatch,
        ballsRemaining: 12,
        timeRemainingSec: 600,
        onDecision: (choice) => {
          decision = choice;
        },
      });
      assertDialogSemantics(
        container,
        doc,
        'bug-contest-swap-modal-container',
        'bug-contest-swap-title',
        'HOLDING LIMIT REACHED: SWAP SPECIMEN?'
      );

      return () => {
        const keepBtn = container.querySelector('#btn-keep-current') as unknown as {
          onclick?: (e: { preventDefault: () => void; stopPropagation: () => void }) => void;
        } | null;
        expect(keepBtn).not.toBeNull();
        keepBtn?.onclick?.({ preventDefault: () => {}, stopPropagation: () => {} });
        expect(decision).toBe('keep');
        ui.destroy();
      };
    },
  },
  {
    label: 'RadioTowerQuizUI — desktop question, victory (all 5 real questions), and fail views',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      let closed = false;
      const ui = new RadioTowerQuizUI('modal-container');
      ui.open({
        onComplete: () => {},
        onClose: () => {
          closed = true;
        },
      });
      assertDialogSemantics(
        container,
        doc,
        'radio-tower-quiz-container',
        'radio-tower-quiz-title',
        'GOLDENROD RADIO TOWER // QUIZ TERMINAL'
      );

      for (const q of RADIO_TOWER_QUIZ_QUESTIONS) {
        const btnId = q.correctAnswer ? '#radio-quiz-btn-yes' : '#radio-quiz-btn-no';
        container.querySelector(btnId)?.click();
        assertDialogSemantics(
          container,
          doc,
          'radio-tower-quiz-container',
          'radio-tower-quiz-title',
          'GOLDENROD RADIO TOWER // QUIZ TERMINAL'
        );
      }

      ui.retryQuiz();
      const firstQ = RADIO_TOWER_QUIZ_QUESTIONS[0];
      container.querySelector(firstQ.correctAnswer ? '#radio-quiz-btn-no' : '#radio-quiz-btn-yes')?.click();
      assertDialogSemantics(
        container,
        doc,
        'radio-tower-quiz-container',
        'radio-tower-quiz-title',
        'GOLDENROD RADIO TOWER // QUIZ TERMINAL'
      );

      return () => {
        container.querySelector('#radio-quiz-close-btn')?.click();
        expect(closed).toBe(true);
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'RadioTowerQuizUI — mobile viewport (375px)',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const win = globalThis.window as { innerWidth?: number };
      const prevWidth = win.innerWidth;
      win.innerWidth = 375;
      const ui = new RadioTowerQuizUI('modal-container');
      ui.open({ onComplete: () => {}, onClose: () => {} });
      assertDialogSemantics(
        container,
        doc,
        'radio-tower-quiz-container',
        'radio-tower-quiz-title',
        'GOLDENROD RADIO TOWER // QUIZ TERMINAL'
      );
      return () => {
        container.querySelector('#radio-quiz-close-btn')?.click();
        win.innerWidth = prevWidth;
      };
    },
  },
  ...ELEVATOR_VARIANTS.map(({ store, mapId, floorId, viewportWidth }): ModalVariantCase => ({
    label: `DeptStoreElevatorUI — ${store} ${floorId.toUpperCase()} (${viewportWidth}px)`,
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const win = globalThis.window as { innerWidth?: number };
      const prevWidth = win.innerWidth;
      win.innerWidth = viewportWidth;
      let closed = false;
      const ui = new DeptStoreElevatorUI('modal-container');
      ui.open({
        currentMapId: mapId,
        onSelectFloor: () => {},
        onClose: () => {
          closed = true;
        },
      });
      assertDialogSemantics(
        container,
        doc,
        'dept-store-elevator-container',
        'dept-store-elevator-title',
        'ELEVATOR DIRECTORY'
      );
      return () => {
        container.querySelector('#dept-elevator-close-btn')?.click();
        expect(closed).toBe(true);
        expect(ui.isOpen()).toBe(false);
        win.innerWidth = prevWidth;
      };
    },
  })),
  {
    label: 'BugReportModal — click BUG button to open diagnostic report dialog',
    containerId: 'ui-overlay',
    openAndCheck: async (doc, container) => {
      const mockMapManager = {
        getCurrentMap: () => ({ id: 'new_bark_town' }),
      } as unknown as MapManager;
      const mockPlayer = { x: 10, y: 8, direction: 'down' } as unknown as GridEntity;
      mountGitHubReportButton({
        uiOverlay: container as unknown as HTMLElement,
        mapManager: mockMapManager,
        player: mockPlayer,
        getGameState: () => 'OVERWORLD',
        inventory: {
          money: 3000,
          badges: [],
          balls: {},
          items: {},
          keyItems: [],
          tms: [],
          berries: {},
        },
        playerParty: [PokemonFactory.create('cyndaquil', 5)],
      });

      const reportBtn = container.querySelector('#github-report-issue-btn');
      expect(reportBtn).not.toBeNull();
      reportBtn!.click();
      await Promise.resolve();
      await Promise.resolve();

      assertDialogSemantics(
        container,
        doc,
        'github-report-modal-card',
        'github-report-modal-title',
        'SCREENSHOT CAPTURED'
      );

      return () => {
        container.querySelector('#close-report-card-btn')?.click();
        expect(container.querySelector('#github-report-modal-card')).toBeNull();
      };
    },
  },
  {
    label: 'StartMenuUI Pokédex — open via Start Menu button & switch filter tabs',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const startMenu = createStartMenu('modal-container');
      startMenu.open();
      container.querySelector('#start-opt-pokedex')?.click();

      const modal = assertDialogSemantics(
        container,
        doc,
        'pokedex-modal',
        'pokedex-modal-title',
        'PROF. OAK DIGITAL POKéDEX'
      );
      expect(modal.style.display).toBe('flex');

      for (const filterBtnId of ['#dex-filter-johto', '#dex-filter-kanto', '#dex-filter-caught', '#dex-filter-seen', '#dex-filter-habitat', '#dex-filter-all']) {
        container.querySelector(filterBtnId)?.click();
        assertDialogSemantics(container, doc, 'pokedex-modal', 'pokedex-modal-title', 'PROF. OAK DIGITAL POKéDEX');
      }

      return () => {
        container.querySelector('#close-pokedex-btn')?.click();
        expect(modal.style.display).toBe('none');
      };
    },
  },
  {
    label: 'StartMenuUI Trainer Card — open via Start Menu button',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const startMenu = createStartMenu('modal-container');
      startMenu.open();
      container.querySelector('#start-opt-trainer')?.click();

      const modal = assertDialogSemantics(
        container,
        doc,
        'trainer-card-modal',
        'trainer-card-title',
        'TRAINER PASSPORT'
      );
      expect(modal.style.display).toBe('flex');

      return () => {
        container.querySelector('#close-trainer-card-btn')?.click();
        expect(modal.style.display).toBe('none');
      };
    },
  },
  {
    label: 'StartMenuUI Settings — open via Start Menu button & switch all category tabs',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const startMenu = createStartMenu('modal-container');
      startMenu.open();
      container.querySelector('#start-opt-settings')?.click();

      const modal = assertDialogSemantics(
        container,
        doc,
        'settings-modal',
        'settings-modal-title',
        'SETTINGS // SYS.CONFIG'
      );
      expect(modal.style.display).toBe('flex');

      for (const tabId of ['#settings-tab-gameplay', '#settings-tab-graphics', '#settings-tab-controls', '#settings-tab-audio']) {
        container.querySelector(tabId)?.click();
        assertDialogSemantics(container, doc, 'settings-modal', 'settings-modal-title', 'SETTINGS // SYS.CONFIG');
      }

      return () => {
        container.querySelector('#close-settings-btn')?.click();
        expect(modal.style.display).toBe('none');
      };
    },
  },
  {
    label: 'TownMapUI — desktop filters (ALL/GYMS/DUNGEONS/ROUTES) & close',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const ui = new TownMapUI({ containerId: 'modal-container' });
      ui.open('new_bark_town', ['new_bark_town', 'cherrygrove_city']);
      assertDialogSemantics(
        container,
        doc,
        'town-map-card',
        'town-map-title',
        'JOHTO REGIONAL RADAR // POKÉGEAR MAP'
      );

      for (const filterBtn of container.querySelectorAll('.town-map-filter-btn')) {
        filterBtn.click();
        assertDialogSemantics(
          container,
          doc,
          'town-map-card',
          'town-map-title',
          'JOHTO REGIONAL RADAR // POKÉGEAR MAP'
        );
      }

      return () => {
        container.querySelector('#town-map-close-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'TownMapUI — mobile viewport (375px)',
    containerId: 'modal-container',
    openAndCheck: (doc, container) => {
      const win = globalThis.window as { innerWidth?: number };
      const prevWidth = win.innerWidth;
      win.innerWidth = 375;
      const ui = new TownMapUI({ containerId: 'modal-container' });
      ui.open('violet_city', ['new_bark_town', 'violet_city']);
      assertDialogSemantics(
        container,
        doc,
        'town-map-card',
        'town-map-title',
        'JOHTO REGIONAL RADAR // POKÉGEAR MAP'
      );
      return () => {
        container.querySelector('#town-map-close-btn')?.click();
        expect(ui.isOpen()).toBe(false);
        win.innerWidth = prevWidth;
      };
    },
  },
];

describe('Modal dialog ARIA semantics (Batch 2)', () => {
  let doc: MockDocument;
  let origInnerWidth: number | undefined;

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    const win = globalThis.window as { innerWidth?: number };
    origInnerWidth = win.innerWidth;
    win.innerWidth = 1280;
    createMockContainer('modal-container', doc);
    createMockContainer('overworld-hud-container', doc);
    createMockContainer('ui-overlay', doc);
  });

  afterEach(() => {
    const win = globalThis.window as { innerWidth?: number };
    win.innerWidth = origInnerWidth;
  });

  it.each(VARIANT_CASES)(
    '$label exposes role="dialog", aria-modal="true", and a non-empty aria-labelledby name',
    async (variant) => {
      const container = doc.getElementById(variant.containerId)!;
      const cleanup = await variant.openAndCheck(doc, container);
      await cleanup();
    }
  );

  it('documents modals intentionally excluded from Batch 2', () => {
    expect(EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2.length).toBeGreaterThan(0);
    for (const entry of EXCLUDED_MODALS_NOT_OPENED_IN_BATCH_2) {
      expect(entry.id.length).toBeGreaterThan(0);
      expect(entry.reason.length).toBeGreaterThan(0);
    }
  });
});
