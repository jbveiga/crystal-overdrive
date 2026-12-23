import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { NpcInteractionContext } from '../../src/types/worldContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createKantoCeladonNpcs } from '../../src/world/npcs/kantoCeladonNpcs';
import { CELADON_PRIZE_MONS } from '../../src/world/interactions/CeladonPrizeRoomInteractions';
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

function parseRawPrizeCatalog(): Array<{ speciesId: string; level: number; cost: number }> {
  const asm = fs.readFileSync(
    path.join(repoRoot, 'scripts/pokecrystal_raw/maps__CeladonGameCornerPrizeRoom.asm'),
    'utf8'
  );
  const costMap = new Map<string, number>();
  for (const m of asm.matchAll(/^DEF CELADONGAMECORNERPRIZEROOM_([A-Z]+)_COINS\s+EQU\s+(\d+)/gm)) {
    costMap.set(m[1].toLowerCase(), Number(m[2]));
  }
  const prizes: Array<{ speciesId: string; level: number; cost: number }> = [];
  for (const m of asm.matchAll(/^\s*givepoke\s+([A-Z]+),\s*(\d+)/gm)) {
    const speciesId = m[1].toLowerCase();
    prizes.push({
      speciesId,
      level: Number(m[2]),
      cost: costMap.get(speciesId) ?? -1,
    });
  }
  return prizes;
}

function makeTestContext(
  hud: OverworldHUD,
  map: MapData,
  overrides: {
    coins?: number;
    hasCoinCase?: boolean;
    partySize?: number;
  } = {}
): { ctx: NpcInteractionContext; saveMock: ReturnType<typeof vi.fn> } {
  const saveMock = vi.fn();
  const party = Array.from({ length: overrides.partySize ?? 0 }, () =>
    PokemonFactory.create('rattata', 5)
  );
  const keyItems = overrides.hasCoinCase === false ? [] : ['coin_case'];
  const ctx = {
    playerName: 'GOLD',
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerBox: [],
    playerParty: party,
    inventory: {
      money: 50000,
      badges: [],
      balls: {},
      items: overrides.coins !== undefined ? { coins: overrides.coins } : {},
      keyItems,
      tms: [],
      berries: {},
    },
    storyFlags: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    player: { x: 0, y: 3, direction: 'UP' },
    getOppositeDirection: (dir: string) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    npcsByMap: {},
    mapManager: { getCurrentMap: () => map },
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
  } as unknown as NpcInteractionContext;
  return { ctx, saveMock };
}

function advanceThroughIntroToMenu(hud: OverworldHUD): void {
  // Page 1: "Welcome!" (finish typing, then advance)
  hud.advanceDialogue();
  hud.advanceDialogue();
  // Page 2: "We exchange your coins for fabulous prizes!" (finish typing, then advance)
  hud.advanceDialogue();
  hud.advanceDialogue();
  // Now menu dialogue page: "Which prize would you like?..." (finish typing to reveal menu)
  hud.advanceDialogue();
}

