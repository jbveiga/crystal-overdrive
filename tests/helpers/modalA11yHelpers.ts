import { vi } from 'vitest';
export {
  REPO_ROOT, UI_ROOT, parseColor, alphaBlend, relativeLuminance, contrastRatio, discoverDialogSourceFiles,
  DEFAULT_DARK_BG, installEnhancedDom, isFocusable, collectVisibleFocusables, isDescendantOrSelf,
  resolveAccessibleName, auditRenderedTypographyAndContrast, pressKey, makeInventory, makeParty,
  makeFourMoveMon, sampleNewMove, makeStartMenu, makeTitleScreen,
};
export type { RGBA, FocusableMockDoc, ModalCase };
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { showReleaseConfirmModal } from '../../src/ui/box/BoxStylesAndReleaseModal';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { RadioTowerQuizUI } from '../../src/ui/RadioTowerQuizUI';
import { DeptStoreElevatorUI } from '../../src/ui/DeptStoreElevatorUI';
import { UnownWordsModalUI } from '../../src/ui/UnownWordsModalUI';
import { DiplomaModalUI } from '../../src/ui/DiplomaModalUI';
import { RuinsPuzzleModalUI } from '../../src/ui/RuinsPuzzleModalUI';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { NamingModalUI } from '../../src/ui/NamingModalUI';
import { BattleMoveMenuAndForgetModal } from '../../src/ui/battle/BattleMoveMenuAndForgetModal';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { SlotMachineUI } from '../../src/ui/SlotMachineUI';
import { CardFlipUI } from '../../src/ui/CardFlipUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { TitleScreenUI } from '../../src/ui/TitleScreenUI';
import { mountGitHubReportButton } from '../../src/ui/BugReportModal';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import type { SavePreview } from '../../src/types/game';
import { MockDocument, MockElement, installMockDomGlobals, createMockContainer } from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_ROOT = path.join(REPO_ROOT, 'src/ui');

type RGBA = [number, number, number, number];

function parseColor(raw: string): RGBA | null {
  const s = raw.trim().toLowerCase();
  if (s === 'white') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  if (s === 'transparent' || s === 'inherit' || s === 'currentcolor' || s === 'none') return null;

  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) {
    return [
      parseInt(m[1][0] + m[1][0], 16),
      parseInt(m[1][1] + m[1][1], 16),
      parseInt(m[1][2] + m[1][2], 16),
      1,
    ];
  }
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) {
    return [
      parseInt(m[1].slice(0, 2), 16),
      parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16),
      1,
    ];
  }
  m = s.match(/^#([0-9a-f]{8})$/);
  if (m) {
    return [
      parseInt(m[1].slice(0, 2), 16),
      parseInt(m[1].slice(2, 4), 16),
      parseInt(m[1].slice(4, 6), 16),
      parseInt(m[1].slice(6, 8), 16) / 255,
    ];
  }
  m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }
  return null;
}

function alphaBlend(fg: RGBA, bg: RGBA): RGBA {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
    1,
  ];
}

function relativeLuminance([r, g, b]: RGBA): number {
  const toLinear = (c: number) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg: RGBA, bg: RGBA): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function discoverDialogSourceFiles(dir: string, out = new Set<string>()): Set<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      discoverDialogSourceFiles(full, out);
    } else if (entry.name.endsWith('.ts')) {
      const content = fs.readFileSync(full, 'utf8');
      if (/setAttribute\??\.\(\s*['"]role['"]\s*,\s*['"]dialog['"]\s*\)|role\s*=\s*['"]dialog['"]/.test(content)) {
        out.add(path.relative(REPO_ROOT, full).replace(/\\/g, '/'));
      }
    }
  }
  return out;
}

const DEFAULT_DARK_BG: RGBA = [13, 19, 34, 1];

interface FocusableMockDoc extends MockDocument {
  activeElement: MockElement | null;
}

