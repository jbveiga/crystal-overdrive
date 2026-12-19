import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MockDocument, MockElement, installMockDomGlobals, resetDefaultContainers } from './MockDomEnv';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { DEFAULT_NPC_CONTEST_RECORDS } from '../../src/world/BugContestManager';
import { getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';

interface QuoteVariantCase {
  name: string;
  html: string;
  selector: string;
  expectedAttrs: Record<string, string>;
  expectedStyles?: Record<string, string>;
}

const QUOTE_VARIANT_CASES: QuoteVariantCase[] = [
  {
    name: 'double-quoted style containing single-quoted font-family and following declarations',
    html: `<span id="mono" style="font-family: 'Space Mono', monospace; font-size: 10px; color: #FFD028">HP</span>`,
    selector: '#mono',
    expectedAttrs: {
      id: 'mono',
      style: "font-family: 'Space Mono', monospace; font-size: 10px; color: #FFD028",
    },
    expectedStyles: {
      fontFamily: "'Space Mono', monospace",
      fontSize: '10px',
      color: '#FFD028',
    },
  },
  {
    name: 'single-quoted style containing double-quoted font-family and following declarations',
    html: `<span id="mono-sq" style='font-family: "Space Mono", monospace; font-size: 11px; color: #38BDF8'>PP</span>`,
    selector: '#mono-sq',
    expectedAttrs: {
      id: 'mono-sq',
      style: 'font-family: "Space Mono", monospace; font-size: 11px; color: #38BDF8',
    },
    expectedStyles: {
      fontFamily: '"Space Mono", monospace',
      fontSize: '11px',
      color: '#38BDF8',
    },
  },
  {
    name: 'double-quoted style with multiple single-quoted font families',
    html: `<div id="stack" style="font-family: 'Plus Jakarta Sans', 'Space Mono', sans-serif; font-weight: 700">OK</div>`,
    selector: '#stack',
    expectedAttrs: {
      style: "font-family: 'Plus Jakarta Sans', 'Space Mono', sans-serif; font-weight: 700",
    },
    expectedStyles: {
      fontFamily: "'Plus Jakarta Sans', 'Space Mono', sans-serif",
      fontWeight: '700',
    },
  },
  {
    name: 'double-quoted aria-label and title containing apostrophes',
    html: `<button id="farfetchd" type="button" aria-label="#083 Farfetch'd, Caught" title="Prof. Elm's Lab">Farfetch'd</button>`,
    selector: '#farfetchd',
    expectedAttrs: {
      id: 'farfetchd',
      type: 'button',
      'aria-label': "#083 Farfetch'd, Caught",
      title: "Prof. Elm's Lab",
    },
  },
  {
    name: 'single-quoted data and title attributes containing double quotes',
    html: `<div id="msg" data-msg='He said "hello" to "Ash"' title='Item "Potion" x3'>Msg</div>`,
    selector: '#msg',
    expectedAttrs: {
      id: 'msg',
      'data-msg': 'He said "hello" to "Ash"',
      title: 'Item "Potion" x3',
    },
  },
  {
    name: 'mixed quote styles with attributes after embedded quotes',
    html: `<button id="mix" style="font-family: 'Space Mono', monospace; font-size: 12px" data-quote='a "b" c' class="chip active" data-after="kept">Mix</button>`,
    selector: '#mix',
    expectedAttrs: {
      id: 'mix',
      style: "font-family: 'Space Mono', monospace; font-size: 12px",
      'data-quote': 'a "b" c',
      class: 'chip active',
      'data-after': 'kept',
    },
    expectedStyles: {
      fontFamily: "'Space Mono', monospace",
      fontSize: '12px',
    },
  },
  {
    name: 'multiline double-quoted style containing single quotes',
    html: `<div id="multi" style="\n  font-family: 'Space Mono', monospace;\n  font-size: 13px;\n  color: #F6F8F3;\n">Multi</div>`,
    selector: '#multi',
    expectedAttrs: {
      id: 'multi',
      style: "\n  font-family: 'Space Mono', monospace;\n  font-size: 13px;\n  color: #F6F8F3;\n",
    },
    expectedStyles: {
      fontFamily: "'Space Mono', monospace",
      fontSize: '13px',
      color: '#F6F8F3',
    },
  },
  {
    name: 'empty double-quoted and single-quoted attributes',
    html: `<input id="empty" data-empty-dq="" data-empty-sq='' data-after="ok" />`,
    selector: '#empty',
    expectedAttrs: {
      id: 'empty',
      'data-empty-dq': '',
      'data-empty-sq': '',
      'data-after': 'ok',
    },
  },
];

interface StartMenuScreenCase {
  name: string;
  openByClick: (doc: MockDocument, ui: StartMenuUI) => void;
  modalId: string;
  expectFarfetchdButton?: boolean;
}

const START_MENU_SCREENS: StartMenuScreenCase[] = [
  {
    name: 'Pokédex',
    openByClick: (doc) => {
      doc.getElementById('start-opt-pokedex')?.click();
    },
    modalId: 'pokedex-modal',
    expectFarfetchdButton: true,
  },
  {
    name: 'Trainer Card',
    openByClick: (doc) => {
      doc.getElementById('start-opt-trainer')?.click();
    },
    modalId: 'trainer-card-modal',
  },
  {
    name: 'Save Confirm',
    openByClick: (doc) => {
      doc.getElementById('start-opt-save')?.click();
    },
    modalId: 'save-confirm-modal',
  },
  {
    name: 'Settings',
    openByClick: (doc) => {
      doc.getElementById('start-opt-settings')?.click();
    },
    modalId: 'settings-modal',
  },
  {
    name: 'Contest Leaderboard',
    openByClick: (_doc, ui) => {
      ui.openBugContestLeaderboard();
    },
    modalId: 'bug-contest-leaderboard-modal',
  },
];

describe('MockDomEnv attribute parser', () => {
  it.each(QUOTE_VARIANT_CASES)('preserves embedded opposite quotes: $name', (tc) => {
    const host = new MockElement('div');
    host.innerHTML = tc.html;

    const el = host.querySelector(tc.selector);
    expect(el).not.toBeNull();

    for (const [attr, expectedVal] of Object.entries(tc.expectedAttrs)) {
      expect(el!.attributes[attr], `attribute "${attr}"`).toBe(expectedVal);
      expect(el!.getAttribute(attr), `getAttribute("${attr}")`).toBe(expectedVal);
    }

    if (tc.expectedStyles) {
      for (const [prop, expectedVal] of Object.entries(tc.expectedStyles)) {
        expect(el!.style[prop], `style.${prop}`).toBe(expectedVal);
      }
    }
  });

  describe('getAttribute empty-string and missing attribute contract', () => {
    const ATTR_NAMES = ['data-x', 'aria-label', 'title', 'id', 'class', 'style'] as const;

    const EMPTY_ATTR_CASES: Array<{
      name: string;
      attr: (typeof ATTR_NAMES)[number];
      quote: '"' | "'";
    }> = ATTR_NAMES.flatMap((attr) => [
      { name: `${attr}="" (double-quoted empty)`, attr, quote: '"' as const },
      { name: `${attr}='' (single-quoted empty)`, attr, quote: "'" as const },
    ]);

    it.each(EMPTY_ATTR_CASES)('returns "" (not null) for $name', ({ attr, quote }) => {
      const host = new MockElement('div');
      host.innerHTML = `<button ${attr}=${quote}${quote} data-present="yes">btn</button>`;

      const el = host.querySelector('button');
      expect(el).not.toBeNull();
      expect(el!.attributes[attr]).toBe('');
      expect(el!.getAttribute(attr)).toBe('');
      expect(el!.getAttribute(attr)).not.toBeNull();
      expect(el!.getAttribute('data-missing')).toBeNull();

      if (attr.startsWith('data-')) {
        expect(host.querySelectorAll(`[${attr}]`)).toEqual([el]);
        expect(host.querySelectorAll(`[${attr}=${quote}${quote}]`)).toEqual([el]);
      }
    });

    it('returns "" for setAttribute(attr, "") and null only for missing attributes', () => {
      const host = new MockElement('div');
      const el = new MockElement('div');
      el.setAttribute('data-x', '');
      host.appendChild(el);

      expect(el.getAttribute('data-x')).toBe('');
      expect(el.getAttribute('data-x')).not.toBeNull();
      expect(el.getAttribute('data-absent')).toBeNull();
      expect(host.querySelectorAll('[data-x]')).toEqual([el]);
      expect(host.querySelectorAll('[data-x=""]')).toEqual([el]);
      expect(host.querySelectorAll("[data-x='']")).toEqual([el]);
      expect(host.querySelectorAll('[data-absent]')).toEqual([]);
    });
  });

  describe('real StartMenuUI rendered markup', () => {
    let doc: MockDocument;
    let ui: StartMenuUI;

    beforeEach(() => {
      ({ doc } = installMockDomGlobals());
      resetDefaultContainers(doc);

      const speciesIds = new Set(getCompleteDexSpecies().map((s) => s.id));
      ui = new StartMenuUI(
        'modal-container',
        {
          getTrainerName: () => 'GOLD',
          getMoney: () => 14500,
          getBadges: () => ['zephyr', 'hive'],
          getPartyCount: () => 3,
          getCaughtCount: () => speciesIds.size,
          getCaughtSpeciesIds: () => speciesIds,
          getSeenSpeciesIds: () => speciesIds,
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
          onLaunchStadiumBattle: vi.fn(),
          onSaveGame: vi.fn().mockResolvedValue(undefined),
        }
      );
      ui.open();
    });

    it.each(START_MENU_SCREENS)(
      '$name preserves full style declarations after embedded single quotes in font-family',
      (screen) => {
        screen.openByClick(doc, ui);
        const modal = doc.getElementById(screen.modalId);
        expect(modal).not.toBeNull();

        let embeddedFontCount = 0;
        let checkedAfterFontCount = 0;

        const walk = (el: MockElement) => {
          const styleAttr = el.attributes['style'];
          if (styleAttr && /font-family:\s*'/.test(styleAttr)) {
            embeddedFontCount++;

            // Previously cut off right after "font-family: "
            expect(styleAttr).not.toMatch(/font-family:\s*$/);
            expect(el.style.fontFamily).toContain("'");

            const afterFont = styleAttr.match(/font-family:\s*'[^']+'[^;]*;\s*([a-z-]+)\s*:\s*([^;]+)/i);
            if (afterFont) {
              checkedAfterFontCount++;
              const camelProp = afterFont[1].trim().toLowerCase().replace(/-([a-z])/g, (_, l) => l.toUpperCase());
              expect(el.style[camelProp], `${screen.name} style.${camelProp}`).toBe(afterFont[2].trim());
            }
          }
          for (const child of el.children) walk(child);
        };
        walk(modal!);

        expect(embeddedFontCount, `${screen.name} should render single-quoted font-family styles`).toBeGreaterThan(0);
        expect(checkedAfterFontCount, `${screen.name} should preserve declarations after font-family`).toBeGreaterThan(0);

        if (screen.expectFarfetchdButton) {
          const farfetchdRow = modal!
            .querySelectorAll('[data-dex-id]')
            .find((el) => el.getAttribute('data-dex-id') === 'farfetchd');
          expect(farfetchdRow).toBeDefined();
          expect(farfetchdRow!.getAttribute('aria-label')).toBe('#083 Farfetch\u2019d, Caught');
          farfetchdRow!.click();
          expect(doc.getElementById('pokedex-modal')?.innerHTML).toContain('FARFETCH\u2019D');

          const imgsWithOnError: MockElement[] = [];
          const collectImgs = (el: MockElement) => {
            const onerror = el.attributes['onerror'];
            if (onerror) imgsWithOnError.push(el);
            for (const child of el.children) collectImgs(child);
          };
          collectImgs(doc.getElementById('pokedex-modal')!);
          expect(imgsWithOnError.length).toBeGreaterThan(0);
          expect(imgsWithOnError[0].attributes['onerror']).toContain("this.src='./assets/sprites/pokemon/unown_front.png'");
        }
      }
    );
  });
});
