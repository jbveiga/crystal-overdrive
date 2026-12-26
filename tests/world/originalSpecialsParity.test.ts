/**
 * Parity and DOM interaction tests for the 5 original pokecrystal specials listed in OPEN_ITEMS.md:
 *   1. DisplayUnownWords (all 4 Ruins of Alph chambers + real DOM modal)
 *   2. Diploma (Celadon Mansion 3F designer + graphic artist + real 2-page DOM modal)
 *   3. ProfOaksPCBoot (all 19 Pokédex rating thresholds/texts + Oaks Lab interaction)
 *   4. PlaySlowCry (AudioContext pitch/length + Moomoo & Amphy call sites)
 *   5. DaisysGrooming (confirms existing handler registration on blues_house_daisy_2_3)
 *
 * Source of truth: scripts/pokecrystal_raw/ (never .pokecrystal-ref/).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  UNOWN_WORDS,
  getUnownWordForChamber,
  getUnownWordBoxCoords,
  splitUnownWordGlyphs,
} from '../../src/core/unownWords';
import {
  OAK_RATINGS,
  OAK_PC_TEXT,
  getOakPokedexRating,
  buildProfOaksPcBootResult,
} from '../../src/core/profOaksPc';
import {
  DIPLOMA_EVENT_FLAG,
  DIPLOMA_REQUIRED_CAUGHT,
  DIPLOMA_TEXT,
  formatDiplomaPlayTime,
  isPokedexCompleteForDiploma,
} from '../../src/core/diploma';
import { UnownWordsModalUI } from '../../src/ui/UnownWordsModalUI';
import { DiplomaModalUI } from '../../src/ui/DiplomaModalUI';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { getCeladonMansion3FInteractions } from '../../src/world/interactions/CeladonMansion3FInteractions';
import { getVictoryRoadGateInteractions } from '../../src/world/interactions/VictoryRoadGateInteractions';
import { getJohtoTownServiceInteractions } from '../../src/world/interactions/JohtoTownServiceInteractions';
import { getDaisyAndForestInteractions } from '../../src/world/interactions/DaisyAndForestInteractions';
import { BattleAudio } from '../../src/audio/BattleAudio';

// Minimal in-memory DOM matching node Vitest environment (same pattern as tests/RuinsPuzzleModalUI.test.ts)
class MockEl {
  tagName: string;
  id = '';
  className = '';
  style = { cssText: '' };
  attrs: Record<string, string> = {};
  children: MockEl[] = [];
  parent: MockEl | null = null;
  listeners: Record<string, Array<(e: any) => void>> = {};
  private _html = '';
  textContent = '';

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  get innerHTML() {
    return this._html;
  }
  set innerHTML(val: string) {
    this._html = val;
    this.children = [];
    const stack: MockEl[] = [this];
    const tokenRe = /<\/?([a-z0-9_-]+)([^>]*)>|([^<]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(val))) {
      if (m[3] !== undefined) {
        const text = m[3];
        if (text.trim()) {
          const top = stack[stack.length - 1];
          top.textContent += text;
        }
        continue;
      }
      const isClose = m[0].startsWith('</');
      const tag = m[1];
      const attrStr = m[2] || '';
      if (isClose) {
        if (stack.length > 1) stack.pop();
        continue;
      }
      const el = new MockEl(tag);
      const attrRe = /([a-z0-9_-]+)="([^"]*)"/gi;
      let am: RegExpExecArray | null;
      while ((am = attrRe.exec(attrStr))) {
        if (am[1] === 'id') el.id = am[2];
        else if (am[1] === 'class') el.className = am[2];
        else el.attrs[am[1]] = am[2];
      }
      stack[stack.length - 1].appendChild(el);
      if (!attrStr.trim().endsWith('/')) stack.push(el);
    }
  }
  setAttribute(k: string, v: string) {
    this.attrs[k] = v;
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  appendChild(c: MockEl) {
    c.parent = this;
    this.children.push(c);
    return c;
  }
  remove() {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  addEventListener(type: string, fn: (e: any) => void) {
    (this.listeners[type] ||= []).push(fn);
  }
  removeEventListener(type: string, fn: (e: any) => void) {
    this.listeners[type] = (this.listeners[type] || []).filter((f) => f !== fn);
  }
  click() {
    const ev = {
      type: 'click',
      stopped: false,
      stopPropagation() {
        this.stopped = true;
      },
      preventDefault() {},
    };
    let cur: MockEl | null = this;
    while (cur) {
      for (const fn of [...(cur.listeners['click'] || [])]) fn(ev);
      if (ev.stopped) break;
      cur = cur.parent;
    }
  }
  findAll(pred: (el: MockEl) => boolean): MockEl[] {
    const out: MockEl[] = [];
    for (const c of this.children) {
      if (pred(c)) out.push(c);
      out.push(...c.findAll(pred));
    }
    return out;
  }
  querySelectorAll(sel: string): MockEl[] {
    if (sel.startsWith('#')) {
      const id = sel.slice(1);
      return this.findAll((el) => el.id === id);
    }
    if (sel.startsWith('.')) {
      const cls = sel.slice(1);
      return this.findAll((el) => el.className.split(/\s+/).includes(cls));
    }
    return [];
  }
  querySelector(sel: string): MockEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

function readRaw(name: string): string {
  return fs.readFileSync(path.join(RAW_DIR, name), 'utf8');
}

function parseUnownWallWordsFromAsm(): string[] {
  const src = readRaw('data__events__unown_walls.asm');
  const words: string[] = [];
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/EQUS\s+"([^"]+)"/);
    if (m) words.push(m[1]);
  }
  return words;
}

function parseOakRatingsFromAsm(): Array<{ maxCaught: number; sfx: string; label: string }> {
  const src = readRaw('data__events__pokedex_ratings.asm');
  const out: Array<{ maxCaught: number; sfx: string; label: string }> = [];
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(/^\s*rating\s+(\d+),\s*([A-Z0-9_]+),\s*(OakRating\d+)/);
    if (m) out.push({ maxCaught: Number(m[1]), sfx: m[2], label: m[3] });
  }
  return out;
}

function parseOakRatingTextsFromAsm(): Record<string, string> {
  const src = readRaw('data__text__common_2.asm');
  const result: Record<string, string> = {};
  const re = /^_(OakRating\d+)::\r?\n([\s\S]*?)^\s*done/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src))) {
    const label = match[1];
    const bodyLines: string[] = [];
    for (const rawLine of match[2].split(/\r?\n/)) {
      const s = rawLine.match(/^\s*(?:text|line|para|cont)\s+"([^"]*)"/);
      if (s) bodyLines.push(s[1]);
    }
    result[label] = bodyLines
      .join(' ')
      .replace(/-\s+/g, '')
      .replace(/#DEX/g, 'POKéDEX')
      .replace(/#MON/g, 'POKéMON')
      .replace(/# BALLS/g, 'POKé BALLS')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return result;
}

describe('Original pokecrystal specials parity & real DOM interaction', () => {
  let body: MockEl;
  let winListeners: Record<string, Array<(e: any) => void>>;
  let origDocument: unknown;
  let origWindow: unknown;

  const dispatchKey = (key: string, code = key) => {
    const ev = {
      key,
      code,
      preventDefault() {},
      stopPropagation() {},
    };
    for (const fn of [...(winListeners['keydown'] || [])]) fn(ev);
  };

  beforeEach(() => {
    origDocument = (globalThis as any).document;
    origWindow = (globalThis as any).window;
    body = new MockEl('body');
    const container = new MockEl('div');
    container.id = 'modal-container';
    body.appendChild(container);
    winListeners = {};

    (globalThis as any).document = {
      body,
      createElement: (tag: string) => new MockEl(tag),
      getElementById: (id: string) => body.querySelector(`#${id}`),
    };
    (globalThis as any).window = {
      addEventListener: (type: string, fn: (e: any) => void) => {
        (winListeners[type] ||= []).push(fn);
      },
      removeEventListener: (type: string, fn: (e: any) => void) => {
        winListeners[type] = (winListeners[type] || []).filter((f) => f !== fn);
      },
    };
  });

  afterEach(() => {
    (globalThis as any).document = origDocument;
    (globalThis as any).window = origWindow;
    vi.restoreAllMocks();
  });

  describe('1. DisplayUnownWords (all 4 chambers)', () => {
    const asmWords = parseUnownWallWordsFromAsm();

    it('matches all 4 words in data__events__unown_walls.asm', () => {
      expect(asmWords).toEqual(['ESCAPE', 'LIGHT', 'WATER', 'HO-OH']);
      expect(UNOWN_WORDS.map((w) => w.word)).toEqual(asmWords);
    });

    it.each(UNOWN_WORDS)(
      'renders #unown-words-modal for $chamberMapId ($word) and dismisses on click/Escape',
      (entry) => {
        const mapData = JSON.parse(
          fs.readFileSync(path.join(MAPS_DIR, `${entry.chamberMapId}.json`), 'utf8')
        );
        expect(getUnownWordForChamber(entry.chamberMapId)?.word).toBe(entry.word);

        const coords = getUnownWordBoxCoords(entry.word);
        expect(coords.right - coords.left).toBe(entry.word.length * 2 + 1);

        const modal = new UnownWordsModalUI('modal-container');
        let dialogueCb: (() => void) | undefined;
        const ctx: any = {
          playerName: 'GOLD',
          playerParty: [],
          inventory: { items: {}, keyItems: [] },
          storyFlags: new Set<string>(),
          player: { x: 4, y: 3, direction: 'UP' },
          mapManager: { getCurrentMap: () => mapData },
          openDialogue: (_pages: string[], _speaker?: string, cb?: () => void) => {
            dialogueCb = cb;
          },
          openUnownWordsModal: (word: string, onClose?: () => void) => modal.open(word, onClose),
        };

        const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, mapData, 4, 2);
        expect(handled).toBe(true);
        expect(dialogueCb).toBeDefined();
        dialogueCb!();

        const el = body.querySelector('#unown-words-modal');
        expect(el).not.toBeNull();
        expect(modal.isOpen()).toBe(true);

        const cells = el!.querySelectorAll('.unown-glyph-cell').map((c) => c.textContent.trim());
        expect(cells).toEqual(splitUnownWordGlyphs(entry.word));

        // Dismiss via Escape key
        dispatchKey('Escape');
        expect(modal.isOpen()).toBe(false);
        expect(body.querySelector('#unown-words-modal')).toBeNull();

        // Re-open and dismiss via real close button click
        modal.open(entry.word);
        expect(modal.isOpen()).toBe(true);
        const btn = body.querySelector('#unown-words-close-btn')!;
        expect(btn).not.toBeNull();
        btn.click();
        expect(modal.isOpen()).toBe(false);
      }
    );
  });

  describe('2. ProfOaksPCBoot (all 19 ratings from pokecrystal)', () => {
    const asmRatings = parseOakRatingsFromAsm();
    const asmTexts = parseOakRatingTextsFromAsm();

    it('matches all 19 rating thresholds, SFX constants, and texts in pokecrystal_raw', () => {
      expect(asmRatings.length).toBe(19);
      expect(OAK_RATINGS.length).toBe(19);

      for (let i = 0; i < asmRatings.length; i++) {
        const expected = asmRatings[i];
        const actual = OAK_RATINGS[i];
        expect(actual.maxCaught).toBe(expected.maxCaught);
        expect(actual.sfx).toBe(expected.sfx);
        expect(actual.text).toBe(asmTexts[expected.label]);
        expect(getOakPokedexRating(expected.maxCaught).text).toBe(asmTexts[expected.label]);
      }
    });

    it('runs ProfOaksPCBoot rating text when talking to oaks_lab_oak', () => {
      const reg = getVictoryRoadGateInteractions().find((r) =>
        r.npcIds?.includes('oaks_lab_oak')
      )!;
      const seen = new Set(Array.from({ length: 42 }, (_, i) => `seen_${i}`));
      const caught = new Set(Array.from({ length: 25 }, (_, i) => `caught_${i}`));
      let pages: string[] = [];
      const ctx: any = {
        playerName: 'GOLD',
        storyFlags: new Set<string>(),
        inventory: { badges: [] },
        seenSpecies: seen,
        caughtSpecies: caught,
        openDialogue: (p: string[]) => {
          pages = p;
        },
        showToast: vi.fn(),
        saveCurrentGame: vi.fn(),
        missionManager: { checkStoryFlags: vi.fn() },
      };

      reg.handler({ id: 'oaks_lab_oak', speaker: 'PROF. OAK' } as any, {} as any, ctx);
      expect(pages).toContain(OAK_PC_TEXT.labDexCheck);
      expect(pages).toContain(OAK_PC_TEXT.currentLevel);
      expect(pages.some((p) => p.includes('42 POKéMON seen') && p.includes('25 POKéMON owned'))).toBe(
        true
      );
      expect(pages).toContain(buildProfOaksPcBootResult(42, 25).rating.text);
      expect(pages).toContain(OAK_PC_TEXT.labGoodbye);
    });
  });

  describe('3. Diploma (Celadon Mansion 3F + real 2-page DOM modal)', () => {
    it('enforces the exact original completion threshold (>= 249, ignoring Mew & Celebi)', () => {
      const src = readRaw('maps__CeladonMansion3F.asm');
      expect(src).toContain('ifgreater NUM_POKEMON - 2 - 1, .CompletedPokedex');
      expect(DIPLOMA_REQUIRED_CAUGHT).toBe(249);
      expect(isPokedexCompleteForDiploma(248)).toBe(false);
      expect(isPokedexCompleteForDiploma(249)).toBe(true);
      expect(isPokedexCompleteForDiploma(251)).toBe(true);
      expect(formatDiplomaPlayTime(0)).toBe('0:00');
      expect(formatDiplomaPlayTime(3665)).toBe('1:01');
      expect(formatDiplomaPlayTime(36000 + 5 * 60)).toBe('10:05');
    });

    it('refuses below 249, unlocks EVENT_ENABLE_DIPLOMA_PRINTING at 249, and prints 2-page Diploma DOM', () => {
      const regs = getCeladonMansion3FInteractions();
      const designer = regs.find((r) => r.npcIds?.includes('game_freak_designer'))!;
      const artist = regs.find((r) => r.npcIds?.includes('game_freak_artist'))!;
      const diplomaUI = new DiplomaModalUI('modal-container');

      const flags = new Set<string>();
      const caught = new Set(Array.from({ length: 248 }, (_, i) => `mon_${i}`));
      let lastPages: string[] = [];
      let afterCb: (() => void) | undefined;

      const ctx: any = {
        playerName: 'KRIS',
        storyFlags: flags,
        caughtSpecies: caught,
        getPlayTimeSeconds: () => 4529, // 1:15
        saveCurrentGame: vi.fn(),
        openDialogue: (pages: string[], _speaker?: string, cb?: () => void) => {
          lastPages = pages;
          afterCb = cb;
        },
        openChoiceDialogue: (
          pages: string[],
          _speaker: string | undefined,
          onSelect: (choice: 'YES' | 'NO') => void
        ) => {
          lastPages = pages;
          onSelect('YES');
        },
        openDiplomaModal: (opts: any) => diplomaUI.open(opts),
      };

      // 248 caught: not yet complete
      designer.handler({ id: 'game_freak_designer', speaker: 'GAME DESIGNER' } as any, {} as any, ctx);
      expect(lastPages).toEqual([DIPLOMA_TEXT.designerDefault]);
      expect(flags.has(DIPLOMA_EVENT_FLAG)).toBe(false);

      // Graphic artist before unlock
      artist.handler({ id: 'game_freak_artist', speaker: 'GRAPHIC ARTIST' } as any, {} as any, ctx);
      expect(lastPages).toEqual([DIPLOMA_TEXT.artistDefault]);

      // 249 caught: complete!
      caught.add('mon_248');
      designer.handler({ id: 'game_freak_designer', speaker: 'GAME DESIGNER' } as any, {} as any, ctx);
      expect(lastPages).toContain(DIPLOMA_TEXT.designerCompleted);
      afterCb!();

      // Page 1 modal open
      expect(diplomaUI.isOpen()).toBe(true);
      expect(body.querySelector('#diploma-player-line')?.textContent).toContain('PLAYER KRIS');
      expect(body.querySelector('#diploma-certification')?.textContent).toContain(
        DIPLOMA_TEXT.certification
      );

      // Close Page 1 via Enter key -> sets EVENT_ENABLE_DIPLOMA_PRINTING
      dispatchKey('Enter');
      expect(diplomaUI.isOpen()).toBe(false);
      expect(flags.has(DIPLOMA_EVENT_FLAG)).toBe(true);

      // Graphic artist prints 2-page diploma
      artist.handler({ id: 'game_freak_artist', speaker: 'GRAPHIC ARTIST' } as any, {} as any, ctx);
      expect(lastPages).toEqual([DIPLOMA_TEXT.artistPrompt]);
      expect(diplomaUI.isOpen()).toBe(true);
      expect(diplomaUI.getPage()).toBe(1);

      // Advance to Page 2 via click on button
      body.querySelector('#diploma-action-btn')!.click();
      expect(diplomaUI.isOpen()).toBe(true);
      expect(diplomaUI.getPage()).toBe(2);
      expect(body.querySelector('#diploma-game-freak')?.textContent).toContain('GAME FREAK');
      expect(body.querySelector('#diploma-play-time')?.textContent).toContain('PLAY TIME 1:15');

      // Close Page 2 via click
      body.querySelector('#diploma-action-btn')!.click();
      expect(diplomaUI.isOpen()).toBe(false);
    });
  });

  describe('4. PlaySlowCry (pitch/length + Moomoo & Amphy)', () => {
    it('lowers pitch and extends duration compared to normal playCry', () => {
      const captured: Array<{ freq: number; stop: number }> = [];
      const mockCtx = {
        currentTime: 0,
        state: 'running',
        destination: {},
        createOscillator: () => {
          const entry = { freq: 0, stop: 0 };
          captured.push(entry);
          return {
            type: 'square',
            onended: null,
            frequency: {
              setValueAtTime: (v: number) => {
                if (entry.freq === 0) entry.freq = v;
              },
              linearRampToValueAtTime: () => {},
            },
            connect: () => {},
            disconnect: () => {},
            start: () => {},
            stop: (t: number) => {
              entry.stop = t;
            },
          };
        },
        createGain: () => ({
          gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
          connect: () => {},
          disconnect: () => {},
        }),
      };
      vi.spyOn(BattleAudio as any, 'getContext').mockReturnValue(mockCtx);

      BattleAudio.playCry('ampharos');
      BattleAudio.playSlowCry('ampharos');

      expect(captured).toHaveLength(2);
      expect(captured[1].freq).toBeLessThan(captured[0].freq);
      expect(captured[1].stop).toBeGreaterThan(captured[0].stop);
    });

    it('uses playSlowCry for sick Moomoo and sick Amphy, matching original scripts', () => {
      expect(readRaw('maps__Route39Barn.asm')).toContain('special PlaySlowCry');
      expect(readRaw('maps__OlivineLighthouse6F.asm')).toContain('special PlaySlowCry');

      const slowSpy = vi.spyOn(BattleAudio, 'playSlowCry').mockImplementation(() => {});
      const regs = getJohtoTownServiceInteractions();
      const miltank = regs.find((r) => r.npcIds?.includes('moomoo_miltank'))!;
      const amphy = regs.find((r) => r.actions?.includes('AMPHY_EVENT'))!;

      const ctx: any = {
        playerName: 'GOLD',
        storyFlags: new Set<string>(),
        inventory: { berries: {}, items: {}, keyItems: [] },
        audioManager: { playSfx: vi.fn() },
        openDialogue: vi.fn(),
        saveCurrentGame: vi.fn(),
        showToast: vi.fn(),
      };

      miltank.handler({ id: 'moomoo_miltank', speaker: 'MILTANK' } as any, {} as any, ctx);
      expect(slowSpy).toHaveBeenCalledWith('miltank');

      amphy.handler({ id: 'lighthouse_amphy', speaker: 'AMPHAROS' } as any, {} as any, ctx);
      expect(slowSpy).toHaveBeenCalledWith('ampharos');
    });
  });

  describe('5. DaisysGrooming (already implemented)', () => {
    it('is registered on blues_house_daisy_2_3', () => {
      const reg = getDaisyAndForestInteractions().find((r) =>
        r.npcIds?.includes('blues_house_daisy_2_3')
      );
      expect(reg).toBeDefined();
    });
  });
});
