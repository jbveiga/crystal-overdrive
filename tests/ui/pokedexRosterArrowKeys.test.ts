import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { getCompleteDexSpecies, type DexSpeciesData } from '../../src/ui/start-menu/pokedexData';
import { findHabitatsForSpecies } from '../../src/world/townMapData';
import { MockDocument, MockElement, installMockDomGlobals } from '../helpers/MockDomEnv';

type FocusableDoc = MockDocument & { activeElement: MockElement | null };

interface KeyDispatchResult {
  defaultPrevented: boolean;
}

/**
 * Enhances a MockElement tree node with focus(), scrollIntoView(), contains(),
 * and real bubbling keydown dispatch so tests exercise the exact DOM event path.
 */
function attachInteractiveDomMethods(el: MockElement, doc: FocusableDoc): void {
  const anyEl = el as unknown as Record<string, unknown>;
  if (typeof anyEl.focus !== 'function') {
    anyEl.focus = () => {
      doc.activeElement = el;
    };
  }
  if (typeof anyEl.scrollIntoView !== 'function') {
    anyEl.scrollIntoView = vi.fn();
  }
  if (typeof anyEl.contains !== 'function') {
    anyEl.contains = (node: MockElement | null) => {
      let cur = node;
      while (cur) {
        if (cur === el) return true;
        cur = cur.parent;
      }
      return false;
    };
  }
  for (const child of el.children) {
    attachInteractiveDomMethods(child, doc);
  }
}

function dispatchKeyDown(
  target: MockElement,
  doc: FocusableDoc,
  startMenu: StartMenuUI,
  init: {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
  }
): KeyDispatchResult {
  attachInteractiveDomMethods(doc.body, doc);
  let defaultPrevented = false;
  let propagationStopped = false;

  const event = {
    key: init.key,
    code: init.code ?? init.key,
    ctrlKey: Boolean(init.ctrlKey),
    metaKey: Boolean(init.metaKey),
    altKey: Boolean(init.altKey),
    shiftKey: Boolean(init.shiftKey),
    target,
    currentTarget: target,
    preventDefault: () => {
      defaultPrevented = true;
    },
    stopPropagation: () => {
      propagationStopped = true;
    },
  };

  // Bubble from target up through ancestors (mirrors real DOM event propagation)
  let current: MockElement | null = target;
  while (current && !propagationStopped) {
    event.currentTarget = current;
    const listeners = current.listeners['keydown'] ?? [];
    for (const fn of listeners) {
      fn(event);
    }
    current = current.parent;
  }

  // Mirror src/main.ts window keydown listener delegating to StartMenuUI.handleKeyDown
  if (!propagationStopped) {
    startMenu.handleKeyDown(event as unknown as KeyboardEvent);
  }

  return { defaultPrevented };
}

