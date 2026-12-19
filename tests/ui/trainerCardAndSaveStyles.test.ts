import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { JOHTO_BADGES } from '../../src/ui/start-menu/TrainerCardAndSaveRenderer';
import { STADIUM_CHALLENGERS } from '../../src/battle/StadiumArenaManager';
import { DEFAULT_NPC_CONTEST_RECORDS } from '../../src/world/BugContestManager';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
} from '../helpers/MockDomEnv';

interface ParsedTag {
  tag: string;
  id: string;
  styleRaw: string;
  styles: Record<string, string>;
}

function parseCssDeclarations(cssText: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const decl of cssText.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

/**
 * Quote-aware HTML start-tag scanner so embedded single quotes inside
 * double-quoted style="..." values (e.g. font-family: 'Space Mono') are preserved.
 */
function parseStartTags(html: string): ParsedTag[] {
  const tags: ParsedTag[] = [];
  const tagRegex = /<([a-z0-9]+)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(html)) !== null) {
    const tag = tagMatch[1].toLowerCase();
    const attrsStr = tagMatch[2];
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(attrsStr)) !== null) {
      attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? '';
    }
    const styleRaw = attrs['style'] ?? '';
    tags.push({
      tag,
      id: attrs['id'] ?? '',
      styleRaw,
      styles: parseCssDeclarations(styleRaw),
    });
  }
  return tags;
}

function collectElements(root: MockElement): MockElement[] {
  const result: MockElement[] = [root];
  for (const child of root.children) {
    result.push(...collectElements(child));
  }
  return result;
}