function installEnhancedDom(): { doc: FocusableMockDoc; keyListeners: Function[] } {
  const env = installMockDomGlobals();
  const doc = env.doc as FocusableMockDoc;
  doc.activeElement = doc.body;

  const enhance = (node: MockElement) => {
    const anyNode = node as any;
    if (anyNode.__a11yEnhanced) return node;
    anyNode.__a11yEnhanced = true;
    anyNode.dataset = anyNode.dataset || {};
    anyNode.disabled = anyNode.disabled ?? false;
    Object.defineProperty(anyNode, 'isConnected', {
      configurable: true,
      get() {
        let cur: MockElement | null = node;
        while (cur) {
          if (cur === doc.body || cur === doc.head) return true;
          cur = cur.parent;
        }
        return false;
      },
    });
    anyNode.focus = () => {
      doc.activeElement = node;
    };
    anyNode.contains = (target: MockElement | null) => {
      let cur = target;
      while (cur) {
        if (cur === node) return true;
        cur = cur.parent;
      }
      return false;
    };
    if (typeof anyNode.remove !== 'function') {
      anyNode.remove = () => {
        if (node.parent) {
          const idx = node.parent.children.indexOf(node);
          if (idx >= 0) node.parent.children.splice(idx, 1);
          node.parent = null;
        }
      };
    }
    const origAppend = node.appendChild.bind(node);
    node.appendChild = (child: MockElement) => {
      enhance(child);
      return origAppend(child);
    };
    const origDesc = Object.getOwnPropertyDescriptor(MockElement.prototype, 'innerHTML');
    if (origDesc?.set) {
      Object.defineProperty(anyNode, 'innerHTML', {
        configurable: true,
        get() {
          return origDesc.get!.call(this);
        },
        set(val: string) {
          origDesc.set!.call(this, val);
          const walk = (n: MockElement) => {
            for (const c of n.children) {
              enhance(c);
              walk(c);
            }
          };
          walk(this);
        },
      });
    }
    return node;
  };

  enhance(doc.body);
  enhance(doc.head);
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = ((tag: string) => enhance(origCreate(tag))) as typeof doc.createElement;

  (globalThis.window as { innerWidth?: number; matchMedia?: unknown }).innerWidth = 1280;
  createMockContainer('modal-container', doc);
  createMockContainer('overworld-hud-container', doc);
  return { doc, keyListeners: env.keyListeners };
}

function isFocusable(el: MockElement): boolean {
  if ((el as any).disabled || el.getAttribute('disabled') !== null) return false;
  if (typeof (el as any).focus !== 'function') return false;
  const tag = el.tagName.toUpperCase();
  const tabIndex = el.getAttribute('tabindex');
  if (tabIndex !== null) {
    const n = Number.parseInt(tabIndex, 10);
    if (!Number.isNaN(n)) return n >= 0;
  }
  return (
    tag === 'BUTTON' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    tag === 'TEXTAREA' ||
    ((tag === 'A' || tag === 'AREA') && el.getAttribute('href') !== null)
  );
}

function collectVisibleFocusables(root: MockElement): MockElement[] {
  const out: MockElement[] = [];
  const walk = (node: MockElement) => {
    for (const child of node.children) {
      if (child.style?.display === 'none' || child.style?.visibility === 'hidden') continue;
      if (isFocusable(child)) out.push(child);
      walk(child);
    }
  };
  walk(root);
  return out;
}

function isDescendantOrSelf(root: MockElement, candidate: MockElement | null): boolean {
  for (let cur = candidate; cur; cur = cur.parent) {
    if (cur === root) return true;
  }
  return false;
}

function resolveAccessibleName(dialog: MockElement, doc: MockDocument): string {
  const labelledBy = dialog.getAttribute('aria-labelledby')?.trim() ?? '';
  if (labelledBy) {
    return labelledBy
      .split(/\s+/)
      .map((id) => {
        const el = dialog.querySelector(`#${id}`) || doc.getElementById(id);
        return el ? (el.innerText || el.textContent || '').trim() : '';
      })
      .filter(Boolean)
      .join(' ');
  }
  return dialog.getAttribute('aria-label')?.trim() ?? '';
}

function auditRenderedTypographyAndContrast(dialog: MockElement): {
  fontFailures: string[];
  contrastFailures: string[];
} {
  const fontFailures: string[] = [];
  const contrastFailures: string[] = [];

  const checkNode = (node: MockElement) => {
    if (node.style?.display === 'none' || node.style?.visibility === 'hidden') return;
    const style = node.style || {};
    const fsRaw = style.fontSize;
    if (fsRaw) {
      const m = /^(\d+(?:\.\d+)?)px$/i.exec(fsRaw.trim());
      if (m && Number(m[1]) < 11) {
        fontFailures.push(`${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}: ${fsRaw}`);
      }
    }
    const fgRaw = style.color;
    const bgRaw = style.backgroundColor || style.background;
    if (fgRaw && bgRaw && !bgRaw.includes('gradient')) {
      const fg = parseColor(fgRaw);
      const bg = parseColor(bgRaw.split(/\s+/)[0]);
      if (fg && bg) {
        const effBg = bg[3] < 1 ? alphaBlend(bg, DEFAULT_DARK_BG) : bg;
        const effFg = fg[3] < 1 ? alphaBlend(fg, effBg) : fg;
        const ratio = contrastRatio(effFg, effBg);
        if (ratio < 4.5) {
          contrastFailures.push(
            `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ''}: ${fgRaw} on ${bgRaw} (${ratio.toFixed(2)}:1)`
          );
        }
      }
    }
    for (const child of node.children) checkNode(child);
  };
  checkNode(dialog);
  return { fontFailures, contrastFailures };
}

