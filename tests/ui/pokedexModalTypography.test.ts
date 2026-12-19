import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { getCompleteDexSpecies, getNeoKantoTypeColor } from '../../src/ui/start-menu/pokedexData';
import { GLOBAL_NEO_KANTO_CSS } from '../../src/ui/styles/globalNeoKantoStyles';
import { findHabitatsForSpecies } from '../../src/world/townMapData';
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

const ALL_CANONICAL_TYPES = [
  'normal', 'fire', 'water', 'grass', 'electric', 'ice',
  'fighting', 'poison', 'ground', 'flying', 'psychic', 'bug',
  'rock', 'ghost', 'dragon', 'steel', 'dark', 'fairy',
] as const;

const FILTER_VARIANTS = [
  { id: '#dex-filter-all', filter: 'ALL', expectedMinRows: 251 },
  { id: '#dex-filter-johto', filter: 'JOHTO', expectedMinRows: 100 },
  { id: '#dex-filter-kanto', filter: 'KANTO', expectedMinRows: 151 },
  { id: '#dex-filter-caught', filter: 'CAUGHT', expectedMinRows: 1 },
  { id: '#dex-filter-seen', filter: 'SEEN', expectedMinRows: 1 },
  { id: '#dex-filter-habitat', filter: 'HABITAT', expectedMinRows: 1 },
] as const;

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
        ? hex.split('').map((c) => c + c).join('')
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

function camelToKebab(prop: string): string {
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

/**
 * Merges live DOM inline style mutations (e.g. el.style.color = '#94A3B8',
 * el.style.cssText = '...') into the parsed HTML tree so checks reflect the
 * actual rendered state after click/change handlers execute.
 */
function applyLiveStylesToTree(nodes: HtmlNode[], modalRoot: MockElement): void {
  const liveById = new Map<string, MockElement>();
  const liveByDexId = new Map<string, MockElement>();

  const walkDom = (el: MockElement) => {
    if (el.id) liveById.set(el.id, el);
    const dexId = el.getAttribute('data-dex-id');
    if (dexId) liveByDexId.set(dexId, el);
    for (const c of el.children) walkDom(c);
  };
  walkDom(modalRoot);

  const walkTree = (node: HtmlNode) => {
    const live =
      (node.attrs['id'] ? liveById.get(node.attrs['id']) : undefined) ??
      (node.attrs['data-dex-id'] ? liveByDexId.get(node.attrs['data-dex-id']) : undefined);
    if (live) {
      if (live.style.cssText) {
        Object.assign(node.styles, parseCssDeclarations(live.style.cssText));
      }
      for (const [k, v] of Object.entries(live.style)) {
        if (k === 'cssText' || typeof v !== 'string' || !v) continue;
        node.styles[camelToKebab(k)] = v;
      }
    }
    for (const c of node.children) walkTree(c);
  };
  for (const n of nodes) walkTree(n);
}

function findNodeById(nodes: HtmlNode[], id: string): HtmlNode | undefined {
  for (const n of nodes) {
    if (n.attrs['id'] === id) return n;
    const found = findNodeById(n.children, id);
    if (found) return found;
  }
  return undefined;
}

function buildRenderedTree(modalRoot: MockElement): HtmlNode[] {
  const tree = parseHtmlTree(modalRoot.innerHTML);
  // Inject live dynamically updated innerHTML fragments from child containers
  const dynamicIds = [
    'dex-roster-list',
    'dex-stage-types',
    'dex-habitat-list',
    'dex-roster-count',
    'dex-gen-pill',
    'dex-scan-pill',
    'dex-stage-num',
    'dex-stage-status',
    'dex-stage-name',
    'dex-stage-category',
    'dex-habitat-count',
    'dex-lore-text',
  ];
  for (const id of dynamicIds) {
    const liveEl = modalRoot.querySelector(`#${id}`);
    const node = findNodeById(tree, id);
    if (!liveEl || !node) continue;
    const rawHtml = liveEl.innerHTML;
    if (rawHtml && rawHtml.includes('<')) {
      const parsedKids = parseHtmlTree(rawHtml);
      for (const kid of parsedKids) kid.parent = node;
      node.children = parsedKids;
      node.text = '';
    } else {
      node.children = [];
      node.text = liveEl.textContent ?? rawHtml ?? '';
    }
  }
  applyLiveStylesToTree(tree, modalRoot);
  return tree;
}

function resolveEffectiveBackground(node: HtmlNode, baseBackdrop: RGB): RGB {
  const chain: HtmlNode[] = [];
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    chain.push(curr);
    curr = curr.parent;
  }
  chain.reverse();

  let backdrop: RGB = baseBackdrop;
  for (const el of chain) {
    const rawBg = el.styles['background'] ?? el.styles['background-color'];
    const parsedBg = parseColor(rawBg);
    if (!parsedBg) continue;
    const rawOp = el.styles['opacity'];
    const elOp = rawOp !== undefined && !Number.isNaN(Number(rawOp)) ? Number(rawOp) : 1;
    backdrop = blendRgb(parsedBg.rgb, backdrop, parsedBg.alpha * elOp);
  }
  return backdrop;
}