function getExpectedFilteredList(
  all: DexSpeciesData[],
  caughtSet: Set<string>,
  seenSet: Set<string>,
  filter: 'ALL' | 'JOHTO' | 'KANTO' | 'CAUGHT' | 'SEEN' | 'HABITAT',
  sort: 'num' | 'bst' | 'name' | 'mass',
  query = ''
): DexSpeciesData[] {
  let list = all;
  if (filter === 'JOHTO') {
    list = list.filter((s) => s.num >= 152 && s.num <= 251);
  } else if (filter === 'KANTO') {
    list = list.filter((s) => s.num >= 1 && s.num <= 151);
  } else if (filter === 'CAUGHT') {
    list = list.filter((s) => caughtSet.has(s.id));
  } else if (filter === 'SEEN') {
    list = list.filter((s) => caughtSet.has(s.id) || seenSet.has(s.id));
  } else if (filter === 'HABITAT') {
    list = list.filter((s) => findHabitatsForSpecies(s.id).length > 0);
  }
  if (query.trim()) {
    const q = query.trim().toLowerCase().replace(/^#/, '');
    list = list.filter((s) => {
      const matchesMeta =
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        String(s.num).includes(q) ||
        s.types.some((t) => t.toLowerCase().includes(q));
      if (matchesMeta) return true;
      return findHabitatsForSpecies(s.id).some(
        (lm) => lm.name.toLowerCase().includes(q) || lm.id.toLowerCase().includes(q)
      );
    });
  }
  if (sort === 'bst') return [...list].sort((a, b) => b.bst - a.bst);
  if (sort === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'mass') return [...list].sort((a, b) => b.weightkg - a.weightkg);
  return [...list].sort((a, b) => a.num - b.num);
}

describe('PokedexModalRenderer — Arrow/Home/End keyboard navigation across visible roster rows', () => {
  let doc: FocusableDoc;
  let caughtSet: Set<string>;
  let seenSet: Set<string>;
  let startMenu: StartMenuUI;
  let playMenuSoundSpy: ReturnType<typeof vi.spyOn>;
  const allSpecies = getCompleteDexSpecies();

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc as FocusableDoc;
    doc.activeElement = null;

    const modalContainer = doc.createElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    caughtSet = new Set<string>();
    seenSet = new Set<string>();

    // Spread all 251 real species across caught, seen, and unseen
    allSpecies.forEach((sp, idx) => {
      if (idx % 3 === 0) {
        caughtSet.add(sp.id);
        seenSet.add(sp.id);
      } else if (idx % 3 === 1) {
        seenSet.add(sp.id);
      }
    });

    playMenuSoundSpy = vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});

    startMenu = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 14500,
        getBadges: () => ['zephyr', 'hive'],
        getPartyCount: () => 3,
        getCaughtCount: () => caughtSet.size,
        getCaughtSpeciesIds: () => caughtSet,
        getSeenSpeciesIds: () => seenSet,
        getKeyItems: () => ['POKéGEAR'],
        getPlayTimeSeconds: () => 3725,
        getMapName: () => 'Azalea Town',
      },
      {
        onOpenParty: vi.fn(),
        onOpenBag: vi.fn(),
        onOpenPokegear: vi.fn(),
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );
  });

  function openPokedex(): MockElement {
    startMenu.open();
    doc.getElementById('start-opt-pokedex')!.click();
    const dexModal = doc.getElementById('pokedex-modal')!;
    attachInteractiveDomMethods(dexModal, doc);
    playMenuSoundSpy.mockClear();
    return dexModal;
  }

  function assertSelectedAndFocused(
    dexModal: MockElement,
    rows: MockElement[],
    expectedSpecies: DexSpeciesData,
    context: string
  ): void {
    const isCaught = caughtSet.has(expectedSpecies.id);
    const isSeen = isCaught || seenSet.has(expectedSpecies.id);
    const expectedNum = `NO. ${String(expectedSpecies.num).padStart(3, '0')}`;
    const expectedName = isSeen ? expectedSpecies.name.toUpperCase() : '-----';
    const expectedStatus = isCaught ? '🔴 CAUGHT IN WILD' : isSeen ? '👁️ SEEN IN REGION' : '🔒 UNREGISTERED';

    expect(doc.activeElement?.getAttribute('data-dex-id'), `${context}: focused row`).toBe(expectedSpecies.id);
    expect(dexModal.querySelector('#dex-stage-num')?.textContent, `${context}: stage num`).toBe(expectedNum);
    expect(dexModal.querySelector('#dex-stage-name')?.textContent, `${context}: stage name`).toBe(expectedName);
    expect(dexModal.querySelector('#dex-stage-status')?.textContent, `${context}: stage status`).toBe(expectedStatus);

    const pressedIds = rows.filter((r) => r.getAttribute('aria-pressed') === 'true').map((r) => r.getAttribute('data-dex-id'));
    expect(pressedIds, `${context}: aria-pressed rows`).toEqual([expectedSpecies.id]);
  }

  it('supports ArrowDown from search box and ArrowDown/ArrowUp/Home/End (with clamping) across all 6 filter tabs and all 4 sort modes', () => {
    const dexModal = openPokedex();
    const searchInput = dexModal.querySelector('#dex-search-input')!;
    const sortSelect = dexModal.querySelector('#dex-sort-select')!;

    const filters: Array<{ id: string; key: 'ALL' | 'JOHTO' | 'KANTO' | 'CAUGHT' | 'SEEN' | 'HABITAT' }> = [
      { id: '#dex-filter-all', key: 'ALL' },
      { id: '#dex-filter-johto', key: 'JOHTO' },
      { id: '#dex-filter-kanto', key: 'KANTO' },
      { id: '#dex-filter-caught', key: 'CAUGHT' },
      { id: '#dex-filter-seen', key: 'SEEN' },
      { id: '#dex-filter-habitat', key: 'HABITAT' },
    ];
    const sorts: Array<'num' | 'bst' | 'name' | 'mass'> = ['num', 'bst', 'name', 'mass'];

    for (const filter of filters) {
      dexModal.querySelector(filter.id)!.click();
      for (const sort of sorts) {
        sortSelect.dispatchChange(sort);
        const expectedList = getExpectedFilteredList(allSpecies, caughtSet, seenSet, filter.key, sort);
        const rows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
        expect(rows.map((r) => r.getAttribute('data-dex-id')), `${filter.key}/${sort} row IDs`).toEqual(
          expectedList.map((s) => s.id)
        );
        expect(rows.length).toBeGreaterThan(1);

        // 1. ArrowDown from search box moves focus & selection to first visible row
        doc.activeElement = searchInput;
        playMenuSoundSpy.mockClear();
        const enterRes = dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown' });
        expect(enterRes.defaultPrevented, `${filter.key}/${sort}: search ArrowDown prevented`).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[0], `${filter.key}/${sort} enter list`);

        // 2. ArrowUp at index 0 clamps with no CURSOR sound
        playMenuSoundSpy.mockClear();
        const upClamp = dispatchKeyDown(rows[0], doc, startMenu, { key: 'ArrowUp' });
        expect(upClamp.defaultPrevented, `${filter.key}/${sort}: ArrowUp clamp prevented`).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[0], `${filter.key}/${sort} clamp top`);
        expect(playMenuSoundSpy, `${filter.key}/${sort}: no sound at top clamp`).not.toHaveBeenCalled();

        // 3. ArrowDown from index 0 moves to index 1
        playMenuSoundSpy.mockClear();
        const downRes = dispatchKeyDown(rows[0], doc, startMenu, { key: 'ArrowDown' });
        expect(downRes.defaultPrevented).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[1], `${filter.key}/${sort} row 1`);
        expect(playMenuSoundSpy).toHaveBeenCalledWith('CURSOR');

        // 4. End jumps to last visible row
        playMenuSoundSpy.mockClear();
        const lastIdx = expectedList.length - 1;
        const endRes = dispatchKeyDown(rows[1], doc, startMenu, { key: 'End' });
        expect(endRes.defaultPrevented).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[lastIdx], `${filter.key}/${sort} End`);

        // 5. ArrowDown at last row clamps with no CURSOR sound
        playMenuSoundSpy.mockClear();
        const downClamp = dispatchKeyDown(rows[lastIdx], doc, startMenu, { key: 'ArrowDown' });
        expect(downClamp.defaultPrevented, `${filter.key}/${sort}: ArrowDown clamp prevented`).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[lastIdx], `${filter.key}/${sort} clamp bottom`);
        expect(playMenuSoundSpy, `${filter.key}/${sort}: no sound at bottom clamp`).not.toHaveBeenCalled();

        // 6. ArrowUp from last row moves to second-to-last row
        playMenuSoundSpy.mockClear();
        const upRes = dispatchKeyDown(rows[lastIdx], doc, startMenu, { key: 'ArrowUp' });
        expect(upRes.defaultPrevented).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[lastIdx - 1], `${filter.key}/${sort} second-to-last`);
        expect(playMenuSoundSpy).toHaveBeenCalledWith('CURSOR');

        // 7. Home jumps back to first visible row
        playMenuSoundSpy.mockClear();
        const homeRes = dispatchKeyDown(rows[lastIdx - 1], doc, startMenu, { key: 'Home' });
        expect(homeRes.defaultPrevented).toBe(true);
        assertSelectedAndFocused(dexModal, rows, expectedList[0], `${filter.key}/${sort} Home`);
      }
    }
  });

  it('ignores non-ArrowDown keys in search box and handles filtered, single-row, and empty search results', () => {
    const dexModal = openPokedex();
    const searchInput = dexModal.querySelector('#dex-search-input')!;
    doc.activeElement = searchInput;

    // Initial selection is cyndaquil (#155)
    expect(dexModal.querySelector('#dex-stage-num')?.textContent).toBe('NO. 155');

    const ignoredSearchKeys = ['ArrowUp', 'Home', 'End', 'ArrowLeft', 'ArrowRight', 'a', 'Backspace', 'Enter', ' '];
    for (const key of ignoredSearchKeys) {
      playMenuSoundSpy.mockClear();
      const res = dispatchKeyDown(searchInput, doc, startMenu, { key, code: key === ' ' ? 'Space' : key });
      expect(res.defaultPrevented, `search key "${key}" should not be prevented`).toBe(false);
      expect(doc.activeElement, `search key "${key}" should keep focus on input`).toBe(searchInput);
      expect(dexModal.querySelector('#dex-stage-num')?.textContent, `search key "${key}" should not change selection`).toBe('NO. 155');
      expect(playMenuSoundSpy).not.toHaveBeenCalled();
    }

    // Multi-row filter: "fire" hides non-fire rows
    searchInput.dispatchInput('fire');
    const expectedFire = getExpectedFilteredList(allSpecies, caughtSet, seenSet, 'ALL', 'num', 'fire');
    const fireRows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
    expect(fireRows.length).toBe(expectedFire.length);
    expect(fireRows.length).toBeGreaterThan(2);

    doc.activeElement = searchInput;
    dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown' });
    assertSelectedAndFocused(dexModal, fireRows, expectedFire[0], 'fire filter enter');

    dispatchKeyDown(fireRows[0], doc, startMenu, { key: 'ArrowDown' });
    assertSelectedAndFocused(dexModal, fireRows, expectedFire[1], 'fire filter row 1');

    dispatchKeyDown(fireRows[1], doc, startMenu, { key: 'End' });
    assertSelectedAndFocused(dexModal, fireRows, expectedFire[expectedFire.length - 1], 'fire filter End');

    dispatchKeyDown(fireRows[expectedFire.length - 1], doc, startMenu, { key: 'Home' });
    assertSelectedAndFocused(dexModal, fireRows, expectedFire[0], 'fire filter Home');

    // Single-row filter: "#155" (cyndaquil)
    searchInput.dispatchInput('#155');
    const singleRows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
    expect(singleRows.length).toBe(1);
    const cyndaquil = allSpecies.find((s) => s.id === 'cyndaquil')!;

    doc.activeElement = searchInput;
    const singleEnter = dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown' });
    expect(singleEnter.defaultPrevented).toBe(true);
    assertSelectedAndFocused(dexModal, singleRows, cyndaquil, 'single row enter');

    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      playMenuSoundSpy.mockClear();
      const res = dispatchKeyDown(singleRows[0], doc, startMenu, { key });
      expect(res.defaultPrevented, `single row ${key} prevented`).toBe(true);
      assertSelectedAndFocused(dexModal, singleRows, cyndaquil, `single row ${key}`);
      expect(playMenuSoundSpy).not.toHaveBeenCalled();
    }

    // Empty filter: no rows rendered; ArrowDown on search input is a safe no-op
    searchInput.dispatchInput('zzzznoresult');
    const emptyRows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
    expect(emptyRows.length).toBe(0);
    doc.activeElement = searchInput;
    const emptyRes = dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown' });
    expect(emptyRes.defaultPrevented).toBe(false);
    expect(doc.activeElement).toBe(searchInput);
  });

  it('walks every one of the 251 rendered species down and back up, ignores modified keys, and handles child event targets', () => {
    const dexModal = openPokedex();
    const searchInput = dexModal.querySelector('#dex-search-input')!;
    const rosterList = dexModal.querySelector('#dex-roster-list')!;
    const rows = rosterList.querySelectorAll('button[data-dex-id]');
    const expectedAll = getExpectedFilteredList(allSpecies, caughtSet, seenSet, 'ALL', 'num');
    expect(rows.length).toBe(251);

    // Modifier keys on search input and roster rows are ignored
    doc.activeElement = searchInput;
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
      const res = dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown', ...mod });
      expect(res.defaultPrevented).toBe(false);
      expect(doc.activeElement).toBe(searchInput);
    }

    // Enter at row 0 via ArrowDown from search box
    dispatchKeyDown(searchInput, doc, startMenu, { key: 'ArrowDown' });
    assertSelectedAndFocused(dexModal, rows, expectedAll[0], 'full walk start');

    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }]) {
      const res = dispatchKeyDown(rows[0], doc, startMenu, { key: 'ArrowDown', ...mod });
      expect(res.defaultPrevented).toBe(false);
      assertSelectedAndFocused(dexModal, rows, expectedAll[0], 'modifier ignored on row');
    }

    // Walk all 251 species forward with ArrowDown
    for (let i = 0; i < expectedAll.length - 1; i++) {
      const res = dispatchKeyDown(rows[i], doc, startMenu, { key: 'ArrowDown' });
      expect(res.defaultPrevented).toBe(true);
      assertSelectedAndFocused(dexModal, rows, expectedAll[i + 1], `ArrowDown to #${expectedAll[i + 1].num}`);
    }

    // Walk all 251 species backward with ArrowUp
    for (let i = expectedAll.length - 1; i > 0; i--) {
      const res = dispatchKeyDown(rows[i], doc, startMenu, { key: 'ArrowUp' });
      expect(res.defaultPrevented).toBe(true);
      assertSelectedAndFocused(dexModal, rows, expectedAll[i - 1], `ArrowUp to #${expectedAll[i - 1].num}`);
    }

    // Event originating on a child node inside a row button still moves focus to next row
    const nestedTarget = doc.createElement('span');
    rows[0].appendChild(nestedTarget);
    attachInteractiveDomMethods(nestedTarget, doc);
    expect(nestedTarget.parent).toBe(rows[0]);
    const nestedRes = dispatchKeyDown(nestedTarget, doc, startMenu, { key: 'ArrowDown' });
    expect(nestedRes.defaultPrevented).toBe(true);
    assertSelectedAndFocused(dexModal, rows, expectedAll[1], 'nested child target');
    expect((rows[1] as unknown as { scrollIntoView: ReturnType<typeof vi.fn> }).scrollIntoView).toHaveBeenCalledWith({
      block: 'nearest',
    });

    // Arrow/Home/End on non-roster buttons inside the modal are ignored
    const prevBtn = dexModal.querySelector('#dex-prev-btn')!;
    const filterAllBtn = dexModal.querySelector('#dex-filter-all')!;
    for (const btn of [prevBtn, filterAllBtn]) {
      doc.activeElement = btn;
      for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
        const res = dispatchKeyDown(btn, doc, startMenu, { key });
        expect(res.defaultPrevented, `${btn.id} ${key} should not be prevented`).toBe(false);
        expect(doc.activeElement).toBe(btn);
      }
    }
  });
});
