import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';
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
 * Needed because MockElement.innerHTML splits double-quoted style="..." values
 * at embedded single quotes (e.g. font-family: 'Space Mono').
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
  const tokenRegex = /<!--[\s\S]*?-->|<\/([a-z0-9-]+)\s*>|<([a-z0-9-]+)\b((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)\s*>|([^<]+)/gi;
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

type RGB = [number, number, number];

function parseColor(raw: string | undefined): { rgb: RGB; alpha: number } | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1];
    const full =
      hex.length === 3
        ? hex
            .split('')
            .map((c) => c + c)
            .join('')
        : hex;
    return {
      rgb: [
        parseInt(full.slice(0, 2), 16),
        parseInt(full.slice(2, 4), 16),
        parseInt(full.slice(4, 6), 16),
      ],
      alpha: 1,
    };
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbMatch) {
    return {
      rgb: [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])],
      alpha: rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1,
    };
  }
  return null;
}

function blendRgb(fg: RGB, bg: RGB, alpha: number): RGB {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

function relativeLuminance([r, g, b]: RGB): number {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function parsePx(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.match(/([\d.]+)px/i);
  return match ? Number(match[1]) : null;
}

function getEffectiveOpacity(node: HtmlNode, rowOpacityOverride?: number): number {
  let opacity = 1;
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    const raw = curr.attrs['data-dex-id'] && rowOpacityOverride !== undefined
      ? String(rowOpacityOverride)
      : curr.styles['opacity'];
    if (raw !== undefined) {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed)) opacity *= parsed;
    }
    curr = curr.parent;
  }
  return opacity;
}

function resolveEffectiveBackground(node: HtmlNode, baseBackdrop: RGB, rowBgOverride?: string): RGB {
  const chain: HtmlNode[] = [];
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    chain.push(curr);
    curr = curr.parent;
  }
  chain.reverse();

  let backdrop: RGB = baseBackdrop;
  for (const el of chain) {
    const rawBg = el.attrs['data-dex-id'] && rowBgOverride ? rowBgOverride : el.styles['background'];
    const parsedBg = parseColor(rawBg);
    if (!parsedBg) continue;
    const rawOp = el.styles['opacity'];
    const elOp = rawOp !== undefined && !Number.isNaN(Number(rawOp)) ? Number(rawOp) : 1;
    backdrop = blendRgb(parsedBg.rgb, backdrop, parsedBg.alpha * elOp);
  }
  return backdrop;
}

function resolveInheritedColor(node: HtmlNode): string | undefined {
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    if (curr.styles['color']) return curr.styles['color'];
    curr = curr.parent;
  }
  return undefined;
}

function resolveInheritedFontSizePx(node: HtmlNode): number | null {
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    const px = parsePx(curr.styles['font-size']);
    if (px !== null) return px;
    curr = curr.parent;
  }
  return null;
}

function collectTextElements(node: HtmlNode, out: HtmlNode[] = []): HtmlNode[] {
  if (node.text.trim().length > 0) {
    out.push(node);
  }
  for (const child of node.children) {
    collectTextElements(child, out);
  }
  return out;
}

function assertRowTypographyAndContrast(
  rowNode: HtmlNode,
  columnBg: RGB,
  label: string,
  rowBgOverride?: string
): { checkedNodes: number; minFontPx: number; minContrast: number } {
  const textNodes = collectTextElements(rowNode);
  expect(textNodes.length, `${label}: expected text nodes inside row`).toBeGreaterThanOrEqual(4);

  let minFontPx = Infinity;
  let minContrast = Infinity;

  for (const el of textNodes) {
    const text = el.text.trim();
    const fontPx = resolveInheritedFontSizePx(el);
    expect(fontPx, `${label} ("${text}"): missing font-size`).not.toBeNull();
    expect(fontPx!, `${label} ("${text}"): font-size ${fontPx}px < 11px`).toBeGreaterThanOrEqual(11);
    if (fontPx! < minFontPx) minFontPx = fontPx!;

    const fgRaw = resolveInheritedColor(el);
    const parsedFg = parseColor(fgRaw);
    expect(parsedFg, `${label} ("${text}"): unparseable color "${fgRaw}"`).not.toBeNull();

    const effBg = resolveEffectiveBackground(el, columnBg, rowBgOverride);
    const effOpacity = getEffectiveOpacity(el);
    const effFg = blendRgb(parsedFg!.rgb, effBg, parsedFg!.alpha * effOpacity);
    const ratio = contrastRatio(effFg, effBg);

    expect(
      ratio,
      `${label} ("${text}"): contrast ${ratio.toFixed(2)}:1 < 4.5:1 (fg=${fgRaw}, opacity=${effOpacity}, bg=${rowBgOverride ?? rowNode.styles['background']})`
    ).toBeGreaterThanOrEqual(4.5);
    if (ratio < minContrast) minContrast = ratio;
  }

  return { checkedNodes: textNodes.length, minFontPx, minContrast };
}

