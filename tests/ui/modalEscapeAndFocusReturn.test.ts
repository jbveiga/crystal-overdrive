import { describe, it, expect, beforeEach } from 'vitest';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { RadioTowerQuizUI } from '../../src/ui/RadioTowerQuizUI';
import { DeptStoreElevatorUI } from '../../src/ui/DeptStoreElevatorUI';
import { UnownWordsModalUI } from '../../src/ui/UnownWordsModalUI';
import { DiplomaModalUI } from '../../src/ui/DiplomaModalUI';
import { RuinsPuzzleModalUI } from '../../src/ui/RuinsPuzzleModalUI';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { NamingModalUI } from '../../src/ui/NamingModalUI';
import { BattleMoveMenuAndForgetModal } from '../../src/ui/battle/BattleMoveMenuAndForgetModal';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import { MockElement, installMockDomGlobals, createMockContainer } from '../helpers/MockDomEnv';

/**
 * Dataset-wide keyboard check for the HTML modals: role + accessible name, focus moves
 * inside on open, Escape closes (where cancellable), focus returns to the element that
 * opened it. Opened through each modal's real open function; Escape goes through the real
 * window keydown listeners (or StartMenuUI.handleKeyDown for Start Menu sub-modals).
 */

const inventory = (): BagInventory => ({
  money: 5000,
  badges: ['zephyr_badge'],
  balls: { 'poke-ball': 5 },
  items: { potion: 3 },
  keyItems: ['town_map'],
  tms: ['tm31'],
  berries: { red_apricorn: 3 },
});

interface Case {
  label: string;
  containerId: string;
  dialogId: string;
  open: (doc: Document & { activeElement?: MockElement | null }) => {
    isOpen: () => boolean;
    closeWithEscape?: (evt: unknown) => void;
    closeAlternative?: () => void;
  };
  noEscapeClose?: boolean;
  /** Optional extra key to verify as an alternative back key (e.g. 'b' or 'x'). */
  backKey?: { key: string; code: string };
}

const party = () => [PokemonFactory.create('cyndaquil', 5), PokemonFactory.create('pidgey', 4)];

const fourMoveMon = () => {
  const mon = PokemonFactory.create('cyndaquil', 20);
  mon.moves = [
    { moveId: 'tackle', pp: 35, maxPp: 35 },
    { moveId: 'leer', pp: 30, maxPp: 30 },
    { moveId: 'smokescreen', pp: 20, maxPp: 20 },
    { moveId: 'ember', pp: 25, maxPp: 25 },
  ];
  return mon;
};

const sampleNewMove = {
  id: 'flamewheel',
  name: 'Flame Wheel',
  type: 'Fire',
  category: 'Physical' as const,
  power: 60,
  accuracy: 100,
  pp: 25,
  maxPp: 25,
};

