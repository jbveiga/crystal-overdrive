import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { RuinsPuzzleModalUI } from '../../src/ui/RuinsPuzzleModalUI';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { DeptStoreElevatorUI } from '../../src/ui/DeptStoreElevatorUI';
import { RadioTowerQuizUI } from '../../src/ui/RadioTowerQuizUI';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { IntroSequenceUI } from '../../src/ui/IntroSequenceUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

interface ParsedCssRule {
  selector: string;
  declarations: Record<string, string>;
}

const INDEX_HTML_PATH = path.resolve(__dirname, '../../index.html');
const BUG_REPORT_MODAL_PATH = path.resolve(__dirname, '../../src/ui/BugReportModal.ts');

function extractBugButtonHideRule(indexHtml: string): ParsedCssRule {
  const styleMatch = indexHtml.match(/<style>([\s\S]*?)<\/style>/i);
  if (!styleMatch) throw new Error('No <style> block found in index.html');
  const cssWithoutComments = styleMatch[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const ruleRegex = /([^{}]*#github-report-issue-btn[^{}]*)\{([^}]*)\}/g;
  const match = ruleRegex.exec(cssWithoutComments);
  if (!match) {
    throw new Error('No CSS rule targeting #github-report-issue-btn found in index.html');
  }
  const declarations: Record<string, string> = {};
  for (const decl of match[2].split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (prop) declarations[prop] = val;
  }
  return {
    selector: match[1].trim().replace(/\s+/g, ' '),
    declarations,
  };
}

/**
 * Serializes a MockElement's inline style object into a browser-like style attribute string
 * so attribute selectors like [style*="display: none"] match live style.display mutations.
 */
function serializeInlineStyle(el: MockElement): string {
  const styleObj = el.style as unknown as Record<string, unknown>;
  const parts: string[] = [];
  for (const key of Object.keys(styleObj)) {
    if (key === 'cssText' || key === 'setProperty') continue;
    const val = styleObj[key];
    if (typeof val !== 'string' || val === '') continue;
    const kebab = key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
    parts.push(`${kebab}: ${val}`);
  }
  return parts.join('; ');
}

function matchesSimpleNegatedItem(el: MockElement, item: string): boolean {
  const trimmed = item.trim();
  const attrContainsMatch = trimmed.match(/^\[([a-z0-9_-]+)\*="([^"]*)"(?:\s+([iI]))?\]$/);
  if (attrContainsMatch) {
    const [, attrName, needle, flag] = attrContainsMatch;
    const rawValue =
      attrName.toLowerCase() === 'style'
        ? serializeInlineStyle(el)
        : el.attributes[attrName] ?? el.attributes[attrName.toLowerCase()] ?? '';
    if (flag) return rawValue.toLowerCase().includes(needle.toLowerCase());
    return rawValue.includes(needle);
  }
  const boolAttrMatch = trimmed.match(/^\[([a-z0-9_-]+)\]$/);
  if (boolAttrMatch) {
    const attrName = boolAttrMatch[1];
    return attrName in el.attributes || attrName.toLowerCase() in el.attributes;
  }
  if (/^[a-z0-9_-]+$/i.test(trimmed)) {
    return el.tagName.toLowerCase() === trimmed.toLowerCase();
  }
  throw new Error(`Unsupported selector term inside :not(): "${trimmed}"`);
}

function splitTopLevelCommas(list: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      items.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  items.push(list.slice(start).trim());
  return items;
}

/**
 * Evaluates the real CSS rule `#modal-container:has(> :not(...)) ~ #github-report-issue-btn`
 * parsed from index.html against the live MockDocument DOM tree.
 */
function doesHideRuleMatch(rule: ParsedCssRule, doc: MockDocument): boolean {
  const parsed = rule.selector.match(
    /^#modal-container:has\(\s*>\s*:not\((.*)\)\s*\)\s*~\s*#github-report-issue-btn$/
  );
  if (!parsed) {
    throw new Error(`Unexpected hide-rule selector shape: "${rule.selector}"`);
  }
  const negatedTerms = splitTopLevelCommas(parsed[1]);
  const modalContainer = doc.getElementById('modal-container');
  const bugBtn = doc.getElementById('github-report-issue-btn');
  if (!modalContainer || !bugBtn) return false;
  if (!modalContainer.parent || modalContainer.parent !== bugBtn.parent) return false;

  const siblings = modalContainer.parent.children;
  const modalIdx = siblings.indexOf(modalContainer);
  const btnIdx = siblings.indexOf(bugBtn);
  if (modalIdx < 0 || btnIdx <= modalIdx) return false;

  return modalContainer.children.some(
    (child) => !negatedTerms.some((term) => matchesSimpleNegatedItem(child, term))
  );
}

function getEffectiveButtonState(
  rule: ParsedCssRule,
  doc: MockDocument
): { display: string; pointerEvents: string; ruleMatched: boolean } {
  const bugBtn = doc.getElementById('github-report-issue-btn');
  if (!bugBtn) throw new Error('#github-report-issue-btn is not mounted');
  const ruleMatched = doesHideRuleMatch(rule, doc);
  const displayRule = rule.declarations['display'] || '';
  const peRule = rule.declarations['pointer-events'] || '';
  return {
    ruleMatched,
    display:
      ruleMatched && displayRule.includes('!important')
        ? displayRule.replace(/\s*!important\s*/i, '').trim()
        : bugBtn.style.display,
    pointerEvents:
      ruleMatched && peRule.includes('!important')
        ? peRule.replace(/\s*!important\s*/i, '').trim()
        : bugBtn.style.pointerEvents,
  };
}

function createSampleInventory(): BagInventory {
  return {
    money: 3000,
    badges: ['zephyr'],
    items: { potion: 3 },
    balls: { 'poke-ball': 5 },
    keyItems: [],
    tms: ['tm01'],
    berries: { 'oran-berry': 1 },
    apricorns: { 'red-apricorn': 2 },
  };
}

describe('BUG report button visibility when modals in #modal-container are open', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf-8');
  const bugReportSource = fs.readFileSync(BUG_REPORT_MODAL_PATH, 'utf-8');
  const hideRule = extractBugButtonHideRule(indexHtml);

  let doc: MockDocument;
  let uiOverlay: MockElement;
  let modalContainer: MockElement;
  let startMenuUI: StartMenuUI;
  let bagUI: BagAndMartUI;
  let partyUI: PartyManagementUI;
  let missionLogUI: MissionLogUI;
  let inventory: BagInventory;
  let party: ReturnType<typeof PokemonFactory.create>[];

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    const patchDomNode = (el: MockElement) => {
      const anyEl = el as unknown as Record<string, unknown>;
      if (anyEl.__bugBtnPatched) return;
      anyEl.__bugBtnPatched = true;
      if (!anyEl.dataset) anyEl.dataset = {};
      if (typeof anyEl.removeEventListener !== 'function') anyEl.removeEventListener = () => {};
      if (typeof anyEl.focus !== 'function') anyEl.focus = () => {};
      if (typeof anyEl.blur !== 'function') anyEl.blur = () => {};
      if (typeof anyEl.scrollIntoView !== 'function') anyEl.scrollIntoView = () => {};
      if (!Object.getOwnPropertyDescriptor(el, 'parentNode')) {
        Object.defineProperty(el, 'parentNode', {
          get: () => el.parent,
          configurable: true,
        });
      }
      if (typeof anyEl.removeChild !== 'function') {
        anyEl.removeChild = (child: MockElement) => {
          child.remove();
          return child;
        };
      }
      const origAppendChild = el.appendChild.bind(el);
      el.appendChild = (child: MockElement) => {
        patchDomNode(child);
        return origAppendChild(child);
      };
      const origClick = el.click.bind(el);
      el.click = () => {
        const evt = {
          currentTarget: el,
          target: el,
          stopPropagation: () => {},
          preventDefault: () => {},
        };
        if (typeof anyEl.onclick === 'function') {
          (anyEl.onclick as (e: unknown) => void)(evt);
        }
        origClick();
      };
    };
    const originalCreateElement = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      const el = originalCreateElement(tag);
      patchDomNode(el);
      return el;
    };
    uiOverlay = createMockContainer('ui-overlay', doc);
    modalContainer = createMockContainer('modal-container', doc);
    patchDomNode(uiOverlay);
    patchDomNode(modalContainer);
    uiOverlay.appendChild(modalContainer);

    inventory = createSampleInventory();
    party = [PokemonFactory.create('cyndaquil', 12), PokemonFactory.create('pidgey', 8)];

    bagUI = new BagAndMartUI('modal-container', inventory, party);
    partyUI = new PartyManagementUI('modal-container', party);
    missionLogUI = new MissionLogUI('modal-container', new MissionManager());

    startMenuUI = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => inventory.money,
        getBadges: () => inventory.badges,
        getPartyCount: () => party.length,
        getCaughtCount: () => 2,
        getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey']),
        getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'totodile']),
        getPlayTimeSeconds: () => 3600,
        getMapName: () => 'Violet City',
        getBugContestLeaderboard: () => [],
      },
      {
        onOpenParty: () => partyUI.open(),
        onOpenBag: () => bagUI.open('ITEMS'),
        onOpenPokegear: vi.fn(),
        onOpenMissions: () => missionLogUI.open(),
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );

    mountGitHubReportButton({
      uiOverlay: uiOverlay as unknown as HTMLElement,
      mapManager: { getCurrentMap: () => ({ id: 'violet_city' }) } as any,
      player: { x: 10, y: 8, direction: 'down' } as any,
      getGameState: () => 'OVERWORLD',
      inventory,
      playerParty: party,
    });
  });

  it('defines a pure CSS sibling rule in index.html with zero polling, timers, or MutationObservers', () => {
    // Verify sibling order in real index.html
    const uiOverlayIdx = indexHtml.indexOf('id="ui-overlay"');
    const modalIdx = indexHtml.indexOf('id="modal-container"');
    expect(uiOverlayIdx).toBeGreaterThan(-1);
    expect(modalIdx).toBeGreaterThan(uiOverlayIdx);

    // Verify rule declarations override inline display/pointer-events on #github-report-issue-btn
    expect(hideRule.declarations['display']).toMatch(/^none\s*!important$/i);
    expect(hideRule.declarations['pointer-events']).toMatch(/^none\s*!important$/i);

    // Verify no polling, timers, or MutationObserver in BugReportModal.ts
    expect(bugReportSource).not.toMatch(/setInterval|setTimeout|requestAnimationFrame|MutationObserver/);
    expect(indexHtml).not.toMatch(/github-report-issue-btn.*(?:setInterval|MutationObserver)/);
  });

  it('keeps the BUG button visible and clickable on the overworld even with closed persistent modals mounted', () => {
    // Persistent modals are already mounted in #modal-container with display: none
    expect(modalContainer.children.length).toBeGreaterThanOrEqual(9);
    for (const child of modalContainer.children) {
      expect(child.style.display).toBe('none');
    }

    const state = getEffectiveButtonState(hideRule, doc);
    expect(state.ruleMatched).toBe(false);
    expect(state.display).toBe('flex');
    expect(state.pointerEvents).toBe('auto');

    // Clicking the button opens the GitHub diagnostic card without hiding the button
    const bugBtn = doc.getElementById('github-report-issue-btn')!;
    bugBtn.click();
    expect(doc.getElementById('github-report-modal-card')).toBeTruthy();
    const afterClick = getEffectiveButtonState(hideRule, doc);
    expect(afterClick.ruleMatched).toBe(false);
    expect(afterClick.display).toBe('flex');
    expect(afterClick.pointerEvents).toBe('auto');
  });

  interface ModalVariantCase {
    name: string;
    kind: 'persistent' | 'ephemeral';
    modalId: string;
    open: () => void;
    close: () => void;
  }

  const buildModalTable = (): ModalVariantCase[] => {
    let boxUI: BoxManagementUI | null = null;
    let townMapUI: TownMapUI | null = null;
    let ruinsUI: RuinsPuzzleModalUI | null = null;
    let dayCareUI: DayCareModalUI | null = null;
    let elevatorUI: DeptStoreElevatorUI | null = null;
    let quizUI: RadioTowerQuizUI | null = null;
    let moveReplaceUI: MoveReplacementModalUI | null = null;
    let evoUI: EvolutionSceneUI | null = null;
    let titleUI: TitleScreenUI | null = null;
    let introUI: IntroSequenceUI | null = null;

    const getStartMenuBtn = (id: string) => {
      const btn = doc.getElementById(id);
      if (!btn) throw new Error(`Missing button #${id}`);
      return btn;
    };

    const escapeKey = (target: { handleKeyDown: (e: KeyboardEvent) => boolean }) => {
      target.handleKeyDown({
        code: 'Escape',
        key: 'Escape',
        preventDefault: () => {},
        stopPropagation: () => {},
      } as unknown as KeyboardEvent);
    };

    return [
      {
        name: 'Start Menu drawer',
        kind: 'persistent',
        modalId: 'start-menu-panel',
        open: () => startMenuUI.open(),
        close: () => getStartMenuBtn('start-opt-cancel').click(),
      },
      {
        name: 'Pokédex (via Start Menu button)',
        kind: 'persistent',
        modalId: 'pokedex-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-pokedex').click();
        },
        close: () => {
          getStartMenuBtn('close-pokedex-btn').click();
          // Back at Start Menu drawer — close it to return to overworld
          expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');
          getStartMenuBtn('start-opt-cancel').click();
        },
      },
      {
        name: 'Trainer Card (via Start Menu button)',
        kind: 'persistent',
        modalId: 'trainer-card-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-trainer').click();
        },
        close: () => {
          getStartMenuBtn('close-trainer-card-btn').click();
          expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');
          getStartMenuBtn('start-opt-cancel').click();
        },
      },
      {
        name: 'Bug Contest Leaderboard (via Trainer Card button)',
        kind: 'persistent',
        modalId: 'bug-contest-leaderboard-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-trainer').click();
          getStartMenuBtn('open-contest-leaderboard-btn').click();
        },
        close: () => {
          getStartMenuBtn('close-contest-leaderboard-btn').click();
          getStartMenuBtn('close-trainer-card-btn').click();
          getStartMenuBtn('start-opt-cancel').click();
        },
      },
      {
        name: 'Save Confirm (via Start Menu button)',
        kind: 'persistent',
        modalId: 'save-confirm-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-save').click();
        },
        close: () => {
          escapeKey(startMenuUI);
          expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');
          getStartMenuBtn('start-opt-cancel').click();
        },
      },
      {
        name: 'Settings (via Start Menu button)',
        kind: 'persistent',
        modalId: 'settings-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-settings').click();
        },
        close: () => {
          escapeKey(startMenuUI);
          expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');
          getStartMenuBtn('start-opt-cancel').click();
        },
      },
      {
        name: 'Bag (via Start Menu button)',
        kind: 'persistent',
        modalId: 'bag-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-bag').click();
        },
        close: () => getStartMenuBtn('close-bag-modal-btn').click(),
      },
      {
        name: 'Party (via Start Menu button)',
        kind: 'persistent',
        modalId: 'party-management-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-pokemon').click();
        },
        close: () => getStartMenuBtn('close-party-modal-btn').click(),
      },
      {
        name: 'Mission Log (via Start Menu button)',
        kind: 'persistent',
        modalId: 'mission-log-modal',
        open: () => {
          startMenuUI.open();
          getStartMenuBtn('start-opt-missions').click();
        },
        close: () => getStartMenuBtn('close-mission-log-btn').click(),
      },
      {
        name: 'Title Screen',
        kind: 'persistent',
        modalId: 'title-screen-root',
        open: () => {
          titleUI = new TitleScreenUI('modal-container', null);
          titleUI.show();
        },
        close: () => titleUI?.hide(),
      },
      {
        name: 'Intro Sequence',
        kind: 'persistent',
        modalId: 'intro-sequence-root',
        open: () => {
          introUI = new IntroSequenceUI('modal-container', { onComplete: vi.fn() });
          introUI.start();
        },
        close: () => introUI?.hide(),
      },
      {
        name: 'PC Box Management',
        kind: 'ephemeral',
        modalId: 'box-management-modal',
        open: () => {
          boxUI = new BoxManagementUI('modal-container');
          boxUI.open(party, new BoxManager(), { onClose: vi.fn() });
        },
        close: () => getStartMenuBtn('box-close-btn').click(),
      },
      {
        name: 'Town Map',
        kind: 'ephemeral',
        modalId: 'town-map-modal',
        open: () => {
          townMapUI = new TownMapUI({ containerId: 'modal-container' });
          townMapUI.open('violet_city', new Set(['violet_city']), []);
        },
        close: () => getStartMenuBtn('town-map-close-btn').click(),
      },
      {
        name: 'Ruins of Alph Puzzle',
        kind: 'ephemeral',
        modalId: 'ruins-puzzle-modal',
        open: () => {
          ruinsUI = new RuinsPuzzleModalUI('modal-container');
          ruinsUI.open({ onSolve: vi.fn(), onClose: vi.fn() }, 'kabuto');
        },
        close: () => getStartMenuBtn('ruins-puzzle-cancel-btn').click(),
      },
      {
        name: 'Day-Care',
        kind: 'ephemeral',
        modalId: 'daycare-modal-overlay',
        open: () => {
          dayCareUI = new DayCareModalUI(new DayCareManager(), 'modal-container');
          dayCareUI.open({
            onClose: vi.fn(),
            onDeposit: () => false,
            onWithdraw: () => null,
            onCollectEgg: () => null,
            getPlayerMoney: () => inventory.money,
            getPlayerParty: () => party,
          });
        },
        close: () => getStartMenuBtn('daycare-close-btn').click(),
      },
      {
        name: 'Dept Store Elevator',
        kind: 'ephemeral',
        modalId: 'dept-store-elevator-overlay',
        open: () => {
          elevatorUI = new DeptStoreElevatorUI('modal-container');
          elevatorUI.open({
            currentMapId: 'goldenrod_dept_store_1f',
            onSelectFloor: vi.fn(),
            onClose: vi.fn(),
          });
        },
        close: () => getStartMenuBtn('dept-elevator-close-btn').click(),
      },
      {
        name: 'Radio Tower Quiz',
        kind: 'ephemeral',
        modalId: 'radio-tower-quiz-overlay',
        open: () => {
          quizUI = new RadioTowerQuizUI('modal-container');
          quizUI.open({ onWin: vi.fn(), onLose: vi.fn(), onClose: vi.fn() });
        },
        close: () => getStartMenuBtn('radio-quiz-close-btn').click(),
      },
      {
        name: 'Bug Contest Specimen Swap',
        kind: 'ephemeral',
        modalId: 'bug-contest-swap-modal-overlay',
        open: () => {
          new BugContestSpecimenSwapModal('modal-container', {
            currentSpecimen: PokemonFactory.create('caterpie', 10),
            newCatch: PokemonFactory.create('scyther', 14),
            ballsRemaining: 15,
            timeRemainingSec: 900,
            onDecision: vi.fn(),
          });
        },
        close: () => getStartMenuBtn('btn-keep-current').click(),
      },
      {
        name: 'Kurt Apricorn Crafting',
        kind: 'ephemeral',
        modalId: 'kurt-crafting-modal-overlay',
        open: () => {
          new KurtCraftingModalUI('modal-container', {
            getApricornCount: () => 2,
            onSubmitOrder: vi.fn(),
            onClose: vi.fn(),
          });
        },
        close: () => getStartMenuBtn('btn-close-craft').click(),
      },
      {
        name: 'Move Replacement',
        kind: 'ephemeral',
        modalId: 'move-replacement-modal',
        open: () => {
          moveReplaceUI = new MoveReplacementModalUI('modal-container');
          void moveReplaceUI.open(party[0], {
            id: 'ember',
            name: 'Ember',
            type: 'Fire',
            category: 'Special',
            power: 40,
            accuracy: 100,
            pp: 25,
            maxPp: 25,
            priority: 0,
          });
        },
        close: () => getStartMenuBtn('move-replace-close-btn').click(),
      },
      {
        name: 'Evolution Scene',
        kind: 'ephemeral',
        modalId: 'evolution-scene-modal',
        open: () => {
          evoUI = new EvolutionSceneUI('modal-container');
          void evoUI.play(party[0], 'quilava');
        },
        close: () => {
          doc.getElementById('evolution-scene-modal')?.remove();
        },
      },
    ];
  };

  it('hides the BUG button and blocks pointer events for every #modal-container modal, then restores it on close', () => {
    const table = buildModalTable();
    expect(table.length).toBe(21);

    for (const entry of table) {
      // Before opening: overworld baseline must be visible and clickable
      const before = getEffectiveButtonState(hideRule, doc);
      expect(before.ruleMatched, `${entry.name}: before open`).toBe(false);
      expect(before.display, `${entry.name}: before open display`).toBe('flex');
      expect(before.pointerEvents, `${entry.name}: before open pointerEvents`).toBe('auto');

      // Open via player path
      entry.open();
      expect(doc.getElementById(entry.modalId), `${entry.name}: modal mounted`).toBeTruthy();

      const whileOpen = getEffectiveButtonState(hideRule, doc);
      expect(whileOpen.ruleMatched, `${entry.name}: while open`).toBe(true);
      expect(whileOpen.display, `${entry.name}: while open display`).toBe('none');
      expect(whileOpen.pointerEvents, `${entry.name}: while open pointerEvents`).toBe('none');

      // Close via player path
      entry.close();

      const afterClose = getEffectiveButtonState(hideRule, doc);
      expect(afterClose.ruleMatched, `${entry.name}: after close`).toBe(false);
      expect(afterClose.display, `${entry.name}: after close display`).toBe('flex');
      expect(afterClose.pointerEvents, `${entry.name}: after close pointerEvents`).toBe('auto');
    }
  });

  it('keeps the BUG button hidden until all simultaneously open modals are closed', () => {
    bagUI.open('ITEMS');
    partyUI.open();
    expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');

    doc.getElementById('close-bag-modal-btn')!.click();
    expect(getEffectiveButtonState(hideRule, doc).display).toBe('none');

    doc.getElementById('close-party-modal-btn')!.click();
    expect(getEffectiveButtonState(hideRule, doc).display).toBe('flex');
    expect(getEffectiveButtonState(hideRule, doc).pointerEvents).toBe('auto');
  });

  it('ignores non-modal and explicitly hidden elements inside #modal-container', () => {
    const styleEl = doc.createElement('style');
    const scriptEl = doc.createElement('script');
    const hiddenEl = doc.createElement('div');
    hiddenEl.setAttribute('hidden', '');
    const noSpaceDisplayNone = doc.createElement('div');
    noSpaceDisplayNone.setAttribute('style', 'display:none;');

    modalContainer.appendChild(styleEl);
    modalContainer.appendChild(scriptEl);
    modalContainer.appendChild(hiddenEl);
    modalContainer.appendChild(noSpaceDisplayNone);

    // Note: serializeInlineStyle uses el.style; set style.display to mirror real DOM too
    noSpaceDisplayNone.style.cssText = 'display:none;';
    expect(getEffectiveButtonState(hideRule, doc).ruleMatched).toBe(false);
    expect(getEffectiveButtonState(hideRule, doc).display).toBe('flex');
  });
});