function pressKey(
  keyListeners: Function[],
  key: string,
  opts: { code?: string; shiftKey?: boolean; target?: unknown } = {}
) {
  const e = {
    key,
    code: opts.code ?? key,
    shiftKey: Boolean(opts.shiftKey),
    defaultPrevented: false,
    target: opts.target,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopPropagation() {},
  };
  for (const fn of [...keyListeners]) {
    fn(e);
  }
  return e;
}

const makeInventory = (): BagInventory => ({
  money: 5000,
  badges: ['zephyr_badge'],
  balls: { 'poke-ball': 5 },
  items: { potion: 3, coins: 100 },
  keyItems: ['town_map'],
  tms: ['tm31'],
  berries: { red_apricorn: 3 },
});

const makeParty = () => [PokemonFactory.create('cyndaquil', 10), PokemonFactory.create('pidgey', 6)];

const makeFourMoveMon = () => {
  const mon = PokemonFactory.create('cyndaquil', 20);
  mon.moves = [
    { moveId: 'tackle', pp: 35, maxPp: 35 },
    { moveId: 'leer', pp: 30, maxPp: 30 },
    { moveId: 'smokescreen', pp: 20, maxPp: 20 },
    { moveId: 'ember', pp: 25, maxPp: 25 },
  ];
  return mon;
};

const sampleNewMove = {
  id: 'flamewheel',
  name: 'Flame Wheel',
  type: 'Fire',
  category: 'Physical' as const,
  power: 60,
  accuracy: 100,
  pp: 25,
  maxPp: 25,
};

function makeStartMenu() {
  return new StartMenuUI(
    'modal-container',
    {
      getTrainerName: () => 'GOLD',
      getMoney: () => 3000,
      getBadges: () => ['zephyr'],
      getPartyCount: () => 2,
      getCaughtCount: () => 5,
      getCaughtSpeciesIds: () => new Set(['cyndaquil', 'pidgey']),
      getSeenSpeciesIds: () => new Set(['cyndaquil', 'pidgey']),
      getPlayTimeSeconds: () => 1234,
      getMapName: () => 'New Bark Town',
    },
    { onOpenParty: () => {}, onOpenBag: () => {}, onOpenPokegear: () => {}, onSaveGame: async () => {} }
  );
}

function makeTitleScreen(doc: FocusableMockDoc) {
  const preview: SavePreview = {
    trainerName: 'GOLD',
    badgesCount: 1,
    playTimeSeconds: 120,
    mapName: 'New Bark Town',
    partyCount: 2,
  };
  const ui = new TitleScreenUI('modal-container', {
    hasSaveData: () => true,
    getSavePreview: () => preview,
    onContinue: () => {},
    onNewGame: () => {},
    onResetSave: () => {},
    onExportSave: async () => '{"ok":true}',
    onImportSave: async () => true,
    onAudioUnlock: () => {},
    getOptions: () => ({
      bgmVolume: 0.8,
      soundVolume: 0.8,
      battleAnimations: true,
      battleStyle: 'SHIFT',
      textSpeed: 'MID',
      battleSpeed: 1,
      crtScanlines: false,
      gbcPalette: 'DEFAULT',
      lowHpBeepEnabled: true,
      chiptuneMode: false,
      expShare: 'CAPPED',
      encounterRateMode: 'NORMAL',
      autoHm: true,
      touchControlStyle: 'DPAD',
    }),
    onSetOptions: () => {},
  });
  void ui;
  return doc;
}

interface ModalCase {
  label: string;
  sourceFile: string;
  containerId: string;
  dialogId: string;
  open: (doc: FocusableMockDoc, keyListeners: Function[]) => {
    isOpen: () => boolean;
    closeWithEscape?: (evt: unknown) => void;
    closeAlternative?: () => void;
    expectedOpener?: () => MockElement | null;
  };
  nonCancellable?: boolean;
  skipEscape?: boolean;
  /** Some modals attach their key listener on setTimeout(0). */
  flushTimers?: boolean;
  /** True when the modal intercepts Tab to re-render its choice controls in place. */
  customTabRerender?: boolean;
}