function hasFlexBetween(styles: Record<string, string>): boolean {
  return (
    styles['display'] === 'flex' &&
    styles['justify-content'] === 'space-between' &&
    styles['align-items'] === 'center'
  );
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

interface ScreenSpec {
  name: string;
  modalId: string;
  open: (ui: StartMenuUI, doc: MockDocument) => void;
  closeBtnId: string;
  backBtnId: string | null;
  expectedFlexBetweenCount: number;
  expectedMinStyledTags: number;
}

const SCREEN_TABLE: ScreenSpec[] = [
  {
    name: 'Trainer Card',
    modalId: 'trainer-card-modal',
    open: (ui) => {
      ui.open();
      const handled = ui.handleKeyDown({ code: 'KeyT', preventDefault: vi.fn() } as unknown as KeyboardEvent);
      expect(handled).toBe(true);
    },
    closeBtnId: '#close-trainer-card-btn',
    backBtnId: 'close-trainer-card-btn',
    expectedFlexBetweenCount: 2,
    expectedMinStyledTags: 20,
  },
  {
    name: 'Contest Leaderboard',
    modalId: 'bug-contest-leaderboard-modal',
    open: (ui) => {
      ui.open();
      ui.openBugContestLeaderboard();
    },
    closeBtnId: '#close-contest-leaderboard-btn',
    backBtnId: 'close-contest-leaderboard-btn',
    expectedFlexBetweenCount: 3 + STADIUM_CHALLENGERS.length,
    expectedMinStyledTags: 20,
  },
  {
    name: 'Save Confirm',
    modalId: 'save-confirm-modal',
    open: (ui) => {
      ui.open();
      const handled = ui.handleKeyDown({ code: 'KeyS', preventDefault: vi.fn() } as unknown as KeyboardEvent);
      expect(handled).toBe(true);
    },
    closeBtnId: '#confirm-save-no-btn',
    backBtnId: null,
    expectedFlexBetweenCount: 6,
    expectedMinStyledTags: 10,
  },
];

describe('TrainerCardAndSaveRenderer — Restored Style Constants', () => {
  let doc: MockDocument;
  let onSaveGame: ReturnType<typeof vi.fn>;
  let onLaunchStadiumBattle: ReturnType<typeof vi.fn>;
  let ui: StartMenuUI;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;

    const container = doc.createElement('div');
    container.id = 'modal-container';
    doc.body.appendChild(container);
    doc.register(container);

    onSaveGame = vi.fn().mockResolvedValue(undefined);
    onLaunchStadiumBattle = vi.fn();

    ui = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 14500,
        getBadges: () => ['zephyr', 'hive'],
        getPartyCount: () => 3,
        getCaughtCount: () => 3,
        getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'bellsprout']),
        getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'bellsprout', 'chikorita']),
        getKeyItems: () => ['POKéGEAR', 'BICYCLE'],
        getPlayTimeSeconds: () => 3725,
        getMapName: () => 'Azalea Town',
        getBugContestLeaderboard: () => DEFAULT_NPC_CONTEST_RECORDS.slice(0, 5),
        getBugContestPersonalBest: () => null,
      },
      {
        onOpenParty: vi.fn(),
        onOpenBag: vi.fn(),
        onOpenPokegear: vi.fn(),
        onLaunchStadiumBattle,
        onSaveGame,
      }
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(SCREEN_TABLE)(
    '$name renders zero "${" style placeholders, real flexBetween/backBtn CSS, and working close button',
    (spec) => {
      spec.open(ui, doc);

      const modal = doc.getElementById(spec.modalId);
      const menuPanel = doc.getElementById('start-menu-panel');
      expect(modal).toBeDefined();
      expect(modal!.style.display).toBe('flex');

      const tags = parseStartTags(modal!.innerHTML);
      const styledTags = tags.filter((t) => t.styleRaw.length > 0);
      expect(styledTags.length).toBeGreaterThanOrEqual(spec.expectedMinStyledTags);

      const badHtmlAttrs = styledTags.filter((t) => t.styleRaw.includes('${'));
      expect(badHtmlAttrs, `${spec.name}: raw HTML style attrs with \${`).toEqual([]);

      const badElements = collectElements(modal!)
        .map((el) => ({
          id: el.id,
          tag: el.tagName,
          attr: el.getAttribute('style') || '',
          cssText: el.style.cssText || '',
        }))
        .filter((item) => item.attr.includes('${') || item.cssText.includes('${'));
      expect(badElements, `${spec.name}: DOM element styles with \${`).toEqual([]);

      const flexBetweenTags = styledTags.filter((t) => hasFlexBetween(t.styles));
      expect(flexBetweenTags.length).toBeGreaterThanOrEqual(spec.expectedFlexBetweenCount);

      if (spec.backBtnId) {
        const backBtn = styledTags.find((t) => t.id === spec.backBtnId);
        expect(backBtn, `missing #${spec.backBtnId}`).toBeDefined();
        expect(backBtn!.styles['background']).toBe('#1E293B');
        expect(backBtn!.styles['color']).toBe('#F6F8F3');
        expect(backBtn!.styles['border']).toBe('1.5px solid #475569');
        expect(backBtn!.styles['border-radius']).toBe('6px');
        expect(backBtn!.styles['padding']).toBe('6px 12px');
        expect(backBtn!.styles['font-size']).toBe('11px');
        expect(backBtn!.styles['font-weight']).toBe('800');
        expect(backBtn!.styles['cursor']).toBe('pointer');
        expect(backBtn!.styles['box-shadow']).toBe('0 3px 0 0 #070B14');
        expect(contrastRatio(backBtn!.styles['color'], backBtn!.styles['background'])).toBeGreaterThanOrEqual(4.5);
      }

      const closeBtn = modal!.querySelector(spec.closeBtnId);
      expect(closeBtn, `missing ${spec.closeBtnId}`).not.toBeNull();
      closeBtn!.click();
      expect(modal!.style.display).toBe('none');
      expect(menuPanel!.style.display).toBe('flex');
    }
  );

  it('opens Trainer Card and Save Confirm via Start Menu button clicks and verifies all badge/challenger/save variants', async () => {
    vi.useFakeTimers();

    // 1. Trainer Card via clicking #start-opt-trainer
    ui.open();
    const trainerOpt = doc.getElementById('start-menu-panel')!.querySelector('#start-opt-trainer');
    expect(trainerOpt).not.toBeNull();
    trainerOpt!.click();
    const trainerModal = doc.getElementById('trainer-card-modal')!;
    expect(trainerModal.style.display).toBe('flex');
    const badgeSlots = trainerModal.querySelectorAll('[data-badge-id]');
    expect(badgeSlots.length).toBe(JOHTO_BADGES.length);
    for (const badge of JOHTO_BADGES) {
      const slot = badgeSlots.find((b) => b.getAttribute('data-badge-id') === badge.id);
      expect(slot, `missing badge ${badge.id}`).toBeDefined();
    }
    trainerModal.querySelector('#close-trainer-card-btn')!.click();
    expect(trainerModal.style.display).toBe('none');

    // 2. Contest Leaderboard: verify every STADIUM_CHALLENGER card renders with flexBetween header and fires callback
    ui.openBugContestLeaderboard();
    const contestModal = doc.getElementById('bug-contest-leaderboard-modal')!;
    expect(contestModal.style.display).toBe('flex');
    for (const challenger of STADIUM_CHALLENGERS) {
      const card = contestModal
        .querySelectorAll('[data-stadium-card]')
        .find((c) => c.getAttribute('data-stadium-card') === challenger.id);
      expect(card, `missing stadium card ${challenger.id}`).toBeDefined();
      const launchBtn = contestModal.querySelector(`#launch-stadium-${challenger.id}`);
      expect(launchBtn, `missing launch button for ${challenger.id}`).not.toBeNull();
      launchBtn!.click();
      const expectedCup = challenger.cupId || (challenger.rules.isDoubleBattle ? 'prime_double_cup' : 'poke_cup');
      expect(onLaunchStadiumBattle).toHaveBeenCalledWith(challenger.id, expectedCup);
      ui.open();
      ui.openBugContestLeaderboard();
    }
    expect(onLaunchStadiumBattle).toHaveBeenCalledTimes(STADIUM_CHALLENGERS.length);
    contestModal.querySelector('#close-contest-leaderboard-btn')!.click();

    // 3. Save Confirm via clicking #start-opt-save and clicking YES, SAVE
    const saveOpt = doc.getElementById('start-menu-panel')!.querySelector('#start-opt-save');
    expect(saveOpt).not.toBeNull();
    saveOpt!.click();
    const saveModal = doc.getElementById('save-confirm-modal')!;
    expect(saveModal.style.display).toBe('flex');
    const saveTags = parseStartTags(saveModal.innerHTML);
    const saveSlotFlexRows = saveTags.filter((t) => t.tag === 'div' && hasFlexBetween(t.styles));
    expect(saveSlotFlexRows.length).toBe(6);

    const yesBtn = saveModal.querySelector('#confirm-save-yes-btn')!;
    expect(yesBtn).not.toBeNull();
    yesBtn.click();
    await Promise.resolve();
    expect(onSaveGame).toHaveBeenCalledTimes(1);
    vi.runAllTimers();
    expect(saveModal.style.display).toBe('none');
  });
});