describe('Celadon Game Corner Prize Room Pokémon Vendor', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  const map = loadPrizeRoomMap();
  const prizeClerk = createKantoCeladonNpcs().celadon_game_corner_prize_room.find(
    (n) => n.id === 'celadon_prize_room_gentleman'
  )!;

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

  it('matches the canonical pokecrystal ASM catalog and places the clerk on a walkable tile', () => {
    expect(prizeClerk).toBeDefined();
    expect(prizeClerk.action).toBe('CELADON_PRIZE_MON_VENDOR');
    expect(map.collisionGrid[prizeClerk.y * map.width + prizeClerk.x]).toBe(0);

    const rawCatalog = parseRawPrizeCatalog();
    expect(rawCatalog).toEqual(
      CELADON_PRIZE_MONS.map((p) => ({
        speciesId: p.speciesId,
        level: p.level,
        cost: p.cost,
      }))
    );
  });

  it('refuses service when the player does not have a COIN CASE', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx, saveMock } = makeTestContext(hud, map, { coins: 9999, hasCoinCase: false });

    expect(router.dispatch(prizeClerk, map, ctx)).toBe(true);
    // Advance intro pages (each needs finish-typing + advance)
    hud.advanceDialogue();
    hud.advanceDialogue();
    hud.advanceDialogue();
    hud.advanceDialogue();
    // Finish typing refusal message
    hud.advanceDialogue();

    const textEl = doc.getElementById('dialogue-text')!;
    expect(textEl.innerText).toBe("Oh? You don't have a COIN CASE.");
    expect(saveMock).not.toHaveBeenCalled();
    expect(ctx.playerParty).toHaveLength(0);
  });

  it.each(CELADON_PRIZE_MONS)(
    'grants $label (Lv. $level) for $cost coins via real DOM menu + YES clicks and repeats the menu',
    (prize) => {
      const router = createDefaultNpcInteractionRouter();
      const startingCoins = prize.cost + 100;
      const { ctx, saveMock } = makeTestContext(hud, map, { coins: startingCoins });

      expect(router.dispatch(prizeClerk, map, ctx)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const menuBox = doc.getElementById('dialogue-menu-box')!;
      expect(menuBox.style.display).toBe('flex');
      expect(doc.getElementById('dialogue-text')!.innerText).toContain(`Coins: ${startingCoins}`);

      const optionIdx = CELADON_PRIZE_MONS.findIndex((p) => p.speciesId === prize.speciesId);
      const optionBtn = doc.getElementById(`dialogue-menu-option-${optionIdx}`);
      expect(optionBtn).not.toBeNull();
      expect(optionBtn!.getAttribute('data-menu-value')).toBe(prize.speciesId);
      optionBtn!.click();

      // Confirmation prompt (finish typing to reveal YES/NO box)
      hud.advanceDialogue();
      expect(doc.getElementById('dialogue-text')!.innerText).toBe(`OK, so you wanted a ${prize.label}?`);
      const yesBtn = doc.getElementById('dialogue-choice-yes')!;
      expect(doc.getElementById('dialogue-choice-box')!.style.display).toBe('flex');
      yesBtn.click();

      // Finish typing "Here you go!"
      hud.advanceDialogue();
      expect(doc.getElementById('dialogue-text')!.innerText).toBe('Here you go!');
      expect(ctx.inventory.items['coins']).toBe(100);
      expect(ctx.playerParty).toHaveLength(1);
      expect(ctx.playerParty[0].speciesId).toBe(prize.speciesId);
      expect(ctx.playerParty[0].level).toBe(prize.level);
      expect(ctx.seenSpecies?.has(prize.speciesId)).toBe(true);
      expect(ctx.caughtSpecies?.has(prize.speciesId)).toBe(true);

      // Advance past "Here you go!" — menu should loop back with updated coin balance
      hud.advanceDialogue();
      // Finish typing menu prompt
      hud.advanceDialogue();
      expect(saveMock).toHaveBeenCalledTimes(1);
      expect(menuBox.style.display).toBe('flex');
      expect(doc.getElementById('dialogue-text')!.innerText).toContain('Coins: 100');
    }
  );

  it.each(CELADON_PRIZE_MONS)(
    'rejects $label when coins are short by 1 coin without mutating party or coins',
    (prize) => {
      const router = createDefaultNpcInteractionRouter();
      const { ctx, saveMock } = makeTestContext(hud, map, { coins: prize.cost - 1 });

      expect(router.dispatch(prizeClerk, map, ctx)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const menuBox = doc.getElementById('dialogue-menu-box')!;
      const optionIdx = CELADON_PRIZE_MONS.findIndex((p) => p.speciesId === prize.speciesId);
      const optionBtn = doc.getElementById(`dialogue-menu-option-${optionIdx}`)!;
      expect(optionBtn.getAttribute('data-menu-value')).toBe(prize.speciesId);
      optionBtn.click();
      hud.advanceDialogue();

      expect(doc.getElementById('dialogue-text')!.innerText).toBe("You don't have enough coins.");
      expect(ctx.inventory.items['coins']).toBe(prize.cost - 1);
      expect(ctx.playerParty).toHaveLength(0);
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it.each(CELADON_PRIZE_MONS)(
    'rejects $label when the party is full (6 Pokémon) without deducting coins',
    (prize) => {
      const router = createDefaultNpcInteractionRouter();
      const { ctx, saveMock } = makeTestContext(hud, map, { coins: 9999, partySize: 6 });

      expect(router.dispatch(prizeClerk, map, ctx)).toBe(true);
      advanceThroughIntroToMenu(hud);

      const menuBox = doc.getElementById('dialogue-menu-box')!;
      const optionIdx = CELADON_PRIZE_MONS.findIndex((p) => p.speciesId === prize.speciesId);
      const optionBtn = doc.getElementById(`dialogue-menu-option-${optionIdx}`)!;
      expect(optionBtn.getAttribute('data-menu-value')).toBe(prize.speciesId);
      optionBtn.click();
      hud.advanceDialogue();

      expect(doc.getElementById('dialogue-text')!.innerText).toBe('You have no room for it.');
      expect(ctx.inventory.items['coins']).toBe(9999);
      expect(ctx.playerParty).toHaveLength(6);
      expect(saveMock).not.toHaveBeenCalled();
    }
  );

  it('supports cancelling via CANCEL click, Escape/cancel, and declining confirmation with NO', () => {
    const router = createDefaultNpcInteractionRouter();

    // 1. CANCEL button click
    const run1 = makeTestContext(hud, map, { coins: 9999 });
    router.dispatch(prizeClerk, map, run1.ctx);
    advanceThroughIntroToMenu(hud);
    const cancelBtn = doc.getElementById('dialogue-menu-option-3')!;
    expect(cancelBtn.getAttribute('data-menu-value')).toBe('CANCEL');
    cancelBtn.click();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run1.ctx.inventory.items['coins']).toBe(9999);

    // 2. Escape / cancelChoice
    const run2 = makeTestContext(hud, map, { coins: 9999 });
    router.dispatch(prizeClerk, map, run2.ctx);
    advanceThroughIntroToMenu(hud);
    hud.cancelChoice();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run2.ctx.inventory.items['coins']).toBe(9999);

    // 3. Decline YES/NO confirmation with NO
    const run3 = makeTestContext(hud, map, { coins: 9999 });
    router.dispatch(prizeClerk, map, run3.ctx);
    advanceThroughIntroToMenu(hud);
    const pikachuBtn = doc.getElementById('dialogue-menu-option-0')!;
    expect(pikachuBtn.getAttribute('data-menu-value')).toBe('pikachu');
    pikachuBtn.click();
    hud.advanceDialogue();
    doc.getElementById('dialogue-choice-no')!.click();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Oh. Please come back with coins!');
    expect(run3.ctx.inventory.items['coins']).toBe(9999);
    expect(run3.ctx.playerParty).toHaveLength(0);
  });

  it('supports keyboard cursor navigation across the prize menu', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeTestContext(hud, map, { coins: 9999 });

    router.dispatch(prizeClerk, map, ctx);
    advanceThroughIntroToMenu(hud);

    // Cursor starts on index 0 (PIKACHU) -> move down once to index 1 (PORYGON) -> confirm
    hud.moveChoiceCursor(1);
    hud.confirmChoice();
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('OK, so you wanted a PORYGON?');
    hud.confirmChoice();
    expect(ctx.playerParty[0].speciesId).toBe('porygon');
    expect(ctx.playerParty[0].level).toBe(15);
    expect(ctx.inventory.items['coins']).toBe(9999 - 5555);
  });
});