function makeStartMenu() {
  return new StartMenuUI(
    'modal-container',
    {
      getTrainerName: () => 'GOLD',
      getMoney: () => 3000,
      getBadges: () => ['zephyr'],
      getPartyCount: () => 2,
      getCaughtCount: () => 5,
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

const CASES: Case[] = [
  { label: 'Party', containerId: 'modal-container', dialogId: 'party-management-modal',
    open: () => { const ui = new PartyManagementUI('modal-container', party()); ui.open(); return ui; } },
  { label: 'Bag', containerId: 'modal-container', dialogId: 'bag-modal',
    open: () => { const ui = new BagAndMartUI('modal-container', inventory(), party()); ui.open('ITEMS'); return ui; } },
  ...['cherrygrove_mart', 'goldenrod_dept_store_3f', 'goldenrod_dept_store_6f', 'celadon_dept_store_5f'].map((martId): Case => ({
    label: `Mart ${martId}`, containerId: 'modal-container', dialogId: 'bag-modal',
    open: () => { const ui = new BagAndMartUI('modal-container', inventory(), party()); ui.openMart(martId); return ui; },
  })),
  { label: 'PC box', containerId: 'modal-container', dialogId: 'box-management-card',
    open: () => { const ui = new BoxManagementUI('modal-container'); ui.open(party(), new BoxManager()); return ui; } },
  { label: 'Mission log', containerId: 'modal-container', dialogId: 'mission-log-card',
    open: () => { const ui = new MissionLogUI('modal-container', new MissionManager()); ui.open('ALL'); return ui; } },
  { label: 'Pokégear map', containerId: 'modal-container', dialogId: 'town-map-card',
    open: () => { const ui = new TownMapUI({ containerId: 'modal-container' }); ui.open('new_bark_town', ['new_bark_town']); return ui; } },
  { label: 'Day-Care', containerId: 'overworld-hud-container', dialogId: 'daycare-modal-container',
    open: () => {
      let open = true;
      const ui = new DayCareModalUI(new DayCareManager(), 'overworld-hud-container');
      ui.open({
        onClose: () => { open = false; },
        onDeposit: () => false, onWithdraw: () => null, onCollectEgg: () => null,
        getPlayerMoney: () => 500, getPlayerParty: () => party(),
      });
      return { isOpen: () => open && ui.isOpen() };
    } },
  { label: 'Kurt forge', containerId: 'overworld-hud-container', dialogId: 'kurt-crafting-container',
    open: () => {
      let open = true;
      new KurtCraftingModalUI('overworld-hud-container', {
        getApricornCount: () => 1, onSubmitOrder: () => {}, onClose: () => { open = false; },
      });
      return { isOpen: () => open };
    } },
  { label: 'Pokédex', containerId: 'modal-container', dialogId: 'pokedex-modal',
    open: () => {
      const sm = makeStartMenu();
      sm.openPokedex();
      return {
        isOpen: () => document.getElementById('pokedex-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    } },
  { label: 'Trainer Card', containerId: 'modal-container', dialogId: 'trainer-card-modal',
    open: () => {
      const sm = makeStartMenu();
      sm.openTrainerCard();
      return {
        isOpen: () => document.getElementById('trainer-card-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    } },
  { label: 'Contest Leaderboard & Stadium', containerId: 'modal-container', dialogId: 'bug-contest-leaderboard-modal',
    open: () => {
      const sm = makeStartMenu();
      sm.openBugContestLeaderboard();
      return {
        isOpen: () => document.getElementById('bug-contest-leaderboard-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    } },
  { label: 'Save Confirm', containerId: 'modal-container', dialogId: 'save-confirm-modal',
    open: () => {
      const sm = makeStartMenu();
      sm.openSaveConfirm();
      return {
        isOpen: () => document.getElementById('save-confirm-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    } },
  { label: 'Settings', containerId: 'modal-container', dialogId: 'settings-modal',
    open: () => {
      const sm = makeStartMenu();
      sm.openSettings();
      return {
        isOpen: () => document.getElementById('settings-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    } },
  { label: 'Move Replacement', containerId: 'modal-container', dialogId: 'move-replacement-card',
    open: () => {
      let open = true;
      const ui = new MoveReplacementModalUI('modal-container');
      void ui.open(fourMoveMon(), sampleNewMove).then(() => { open = false; });
      return { isOpen: () => open && document.getElementById('move-replacement-card') !== null };
    } },
  { label: 'Radio Tower Quiz', containerId: 'modal-container', dialogId: 'radio-tower-quiz-container',
    open: () => {
      const ui = new RadioTowerQuizUI('modal-container');
      ui.open({ onComplete: () => {}, onClose: () => {} });
      return ui;
    } },
  ...['goldenrod_dept_store_1f', 'celadon_dept_store_1f'].map((mapId): Case => ({
    label: `Dept Store Elevator (${mapId})`, containerId: 'modal-container', dialogId: 'dept-store-elevator-container',
    open: () => {
      const ui = new DeptStoreElevatorUI('modal-container');
      ui.open({ currentMapId: mapId, onSelectFloor: () => {}, onClose: () => {} });
      return ui;
    },
  })),
  { label: 'Unown Words', containerId: 'modal-container', dialogId: 'unown-words-modal',
    open: () => {
      const ui = new UnownWordsModalUI('modal-container');
      ui.open('ESCAPE');
      return ui;
    } },
  { label: 'Diploma', containerId: 'modal-container', dialogId: 'diploma-modal',
    open: () => {
      const ui = new DiplomaModalUI('modal-container');
      ui.open({ playerName: 'GOLD', playTimeSeconds: 600, showPage2: true });
      return ui;
    } },
  { label: 'Ruins Puzzle', containerId: 'overworld-hud-container', dialogId: 'ruins-puzzle-modal',
    open: () => {
      const ui = new RuinsPuzzleModalUI('overworld-hud-container');
      ui.open({ onSolve: () => {}, onClose: () => {} }, 'kabuto');
      return ui;
    } },
  { label: 'Bug Contest Swap', containerId: 'modal-container', dialogId: 'bug-contest-swap-modal-container',
    open: () => {
      let open = true;
      new BugContestSpecimenSwapModal('modal-container', {
        currentSpecimen: PokemonFactory.create('caterpie', 7),
        newCatch: PokemonFactory.create('scyther', 13),
        ballsRemaining: 10,
        timeRemainingSec: 600,
        onDecision: () => { open = false; },
      });
      return { isOpen: () => open };
    } },
  { label: 'Battle Learn-Move Forget', containerId: 'modal-container', dialogId: 'move-learn-modal',
    open: (doc) => {
      const host = doc.getElementById('modal-container')!;
      void BattleMoveMenuAndForgetModal.promptMoveForget(host, null, fourMoveMon(), sampleNewMove);
      return { isOpen: () => host.querySelector('#move-learn-modal') !== null };
    } },
  { label: 'Evolution Scene', containerId: 'modal-container', dialogId: 'evolution-scene-modal',
    open: () => {
      const ui = new EvolutionSceneUI('modal-container');
      let done = false;
      void ui.play(PokemonFactory.create('cyndaquil', 14), 'quilava', { autoAdvance: false }).then(() => { done = true; });
      return { isOpen: () => !done && document.getElementById('evolution-scene-modal') !== null };
    } },
  { label: 'Bug Report Modal', containerId: 'overworld-hud-container', dialogId: 'github-report-modal-card',
    open: (doc) => {
      const overlay = doc.getElementById('overworld-hud-container')!;
      mountGitHubReportButton({
        uiOverlay: overlay,
        mapManager: { getCurrentMap: () => ({ id: 'new_bark_town' }) } as any,
        player: { x: 5, y: 5, direction: 'DOWN' } as any,
        getGameState: () => 'OVERWORLD',
        inventory: inventory(),
        playerParty: party(),
      });
      const btn = overlay.querySelector('#github-report-issue-btn') as unknown as { focus?: () => void; click: () => void };
      btn.click();
      return { isOpen: () => overlay.querySelector('#github-report-modal-card') !== null };
    } },
  { label: 'Naming (mandatory rival prompt — confirm returns focus)', containerId: 'overworld-hud-container', dialogId: 'rival-naming-card',
    noEscapeClose: true,
    open: () => {
      const ui = new NamingModalUI('overworld-hud-container');
      ui.open({ onConfirm: () => {} }, 'SILVER');
      return { isOpen: () => ui.isOpen(), closeAlternative: () => { ui.confirm(); } };
    } },
];

describe('HTML modals: dialog name, focus in, Escape closes, focus returns', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'] & { activeElement?: MockElement | null };
  let keyListeners: Function[];

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc as typeof doc;
    keyListeners = env.keyListeners;
    doc.activeElement = doc.body;
    (MockElement.prototype as unknown as { focus: () => void }).focus = function (this: MockElement) {
      doc.activeElement = this;
    };
    const create = doc.createElement.bind(doc);
    doc.createElement = ((tag: string) => {
      const el = create(tag) as MockElement & { dataset: Record<string, string> };
      el.dataset = {};
      return el;
    }) as typeof doc.createElement;
    (globalThis.window as { innerWidth?: number }).innerWidth = 1280;
    createMockContainer('modal-container', doc);
    createMockContainer('overworld-hud-container', doc);
  });

  it.each(CASES)('$label', (c) => {
    const container = doc.getElementById(c.containerId)!;
    const opener = doc.createElement('button') as MockElement;
    opener.id = 'opener';
    doc.body.appendChild(opener);
    (opener as unknown as { focus: () => void }).focus();
    expect(doc.activeElement).toBe(opener);

    const ui = c.open(doc as unknown as Document & { activeElement?: MockElement | null });
    expect(ui.isOpen()).toBe(true);

    const root = container.querySelector(`#${c.dialogId}`)!;
    const dialog = root.getAttribute('role') === 'dialog'
      ? root
      : (root.querySelector('.ruins-puzzle-card') ?? root.querySelector('[role="dialog"]') ?? root);
    expect(dialog, 'dialog root rendered').not.toBeNull();
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog.getAttribute('aria-labelledby') ?? '';
    const named = labelledBy
      ? container.querySelector(`#${labelledBy}`)?.textContent?.trim()
      : dialog.getAttribute('aria-label');
    expect(named, 'accessible name').toBeTruthy();

    const inside = (el: MockElement | null | undefined): boolean => {
      for (let cur = el ?? null; cur; cur = cur.parent) if (cur === dialog) return true;
      return false;
    };
    expect(inside(doc.activeElement), 'focus moved inside the dialog').toBe(true);

    if (c.noEscapeClose) {
      ui.closeAlternative?.();
      expect(ui.isOpen(), 'closed via alternative action').toBe(false);
      expect(doc.activeElement, 'focus returns to opener').toBe(opener);
      return;
    }

    const evt = { key: 'Escape', code: 'Escape', preventDefault() {}, stopPropagation() {}, target: doc.body };
    if (ui.closeWithEscape) {
      ui.closeWithEscape(evt);
    } else {
      for (const fn of [...keyListeners]) fn(evt);
    }

    expect(ui.isOpen(), 'Escape closes').toBe(false);
    expect(doc.activeElement, 'focus returns to opener').toBe(opener);
  });
});
