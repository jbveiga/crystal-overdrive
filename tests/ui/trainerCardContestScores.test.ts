import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { JOHTO_BADGES } from '../../src/ui/start-menu/TrainerCardAndSaveRenderer';
import { ensureGlobalNeoKantoStyles } from '../../src/ui/styles/globalNeoKantoStyles';
import {
  BugContestManager,
  DEFAULT_NPC_CONTEST_RECORDS,
  type BugContestLeaderboardEntry,
} from '../../src/world/BugContestManager';
import { STADIUM_CHALLENGERS } from '../../src/battle/StadiumArenaManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
} from '../helpers/MockDomEnv';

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

function getTabbableButtons(modal: MockElement): MockElement[] {
  return modal
    .querySelectorAll('button')
    .filter((btn) => btn.getAttribute('disabled') === null && btn.getAttribute('tabindex') !== '-1');
}

function dispatchKey(
  ui: StartMenuUI,
  doc: MockDocument & { activeElement?: MockElement | null },
  code: string
): { prevented: boolean } {
  const preventDefault = vi.fn();
  const key = code === 'Space' ? ' ' : code === 'Escape' ? 'Escape' : code === 'Enter' ? 'Enter' : code === 'Tab' ? 'Tab' : code.replace(/^Key/, '');
  ui.handleKeyDown({ code, key, preventDefault } as unknown as KeyboardEvent);
  const prevented = preventDefault.mock.calls.length > 0;
  if (!prevented && (code === 'Enter' || code === 'Space')) {
    const active = doc.activeElement;
    if (active && active.tagName === 'BUTTON' && active.getAttribute('disabled') === null) {
      active.click();
    }
  }
  return { prevented };
}

function buildRecordedContestManager(): BugContestManager {
  const manager = new BugContestManager();
  manager.startContest();
  const scyther = PokemonFactory.create('scyther', 18);
  scyther.currentHp = scyther.stats.hp;
  manager.recordCatch(scyther);
  manager.endContest('GOLD');
  return manager;
}

