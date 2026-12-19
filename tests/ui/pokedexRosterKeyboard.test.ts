import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';
import { GLOBAL_NEO_KANTO_CSS } from '../../src/ui/styles/globalNeoKantoStyles';
import { MockDocument, MockElement, installMockDomGlobals } from '../helpers/MockDomEnv';

interface HtmlNode {
  tag: string;
  attrs: Record<string, string>;
  styles: Record<string, string>;
  text: string;
  children: HtmlNode[];
  parent: HtmlNode | null;
}

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'meta', 'link']);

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
 * Quote-aware HTML tree parser.
 * Required because MockElement.innerHTML splits attributes at embedded single quotes
 * (e.g. font-family: 'Space Mono', or "Farfetch'd" inside double-quoted aria-label).
 */
function parseHtmlTree(html: string): HtmlNode[] {
  const root: HtmlNode = {
    tag: '#root',
    attrs: {},
    styles: {},
    text: '',
    children: [],
    parent: null,
  };
  const stack: HtmlNode[] = [root];
  const tokenRegex =
    /<!--[\s\S]*?-->|<\/([a-z0-9-]+)\s*>|<([a-z0-9-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)\s*>|([^<]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    const [, closeTag, openTag, attrsStr, selfClose, textChunk] = match;
    if (closeTag) {
      const target = closeTag.toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === target) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (openTag) {
      const tag = openTag.toLowerCase();
      const attrs: Record<string, string> = {};
      const attrRegex = /([a-z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
      let attrMatch: RegExpExecArray | null;
      while ((attrMatch = attrRegex.exec(attrsStr || '')) !== null) {
        attrs[attrMatch[1].toLowerCase()] = attrMatch[2] ?? attrMatch[3] ?? '';
      }
      const node: HtmlNode = {
        tag,
        attrs,
        styles: parseCssDeclarations(attrs['style'] ?? ''),
        text: '',
        children: [],
        parent: stack[stack.length - 1],
      };
      stack[stack.length - 1].children.push(node);
      if (!selfClose && !VOID_TAGS.has(tag)) {
        stack.push(node);
      }
      continue;
    }
    if (textChunk) {
      stack[stack.length - 1].text += textChunk;
    }
  }

  return root.children;
}

function collectDescendants(node: HtmlNode, out: HtmlNode[] = []): HtmlNode[] {
  for (const child of node.children) {
    out.push(child);
    collectDescendants(child, out);
  }
  return out;
}

/**
 * Simulates the browser's default button activation contract:
 *  - Enter/Space fire keydown (cancelable); if not prevented by StartMenuUI.handleKeyDown,
 *    a native <button type="button"> activates and fires click.
 */
function activateButtonWithKey(
  startMenu: StartMenuUI,
  button: MockElement,
  key: 'Enter' | 'Space'
): { keyDownPrevented: boolean } {
  const downPrevent = vi.fn();
  startMenu.handleKeyDown({ code: key, key: key === 'Space' ? ' ' : 'Enter', preventDefault: downPrevent } as unknown as KeyboardEvent);

  const downPrevented = downPrevent.mock.calls.length > 0;
  if (!downPrevented && button.tagName === 'BUTTON' && !button.getAttribute('disabled')) {
    button.click();
  }
  return { keyDownPrevented: downPrevented };
}

describe('PokedexModalRenderer — Accessible <button> Roster Rows & Keyboard Support', () => {
  let doc: MockDocument;
  let caughtSet: Set<string>;
  let seenSet: Set<string>;
  let startMenu: StartMenuUI;
  const allSpecies = getCompleteDexSpecies();

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;

    const modalContainer = doc.createElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    caughtSet = new Set<string>();
    seenSet = new Set<string>();

    // Distribute all 251 real species across caught, seen, and unseen states.
    allSpecies.forEach((sp, idx) => {
      if (idx % 3 === 0) {
        caughtSet.add(sp.id);
        seenSet.add(sp.id);
      } else if (idx % 3 === 1) {
        seenSet.add(sp.id);
      }
    });

    // Ensure special-character species are explicitly seen so their names are verified.
    for (const specialId of ['farfetchd', 'nidoranm', 'nidoranf', 'mrmime']) {
      seenSet.add(specialId);
    }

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
    const dexMenuBtn = doc.getElementById('start-opt-pokedex');
    expect(dexMenuBtn, 'missing #start-opt-pokedex').not.toBeNull();
    dexMenuBtn!.click();
    const dexModal = doc.getElementById('pokedex-modal');
    expect(dexModal, 'missing #pokedex-modal').not.toBeNull();
    expect(dexModal!.style.display).toBe('flex');
    return dexModal!;
  }

  function assertAllRenderedRowsAreAccessibleButtons(rosterHtml: string, selectedId: string, context: string): HtmlNode[] {
    const parsed = parseHtmlTree(rosterHtml);
    const rows = parsed.filter((n) => n.attrs['data-dex-id'] !== undefined);
    expect(rows.length, `${context}: expected at least 1 row`).toBeGreaterThan(0);

    // No non-button element may carry data-dex-id
    const nonButtons = rows.filter((n) => n.tag !== 'button');
    expect(nonButtons.map((n) => `${n.tag}[data-dex-id="${n.attrs['data-dex-id']}"]`), context).toEqual([]);

    for (const row of rows) {
      const spId = row.attrs['data-dex-id'];
      const sp = allSpecies.find((s) => s.id === spId);
      expect(sp, `${context}: unknown species "${spId}"`).toBeDefined();

      const dexNum = String(sp!.num).padStart(3, '0');
      const isCaught = caughtSet.has(spId);
      const isSeen = isCaught || seenSet.has(spId);
      const expectedStatus = isCaught ? 'Caught' : isSeen ? 'Seen' : 'Unregistered';
      const expectedName = isSeen
        ? `#${dexNum} ${sp!.name}, ${expectedStatus}`
        : `#${dexNum} Unknown species, ${expectedStatus}`;

      expect(row.attrs['type'], `${context} ${spId} type`).toBe('button');
      expect(row.attrs['aria-label'], `${context} ${spId} aria-label`).toBe(expectedName);
      expect(row.attrs['aria-pressed'], `${context} ${spId} aria-pressed`).toBe(spId === selectedId ? 'true' : 'false');
      expect(row.attrs['tabindex'], `${context} ${spId} should not override tab order`).toBeUndefined();
      expect(row.attrs['disabled'], `${context} ${spId} should not be disabled`).toBeUndefined();

      // Button reset styles preserve identical layout/appearance to previous <div>
      expect(row.styles['width']).toBe('100%');
      expect(row.styles['box-sizing']).toBe('border-box');
      expect(row.styles['text-align']).toBe('left');
      expect(row.styles['font']).toBe('inherit');
      expect(row.styles['color']).toBe('inherit');
      expect(row.styles['display']).toBe('flex');
      expect(row.styles['align-items']).toBe('center');
      expect(row.styles['justify-content']).toBe('space-between');
      expect(row.styles['padding']).toBe('5px 8px');
      expect(row.styles['border-radius']).toBe('6px');
      expect(row.styles['cursor']).toBe('pointer');
      expect(row.styles['opacity']).toBe('1');

      // HTML5 content model: no <div> descendants inside <button>
      const badKids = collectDescendants(row).filter((d) => d.tag === 'div');
      expect(badKids.length, `${context} ${spId}: found <div> inside <button>`).toBe(0);
    }

    return rows;
  }

  it('renders all 251 species across caught, seen, and unseen as <button type="button"> with accessible names', () => {
    const dexModal = openPokedex();
    const rosterList = dexModal.querySelector('#dex-roster-list')!;
    const rows = assertAllRenderedRowsAreAccessibleButtons(rosterList.innerHTML, 'cyndaquil', 'initial ALL render');
    expect(rows.length).toBe(251);

    // Explicitly verify all 3 status variants are represented across the 251 rows
    const labels = rows.map((r) => r.attrs['aria-label'] ?? '');
    expect(labels.some((l) => l.endsWith(', Caught'))).toBe(true);
    expect(labels.some((l) => l.endsWith(', Seen'))).toBe(true);
    expect(labels.some((l) => l.includes('Unknown species, Unregistered'))).toBe(true);

    // Verify Farfetch’d and Nidoran species keep full canonical accessible names
    const farfetchd = allSpecies.find((s) => s.id === 'farfetchd')!;
    const nidoranm = allSpecies.find((s) => s.id === 'nidoranm')!;
    const nidoranf = allSpecies.find((s) => s.id === 'nidoranf')!;
    expect(rows.find((r) => r.attrs['data-dex-id'] === 'farfetchd')?.attrs['aria-label']).toBe(`#083 ${farfetchd.name}, Seen`);
    expect(rows.find((r) => r.attrs['data-dex-id'] === 'nidoranm')?.attrs['aria-label']).toBe(`#032 ${nidoranm.name}, Seen`);
    expect(rows.find((r) => r.attrs['data-dex-id'] === 'nidoranf')?.attrs['aria-label']).toBe(`#029 ${nidoranf.name}, Seen`);

    // Global stylesheet provides :focus-visible outline for buttons
    expect(GLOBAL_NEO_KANTO_CSS).toContain('button:focus-visible');
    expect(GLOBAL_NEO_KANTO_CSS).toContain('outline: 2px solid #FFD028');
  });

  it('keeps every row an accessible <button type="button"> across all 6 filter tabs and all 4 sort modes', () => {
    const dexModal = openPokedex();
    const filterIds = [
      '#dex-filter-all',
      '#dex-filter-johto',
      '#dex-filter-kanto',
      '#dex-filter-caught',
      '#dex-filter-seen',
      '#dex-filter-habitat',
    ] as const;

    for (const id of filterIds) {
      dexModal.querySelector(id)!.click();
      const rosterList = dexModal.querySelector('#dex-roster-list')!;
      const selectedRow = parseHtmlTree(rosterList.innerHTML).find((n) => n.attrs['aria-pressed'] === 'true');
      expect(selectedRow, `no aria-pressed row after ${id}`).toBeDefined();
      assertAllRenderedRowsAreAccessibleButtons(rosterList.innerHTML, selectedRow!.attrs['data-dex-id'], `filter ${id}`);
    }

    dexModal.querySelector('#dex-filter-all')!.click();
    const sortSelect = dexModal.querySelector('#dex-sort-select')!;
    for (const sortVal of ['num', 'bst', 'name', 'mass'] as const) {
      sortSelect.dispatchChange(sortVal);
      const rosterList = dexModal.querySelector('#dex-roster-list')!;
      const selectedRow = parseHtmlTree(rosterList.innerHTML).find((n) => n.attrs['aria-pressed'] === 'true');
      expect(selectedRow, `no aria-pressed row after sort=${sortVal}`).toBeDefined();
      const rows = assertAllRenderedRowsAreAccessibleButtons(
        rosterList.innerHTML,
        selectedRow!.attrs['data-dex-id'],
        `sort ${sortVal}`
      );
      expect(rows.length).toBe(251);
    }
  });

  it('does not block Tab, Enter, or Space in StartMenuUI.handleKeyDown and selects caught, seen, and unseen rows via click, Enter, and Space', () => {
    const dexModal = openPokedex();
    const rosterList = dexModal.querySelector('#dex-roster-list')!;
    const domRows = rosterList.querySelectorAll('button[data-dex-id]');
    expect(domRows.length).toBe(251);

    // Tab must not be prevented when Pokédex is open
    const tabPrevent = vi.fn();
    startMenu.handleKeyDown({ code: 'Tab', key: 'Tab', preventDefault: tabPrevent } as unknown as KeyboardEvent);
    expect(tabPrevent).not.toHaveBeenCalled();

    const caughtTarget = allSpecies.find((s) => caughtSet.has(s.id) && s.id !== 'cyndaquil')!;
    const seenTarget = allSpecies.find((s) => !caughtSet.has(s.id) && seenSet.has(s.id))!;
    const unseenTarget = allSpecies.find((s) => !seenSet.has(s.id))!;

    const stageName = dexModal.querySelector('#dex-stage-name')!;
    const stageNum = dexModal.querySelector('#dex-stage-num')!;
    const stageStatus = dexModal.querySelector('#dex-stage-status')!;

    // 1. Click selects caught row
    const caughtBtn = domRows.find((r) => r.getAttribute('data-dex-id') === caughtTarget.id)!;
    expect(caughtBtn.tagName).toBe('BUTTON');
    caughtBtn.click();
    expect(stageName.textContent).toBe(caughtTarget.name.toUpperCase());
    expect(stageNum.textContent).toBe(`NO. ${String(caughtTarget.num).padStart(3, '0')}`);
    expect(stageStatus.textContent).toBe('🔴 CAUGHT IN WILD');
    expect(caughtBtn.getAttribute('aria-pressed')).toBe('true');

    // 2. Enter activates seen row
    const seenBtn = domRows.find((r) => r.getAttribute('data-dex-id') === seenTarget.id)!;
    const enterRes = activateButtonWithKey(startMenu, seenBtn, 'Enter');
    expect(enterRes.keyDownPrevented).toBe(false);
    expect(stageName.textContent).toBe(seenTarget.name.toUpperCase());
    expect(stageNum.textContent).toBe(`NO. ${String(seenTarget.num).padStart(3, '0')}`);
    expect(stageStatus.textContent).toBe('👁️ SEEN IN REGION');
    expect(seenBtn.getAttribute('aria-pressed')).toBe('true');
    expect(caughtBtn.getAttribute('aria-pressed')).toBe('false');

    // 3. Space activates unseen row
    const unseenBtn = domRows.find((r) => r.getAttribute('data-dex-id') === unseenTarget.id)!;
    const spaceRes = activateButtonWithKey(startMenu, unseenBtn, 'Space');
    expect(spaceRes.keyDownPrevented).toBe(false);
    expect(stageName.textContent).toBe('-----');
    expect(stageNum.textContent).toBe(`NO. ${String(unseenTarget.num).padStart(3, '0')}`);
    expect(stageStatus.textContent).toBe('🔒 UNREGISTERED');
    expect(unseenBtn.getAttribute('aria-pressed')).toBe('true');
    expect(seenBtn.getAttribute('aria-pressed')).toBe('false');

    // 4. PREV / NEXT keeps aria-pressed synced on live buttons
    dexModal.querySelector('#dex-next-btn')!.click();
    const pressedAfterNext = domRows.filter((r) => r.getAttribute('aria-pressed') === 'true');
    expect(pressedAfterNext.length).toBe(1);
    expect(pressedAfterNext[0].getAttribute('data-dex-id')).not.toBe(unseenTarget.id);

    // 5. Escape still closes Pokédex back to menu
    const escPrevent = vi.fn();
    expect(startMenu.handleKeyDown({ code: 'Escape', key: 'Escape', preventDefault: escPrevent } as unknown as KeyboardEvent)).toBe(true);
    expect(escPrevent).toHaveBeenCalled();
    expect(dexModal.style.display).toBe('none');
  });
});
