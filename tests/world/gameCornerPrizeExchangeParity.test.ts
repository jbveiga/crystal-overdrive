/**
 * Dataset-wide parity audit for Goldenrod & Celadon Game Corner Prize Exchanges
 * against `scripts/pokecrystal_raw/maps__GoldenrodGameCorner.asm` and
 * `scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm`.
 *
 * Also verifies that `applyStoryRecoveryFlags` does not set
 * `EVENT_GOT_GAME_CORNER_PROMO_TM` for a save that already owns `TM38`
 * (Blaine gives TM38 in this game, decided).
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { FieldObstacleContext } from '../../src/types/worldContext';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { applyStoryRecoveryFlags, createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { GOLDENROD_PRIZE_MONS } from '../../src/world/interactions/GoldenrodExpansionInteractions';
import {
  CELADON_PRIZE_MONS,
  CELADON_PRIZE_TMS,
} from '../../src/world/interactions/CeladonPrizeRoomInteractions';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const goldenrodAsm = fs.readFileSync(
  path.join(ROOT, 'scripts/pokecrystal_raw/maps__GoldenrodGameCorner.asm'),
  'utf8'
);
const celadonAsm = fs.readFileSync(
  path.join(ROOT, 'scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm'),
  'utf8'
);
const goldenrodMap: MapData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/goldenrod_game_corner.json'), 'utf8')
);
const celadonMap: MapData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/celadon_game_corner_prize_room.json'), 'utf8')
);

function parseDefCosts(asm: string, prefix: string): Record<string, number> {
  const out: Record<string, number> = {};
  const re = new RegExp(`^DEF ${prefix}_([A-Z0-9]+)_COINS\\s+EQU\\s+(\\d+)`, 'gm');
  for (const m of asm.matchAll(re)) out[m[1]] = Number(m[2]);
  return out;
}

function parsePrizeMons(asm: string, prefix: string): Array<{
  speciesId: string;
  label: string;
  level: number;
  cost: number;
}> {
  const costs = parseDefCosts(asm, prefix);
  return [...asm.matchAll(/^\s+givepoke\s+([A-Z]+),\s+(\d+)/gm)].map((m) => ({
    speciesId: m[1].toLowerCase(),
    label: m[1],
    level: Number(m[2]),
    cost: costs[m[1]],
  }));
}

function parsePrizeTms(asm: string, prefix: string): Array<{ tmId: string; cost: number }> {
  const costs = parseDefCosts(asm, prefix);
  return Object.entries(costs)
    .filter(([k]) => /^TM\d+$/.test(k))
    .map(([tmId, cost]) => ({ tmId, cost }));
}

function parseAsmText(asm: string, label: string): string {
  const blockMatch = asm.match(new RegExp(`^${label}:\\s*\\n([\\s\\S]*?)^\\tdone`, 'm'));
  if (!blockMatch) throw new Error(`Missing ASM text label ${label}`);
  const parts: string[] = [];
  for (const m of blockMatch[1].matchAll(/^\t(?:text|line|cont|para)\s+"([^"]*)"/gm)) {
    parts.push(m[1]);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function createHudEnv() {
  vi.useFakeTimers();
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.show();
  const shown = (id: string) => doc.getElementById(id)?.style.display === 'flex';
  const said: string[] = [];
  const ctx: any = {
    playerName: 'GOLD',
    playerTrainerId: 12345,
    playerParty: [],
    inventory: { money: 0, badges: [], balls: {}, items: {}, keyItems: ['coin_case'], tms: [], berries: {} },
    storyFlags: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    player: { direction: 'UP', x: 18, y: 4 },
    getOppositeDirection: () => 'DOWN',
    mapManager: {
      getCurrentMap: () => celadonMap,
      checkBgEvent: (x: number, y: number) => celadonMap.bgEvents?.find((b) => b.x === x && b.y === y),
    },
    openDialogue: (p: string[], s?: string, cb?: () => void) => {
      said.push(...p);
      hud.openDialogue(p, s, cb);
    },
    openChoiceDialogue: (p: string[], s: string | undefined, cb: any, o?: any) => {
      said.push(...p);
      hud.openChoiceDialogue(p, s, cb, o);
    },
    openMenuDialogue: (p: string[], s: string | undefined, o: any, cb: any) => {
      said.push(...p);
      hud.openMenuDialogue(p, s, o, cb);
    },
    showToast: () => {},
    saveCurrentGame: () => {},
  };
  return { doc, hud, ctx, said, shown };
}

function advanceToPrompt(hud: OverworldHUD, shown: (id: string) => boolean): void {
  for (let i = 0; i < 12; i++) {
    if (shown('dialogue-menu-box') || shown('dialogue-choice-box')) return;
    hud.advanceDialogue();
  }
}

const GOLDENROD_RAW_MONS = parsePrizeMons(goldenrodAsm, 'GOLDENRODGAMECORNER');
const GOLDENROD_RAW_TMS = parsePrizeTms(goldenrodAsm, 'GOLDENRODGAMECORNER');
const CELADON_RAW_MONS = parsePrizeMons(celadonAsm, 'CELADONGAMECORNERPRIZEROOM');
const CELADON_RAW_TMS = parsePrizeTms(celadonAsm, 'CELADONGAMECORNERPRIZEROOM');

describe('Game Corner Prize Exchange dataset-wide parity (Goldenrod & Celadon)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('matches all 6 canonical prize Pokémon (species, level, coin cost) across Goldenrod and Celadon', () => {
    expect(GOLDENROD_RAW_MONS).toHaveLength(3);
    expect(CELADON_RAW_MONS).toHaveLength(3);

    expect(
      GOLDENROD_PRIZE_MONS.map((p) => ({
        speciesId: p.speciesId,
        label: p.label,
        level: p.level,
        cost: p.cost,
      }))
    ).toEqual(GOLDENROD_RAW_MONS);

    expect(
      CELADON_PRIZE_MONS.map((p) => ({
        speciesId: p.speciesId,
        label: p.label,
        level: p.level,
        cost: p.cost,
      }))
    ).toEqual(CELADON_RAW_MONS);
  });

  it('matches all 3 canonical Celadon prize TMs and Goldenrod ASM TM costs (5500 coins each)', () => {
    expect(CELADON_RAW_TMS).toHaveLength(3);
    expect(CELADON_PRIZE_TMS.map((t) => ({ tmId: t.tmId, cost: t.cost }))).toEqual(CELADON_RAW_TMS);

    expect(GOLDENROD_RAW_TMS).toEqual([
      { tmId: 'TM25', cost: 5500 },
      { tmId: 'TM14', cost: 5500 },
      { tmId: 'TM38', cost: 5500 },
    ]);
  });

  it('drives every Goldenrod prize Pokémon through real KeyZ + DOM clicks with exact ASM texts', () => {
    const clerk = createNpcsByMap()['goldenrod_game_corner'].find((n) => n.id === 'game_corner_mon_clerk')!;
    const router = createDefaultNpcInteractionRouter();
    const expectedConfirm = (label: string) => `${label}. Is that right?`;
    const expectedNeedCoins = parseAsmText(goldenrodAsm, 'GoldenrodGameCornerPrizeVendorNeedMoreCoinsText');
    const expectedNoCoinCase = parseAsmText(goldenrodAsm, 'GoldenrodGameCornerPrizeVendorNoCoinCaseText');
    const expectedQuit = parseAsmText(goldenrodAsm, 'GoldenrodGameCornerPrizeVendorQuitText');
    const expectedHereYouGo = parseAsmText(goldenrodAsm, 'GoldenrodGameCornerPrizeVendorHereYouGoText');

    for (const [index, prize] of GOLDENROD_RAW_MONS.entries()) {
      const { doc, hud, ctx, said, shown } = createHudEnv();
      ctx.inventory.items.coins = prize.cost;
      const listeners: Array<(e: unknown) => void> = [];
      vi.stubGlobal('window', {
        addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
        removeEventListener: () => {},
      });
      let talking = false;
      const controller = new OverworldTouchAndKeyController({
        rootElement: {} as HTMLElement,
        isVisible: () => true,
        isDialogueOpen: () => talking,
        advanceDialogue: () => hud.advanceDialogue(),
        onInteract: () => {
          talking = router.dispatch(clerk, goldenrodMap, ctx);
        },
      } as any);
      (controller as any).setupControls();
      listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
      advanceToPrompt(hud, shown);

      expect(shown('dialogue-menu-box')).toBe(true);
      doc.getElementById(`dialogue-menu-option-${index}`)!.click();
      advanceToPrompt(hud, shown);
      expect(said.map((s) => s.replace(/\s+/g, ' ').trim())).toContain(expectedConfirm(prize.label));
      doc.getElementById('dialogue-choice-yes')!.click();
      advanceToPrompt(hud, shown);

      expect(said).toContain(expectedHereYouGo);
      expect(ctx.playerParty[0]?.speciesId).toBe(prize.speciesId);
      expect(ctx.playerParty[0]?.level).toBe(prize.level);
      expect(ctx.inventory.items.coins).toBe(0);

      // CANCEL returns exact ASM quit text
      doc.getElementById(`dialogue-menu-option-${GOLDENROD_RAW_MONS.length}`)!.click();
      hud.advanceDialogue();
      expect(said).toContain(expectedQuit);
    }

    // Short-of-coins & missing Coin Case texts
    const shortEnv = createHudEnv();
    shortEnv.ctx.inventory.items.coins = 0;
    router.dispatch(clerk, goldenrodMap, shortEnv.ctx);
    advanceToPrompt(shortEnv.hud, shortEnv.shown);
    shortEnv.doc.getElementById('dialogue-menu-option-0')!.click();
    shortEnv.hud.advanceDialogue();
    expect(shortEnv.said).toContain(expectedNeedCoins);

    const noCaseEnv = createHudEnv();
    noCaseEnv.ctx.inventory.keyItems = [];
    router.dispatch(clerk, goldenrodMap, noCaseEnv.ctx);
    advanceToPrompt(noCaseEnv.hud, noCaseEnv.shown);
    expect(noCaseEnv.said).toContain(expectedNoCoinCase);
  });

  it('drives every Celadon prize Pokémon and TM through the real counter bgEvents + DOM clicks with exact ASM texts', () => {
    const expectedNoCoinCase = parseAsmText(celadonAsm, 'CeladonPrizeRoom_NoCoinCaseText');
    const expectedNeedCoins = parseAsmText(celadonAsm, 'CeladonPrizeRoom_NotEnoughCoinsText');
    const expectedNoRoom = parseAsmText(celadonAsm, 'CeladonPrizeRoom_NotEnoughRoomText');
    const expectedQuit = parseAsmText(celadonAsm, 'CeladonPrizeRoom_ComeAgainText');
    const expectedHereYouGo = parseAsmText(celadonAsm, 'CeladonPrizeRoom_HereYouGoText');

    for (const [index, prize] of CELADON_RAW_MONS.entries()) {
      const { doc, hud, ctx, said, shown } = createHudEnv();
      ctx.inventory.items.coins = prize.cost;
      expect(
        FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx as FieldObstacleContext, celadonMap, 4, 1)
      ).toBe(true);
      advanceToPrompt(hud, shown);

      doc.getElementById(`dialogue-menu-option-${index}`)!.click();
      advanceToPrompt(hud, shown);
      expect(said).toContain(`OK, so you wanted a ${prize.label}?`);
      doc.getElementById('dialogue-choice-yes')!.click();
      advanceToPrompt(hud, shown);

      expect(said).toContain(expectedHereYouGo);
      expect(ctx.playerParty[0]?.speciesId).toBe(prize.speciesId);
      expect(ctx.playerParty[0]?.level).toBe(prize.level);
      expect(ctx.inventory.items.coins).toBe(0);

      doc.getElementById(`dialogue-menu-option-${CELADON_RAW_MONS.length}`)!.click();
      hud.advanceDialogue();
      expect(said).toContain(expectedQuit);
    }

    for (const [index, tm] of CELADON_RAW_TMS.entries()) {
      const { doc, hud, ctx, said, shown } = createHudEnv();
      ctx.inventory.items.coins = tm.cost;
      expect(
        FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx as FieldObstacleContext, celadonMap, 2, 1)
      ).toBe(true);
      advanceToPrompt(hud, shown);

      doc.getElementById(`dialogue-menu-option-${index}`)!.click();
      advanceToPrompt(hud, shown);
      expect(said).toContain(`OK, so you wanted a ${tm.tmId}?`);
      doc.getElementById('dialogue-choice-yes')!.click();
      advanceToPrompt(hud, shown);

      expect(said).toContain(expectedHereYouGo);
      expect(ctx.inventory.tms).toContain(tm.tmId);
      expect(ctx.inventory.items.coins).toBe(0);
    }

    // No room (full party for mon) & short coins & no coin case
    const fullEnv = createHudEnv();
    fullEnv.ctx.inventory.items.coins = 9999;
    fullEnv.ctx.playerParty = Array.from({ length: 6 }, () => PokemonFactory.create('rattata', 5));
    FieldObstacleDispatcher.handleFieldAndBgInteraction(fullEnv.ctx as FieldObstacleContext, celadonMap, 4, 1);
    advanceToPrompt(fullEnv.hud, fullEnv.shown);
    fullEnv.doc.getElementById('dialogue-menu-option-0')!.click();
    fullEnv.hud.advanceDialogue();
    expect(fullEnv.said).toContain(expectedNoRoom);

    const shortEnv = createHudEnv();
    shortEnv.ctx.inventory.items.coins = 0;
    FieldObstacleDispatcher.handleFieldAndBgInteraction(shortEnv.ctx as FieldObstacleContext, celadonMap, 2, 1);
    advanceToPrompt(shortEnv.hud, shortEnv.shown);
    shortEnv.doc.getElementById('dialogue-menu-option-0')!.click();
    shortEnv.hud.advanceDialogue();
    expect(shortEnv.said).toContain(expectedNeedCoins);

    const noCaseEnv = createHudEnv();
    noCaseEnv.ctx.inventory.keyItems = [];
    FieldObstacleDispatcher.handleFieldAndBgInteraction(noCaseEnv.ctx as FieldObstacleContext, celadonMap, 2, 1);
    advanceToPrompt(noCaseEnv.hud, noCaseEnv.shown);
    expect(noCaseEnv.said).toContain(expectedNoCoinCase);
  });

  it('does not set EVENT_GOT_GAME_CORNER_PROMO_TM when a loaded save owns TM38 alone', () => {
    const flagsTm38 = new Set<string>();
    applyStoryRecoveryFlags(flagsTm38, new Set(), { balls: {}, badges: [], tms: ['TM38'] });
    expect(flagsTm38.has('EVENT_GOT_GAME_CORNER_PROMO_TM')).toBe(false);

    // TM25 and TM14 still recover the promo flag for existing saves
    for (const tm of ['TM25', 'TM14']) {
      const flags = new Set<string>();
      applyStoryRecoveryFlags(flags, new Set(), { balls: {}, badges: [], tms: [tm] });
      expect(flags.has('EVENT_GOT_GAME_CORNER_PROMO_TM')).toBe(true);
    }
  });
});