describe('PokedexModalRenderer — Roster Typography, Contrast & 1280x800 Row Density', () => {
  let doc: MockDocument;
  let modalContainer: MockElement;
  let caughtSet: Set<string>;
  let seenSet: Set<string>;
  let startMenu: StartMenuUI;

  const allSpecies = getCompleteDexSpecies();

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;

    modalContainer = doc.createElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    caughtSet = new Set<string>();
    seenSet = new Set<string>();

    // Mix all 251 real species across caught, seen, and unseen states.
    allSpecies.forEach((sp, idx) => {
      if (idx % 3 === 0) {
        caughtSet.add(sp.id);
        seenSet.add(sp.id);
      } else if (idx % 3 === 1) {
        seenSet.add(sp.id);
      }
    });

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

  function openPokedexViaStartMenu(): MockElement {
    startMenu.open();
    const dexMenuBtn = doc.getElementById('start-opt-pokedex');
    expect(dexMenuBtn, 'missing #start-opt-pokedex in Start Menu').not.toBeNull();
    dexMenuBtn!.click();

    const dexModal = doc.getElementById('pokedex-modal');
    expect(dexModal, 'missing #pokedex-modal').not.toBeNull();
    expect(dexModal!.style.display).toBe('flex');
    return dexModal!;
  }

  it('gives every one of the 251 roster rows (caught, seen, unseen) >=11px text and >=4.5:1 effective contrast', () => {
    const dexModal = openPokedexViaStartMenu();
    const rosterColumnBg = parseColor('#141E33')!.rgb;
    const rosterList = dexModal.querySelector('#dex-roster-list');
    expect(rosterList).not.toBeNull();

    const rows = parseHtmlTree(rosterList!.innerHTML).filter((n) => n.attrs['data-dex-id']);
    expect(rows.length).toBe(allSpecies.length);
    expect(rows.length).toBe(251);

    const stateCounts = { caught: 0, seen: 0, unseen: 0 };
    let totalNodesChecked = 0;

    for (const row of rows) {
      const spId = row.attrs['data-dex-id'];
      const sp = allSpecies.find((s) => s.id === spId);
      expect(sp, `unknown species id "${spId}" in roster`).toBeDefined();

      const isCaught = caughtSet.has(spId);
      const isSeen = isCaught || seenSet.has(spId);
      const state = isCaught ? 'caught' : isSeen ? 'seen' : 'unseen';
      stateCounts[state] += 1;

      const { checkedNodes } = assertRowTypographyAndContrast(
        row,
        rosterColumnBg,
        `${sp!.num} ${spId} (${state})`
      );
      totalNodesChecked += checkedNodes;

      // Verify exact canonical placeholder / visible text for each state
      const texts = collectTextElements(row).map((n) => n.text.trim());
      expect(texts).toContain(`#${String(sp!.num).padStart(3, '0')}`);

      if (state === 'unseen') {
        expect(texts).toContain('?');
        expect(texts).toContain('-----');
        expect(texts).toContain('Unknown Species');
        expect(texts).toContain('---');
        expect(row.styles['opacity']).toBe('1');
      } else if (state === 'seen') {
        expect(texts).toContain(sp!.name.toUpperCase());
        expect(texts).toContain(sp!.types.join(' / '));
        expect(texts).toContain('👁️ SEEN');
      } else {
        expect(texts).toContain(sp!.name.toUpperCase());
        expect(texts).toContain(sp!.types.join(' / '));
        expect(texts).toContain('🔴 CAUGHT');
      }
    }

    expect(stateCounts.caught).toBeGreaterThan(80);
    expect(stateCounts.seen).toBeGreaterThan(80);
    expect(stateCounts.unseen).toBeGreaterThan(80);
    expect(totalNodesChecked).toBeGreaterThanOrEqual(251 * 4);
  });

  it('keeps >=11px text and >=4.5:1 contrast after real clicks select caught, seen, and unseen rows', () => {
    const dexModal = openPokedexViaStartMenu();
    const rosterColumnBg = parseColor('#141E33')!.rgb;
    const rosterList = dexModal.querySelector('#dex-roster-list')!;
    const domRows = rosterList.querySelectorAll('button[data-dex-id]');
    const parsedRows = parseHtmlTree(rosterList.innerHTML).filter((n) => n.attrs['data-dex-id']);

    const sampleCaught = allSpecies.find((s) => caughtSet.has(s.id))!;
    const sampleSeen = allSpecies.find((s) => !caughtSet.has(s.id) && seenSet.has(s.id))!;
    const sampleUnseen = allSpecies.find((s) => !seenSet.has(s.id))!;

    for (const target of [sampleUnseen, sampleSeen, sampleCaught]) {
      const domRow = domRows.find((r) => r.getAttribute('data-dex-id') === target.id);
      expect(domRow, `missing DOM row for ${target.id}`).toBeDefined();
      domRow!.click();

      expect(domRow!.style.background).toBe('#192846');
      expect(domRow!.style.borderColor).toBe('#FFD028');

      // Re-validate every parsed row using its live DOM background after the click
      for (const pRow of parsedRows) {
        const rid = pRow.attrs['data-dex-id'];
        const liveRow = domRows.find((r) => r.getAttribute('data-dex-id') === rid)!;
        assertRowTypographyAndContrast(
          pRow,
          rosterColumnBg,
          `after clicking ${target.id}, row ${rid}`,
          liveRow.style.background || undefined
        );
      }
    }
  });

  it('maintains >=11px text and >=4.5:1 contrast across all 6 filter tabs, all 4 sorts, and empty search results', () => {
    const dexModal = openPokedexViaStartMenu();
    const rosterColumnBg = parseColor('#141E33')!.rgb;

    const filterCases = [
      { id: '#dex-filter-all', expectedMin: 251 },
      { id: '#dex-filter-johto', expectedMin: 100 },
      { id: '#dex-filter-kanto', expectedMin: 151 },
      { id: '#dex-filter-caught', expectedMin: caughtSet.size },
      { id: '#dex-filter-seen', expectedMin: seenSet.size },
      { id: '#dex-filter-habitat', expectedMin: 1 },
    ] as const;

    for (const fc of filterCases) {
      const btn = dexModal.querySelector(fc.id);
      expect(btn, `missing ${fc.id}`).not.toBeNull();
      btn!.click();

      const rosterList = dexModal.querySelector('#dex-roster-list')!;
      const rows = parseHtmlTree(rosterList.innerHTML).filter((n) => n.attrs['data-dex-id']);
      expect(rows.length, `${fc.id} row count`).toBeGreaterThanOrEqual(fc.expectedMin);

      for (const row of rows) {
        assertRowTypographyAndContrast(row, rosterColumnBg, `${fc.id} row ${row.attrs['data-dex-id']}`);
      }
    }

    // Return to ALL and test all 4 sort options
    dexModal.querySelector('#dex-filter-all')!.click();
    const sortSelect = dexModal.querySelector('#dex-sort-select')!;
    for (const sortVal of ['num', 'bst', 'name', 'mass'] as const) {
      sortSelect.dispatchChange(sortVal);
      const rosterList = dexModal.querySelector('#dex-roster-list')!;
      const rows = parseHtmlTree(rosterList.innerHTML).filter((n) => n.attrs['data-dex-id']);
      expect(rows.length).toBe(251);
      // Verify first row and last row for each sort mode
      assertRowTypographyAndContrast(rows[0], rosterColumnBg, `sort=${sortVal} first row`);
      assertRowTypographyAndContrast(rows[rows.length - 1], rosterColumnBg, `sort=${sortVal} last row`);
    }

    // Empty search query state
    const searchInput = dexModal.querySelector('#dex-search-input')!;
    searchInput.dispatchInput('zzznomatch');
    const emptyList = dexModal.querySelector('#dex-roster-list')!;
    const emptyNodes = parseHtmlTree(emptyList.innerHTML);
    expect(emptyNodes.length).toBe(1);
    expect(parsePx(emptyNodes[0].styles['font-size'])).toBeGreaterThanOrEqual(11);
    expect(
      contrastRatio(parseColor(emptyNodes[0].styles['color'])!.rgb, parseColor(emptyNodes[0].styles['background'])!.rgb)
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps roster row height compact enough to show at least 8 full rows at 1280x800', () => {
    const dexModal = openPokedexViaStartMenu();
    const modalStyle = parseCssDeclarations(dexModal.style.cssText);
    const viewportH = 800;

    // Resolve height: min(720px, 90vh)
    const minHeightMatch = modalStyle['height']?.match(/min\(\s*(\d+)px\s*,\s*(\d+)vh\s*\)/i);
    expect(minHeightMatch, `unexpected modal height: ${modalStyle['height']}`).not.toBeNull();
    const modalH = Math.min(Number(minHeightMatch![1]), (viewportH * Number(minHeightMatch![2])) / 100);
    expect(modalH).toBe(720);

    // Modal vertical padding (16px top/bottom) + gap (12px between 3 stacked blocks)
    const modalPadMatch = modalStyle['padding']?.match(/(\d+)px/);
    const modalPadY = (modalPadMatch ? Number(modalPadMatch[1]) : 16) * 2;
    const modalGap = parsePx(modalStyle['gap']) ?? 12;

    // Header (~74px incl border/padding) and Search/Filter ribbon (conservative 86px for 2-row wrap, 48px single-row)
    const headerH = 62;
    const ribbonSingleH = 48;
    const ribbonWrappedH = 86;

    // Roster column padding (8px*2) + border (1px*2) + roster header (~28px)
    const rosterChromeH = 16 + 2 + 28;

    const listHeightSingle = modalH - modalPadY - modalGap * 2 - headerH - ribbonSingleH - rosterChromeH;
    const listHeightWrapped = modalH - modalPadY - modalGap * 2 - headerH - ribbonWrappedH - rosterChromeH;

    const rosterList = dexModal.querySelector('#dex-roster-list')!;
    const rosterListStyles = parseCssDeclarations(rosterList.getAttribute('style') || '');
    const rowGap = parsePx(rosterListStyles['gap']) ?? 4;

    const rows = parseHtmlTree(rosterList.innerHTML).filter((n) => n.attrs['data-dex-id']);
    expect(rows.length).toBe(251);

    const sampleRow = rows[0];
    const padParts = (sampleRow.styles['padding'] || '0px 0px').split(/\s+/);
    const padY = (parsePx(padParts[0]) ?? 0) * 2;
    const borderParts = (sampleRow.styles['border'] || '').split(/\s+/);
    const borderY = (parsePx(borderParts[0]) ?? 0) * 2;

    // Name (12px) + type (11px) at line-height 1.2 => ~28px; thumb height is 28px; use conservative 1.35 line-height
    const nameLineH = 12 * 1.35;
    const typeLineH = 11 * 1.35;
    const contentH = Math.max(28, nameLineH + typeLineH);
    const rowH = padY + borderY + contentH;

    const visibleRowsSingle = Math.floor((listHeightSingle + rowGap) / (rowH + rowGap));
    const visibleRowsWrapped = Math.floor((listHeightWrapped + rowGap) / (rowH + rowGap));

    expect(visibleRowsSingle, `single-row ribbon fits ${visibleRowsSingle} rows (rowH=${rowH.toFixed(1)}px, listH=${listHeightSingle}px)`).toBeGreaterThanOrEqual(8);
    expect(visibleRowsWrapped, `wrapped ribbon fits ${visibleRowsWrapped} rows (rowH=${rowH.toFixed(1)}px, listH=${listHeightWrapped}px)`).toBeGreaterThanOrEqual(8);
  });
});
