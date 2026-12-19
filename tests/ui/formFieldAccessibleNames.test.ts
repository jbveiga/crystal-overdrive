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

function getFormFields(root: MockElement): MockElement[] {
  return [
    ...root.querySelectorAll('input'),
    ...root.querySelectorAll('select'),
    ...root.querySelectorAll('textarea'),
  ];
}

/**
 * Resolves accessible name strictly (placeholder is intentionally excluded):
 * 1. aria-label
 * 2. aria-labelledby
 * 3. <label for="<id>">
 */
function resolveAccessibleName(field: MockElement, scope: MockElement, doc: MockDocument): string {
  const ariaLabel = field.getAttribute('aria-label')?.trim() ?? '';
  if (ariaLabel) return ariaLabel;

  const labelledBy = field.getAttribute('aria-labelledby')?.trim() ?? '';
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => scope.querySelector(`#${id}`)?.textContent.trim() || doc.getElementById(id)?.textContent.trim() || '')
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' ');
  }

  if (field.id) {
    const labels = [...scope.querySelectorAll('label'), ...doc.querySelectorAll('label')];
    const matching = labels.find((lbl) => lbl.getAttribute('for') === field.id);
    const labelText = matching?.textContent.trim() ?? '';
    if (labelText) return labelText;
  }

  return '';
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

function createStartMenuUI(doc: MockDocument, onVolumeChange?: { bgm: (v: number) => void; sfx: (v: number) => void }): StartMenuUI {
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
        onVolumeChange?.bgm(v);
      },
      onSetSoundVolume: (v) => {
        sfxVol = v;
        onVolumeChange?.sfx(v);
      },
    }
  );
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
          const placeholder = searchInput.getAttribute('placeholder') ?? '';
          expect(placeholder.length).toBeGreaterThan(0);
          // Must fit inside min-width: 200px (178px inner text area) at 16px Space Mono (~10px/char)
          expect(placeholder.length).toBeLessThanOrEqual(17);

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
      const recorded = { bgm: -1, sfx: -1 };
      const ui = createStartMenuUI(doc, {
        bgm: (v) => {
          recorded.bgm = v;
        },
        sfx: (v) => {
          recorded.sfx = v;
        },
      });
      ui.open();
      ui.openSettings();
      const settingsModal = doc.getElementById('settings-modal')!;
      return {
        root: settingsModal,
        verifyInteraction: (root) => {
          root.querySelector('#settings-bgm-slider')?.dispatchInput('35');
          root.querySelector('#settings-sfx-slider')?.dispatchInput('60');
          expect(recorded.bgm).toBeCloseTo(0.35);
          expect(recorded.sfx).toBeCloseTo(0.6);
        },
      };
    },
  },
  {
    screen: 'TitleScreenOptionsModal',
    sourceFile: 'src/ui/title/TitleScreenModalsAndStyles.ts',
    expectedIds: ['opt-bgm-slider', 'opt-sfx-slider'],
    render: (doc) => {
      const container = createMockContainer('title-options-modal', doc);
      const updates: Array<Record<string, unknown>> = [];
      renderOptionsModal({
        optionsModalElement: container as unknown as HTMLElement,
        optionsModalOpen: true,
        options: SaveManager.getDefaultOptions(),
        onClose: () => {},
        onUpdateOptions: (patch) => updates.push(patch as Record<string, unknown>),
      });
      return {
        root: container,
        verifyInteraction: (root) => {
          root.querySelector('#opt-bgm-slider')?.dispatchInput('25');
          root.querySelector('#opt-sfx-slider')?.dispatchInput('80');
          expect(updates).toEqual([{ bgmVolume: 0.25 }, { soundVolume: 0.8 }]);
        },
      };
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
          caughtCount: 3,
          seenCount: 5,
          money: 3000,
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

describe('Form field accessible names across every src/ui screen', () => {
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
    '$screen renders every form field with a non-empty accessible name (not placeholder-only)',
    (entry) => {
      const { root, verifyInteraction } = entry.render(doc);
      const fields = getFormFields(root);
      const renderedIds = fields.map((f) => f.id).sort();

      expect(renderedIds).toEqual([...entry.expectedIds].sort());

      for (const field of fields) {
        const name = resolveAccessibleName(field, root, doc);
        expect(
          name,
          `${entry.screen} #${field.id || field.tagName.toLowerCase()} must have aria-label, aria-labelledby, or <label for>`
        ).not.toBe('');
      }

      verifyInteraction?.(root);
    }
  );

  it('shortens Pokedex #dex-search-input placeholder to fit at 1280px and 375px viewports', () => {
    const ui = createStartMenuUI(doc);
    ui.open();
    ui.openPokedex();
    const dexModal = doc.getElementById('pokedex-modal')!;
    const searchInput = dexModal.querySelector('#dex-search-input')!;
    const placeholder = searchInput.getAttribute('placeholder') ?? '';

    expect(placeholder).toBe('NAME, # OR TYPE');
    // At 16px Space Mono (~9.6–10px/char), 15 chars ≈ 150px text width, fitting within min-width 200px (178px inner) and 375px mobile width.
    expect(placeholder.length).toBeLessThanOrEqual(17);
  });
});
