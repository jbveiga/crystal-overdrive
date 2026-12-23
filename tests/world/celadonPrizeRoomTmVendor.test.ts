import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { FieldObstacleContext } from '../../src/types/worldContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BagTMTabRenderer } from '../../src/ui/bag/BagTMTabRenderer';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { CELADON_PRIZE_TMS } from '../../src/world/interactions/CeladonPrizeRoomInteractions';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');

function loadPrizeRoomMap(): MapData {
  const filePath = path.join(repoRoot, 'public/assets/data/maps/celadon_game_corner_prize_room.json');
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as MapData;
}

function parseRawTmCatalog(): Array<{ tmId: string; cost: number }> {
  const asm = fs.readFileSync(
    path.join(repoRoot, 'scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm'),
    'utf8'
  );
  const items: Array<{ tmId: string; cost: number }> = [];
  for (const m of asm.matchAll(/^DEF CELADONGAMECORNERPRIZEROOM_(TM\d+)_COINS\s+EQU\s+(\d+)/gm)) {
    items.push({ tmId: m[1], cost: Number(m[2]) });
  }
  return items;
}

function makeFieldContext(
  hud: OverworldHUD,
  map: MapData,
  overrides: {
    coins?: number;
    hasCoinCase?: boolean;
    tms?: string[];
  } = {}
): { ctx: FieldObstacleContext; saveMock: ReturnType<typeof vi.fn> } {
  const saveMock = vi.fn();
  const keyItems = overrides.hasCoinCase === false ? [] : ['coin_case'];
  const ctx = {
    playerName: 'GOLD',
    playerTrainerId: 12345,
    playerParty: [PokemonFactory.create('cyndaquil', 15)],
    inventory: {
      money: 50000,
      badges: [],
      balls: {},
      items: overrides.coins !== undefined ? { coins: overrides.coins } : {},
      keyItems,
      tms: [...(overrides.tms ?? [])],
      berries: {},
    },
    storyFlags: new Set<string>(),
    player: { x: 2, y: 2, direction: 'UP' },
    mapManager: {
      getCurrentMap: () => map,
      checkBgEvent: (x: number, y: number) =>
        map.bgEvents?.find((b) => b.x === x && b.y === y),
    },
    openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) =>
      hud.openDialogue(pages, speaker, onComplete),
    openChoiceDialogue: (
      pages: string[],
      speaker: string | undefined,
      onSelect: (choice: 'YES' | 'NO') => void,
      options?: { yesLabel?: string; noLabel?: string; defaultChoice?: 'YES' | 'NO' }
    ) => hud.openChoiceDialogue(pages, speaker, onSelect, options),
    openMenuDialogue: (
      pages: string[],
      speaker: string | undefined,
      options: Array<{ label: string; value: string }>,
      onSelect: (value: string | null) => void
    ) => hud.openMenuDialogue(pages, speaker, options, onSelect),
    showToast: (msg: string) => hud.showToast(msg),
    saveCurrentGame: saveMock,
  } as unknown as FieldObstacleContext;
  return { ctx, saveMock };
}

function advanceThroughIntroToMenu(hud: OverworldHUD): void {
  // Page 1: "Welcome!" (finish typing, then advance)
  hud.advanceDialogue();
  hud.advanceDialogue();
  // Page 2: "We exchange your coins for fabulous prizes!" (finish typing, then advance)
  hud.advanceDialogue();
  hud.advanceDialogue();
  // Menu dialogue page: "Which prize would you like?..." (finish typing to reveal menu)
  hud.advanceDialogue();
}

