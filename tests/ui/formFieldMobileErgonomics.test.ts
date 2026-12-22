import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { SaveManager } from '../../src/core/SaveManager';
import { NamingModalUI } from '../../src/ui/NamingModalUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import {
  renderOptionsModal,
  renderSaveDataModal,
} from '../../src/ui/title/TitleScreenModalsAndStyles';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_DIR = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');
const FORM_FIELD_SOURCE_RE =
  /<(?:input|select|textarea)\b|createElement\(\s*['"](?:input|select|textarea)['"]\s*\)/gi;
const FORM_FIELD_ID_RE =
  /<(?:input|select|textarea)\b[^>]*\bid=["']([^"']+)["']/gi;

const EXEMPT_FONT_INPUT_TYPES = new Set(['range', 'checkbox', 'radio', 'file', 'hidden']);
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', 'password', '']);
/** Visually hidden 1x1 synchronized inputs behind a custom on-screen keypad. */
const VISUALLY_HIDDEN_INPUT_IDS = new Set(['rival-name-input']);

interface ParsedFieldTag {
  tag: string;
  attrs: Record<string, string>;
  styles: Record<string, string>;
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function getSourceFormFieldFiles(): string[] {
  const files = [...walkFiles(UI_DIR), INDEX_HTML];
  const matched: string[] = [];
  for (const filePath of files) {
    const content = fs.readFileSync(filePath, 'utf8');
    FORM_FIELD_SOURCE_RE.lastIndex = 0;
    if (FORM_FIELD_SOURCE_RE.test(content)) {
      matched.push(path.relative(REPO_ROOT, filePath).replace(/\\/g, '/'));
    }
  }
  return matched.sort();
}

function getSourceFormFieldIds(relPath: string): string[] {
  const content = fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
  const ids: string[] = [];
  FORM_FIELD_ID_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FORM_FIELD_ID_RE.exec(content)) !== null) {
    ids.push(match[1]);
  }
  return ids.sort();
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
 * Quote-aware parser for rendered <input>, <select>, and <textarea> tags.
 * Needed because MockElement.innerHTML truncates style="..." at embedded
 * single quotes (e.g. font-family: 'Space Mono').
 */
function parseRenderedFormFields(html: string): ParsedFieldTag[] {
  const fields: ParsedFieldTag[] = [];
  const tagRe = /<(input|select|textarea)\b((?:"[^"]*"|'[^']*'|[^'">])*?)\/?\s*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const attrsStr = match[2] ?? '';
    const attrs: Record<string, string> = {};
    const attrRe = /([a-z0-9_-]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'))?/gi;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRe.exec(attrsStr)) !== null) {
      const name = attrMatch[1].toLowerCase();
      attrs[name] = attrMatch[2] ?? attrMatch[3] ?? '';
    }
    fields.push({
      tag,
      attrs,
      styles: parseCssDeclarations(attrs['style'] ?? ''),
    });
  }
  return fields;
}

function parsePx(raw: string | undefined): number | null {
  if (!raw) return null;
  const match = raw.trim().match(/^([\d.]+)px\b/i);
  return match ? Number(match[1]) : null;
}

function createStartMenuUI(doc: MockDocument): StartMenuUI {
  createMockContainer('overworld-hud-container', doc);
  const caughtSet = new Set(['cyndaquil', 'pidgey']);
  const seenSet = new Set(['cyndaquil', 'pidgey', 'chikorita']);
  let bgmVol = 0.7;
  let sfxVol = 0.7;

  return new StartMenuUI(
    'overworld-hud-container',
    {
      getTrainerName: () => 'GOLD',
      getMoney: () => 5000,
      getBadges: () => ['zephyr'],
      getPartyCount: () => 2,
      getCaughtCount: () => caughtSet.size,
      getCaughtSpeciesIds: () => caughtSet,
      getSeenSpeciesIds: () => seenSet,
      getKeyItems: () => ['POKéGEAR'],
      getPlayTimeSeconds: () => 1200,
      getMapName: () => 'Violet City',
      getBgmVolume: () => bgmVol,
      getSoundVolume: () => sfxVol,
    },
    {
      onOpenParty: () => {},
      onOpenBag: () => {},
      onOpenPokegear: () => {},
      onSaveGame: async () => {},
      onSetBgmVolume: (v) => {
        bgmVol = v;
      },
      onSetSoundVolume: (v) => {
        sfxVol = v;
      },
    }
  );
}

interface ScreenEntry {
  screen: string;
  sourceFile: string;
  expectedIds: string[];
  render: (doc: MockDocument) => {
    root: MockElement;
    verifyInteraction?: (root: MockElement) => void;
  };
}

