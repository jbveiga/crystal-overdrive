/**
 * The Pokémon prize counter tile (4, 1): a purchase through the real field dispatcher, HUD and menu clicks.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { CELADON_PRIZE_MONS } from '../../src/world/interactions/CeladonPrizeRoomInteractions';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const map = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps/celadon_game_corner_prize_room.json'), 'utf8'));

describe('Celadon Game Corner Pokémon prize counter', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(CELADON_PRIZE_MONS)('sells $label for $cost coins at the counter tile', (prize) => {
    vi.useFakeTimers();
    const { doc } = installMockDomGlobals();
    resetDefaultContainers(doc);
    const hud = new OverworldHUD('overworld-hud-container', {});
    hud.show();
    const ctx: any = {
      playerName: 'GOLD', playerParty: [], inventory: { items: { coins: prize.cost + 1 }, keyItems: ['coin_case'], tms: [] },
      storyFlags: new Set<string>(), seenSpecies: new Set<string>(), caughtSpecies: new Set<string>(),
      mapManager: { checkBgEvent: (x: number, y: number) => map.bgEvents.find((b: any) => b.x === x && b.y === y) },
      openDialogue: (p: string[], s?: string, cb?: () => void) => hud.openDialogue(p, s, cb),
      openChoiceDialogue: (p: string[], s: string | undefined, cb: any) => hud.openChoiceDialogue(p, s, cb),
      openMenuDialogue: (p: string[], s: string | undefined, o: any, cb: any) => hud.openMenuDialogue(p, s, o, cb),
      showToast: () => {}, saveCurrentGame: () => {},
    };

    expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, 4, 1)).toBe(true);
    for (let i = 0; i < 5; i++) hud.advanceDialogue();
    doc.getElementById(`dialogue-menu-option-${CELADON_PRIZE_MONS.indexOf(prize)}`)!.click();
    hud.advanceDialogue();
    doc.getElementById('dialogue-choice-yes')!.click();

    expect(ctx.playerParty.map((p: any) => `${p.speciesId}:${p.level}`)).toEqual([`${prize.speciesId}:${prize.level}`]);
    expect(ctx.inventory.items.coins).toBe(1);
    expect([...ctx.caughtSpecies]).toEqual([prize.speciesId]);
  });

  it("main.ts gives the field dispatcher the menu and Pokédex sets the counter needs", () => {
    const main = fs.readFileSync(path.join(root, 'src/main.ts'), 'utf8');
    const context = main.slice(main.indexOf('const getFieldObstacleContext'), main.indexOf('isItemfinderActive: () => itemfinderHUD'));
    for (const field of ['openMenuDialogue:', 'openChoiceDialogue:', 'seenSpecies', 'caughtSpecies', 'playerParty']) {
      expect(context).toContain(field);
    }
  });
});