describe('Celadon Game Corner Prize Room TM Counter', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  const map = loadPrizeRoomMap();

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {});
    hud.show();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('matches canonical pokecrystal ASM TM prices and counter bg_event coordinate', () => {
    const rawCatalog = parseRawTmCatalog();
    expect(rawCatalog).toEqual(
      CELADON_PRIZE_TMS.map((tm) => ({ tmId: tm.tmId, cost: tm.cost }))
    );

    const tmBgEvent = map.bgEvents?.find((b) => b.action === 'CELADON_PRIZE_TM_VENDOR');
    expect(tmBgEvent).toBeDefined();
    expect(tmBgEvent!.x).toBe(2);
    expect(tmBgEvent!.y).toBe(1);
    // Tile directly south of the TM counter (2, 2) must be walkable
    expect(map.collisionGrid[2 * map.width + 2]).toBe(0);
  });

  it('refuses service when the player does not have a COIN CASE', () => {
    const { ctx, saveMock } = makeFieldContext(hud, map, { coins: 9999, hasCoinCase: false });

    expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 2, 1)).toBe(true);
    hud.advanceDialogue();
    hud.advanceDialogue();
    hud.advanceDialogue();
    hud.advanceDialogue();
    hud.advanceDialogue();

    expect(doc.getElementById('dialogue-text')!.innerText).toBe("Oh? You don't have a COIN CASE.");
    expect(saveMock).not.toHaveBeenCalled();
    expect(ctx.inventory.tms).toHaveLength(0);
  });

  it.each(CELADON_PRIZE_TMS)(
    'exchanges $cost coins for $tmId ($moveName) via real counter interaction + DOM clicks and renders it in the Bag',
    async (tm) => {
      const startingCoins = tm.cost + 100;
      const { ctx, saveMock } = makeFieldContext(hud, map, { coins: startingCoins });

      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 2, 1)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const menuBox = doc.getElementById('dialogue-menu-box')!;
      expect(menuBox.style.display).toBe('flex');
      expect(doc.getElementById('dialogue-text')!.innerText).toContain(`Coins: ${startingCoins}`);

      const optionIdx = CELADON_PRIZE_TMS.findIndex((entry) => entry.tmId === tm.tmId);
      const optionBtn = doc.getElementById(`dialogue-menu-option-${optionIdx}`)!;
      expect(optionBtn.getAttribute('data-menu-value')).toBe(tm.tmId);
      const optionText = optionBtn.textContent || optionBtn.innerText || optionBtn.innerHTML;
      expect(optionText).toContain(tm.tmId);
      expect(optionText).toContain(String(tm.cost));
      optionBtn.click();

      // Confirmation prompt
      hud.advanceDialogue();
      expect(doc.getElementById('dialogue-text')!.innerText).toBe(`OK, so you wanted a ${tm.tmId}?`);
      expect(doc.getElementById('dialogue-choice-box')!.style.display).toBe('flex');
      doc.getElementById('dialogue-choice-yes')!.click();

      // Finish typing "Here you go!"
      hud.advanceDialogue();
      expect(doc.getElementById('dialogue-text')!.innerText).toBe('Here you go!');
      expect(ctx.inventory.items!['coins']).toBe(100);
      expect(ctx.inventory.tms).toContain(tm.tmId);

      // Verify the TM actually renders in the Bag TMs tab DOM
      const bagContainer = doc.createElement('div') as unknown as HTMLElement;
      await BagTMTabRenderer.renderTMsTab({
        container: bagContainer,
        party: ctx.playerParty,
        selectedPartyIndex: 0,
        inventory: ctx.inventory,
        activeTeachingTM: null,
        setActiveTeachingTM: () => {},
        renderPartyTargetSelector: () => {},
        reRender: () => {},
        teachTM: async () => {},
      });
      const bagHtml = (bagContainer as unknown as { innerHTML: string }).innerHTML;
      const childrenHtml = (bagContainer as unknown as { children: Array<{ innerHTML: string }> }).children
        .map((c) => c.innerHTML)
        .join('\n');
      const fullBagText = `${bagHtml}\n${childrenHtml}`;
      expect(fullBagText).toContain(tm.tmId);
      expect(fullBagText).toContain(tm.moveName);

      // Advance past "Here you go!" -> loops back to TM menu with updated balance
      hud.advanceDialogue();
      hud.advanceDialogue();
      expect(saveMock).toHaveBeenCalledTimes(1);
      expect(menuBox.style.display).toBe('flex');
      expect(doc.getElementById('dialogue-text')!.innerText).toContain('Coins: 100');
    }
  );

  it.each(CELADON_PRIZE_TMS)(
    'rejects $tmId when coins are short by 1 coin without mutating inventory or coins',
    (tm) => {
      const { ctx, saveMock } = makeFieldContext(hud, map, { coins: tm.cost - 1 });

      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 2, 1)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const optionIdx = CELADON_PRIZE_TMS.findIndex((entry) => entry.tmId === tm.tmId);
      const optionBtn = doc.getElementById(`dialogue-menu-option-${optionIdx}`)!;
      expect(optionBtn.getAttribute('data-menu-value')).toBe(tm.tmId);
      optionBtn.click();
      hud.advanceDialogue();

      expect(doc.getElementById('dialogue-text')!.innerText).toBe("You don't have enough coins.");
      expect(ctx.inventory.items!['coins']).toBe(tm.cost - 1);
      expect(ctx.inventory.tms).not.toContain(tm.tmId);
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it.each(CELADON_PRIZE_TMS)(
    'rejects $tmId with no-room text when the player already owns it',
    (tm) => {
      const { ctx, saveMock } = makeFieldContext(hud, map, { coins: 9999, tms: [tm.tmId] });

      expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 2, 1)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const optionIdx = CELADON_PRIZE_TMS.findIndex((entry) => entry.tmId === tm.tmId);
      doc.getElementById(`dialogue-menu-option-${optionIdx}`)!.click();
      hud.advanceDialogue();
      doc.getElementById('dialogue-choice-yes')!.click();
      hud.advanceDialogue();

      expect(doc.getElementById('dialogue-text')!.innerText).toBe('You have no room for it.');
      expect(ctx.inventory.items!['coins']).toBe(9999);
      expect(ctx.inventory.tms.filter((id) => id === tm.tmId)).toHaveLength(1);
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it('supports cancelling via CANCEL click, Escape/cancel, and declining confirmation with NO', () => {
    // 1. CANCEL button click
    const run1 = makeFieldContext(hud, map, { coins: 9999 });
    FieldObstacleDispatcher.handleFieldAndBgInteraction(run1.ctx, map, 2, 1);
    advanceThroughIntroToMenu(hud);
    const cancelBtn = doc.getElementById('dialogue-menu-option-3')!;
    expect(cancelBtn.getAttribute('data-menu-value')).toBe('CANCEL');
    cancelBtn.click();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run1.ctx.inventory.items!['coins']).toBe(9999);
    expect(run1.ctx.inventory.tms).toHaveLength(0);

    // 2. Escape / cancelChoice
    const run2 = makeFieldContext(hud, map, { coins: 9999 });
    FieldObstacleDispatcher.handleFieldAndBgInteraction(run2.ctx, map, 2, 1);
    advanceThroughIntroToMenu(hud);
    hud.cancelChoice();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run2.ctx.inventory.items!['coins']).toBe(9999);
    expect(run2.ctx.inventory.tms).toHaveLength(0);

    // 3. Decline YES/NO confirmation with NO
    const run3 = makeFieldContext(hud, map, { coins: 9999 });
    FieldObstacleDispatcher.handleFieldAndBgInteraction(run3.ctx, map, 2, 1);
    advanceThroughIntroToMenu(hud);
    doc.getElementById('dialogue-menu-option-0')!.click();
    hud.advanceDialogue();
    doc.getElementById('dialogue-choice-no')!.click();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run3.ctx.inventory.items!['coins']).toBe(9999);
    expect(run3.ctx.inventory.tms).toHaveLength(0);
  });

  it('supports keyboard cursor navigation across the TM menu', () => {
    const { ctx } = makeFieldContext(hud, map, { coins: 9999 });

    FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 2, 1);
    advanceThroughIntroToMenu(hud);

    // Cursor starts on index 0 (TM32) -> move down once to index 1 (TM29) -> confirm
    hud.moveChoiceCursor(1);
    hud.confirmChoice();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('OK, so you wanted a TM29?');
    hud.confirmChoice();
    expect(ctx.inventory.tms).toContain('TM29');
    expect(ctx.inventory.items!['coins']).toBe(9999 - 3500);
  });
});
