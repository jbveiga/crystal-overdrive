import { vi, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { showReleaseConfirmModal } from '../../src/ui/box/BoxStylesAndReleaseModal';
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
import { SlotMachineUI } from '../../src/ui/SlotMachineUI';
import { CardFlipUI } from '../../src/ui/CardFlipUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import type { SavePreview } from '../../src/types/game';
import { MockDocument, MockElement, installMockDomGlobals, createMockContainer } from '../helpers/MockDomEnv';

import { type FocusableMockDoc, makeInventory, makeParty, makeFourMoveMon, sampleNewMove, makeStartMenu, makeTitleScreen, type ModalCase } from './modalA11yHelpers';

export const MODAL_CASES: ModalCase[] = [
  {
    label: 'Party Management',
    sourceFile: 'src/ui/PartyManagementUI.ts',
    containerId: 'modal-container',
    dialogId: 'party-management-modal',
    open: () => {
      const ui = new PartyManagementUI('modal-container', makeParty(), undefined, makeInventory());
      ui.open();
      return ui;
    },
  },
  {
    label: 'Bag & Mart',
    sourceFile: 'src/ui/BagAndMartUI.ts',
    containerId: 'modal-container',
    dialogId: 'bag-modal',
    open: () => {
      const ui = new BagAndMartUI('modal-container', makeInventory(), makeParty());
      ui.open('ITEMS');
      return ui;
    },
  },
  {
    label: 'PC Box Management',
    sourceFile: 'src/ui/BoxManagementUI.ts',
    containerId: 'modal-container',
    dialogId: 'box-management-card',
    open: () => {
      const ui = new BoxManagementUI('modal-container');
      ui.open(makeParty(), new BoxManager());
      return ui;
    },
  },
  {
    label: 'PC Box Release Confirm',
    sourceFile: 'src/ui/box/BoxStylesAndReleaseModal.ts',
    containerId: 'modal-container',
    dialogId: 'release-confirm-card',
    open: (doc) => {
      let open = true;
      const host = doc.getElementById('modal-container')!;
      showReleaseConfirmModal({
        rootElement: host as any,
        pkmn: PokemonFactory.create('sentret', 4),
        onCancel: () => {
          open = false;
        },
        onConfirm: () => {
          open = false;
        },
      });
      return {
        isOpen: () => open && doc.getElementById('release-confirm-card') !== null,
      };
    },
  },
  {
    label: 'Day-Care',
    sourceFile: 'src/ui/DayCareModalUI.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'daycare-modal-container',
    open: () => {
      let open = true;
      const ui = new DayCareModalUI(new DayCareManager(), 'overworld-hud-container');
      ui.open({
        onClose: () => {
          open = false;
        },
        onDeposit: () => false,
        onWithdraw: () => null,
        onCollectEgg: () => null,
        getPlayerMoney: () => 500,
        getPlayerParty: () => makeParty(),
      });
      return { isOpen: () => open && ui.isOpen() };
    },
  },
  {
    label: 'Kurt Crafting',
    sourceFile: 'src/ui/KurtCraftingModalUI.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'kurt-crafting-container',
    open: () => {
      let open = true;
      new KurtCraftingModalUI('overworld-hud-container', {
        getApricornCount: () => 1,
        onSubmitOrder: () => {},
        onClose: () => {
          open = false;
        },
      });
      return { isOpen: () => open };
    },
  },
  {
    label: 'Mission Log',
    sourceFile: 'src/ui/MissionLogUI.ts',
    containerId: 'modal-container',
    dialogId: 'mission-log-card',
    open: () => {
      const ui = new MissionLogUI('modal-container', new MissionManager());
      ui.open('ALL');
      return ui;
    },
  },
  {
    label: 'Town Map',
    sourceFile: 'src/ui/TownMapUI.ts',
    containerId: 'modal-container',
    dialogId: 'town-map-card',
    open: () => {
      const ui = new TownMapUI({ containerId: 'modal-container' });
      ui.open('new_bark_town', ['new_bark_town']);
      return ui;
    },
  },
  {
    label: 'Pokédex',
    sourceFile: 'src/ui/start-menu/StartMenuDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'pokedex-modal',
    open: (doc) => {
      const sm = makeStartMenu();
      sm.openPokedex();
      return {
        isOpen: () => doc.getElementById('pokedex-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    },
  },
  {
    label: 'Trainer Card',
    sourceFile: 'src/ui/start-menu/StartMenuDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'trainer-card-modal',
    open: (doc) => {
      const sm = makeStartMenu();
      sm.openTrainerCard();
      return {
        isOpen: () => doc.getElementById('trainer-card-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    },
  },
  {
    label: 'Contest Leaderboard',
    sourceFile: 'src/ui/start-menu/StartMenuDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'bug-contest-leaderboard-modal',
    open: (doc) => {
      const sm = makeStartMenu();
      sm.openBugContestLeaderboard();
      return {
        isOpen: () => doc.getElementById('bug-contest-leaderboard-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    },
  },
  {
    label: 'Save Confirm',
    sourceFile: 'src/ui/start-menu/StartMenuDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'save-confirm-modal',
    open: (doc) => {
      const sm = makeStartMenu();
      sm.openSaveConfirm();
      return {
        isOpen: () => doc.getElementById('save-confirm-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    },
  },
  {
    label: 'Settings',
    sourceFile: 'src/ui/start-menu/StartMenuDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'settings-modal',
    open: (doc) => {
      const sm = makeStartMenu();
      sm.openSettings();
      return {
        isOpen: () => doc.getElementById('settings-modal')?.style.display === 'flex',
        closeWithEscape: (evt) => sm.handleKeyDown(evt as KeyboardEvent),
      };
    },
  },
  {
    label: 'Move Replacement',
    sourceFile: 'src/ui/MoveReplacementModalUI.ts',
    containerId: 'modal-container',
    dialogId: 'move-replacement-card',
    open: (doc) => {
      let open = true;
      const ui = new MoveReplacementModalUI('modal-container');
      void ui.open(makeFourMoveMon(), sampleNewMove).then(() => {
        open = false;
      });
      return { isOpen: () => open && doc.getElementById('move-replacement-card') !== null };
    },
  },
  {
    label: 'Battle Move Forget',
    sourceFile: 'src/ui/battle/BattleMoveMenuAndForgetModal.ts',
    containerId: 'modal-container',
    dialogId: 'move-learn-modal',
    open: (doc) => {
      const host = doc.getElementById('modal-container')!;
      void BattleMoveMenuAndForgetModal.promptMoveForget(host, null, makeFourMoveMon(), sampleNewMove);
      return { isOpen: () => host.querySelector('#move-learn-modal') !== null };
    },
  },
  {
    label: 'Radio Tower Quiz',
    sourceFile: 'src/ui/RadioTowerQuizUI.ts',
    containerId: 'modal-container',
    dialogId: 'radio-tower-quiz-container',
    customTabRerender: true,
    open: () => {
      const ui = new RadioTowerQuizUI('modal-container');
      ui.open({ onComplete: () => {}, onClose: () => {} });
      return ui;
    },
  },
  {
    label: 'Dept Store Elevator',
    sourceFile: 'src/ui/DeptStoreElevatorUI.ts',
    containerId: 'modal-container',
    dialogId: 'dept-store-elevator-container',
    open: () => {
      const ui = new DeptStoreElevatorUI('modal-container');
      ui.open({ currentMapId: 'goldenrod_dept_store_1f', onSelectFloor: () => {}, onClose: () => {} });
      return ui;
    },
  },
  {
    label: 'Unown Words',
    sourceFile: 'src/ui/UnownWordsModalUI.ts',
    containerId: 'modal-container',
    dialogId: 'unown-words-modal',
    open: () => {
      const ui = new UnownWordsModalUI('modal-container');
      ui.open('ESCAPE');
      return ui;
    },
  },
  {
    label: 'Diploma',
    sourceFile: 'src/ui/DiplomaModalUI.ts',
    containerId: 'modal-container',
    dialogId: 'diploma-modal',
    open: () => {
      const ui = new DiplomaModalUI('modal-container');
      ui.open({ playerName: 'GOLD', playTimeSeconds: 600, showPage2: true });
      return ui;
    },
  },
  {
    label: 'Ruins Puzzle',
    sourceFile: 'src/ui/RuinsPuzzleModalUI.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'ruins-puzzle-modal',
    open: () => {
      const ui = new RuinsPuzzleModalUI('overworld-hud-container');
      ui.open({ onSolve: () => {}, onClose: () => {} }, 'kabuto');
      return ui;
    },
  },
  {
    label: 'Bug Contest Swap',
    sourceFile: 'src/ui/BugContestSpecimenSwapModal.ts',
    containerId: 'modal-container',
    dialogId: 'bug-contest-swap-modal-container',
    open: () => {
      let open = true;
      new BugContestSpecimenSwapModal('modal-container', {
        currentSpecimen: PokemonFactory.create('caterpie', 7),
        newCatch: PokemonFactory.create('scyther', 13),
        ballsRemaining: 10,
        timeRemainingSec: 600,
        onDecision: () => {
          open = false;
        },
      });
      return { isOpen: () => open };
    },
  },
  {
    label: 'Evolution Scene',
    sourceFile: 'src/ui/EvolutionSceneUI.ts',
    containerId: 'modal-container',
    dialogId: 'evolution-scene-modal',
    open: (doc) => {
      const ui = new EvolutionSceneUI('modal-container');
      let done = false;
      void ui.play(PokemonFactory.create('cyndaquil', 14), 'quilava', { autoAdvance: false }).then(() => {
        done = true;
      });
      return { isOpen: () => !done && doc.getElementById('evolution-scene-modal') !== null };
    },
  },
  {
    label: 'Bug Report Modal',
    sourceFile: 'src/ui/BugReportModal.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'github-report-modal-card',
    open: (doc) => {
      const overlay = doc.getElementById('overworld-hud-container')!;
      mountGitHubReportButton({
        uiOverlay: overlay as any,
        mapManager: { getCurrentMap: () => ({ id: 'new_bark_town' }) } as any,
        player: { x: 5, y: 5, direction: 'DOWN' } as any,
        getGameState: () => 'OVERWORLD',
        inventory: makeInventory(),
        playerParty: makeParty(),
      });
      const btn = overlay.querySelector('#github-report-issue-btn') as any;
      btn.click();
      return { isOpen: () => overlay.querySelector('#github-report-modal-card') !== null };
    },
  },
  {
    label: 'Naming Modal',
    sourceFile: 'src/ui/NamingModalUI.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'rival-naming-card',
    nonCancellable: true,
    open: () => {
      const ui = new NamingModalUI('overworld-hud-container');
      ui.open({ onConfirm: () => {} }, 'SILVER');
      return { isOpen: () => ui.isOpen(), closeAlternative: () => ui.confirm() };
    },
  },
  {
    label: 'Slot Machine',
    sourceFile: 'src/ui/SlotMachineUI.ts',
    containerId: 'modal-container',
    dialogId: 'slot-machine-dialog',
    flushTimers: true,
    open: () => {
      const ui = new SlotMachineUI('modal-container');
      ui.open({ lucky: false, getCoins: () => 100, setCoins: () => {}, onClose: () => {} });
      return {
        isOpen: () => ui.isOpen(),
        closeAlternative: () => ui.requestClose(),
      };
    },
  },
  {
    label: 'Card Flip',
    sourceFile: 'src/ui/CardFlipUI.ts',
    containerId: 'modal-container',
    dialogId: 'card-flip-dialog',
    flushTimers: true,
    open: () => {
      const ui = new CardFlipUI('modal-container');
      ui.open({ getCoins: () => 100, setCoins: () => {}, onClose: () => {} });
      return {
        isOpen: () => ui.isOpen(),
        closeAlternative: () => ui.requestClose(),
      };
    },
  },
  {
    label: 'Pokégear Modal',
    sourceFile: 'src/ui/OverworldHUDTemplate.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'pokegear-modal',
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.openPokegear();
      return {
        isOpen: () => hud.isPokegearOpen(),
        closeAlternative: () => hud.closePokegear(),
      };
    },
  },
  {
    label: 'Pokémon Trade Cutscene',
    sourceFile: 'src/ui/hud/OverworldCutsceneAndPokegearModals.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'pokemon-trade-overlay',
    skipEscape: true,
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playTradeAnimation({
        givenSpeciesId: 'bellsprout',
        givenName: 'BELLSPROUT',
        receivedSpeciesId: 'onix',
        receivedName: 'ROCKY',
        traderName: 'KYLE',
      });
      return {
        isOpen: () => doc.getElementById('pokemon-trade-overlay')?.style.display === 'flex',
      };
    },
  },
  {
    label: 'Field Rest Overlay',
    sourceFile: 'src/ui/hud/OverworldCutsceneAndPokegearModals.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'field-rest-overlay',
    skipEscape: true,
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playFieldRestAnimation();
      return {
        isOpen: () => doc.getElementById('field-rest-overlay')?.style.display === 'block',
      };
    },
  },
  {
    label: 'Pokécenter Heal Overlay',
    sourceFile: 'src/ui/hud/OverworldCutsceneAndPokegearModals.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'pokecenter-heal-overlay',
    skipEscape: true,
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.playHealingAnimation(2);
      return {
        isOpen: () => doc.getElementById('pokecenter-heal-overlay')?.style.display === 'flex',
      };
    },
  },
  {
    label: 'Starter Choice Modal',
    sourceFile: 'src/ui/hud/OverworldCutsceneAndPokegearModals.ts',
    containerId: 'overworld-hud-container',
    dialogId: 'starter-choice-modal',
    flushTimers: true,
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      hud.openStarterChoiceModal(
        { id: 'cyndaquil', name: 'CYNDAQUIL', type: 'FIRE', description: 'Fire Mouse Pokémon' } as any,
        () => {},
        () => {}
      );
      return {
        isOpen: () => doc.getElementById('starter-choice-modal')?.style.display === 'flex',
      };
    },
  },
  {
    label: 'Kyle Trade Confirm',
    sourceFile: 'src/ui/OverworldModalRegistry.ts',
    containerId: 'body',
    dialogId: 'kyle-trade-confirm-modal',
    open: (doc) => {
      const hud = new OverworldHUD('overworld-hud-container');
      const registry = new OverworldModalRegistry({
        containerId: 'modal-container',
        dayCareManager: { getSlot: () => null, getAllSlots: () => [] },
        bugContestManager: {
          getTopLeaderboard: () => [],
          getPersonalBestRecord: () => null,
          state: { isActive: false, ballsRemaining: 20, timeRemainingSec: 1200, bestCaughtPokemon: null },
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
        inventory: makeInventory(),
        playerParty: makeParty(),
        storyFlags: new Set<string>(),
        visitedMaps: new Set<string>(),
        seenSpecies: new Set<string>(),
        playerName: 'GOLD',
        initialMapId: 'violet_kyles_house',
        getCaughtSpeciesSet: () => new Set<string>(),
        getPlayTimeSeconds: () => 120,
        getOverworldHUD: () => hud,
        getPartyUI: () => ({ isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() }),
        getBagUI: () => ({ isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() }),
        getMissionLogUI: () => ({ isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() }),
        getNamingModalUI: () => ({ isOpen: () => false, open: vi.fn(), hide: vi.fn(), close: vi.fn() }),
        saveCurrentGame: vi.fn(),
        launchStadiumChallenge: vi.fn(),
        cyclePlayerSpeed: () => 1,
        cycleBattleSpeed: () => 1,
        setBattleSpeed: vi.fn(),
        cycleTextSpeed: () => 'MID',
        setTextSpeed: vi.fn(),
      });
      registry.openKyleTradeModal({ onConfirm: () => {}, onCancel: () => {} });
      return {
        isOpen: () => doc.getElementById('kyle-trade-confirm-modal') !== null,
      };
    },
  },
  {
    label: 'Title Overwrite Modal',
    sourceFile: 'src/ui/title/TitleScreenDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'title-overwrite-modal',
    open: (doc) => {
      makeTitleScreen(doc);
      (doc.getElementById('title-unlock-gate') as any)?.click();
      const trigger = doc.getElementById('title-opt-new-game') as any;
      trigger?.focus();
      trigger?.click();
      return {
        isOpen: () => doc.getElementById('title-overwrite-modal')?.style.display === 'flex',
        expectedOpener: () => trigger,
      };
    },
  },
  {
    label: 'Title Options Modal',
    sourceFile: 'src/ui/title/TitleScreenDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'title-options-modal',
    open: (doc) => {
      makeTitleScreen(doc);
      (doc.getElementById('title-unlock-gate') as any)?.click();
      const trigger = doc.getElementById('title-opt-options') as any;
      trigger?.focus();
      trigger?.click();
      return {
        isOpen: () => doc.getElementById('title-options-modal')?.style.display === 'flex',
        expectedOpener: () => trigger,
      };
    },
  },
  {
    label: 'Title Save Data Modal',
    sourceFile: 'src/ui/title/TitleScreenDomSetup.ts',
    containerId: 'modal-container',
    dialogId: 'title-save-modal',
    open: (doc) => {
      makeTitleScreen(doc);
      (doc.getElementById('title-unlock-gate') as any)?.click();
      const trigger = doc.getElementById('title-opt-save-data') as any;
      trigger?.focus();
      trigger?.click();
      return {
        isOpen: () => doc.getElementById('title-save-modal')?.style.display === 'flex',
        expectedOpener: () => trigger,
      };
    },
  },
];