const SCREEN_RENDERERS: ScreenEntry[] = [
  {
    screen: 'NamingModalUI',
    sourceFile: 'src/ui/NamingModalUI.ts',
    expectedIds: ['rival-name-input'],
    render: (doc) => {
      const container = createMockContainer('overworld-hud-container', doc);
      const modal = new NamingModalUI('overworld-hud-container');
      modal.open({ onConfirm: () => {} }, 'SILVER');
      return {
        root: container,
        verifyInteraction: (root) => {
          const input = root.querySelector('#rival-name-input');
          input?.dispatchInput('kamon');
          expect(input?.value).toBe('KAMON');
        },
      };
    },
  },
  {
    screen: 'PokedexModalRenderer',
    sourceFile: 'src/ui/start-menu/PokedexModalRenderer.ts',
    expectedIds: ['dex-search-input', 'dex-sort-select'],
    render: (doc) => {
      const ui = createStartMenuUI(doc);
      ui.open();
      ui.openPokedex();
      const dexModal = doc.getElementById('pokedex-modal')!;
      return {
        root: dexModal,
        verifyInteraction: (root) => {
          const searchInput = root.querySelector('#dex-search-input')!;
          const sortSelect = root.querySelector('#dex-sort-select')!;
          searchInput.dispatchInput('cynda');
          expect(root.querySelector('#dex-roster-count')?.textContent).toBe('1');
          searchInput.dispatchInput('');
          sortSelect.dispatchChange('name');
          expect(root.querySelector('#dex-roster-count')?.textContent).toBe('251');
        },
      };
    },
  },
  {
    screen: 'SettingsModalRenderer',
    sourceFile: 'src/ui/start-menu/SettingsModalRenderer.ts',
    expectedIds: ['settings-bgm-slider', 'settings-sfx-slider'],
    render: (doc) => {
      const ui = createStartMenuUI(doc);
      ui.open();
      ui.openSettings();
      return { root: doc.getElementById('settings-modal')! };
    },
  },
  {
    screen: 'TitleScreenOptionsModal',
    sourceFile: 'src/ui/title/TitleScreenModalsAndStyles.ts',
    expectedIds: ['opt-bgm-slider', 'opt-sfx-slider'],
    render: (doc) => {
      const container = createMockContainer('title-options-modal', doc);
      renderOptionsModal({
        optionsModalElement: container as unknown as HTMLElement,
        optionsModalOpen: true,
        options: SaveManager.getDefaultOptions(),
        onClose: () => {},
        onUpdateOptions: () => {},
      });
      return { root: container };
    },
  },
  {
    screen: 'TitleScreenSaveDataModal',
    sourceFile: 'src/ui/title/TitleScreenModalsAndStyles.ts',
    expectedIds: [
      'title-import-file-input',
      'title-save-export-textarea',
      'title-save-import-textarea',
    ],
    render: (doc) => {
      const container = createMockContainer('title-save-modal', doc);
      renderSaveDataModal({
        saveModalElement: container as unknown as HTMLElement,
        saveModalOpen: true,
        savePreview: {
          playerName: 'GOLD',
          currentLocationName: 'New Bark Town',
          badgeCount: 1,
          playTimeFormatted: '01:23',
          gender: 'BOY',
          pokedexCount: 5,
          timestamp: 1000,
        },
        onExportSave: async () => '{"ok":true}',
        onImportSave: async () => true,
        onClose: () => {},
      });
      return {
        root: container,
        verifyInteraction: (root) => {
          const importArea = root.querySelector('#title-save-import-textarea');
          importArea?.dispatchInput('{"save":1}');
          expect(importArea?.value).toBe('{"save":1}');
        },
      };
    },
  },
];

describe('Form field mobile ergonomics across every src/ui screen', () => {
  let doc: MockDocument;

  beforeEach(() => {
    doc = installMockDomGlobals().doc;
  });

  it('covers every file under src/ui and index.html containing input, select, or textarea', () => {
    const discoveredFiles = getSourceFormFieldFiles();
    const coveredFiles = [...new Set(SCREEN_RENDERERS.map((s) => s.sourceFile))].sort();
    expect(discoveredFiles).toEqual(coveredFiles);

    for (const file of discoveredFiles) {
      const sourceIds = getSourceFormFieldIds(file);
      const coveredIds = SCREEN_RENDERERS.filter((s) => s.sourceFile === file)
        .flatMap((s) => s.expectedIds)
        .sort();
      expect(coveredIds, `form field IDs in ${file}`).toEqual(sourceIds);
    }
  });

  it.each(SCREEN_RENDERERS)(
    '$screen enforces >=16px font-size, inputmode/autocapitalize on text inputs, and >=44px min-height on visible controls',
    (entry) => {
      const { root, verifyInteraction } = entry.render(doc);
      const fields = parseRenderedFormFields(root.innerHTML);
      const renderedIds = fields.map((f) => f.attrs['id'] ?? '').sort();

      expect(renderedIds).toEqual([...entry.expectedIds].sort());

      for (const field of fields) {
        const id = field.attrs['id'] || field.tag;
        const inputType = (field.attrs['type'] ?? '').toLowerCase();
        const isExemptFontType =
          field.tag === 'input' && EXEMPT_FONT_INPUT_TYPES.has(inputType);
        const isTextInput =
          field.tag === 'textarea' ||
          (field.tag === 'input' && TEXT_INPUT_TYPES.has(inputType));

        if (!isExemptFontType) {
          const fontSizePx = parsePx(field.styles['font-size']);
          expect(
            fontSizePx,
            `${entry.screen} #${id} must declare explicit font-size >= 16px to prevent iOS auto-zoom`
          ).not.toBeNull();
          expect(
            fontSizePx!,
            `${entry.screen} #${id} font-size (${fontSizePx}px) must be >= 16px`
          ).toBeGreaterThanOrEqual(16);

          if (!VISUALLY_HIDDEN_INPUT_IDS.has(id)) {
            const minHeightPx = parsePx(field.styles['min-height']);
            expect(
              minHeightPx,
              `${entry.screen} #${id} must declare min-height >= 44px touch target`
            ).not.toBeNull();
            expect(
              minHeightPx!,
              `${entry.screen} #${id} min-height (${minHeightPx}px) must be >= 44px`
            ).toBeGreaterThanOrEqual(44);
          }
        }

        if (isTextInput) {
          expect(
            field.attrs['inputmode']?.trim() ?? '',
            `${entry.screen} #${id} must declare non-empty inputmode`
          ).not.toBe('');
          expect(
            field.attrs['autocapitalize']?.trim() ?? '',
            `${entry.screen} #${id} must declare non-empty autocapitalize`
          ).not.toBe('');
        }
      }

      verifyInteraction?.(root);
    }
  );
});