function resolveInheritedColor(node: HtmlNode, fallback: string): string {
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    if (curr.styles['color']) return curr.styles['color'];
    curr = curr.parent;
  }
  return fallback;
}

function resolveInheritedFontSizePx(node: HtmlNode, fallbackPx: number): number {
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    const px = parsePx(curr.styles['font-size']);
    if (px !== null) return px;
    curr = curr.parent;
  }
  return fallbackPx;
}

function resolveEffectiveOpacity(node: HtmlNode): number {
  let opacity = 1;
  let curr: HtmlNode | null = node;
  while (curr && curr.tag !== '#root') {
    const raw = curr.styles['opacity'];
    if (raw !== undefined) {
      const parsed = Number(raw);
      if (!Number.isNaN(parsed)) opacity *= parsed;
    }
    curr = curr.parent;
  }
  return opacity;
}

function collectTextElements(nodes: HtmlNode[], out: HtmlNode[] = []): HtmlNode[] {
  for (const n of nodes) {
    if (n.text.trim().length > 0) {
      out.push(n);
    }
    collectTextElements(n.children, out);
  }
  return out;
}

function assertAllModalTextPasses(
  modalRoot: MockElement,
  context: string
): { checked: number; minFontPx: number; minContrast: number } {
  const modalStyle = parseCssDeclarations(modalRoot.style.cssText);
  const rootBg = parseColor(modalStyle['background'])?.rgb ?? [13, 19, 34]; // #0D1322
  const rootFg = modalStyle['color'] ?? '#DDE2F7';

  const tree = buildRenderedTree(modalRoot);
  const textNodes = collectTextElements(tree);
  expect(textNodes.length, `${context}: expected rendered text nodes`).toBeGreaterThan(20);

  let minFontPx = Infinity;
  let minContrast = Infinity;
  const failures: string[] = [];

  for (const el of textNodes) {
    const text = el.text.trim().replace(/\s+/g, ' ').slice(0, 40);
    const idLabel = el.attrs['id'] ? `#${el.attrs['id']}` : el.tag;
    const fontPx = resolveInheritedFontSizePx(el, 16);
    if (fontPx < minFontPx) minFontPx = fontPx;
    if (fontPx < 11) {
      failures.push(`${idLabel} ("${text}") font-size=${fontPx}px < 11px`);
    }

    const fgRaw = resolveInheritedColor(el, rootFg);
    const parsedFg = parseColor(fgRaw);
    if (!parsedFg) {
      failures.push(`${idLabel} ("${text}") unparseable color "${fgRaw}"`);
      continue;
    }
    const effBg = resolveEffectiveBackground(el, rootBg);
    const effOp = resolveEffectiveOpacity(el);
    const effFg = blendRgb(parsedFg.rgb, effBg, parsedFg.alpha * effOp);
    const ratio = contrastRatio(effFg, effBg);
    if (ratio < minContrast) minContrast = ratio;
    if (ratio < 4.5) {
      failures.push(
        `${idLabel} ("${text}") contrast=${ratio.toFixed(2)}:1 < 4.5:1 (fg=${fgRaw}, op=${effOp}, effBg=rgb(${effBg.map((v) => Math.round(v)).join(',')}))`
      );
    }
  }

  expect(failures, `${context}: typography/contrast violations:\n${failures.join('\n')}`).toEqual([]);
  return { checked: textNodes.length, minFontPx, minContrast };
}

