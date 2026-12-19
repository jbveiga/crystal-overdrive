import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { ensureGlobalNeoKantoStyles } from '../../src/ui/styles/globalNeoKantoStyles';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  MockDocument,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const SRC_DIR = path.join(REPO_ROOT, 'src');
const ACTIVE_HIGHLIGHT = '3px solid #F6F8F3';

const INLINE_OUTLINE_NONE_RE =
  /\.style\.(?:outline|outlineStyle)\s*=\s*(?:[^;\n]*?['"](?:none|0(?:[a-z%]+)?)['"])|\.style\.setProperty\(\s*['"]outline(?:-style)?['"]\s*,\s*[^)\n]*?['"](?:none|0(?:[a-z%]+)?)['"]/gi;

function walkSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(fullPath));
    } else if (entry.isFile() && /\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

describe('BugContestSpecimenSwapModal inline outline & :focus-visible compatibility', () => {
  let doc: MockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;
    keyListeners = globals.keyListeners;
    createMockContainer('modal-container', doc);
    ensureGlobalNeoKantoStyles();
  });

  function mountModal(onDecision: (choice: 'keep' | 'replace') => void = () => {}) {
    const currentSpecimen = PokemonFactory.create('caterpie', 10);
    const newCatch = PokemonFactory.create('scyther', 14);
    const modal = new BugContestSpecimenSwapModal('modal-container', {
      currentSpecimen,
      newCatch,
      ballsRemaining: 15,
      timeRemainingSec: 900,
      onDecision,
    });
    const overlay = doc.querySelector('#bug-contest-swap-modal-overlay');
    const btnKeep = overlay?.querySelector('#btn-keep-current');
    const btnReplace = overlay?.querySelector('#btn-replace-catch');
    return { modal, overlay, btnKeep, btnReplace };
  }

  function dispatchKey(key: string): void {
    const event = {
      key,
      preventDefault: () => {},
      stopPropagation: () => {},
    } as KeyboardEvent;
    for (const listener of [...keyListeners]) {
      listener(event);
    }
  }

  it('finds zero JS style.outline / style.outlineStyle = none|0 assignments across src/', () => {
    const files = walkSourceFiles(SRC_DIR);
    expect(files.map((f) => path.relative(REPO_ROOT, f))).toContain(
      'src/ui/BugContestSpecimenSwapModal.ts'
    );

    const violations: Array<{ file: string; line: number; snippet: string }> = [];
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const regex = new RegExp(INLINE_OUTLINE_NONE_RE.source, 'gi');
      let match: RegExpExecArray | null;
      while ((match = regex.exec(content)) !== null) {
        const line = content.slice(0, match.index).split('\n').length;
        const snippet = content.split('\n')[line - 1]?.trim() ?? match[0];
        violations.push({
          file: path.relative(REPO_ROOT, filePath),
          line,
          snippet,
        });
      }
    }

    expect(violations).toEqual([]);
  });

  it('clears inline outline on the inactive button while preserving active highlight across initial render and every arrow key', () => {
    const { modal, btnKeep, btnReplace } = mountModal();
    expect(btnKeep).not.toBeNull();
    expect(btnReplace).not.toBeNull();

    // Global stylesheet :focus-visible rule must be present so cleared inline outline falls back to it.
    const globalStyle = doc.head.querySelector('#global-neo-kanto-styles');
    expect(globalStyle).not.toBeNull();
    expect(globalStyle!.textContent).toContain('button:focus-visible');
    expect(globalStyle!.textContent).toContain('outline: 2px solid #FFD028;');

    const transitions: Array<{
      step: string;
      key: string | null;
      expectedKeepOutline: string;
      expectedReplaceOutline: string;
    }> = [
      {
        step: 'initial mount (keep active)',
        key: null,
        expectedKeepOutline: ACTIVE_HIGHLIGHT,
        expectedReplaceOutline: '',
      },
      {
        step: 'ArrowRight -> replace active',
        key: 'ArrowRight',
        expectedKeepOutline: '',
        expectedReplaceOutline: ACTIVE_HIGHLIGHT,
      },
      {
        step: 'ArrowLeft -> keep active',
        key: 'ArrowLeft',
        expectedKeepOutline: ACTIVE_HIGHLIGHT,
        expectedReplaceOutline: '',
      },
      {
        step: 'ArrowDown -> replace active',
        key: 'ArrowDown',
        expectedKeepOutline: '',
        expectedReplaceOutline: ACTIVE_HIGHLIGHT,
      },
      {
        step: 'ArrowUp -> keep active',
        key: 'ArrowUp',
        expectedKeepOutline: ACTIVE_HIGHLIGHT,
        expectedReplaceOutline: '',
      },
    ];

    for (const row of transitions) {
      if (row.key !== null) {
        dispatchKey(row.key);
      }
      expect(btnKeep!.style.outline, `${row.step}: #btn-keep-current`).toBe(
        row.expectedKeepOutline
      );
      expect(btnKeep!.style.outline, `${row.step}: #btn-keep-current must not be 'none'`).not.toBe(
        'none'
      );
      expect(btnReplace!.style.outline, `${row.step}: #btn-replace-catch`).toBe(
        row.expectedReplaceOutline
      );
      expect(
        btnReplace!.style.outline,
        `${row.step}: #btn-replace-catch must not be 'none'`
      ).not.toBe('none');
    }

    modal.destroy();
    expect(keyListeners).toHaveLength(0);
  });

  it('submits the currently highlighted choice on Enter and defaults to keep on Escape/b/B', () => {
    const cases: Array<{ keys: string[]; expected: 'keep' | 'replace' }> = [
      { keys: ['Enter'], expected: 'keep' },
      { keys: ['ArrowRight', 'Enter'], expected: 'replace' },
      { keys: ['ArrowDown', 'Enter'], expected: 'replace' },
      { keys: ['ArrowRight', 'ArrowLeft', 'Enter'], expected: 'keep' },
      { keys: ['ArrowDown', 'ArrowUp', 'Enter'], expected: 'keep' },
      { keys: ['ArrowRight', 'Escape'], expected: 'keep' },
      { keys: ['ArrowRight', 'b'], expected: 'keep' },
      { keys: ['ArrowRight', 'B'], expected: 'keep' },
    ];

    for (const testCase of cases) {
      let decision: 'keep' | 'replace' | null = null;
      mountModal((choice) => {
        decision = choice;
      });
      for (const key of testCase.keys) {
        dispatchKey(key);
      }
      expect(decision, `keys: ${testCase.keys.join(' -> ')}`).toBe(testCase.expected);
      expect(keyListeners, `listener cleanup after ${testCase.keys.join(' -> ')}`).toHaveLength(0);
    }
  });
});