describe('Trainer Card — CONTEST SCORES button & Contest Leaderboard return flow', () => {
  let doc: MockDocument & { activeElement: MockElement | null };
  let onLaunchStadiumBattle: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc as MockDocument & { activeElement: MockElement | null };
    doc.activeElement = null;

    const container = doc.createElement('div');
    container.id = 'modal-container';
    doc.body.appendChild(container);
    doc.register(container);

    onLaunchStadiumBattle = vi.fn();
    ensureGlobalNeoKantoStyles();
  });

  function createUI(opts: {
    badges: string[];
    leaderboard: BugContestLeaderboardEntry[];
    personalBest: BugContestLeaderboardEntry | null;
  }): StartMenuUI {
    return new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 14500,
        getBadges: () => opts.badges,
        getPartyCount: () => 3,
        getCaughtCount: () => 3,
        getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'bellsprout']),
        getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey', 'bellsprout']),
        getKeyItems: () => ['POKéGEAR'],
        getPlayTimeSeconds: () => 3725,
        getMapName: () => 'National Park',
        getBugContestLeaderboard: () => opts.leaderboard,
        getBugContestPersonalBest: () => opts.personalBest,
      },
      {
        onOpenParty: vi.fn(),
        onOpenBag: vi.fn(),
        onOpenPokegear: vi.fn(),
        onLaunchStadiumBattle,
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );
  }

  const badgeVariants = [
    { label: '0 badges', badges: [] as string[] },
    { label: '2 badges', badges: JOHTO_BADGES.slice(0, 2).map((b) => b.id) },
    { label: 'all 8 badges', badges: JOHTO_BADGES.map((b) => b.id) },
  ];

  const contestVariants = [
    {
      label: 'default NPC standings (no personal best)',
      leaderboard: () => DEFAULT_NPC_CONTEST_RECORDS.slice(0, 5),
      personalBest: () => null,
      expectedSnippet: 'No entry recorded yet',
    },
    {
      label: 'recorded player Scyther entry',
      leaderboard: () => buildRecordedContestManager().getTopLeaderboard(5),
      personalBest: () => buildRecordedContestManager().getPersonalBestRecord(),
      expectedSnippet: 'SCYTHER',
    },
  ];

  const cardOpenVariants = [
    {
      label: 'Start Menu button click (#start-opt-trainer)',
      openCard: (ui: StartMenuUI, d: MockDocument) => {
        ui.open();
        d.getElementById('start-menu-panel')!.querySelector('#start-opt-trainer')!.click();
      },
    },
    {
      label: 'Start Menu keyboard shortcut (KeyT)',
      openCard: (ui: StartMenuUI, d: MockDocument & { activeElement: MockElement | null }) => {
        ui.open();
        const res = dispatchKey(ui, d, 'KeyT');
        expect(res.prevented).toBe(true);
      },
    },
  ];

  const variantTable = cardOpenVariants.flatMap((openV) =>
    badgeVariants.flatMap((badgeV) =>
      contestVariants.map((contestV) => ({
        name: `${openV.label} / ${badgeV.label} / ${contestV.label}`,
        openCard: openV.openCard,
        badges: badgeV.badges,
        leaderboard: contestV.leaderboard,
        personalBest: contestV.personalBest,
        expectedSnippet: contestV.expectedSnippet,
      }))
    )
  );

  it.each(variantTable)(
    'renders real 44px CONTEST SCORES button with global focus ring and returns to card: $name',
    (variant) => {
      const ui = createUI({
        badges: variant.badges,
        leaderboard: variant.leaderboard(),
        personalBest: variant.personalBest(),
      });

      variant.openCard(ui, doc);

      const menuPanel = doc.getElementById('start-menu-panel')!;
      const trainerModal = doc.getElementById('trainer-card-modal')!;
      const contestModal = doc.getElementById('bug-contest-leaderboard-modal')!;

      expect(trainerModal.style.display).toBe('flex');
      expect(menuPanel.style.display).toBe('none');

      const btn = trainerModal.querySelector('#open-contest-leaderboard-btn');
      expect(btn).not.toBeNull();
      expect(btn!.tagName).toBe('BUTTON');
      expect(btn!.getAttribute('type')).toBe('button');
      expect(btn!.textContent).toContain('CONTEST SCORES');
      expect(btn!.getAttribute('tabindex')).not.toBe('-1');
      expect(btn!.style.minHeight).toBe('44px');
      expect(btn!.style.pointerEvents).toBe('auto');
      expect(btn!.style.outline).toBe('');
      expect(parseFloat(btn!.style.fontSize)).toBeGreaterThanOrEqual(11);
      expect(contrastRatio(btn!.style.color, btn!.style.background)).toBeGreaterThanOrEqual(4.5);

      const globalStyle = doc.getElementById('global-neo-kanto-styles');
      expect(globalStyle?.textContent).toContain('button:focus-visible');
      expect(globalStyle?.textContent).toContain('outline: 2px solid #FFD028');

      btn!.click();
      expect(contestModal.style.display).toBe('flex');
      expect(trainerModal.style.display).toBe('none');
      expect(menuPanel.style.display).toBe('none');
      expect(contestModal.innerHTML).toContain(variant.expectedSnippet);

      const backBtn = contestModal.querySelector('#close-contest-leaderboard-btn')!;
      expect(backBtn.textContent).toContain('BACK TO CARD');
      backBtn.click();

      expect(contestModal.style.display).toBe('none');
      expect(trainerModal.style.display).toBe('flex');
      expect(menuPanel.style.display).toBe('none');
    }
  );

  it('supports Tab, Enter, Space, and Escape keyboard navigation between Trainer Card and leaderboard', () => {
    const manager = buildRecordedContestManager();
    const ui = createUI({
      badges: JOHTO_BADGES.slice(0, 2).map((b) => b.id),
      leaderboard: manager.getTopLeaderboard(5),
      personalBest: manager.getPersonalBestRecord(),
    });

    const menuPanel = doc.getElementById('start-menu-panel')!;
    const trainerModal = doc.getElementById('trainer-card-modal')!;
    const contestModal = doc.getElementById('bug-contest-leaderboard-modal')!;

    ui.open();
    dispatchKey(ui, doc, 'KeyT');
    expect(trainerModal.style.display).toBe('flex');

    // Both Trainer Card buttons are reachable via Tab without handleKeyDown calling preventDefault()
    const cardButtons = getTabbableButtons(trainerModal);
    expect(cardButtons.map((b) => b.id)).toEqual([
      'close-trainer-card-btn',
      'open-contest-leaderboard-btn',
    ]);

    const tabRes = dispatchKey(ui, doc, 'Tab');
    expect(tabRes.prevented).toBe(false);
    doc.activeElement = cardButtons[1]; // focus CONTEST SCORES

    // Enter activates focused CONTEST SCORES button instead of dismissing Trainer Card
    const enterRes = dispatchKey(ui, doc, 'Enter');
    expect(enterRes.prevented).toBe(false);
    expect(contestModal.style.display).toBe('flex');
    expect(trainerModal.style.display).toBe('none');

    // Escape from leaderboard returns to Trainer Card
    const escLeaderboard = dispatchKey(ui, doc, 'Escape');
    expect(escLeaderboard.prevented).toBe(true);
    expect(contestModal.style.display).toBe('none');
    expect(trainerModal.style.display).toBe('flex');
    expect(menuPanel.style.display).toBe('none');

    // Re-focus CONTEST SCORES and activate with Space
    doc.activeElement = trainerModal.querySelector('#open-contest-leaderboard-btn');
    const spaceRes = dispatchKey(ui, doc, 'Space');
    expect(spaceRes.prevented).toBe(false);
    expect(contestModal.style.display).toBe('flex');

    // Tab to BACK TO CARD button and press Enter -> returns to Trainer Card
    const contestButtons = getTabbableButtons(contestModal);
    expect(contestButtons[0].id).toBe('close-contest-leaderboard-btn');
    expect(dispatchKey(ui, doc, 'Tab').prevented).toBe(false);
    doc.activeElement = contestButtons[0];
    const enterBackRes = dispatchKey(ui, doc, 'Enter');
    expect(enterBackRes.prevented).toBe(false);
    expect(contestModal.style.display).toBe('none');
    expect(trainerModal.style.display).toBe('flex');

    // Enter on KeyZ also returns from leaderboard to Trainer Card
    trainerModal.querySelector('#open-contest-leaderboard-btn')!.click();
    expect(contestModal.style.display).toBe('flex');
    expect(dispatchKey(ui, doc, 'KeyZ').prevented).toBe(true);
    expect(contestModal.style.display).toBe('none');
    expect(trainerModal.style.display).toBe('flex');

    // Tab to BACK TO MENU button on Trainer Card and press Enter -> returns to menu
    doc.activeElement = trainerModal.querySelector('#close-trainer-card-btn');
    const enterMenuRes = dispatchKey(ui, doc, 'Enter');
    expect(enterMenuRes.prevented).toBe(false);
    expect(trainerModal.style.display).toBe('none');
    expect(menuPanel.style.display).toBe('flex');

    // Pressing Enter/Escape with no button focused on Trainer Card still returns to menu
    dispatchKey(ui, doc, 'KeyT');
    doc.activeElement = null;
    expect(dispatchKey(ui, doc, 'Enter').prevented).toBe(true);
    expect(trainerModal.style.display).toBe('none');
    expect(menuPanel.style.display).toBe('flex');

    dispatchKey(ui, doc, 'KeyT');
    expect(dispatchKey(ui, doc, 'Escape').prevented).toBe(true);
    expect(trainerModal.style.display).toBe('none');
    expect(menuPanel.style.display).toBe('flex');
  });

  it('lists every STADIUM_CHALLENGERS button when entered from Trainer Card and resets return target for direct opens', () => {
    const ui = createUI({
      badges: JOHTO_BADGES.map((b) => b.id),
      leaderboard: DEFAULT_NPC_CONTEST_RECORDS.slice(0, 5),
      personalBest: null,
    });

    const menuPanel = doc.getElementById('start-menu-panel')!;
    const trainerModal = doc.getElementById('trainer-card-modal')!;
    const contestModal = doc.getElementById('bug-contest-leaderboard-modal')!;

    for (const challenger of STADIUM_CHALLENGERS) {
      ui.open();
      doc.getElementById('start-menu-panel')!.querySelector('#start-opt-trainer')!.click();
      trainerModal.querySelector('#open-contest-leaderboard-btn')!.click();
      expect(contestModal.style.display).toBe('flex');

      const launchBtn = contestModal.querySelector(`#launch-stadium-${challenger.id}`);
      expect(launchBtn, `missing launch button for ${challenger.id}`).not.toBeNull();
      launchBtn!.click();

      const expectedCup = challenger.cupId || (challenger.rules.isDoubleBattle ? 'prime_double_cup' : 'poke_cup');
      expect(onLaunchStadiumBattle).toHaveBeenCalledWith(challenger.id, expectedCup);
      expect(contestModal.style.display).toBe('none');
      expect(trainerModal.style.display).toBe('none');
      expect(menuPanel.style.display).toBe('none');
    }
    expect(onLaunchStadiumBattle).toHaveBeenCalledTimes(STADIUM_CHALLENGERS.length);

    // Direct open after launching from Trainer Card must return to Start Menu, not Trainer Card
    ui.open();
    ui.openBugContestLeaderboard();
    expect(contestModal.style.display).toBe('flex');
    expect(contestModal.querySelector('#close-contest-leaderboard-btn')!.textContent).toContain('BACK TO MENU');
    dispatchKey(ui, doc, 'Escape');
    expect(contestModal.style.display).toBe('none');
    expect(menuPanel.style.display).toBe('flex');
    expect(trainerModal.style.display).toBe('none');
  });
});