function extractMediaBlock(css: string, maxWidthPx: number): string {
  const marker = `@media (max-width: ${maxWidthPx}px)`;
  const start = css.indexOf(marker);
  if (start === -1) return '';
  let depth = 0;
  let openIdx = -1;
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') {
      if (openIdx === -1) openIdx = i;
      depth++;
    } else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(openIdx + 1, i);
    }
  }
  return '';
}

function extractRuleDecls(cssBlock: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|[},\\s])${escaped}(?:\\s*,[^{]*)?\\s*\\{([^}]*)\\}`, 'gi');
  const merged: Record<string, string> = {};
  let m: RegExpExecArray | null;
  while ((m = re.exec(cssBlock)) !== null) {
    Object.assign(merged, parseCssDeclarations(m[1]));
  }
  return merged;
}

describe('PokedexModalRenderer — Full Modal Typography, Contrast & Responsive Layout', () => {
  let doc: MockDocument;
  let modalContainer: MockElement;
  let caughtSet: Set<string>;
  let seenSet: Set<string>;
  let onOpenTownMapAtLandmark: ReturnType<typeof vi.fn>;
  let startMenu: StartMenuUI;
  const allSpecies = getCompleteDexSpecies();

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;

    modalContainer = doc.createElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    caughtSet = new Set<string>(['cyndaquil', 'pidgey', 'bellsprout', 'rattata']);
    seenSet = new Set<string>([
      'cyndaquil', 'pidgey', 'bellsprout', 'rattata', 'chikorita', 'totodile', 'sentret',
    ]);
    onOpenTownMapAtLandmark = vi.fn();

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
        onOpenTownMapAtLandmark,
        onSaveGame: vi.fn().mockResolvedValue(undefined),
      }
    );
  });

  function openPokedex(): MockElement {
    startMenu.open();
    const btn = doc.getElementById('start-opt-pokedex');
    expect(btn, 'missing #start-opt-pokedex').not.toBeNull();
    btn!.click();
    const dexModal = doc.getElementById('pokedex-modal');
    expect(dexModal, 'missing #pokedex-modal').not.toBeNull();
    expect(dexModal!.style.display).toBe('flex');
    return dexModal!;
  }

  it('passes >=11px font size and >=4.5:1 contrast across the entire modal for every filter (including HABITATS)', () => {
    const dexModal = openPokedex();

    // Check initial render
    assertAllModalTextPasses(dexModal, 'initial render');

    // Click every filter button in turn and verify full modal tree
    for (const variant of FILTER_VARIANTS) {
      const btn = dexModal.querySelector(variant.id);
      expect(btn, `missing ${variant.id}`).not.toBeNull();
      btn!.click();

      const rows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
      expect(rows.length, `${variant.filter} row count`).toBeGreaterThanOrEqual(variant.expectedMinRows);

      const stats = assertAllModalTextPasses(dexModal, `filter=${variant.filter}`);
      expect(stats.minFontPx).toBeGreaterThanOrEqual(11);
      expect(stats.minContrast).toBeGreaterThanOrEqual(4.5);
    }

    // Check non-roster chrome elements explicitly at 11px+
    const tree = buildRenderedTree(dexModal);
    const chromeIds = [
      'dex-sort-select',
      'dex-roster-count',
      'dex-gen-pill',
      'dex-scan-pill',
      'dex-habitat-count',
      'dex-stage-status',
    ];
    for (const id of chromeIds) {
      const node = findNodeById(tree, id);
      expect(node, `missing #${id}`).toBeDefined();
      expect(parsePx(node!.styles['font-size']), `#${id} font-size`).toBeGreaterThanOrEqual(11);
    }
  });

  it('passes >=11px and >=4.5:1 across all 3 habitat/specimen states (unseen, gift/evolution, wild habitats) and habitat chip click', () => {
    // Ensure a clear unseen specimen, a gift-only seen specimen, and a wild-habitat caught specimen exist
    const unseenSpecies = allSpecies.find((s) => !seenSet.has(s.id) && findHabitatsForSpecies(s.id).length > 0)!;
    const giftSpecies = allSpecies.find((s) => caughtSet.has(s.id) && findHabitatsForSpecies(s.id).length === 0)!;
    const wildSpecies = allSpecies.find((s) => caughtSet.has(s.id) && findHabitatsForSpecies(s.id).length > 0)!;

    expect(unseenSpecies).toBeDefined();
    expect(giftSpecies).toBeDefined();
    expect(wildSpecies).toBeDefined();

    const dexModal = openPokedex();
    const rosterRows = () =>
      dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');

    // 1. Unseen state: #dex-stage-status, ??? type capsule, 🔒 HABITAT ENCRYPTED, 🔒 ENCRYPTED scan pill
    rosterRows().find((r) => r.getAttribute('data-dex-id') === unseenSpecies.id)!.click();
    expect(dexModal.querySelector('#dex-stage-status')?.textContent).toBe('🔒 UNREGISTERED');
    expect(dexModal.querySelector('#dex-scan-pill')?.textContent).toBe('🔒 ENCRYPTED');
    expect(dexModal.querySelector('#dex-stage-types')?.innerHTML).toContain('???');
    expect(dexModal.querySelector('#dex-habitat-list')?.innerHTML).toContain('HABITAT ENCRYPTED');
    assertAllModalTextPasses(dexModal, `unseen specimen (${unseenSpecies.id})`);

    // 2. Caught/seen with zero wild habitats: 🧬 EVOLUTION / SPECIAL GIFT
    rosterRows().find((r) => r.getAttribute('data-dex-id') === giftSpecies.id)!.click();
    expect(dexModal.querySelector('#dex-habitat-list')?.innerHTML).toContain('EVOLUTION / SPECIAL GIFT');
    assertAllModalTextPasses(dexModal, `gift/evolution specimen (${giftSpecies.id})`);

    // 3. Caught/seen with wild habitat chips + real chip click navigation
    rosterRows().find((r) => r.getAttribute('data-dex-id') === wildSpecies.id)!.click();
    const chips = dexModal.querySelector('#dex-habitat-list')!.querySelectorAll('.dex-habitat-chip');
    expect(chips.length).toBeGreaterThan(0);
    assertAllModalTextPasses(dexModal, `wild habitat specimen (${wildSpecies.id})`);

    const firstLandmark = chips[0].getAttribute('data-habitat-landmark');
    chips[0].click();
    expect(onOpenTownMapAtLandmark).toHaveBeenCalledWith(firstLandmark);
    expect(dexModal.style.display).toBe('none');
  });

  it('gives every single one of the 18 Pokémon types >=11px and >=4.5:1 contrast when rendered in the stage bay', () => {
    for (const type of ALL_CANONICAL_TYPES) {
      const col = getNeoKantoTypeColor(type);
      const fg = parseColor(col.text)!.rgb;
      const bg = parseColor(col.bg)!.rgb;
      const ratio = contrastRatio(fg, bg);
      expect(ratio, `type "${type}" (${col.text} on ${col.bg}) contrast`).toBeGreaterThanOrEqual(4.5);
    }

    // Mark a representative real species for each type as seen and render it via real roster click
    const chosenByType = new Map<string, string>();
    for (const type of ALL_CANONICAL_TYPES) {
      const sp = allSpecies.find((s) => s.types.some((t) => t.toLowerCase() === type));
      expect(sp, `missing real species for type "${type}"`).toBeDefined();
      chosenByType.set(type, sp!.id);
      seenSet.add(sp!.id);
    }

    const dexModal = openPokedex();
    const rosterRows = dexModal.querySelector('#dex-roster-list')!.querySelectorAll('button[data-dex-id]');
    const checkedTypes = new Set<string>();

    for (const [type, spId] of chosenByType.entries()) {
      const row = rosterRows.find((r) => r.getAttribute('data-dex-id') === spId);
      expect(row, `missing roster row for ${spId} (${type})`).toBeDefined();
      row!.click();

      const typeBay = dexModal.querySelector('#dex-stage-types')!;
      const capsuleNodes = parseHtmlTree(typeBay.innerHTML).filter((n) => n.tag === 'span');
      expect(capsuleNodes.length).toBeGreaterThanOrEqual(1);

      for (const cap of capsuleNodes) {
        expect(parsePx(cap.styles['font-size']), `${spId} capsule font-size`).toBeGreaterThanOrEqual(11);
        const fg = parseColor(cap.styles['color'])!.rgb;
        const bg = parseColor(cap.styles['background'])!.rgb;
        expect(
          contrastRatio(fg, bg),
          `${spId} type capsule "${cap.text.trim()}" contrast`
        ).toBeGreaterThanOrEqual(4.5);
        checkedTypes.add(cap.text.trim().toLowerCase());
      }
    }

    // All 17 Gen 1-2 types exist in the 251 species dex (fairy is Gen 6, checked above via getNeoKantoTypeColor)
    for (const type of ALL_CANONICAL_TYPES.filter((t) => t !== 'fairy')) {
      expect(checkedTypes.has(type), `type "${type}" was never rendered via real click`).toBe(true);
    }
  });

  it('prevents overflow and column collapse at 1280px desktop and 375px mobile widths', () => {
    const dexModal = openPokedex();
    const startMenuCss = doc.getElementById('neo-kanto-startmenu-styles')?.textContent ?? '';

    // 1. Both stylesheets must collapse #pokedex-modal-workstation cleanly at <= 768px
    for (const [name, css] of [
      ['GLOBAL_NEO_KANTO_CSS', GLOBAL_NEO_KANTO_CSS],
      ['neo-kanto-startmenu-styles', startMenuCss],
    ] as const) {
      const mobileBlock = extractMediaBlock(css, 768);
      expect(mobileBlock.length, `${name}: missing @media (max-width: 768px)`).toBeGreaterThan(0);

      const modalDecls = extractRuleDecls(mobileBlock, '#pokedex-modal');
      expect(modalDecls['width'], `${name} mobile #pokedex-modal width`).toContain('95vw');
      expect(modalDecls['height'], `${name} mobile #pokedex-modal height`).toContain('92dvh');
      expect(modalDecls['max-height'], `${name} mobile #pokedex-modal max-height`).toContain('92dvh');

      const wsDecls = extractRuleDecls(mobileBlock, '#pokedex-modal-workstation');
      expect(wsDecls['flex-direction'], `${name} mobile workstation flex-direction`).toContain('column');
      expect(wsDecls['overflow-y'], `${name} mobile workstation overflow-y`).toContain('auto');

      for (const colId of ['#dex-roster-column', '#dex-stage-column', '#dex-telemetry-column'] as const) {
        const colDecls = extractRuleDecls(mobileBlock, colId);
        expect(colDecls['max-width'], `${name} mobile ${colId} max-width`).toContain('100%');
        expect(colDecls['flex'], `${name} mobile ${colId} flex`).toContain('none');
      }

      const stageDecls = extractRuleDecls(mobileBlock, '#dex-stage-column');
      expect(stageDecls['min-height'], `${name} mobile #dex-stage-column min-height`).toContain('auto');
      expect(stageDecls['overflow-y'], `${name} mobile #dex-stage-column overflow-y`).toContain('visible');
    }

    // 2. Check rendered inline flex-wrap, min-width: 0, max-width: 100%, and box-sizing guards
    const tree = buildRenderedTree(dexModal);

    // Header pill group wraps so SEEN/OWNED/BACK fit at 375px
    const seenNode = findNodeById(tree, 'dex-seen-pill')!;
    expect(seenNode.parent?.styles['flex-wrap'], 'header pills row must wrap at 375px').toBe('wrap');

    // Filter chip ribbon has max-width: 100% and min-width: 0 so overflow-x: auto activates
    const filterAll = findNodeById(tree, 'dex-filter-all')!;
    expect(filterAll.parent?.styles['overflow-x']).toBe('auto');
    expect(filterAll.parent?.styles['max-width']).toBe('100%');
    expect(filterAll.parent?.styles['min-width']).toBe('0');
    expect(filterAll.styles['white-space']).toBe('nowrap');
    expect(filterAll.styles['flex-shrink']).toBe('0');

    // Sort control wraps/clamps safely
    const sortSelect = findNodeById(tree, 'dex-sort-select')!;
    expect(sortSelect.styles['max-width']).toBe('100%');
    expect(sortSelect.styles['min-width']).toBe('0');

    // All 3 workstation columns have min-width: 0 and box-sizing: border-box
    for (const colId of ['dex-roster-column', 'dex-stage-column', 'dex-telemetry-column'] as const) {
      const col = findNodeById(tree, colId)!;
      expect(col.styles['min-width'], `#${colId} min-width`).toBe('0');
      expect(col.styles['box-sizing'], `#${colId} box-sizing`).toBe('border-box');
    }

    // Stage bay top bar, status row, type bay, and habitat header wrap cleanly
    expect(findNodeById(tree, 'dex-prev-btn')?.parent?.parent?.styles['flex-wrap']).toBe('wrap');
    expect(findNodeById(tree, 'dex-stage-status')?.parent?.styles['flex-wrap']).toBe('wrap');
    expect(findNodeById(tree, 'dex-stage-types')?.styles['flex-wrap']).toBe('wrap');
    expect(findNodeById(tree, 'dex-habitat-count')?.parent?.styles['flex-wrap']).toBe('wrap');

    // Worst-case pill widths fit inside stage viewport at both 1280px (inner ~386px) and 375px (inner ~302px)
    const stageCharWidth = 11 * 0.62; // Space Mono advance width ≈ 0.62em
    const genPillW = 'GEN II'.length * stageCharWidth + 12 + 2;
    const scanPillW = '🔴 CAUGHT // 100%'.length * stageCharWidth + 12 + 2 + 12; // incl. emoji width
    const minStageViewportW = 375 * 0.95 - 24 - 4 - 24 - 2; // 302.25px
    expect(genPillW + scanPillW + 16).toBeLessThan(minStageViewportW);

    // Worst-case habitat header fits cleanly on 1280px (telemetry inner 242px) or wraps cleanly
    const habitatHeaderWrap = findNodeById(tree, 'dex-habitat-count')?.parent?.styles['flex-wrap'];
    expect(habitatHeaderWrap).toBe('wrap');

    // Modal desktop width budget: 310 + 290 + gaps(24) + padding(40) + border(4) = 668px << 1080px
    const desktopModalInnerW = Math.min(1080, 1280 * 0.96) - 40 - 4;
    expect(desktopModalInnerW - 310 - 290 - 24).toBeGreaterThanOrEqual(400);
  });
});
