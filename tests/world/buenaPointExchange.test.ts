import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BagInventory, MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { BLUE_CARD_POINT_CAP, BUENA_PRIZES, getBlueCardPoints } from '../../src/world/interactions/BuenaInteractions';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BagAndMartUI } from '../../src/ui/BagAndMartUI';
import { SaveManager } from '../../src/core/SaveManager';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const MAP: MapData = JSON.parse(read('public/assets/data/maps/radio_tower_2f.json'));
const SCRIPT = read('scripts/pokecrystal_raw/maps__RadioTower2F.asm');
const ASM_PRIZES = [...read('scripts/pokecrystal_raw/data__items__buena_prizes.asm').matchAll(/db (\w+),\s+(\d+)/g)].map(
  (m) => ({ id: m[1].toLowerCase().replace(/_/g, '-'), cost: Number(m[2]) })
);

let doc: MockDocument;
beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 20, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

function rig(flags: string[] = ['HAS_BLUE_CARD']) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const inventory: BagInventory = { money: 0, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [] };
  const storyFlags = new Set(flags);
  const save = vi.fn();
  const npcs = createNpcsByMap().radio_tower_2f;
  const router = createDefaultNpcInteractionRouter();
  const ctx = {
    player: { x: 0, y: 0, direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    inventory,
    storyFlags,
    playerName: 'GOLD',
    saveCurrentGame: save,
    showToast: vi.fn(),
    openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    openChoiceDialogue: (...a: Parameters<OverworldHUD['openChoiceDialogue']>) => hud.openChoiceDialogue(...a),
    openMenuDialogue: (...a: Parameters<OverworldHUD['openMenuDialogue']>) => hud.openMenuDialogue(...a),
  } as unknown as NpcInteractionContext;

  const el = (id: string) => doc.getElementById(id) as MockElement | null;
  let spoken: string[] = [];
  const shown = (id: string) => el(id)?.style.display === 'flex';
  const waiting = () => shown('dialogue-choice-box') || shown('dialogue-menu-box');
  /** Presses A through the text until a choice is on screen or the box closes. */
  const readOn = () => {
    for (let i = 0; i < 60 && hud.isDialogueOpen(); i++) {
      spoken.push(el('dialogue-text')?.innerText ?? '');
      if (waiting()) break;
      hud.advanceDialogue();
    }
    return spoken.join('\n');
  };
  const talk = (id: string, tunedIn = true) => {
    spoken = [];
    // The player listened to today's show first (set by the radio; see buenaVisitOrder.test.ts)
    if (tunedIn) storyFlags.add('BUENA_PASSWORD_ON:' + new Date().toDateString());
    expect(router.dispatch(npcs.find((n) => n.id === id)!, MAP, ctx)).toBe(true);
    return readOn();
  };
  const yesNo = (answer: 'yes' | 'no') => {
    expect(shown('dialogue-choice-box')).toBe(true);
    spoken = [];
    el(`dialogue-choice-${answer}`)!.click();
    return readOn();
  };
  const options = () => (el('dialogue-menu-box')!.children as MockElement[]).map((b) => b.getAttribute('data-menu-value'));
  const pick = (value: string) => {
    expect(shown('dialogue-menu-box')).toBe(true);
    spoken = [];
    (el('dialogue-menu-box')!.children as MockElement[]).find((b) => b.getAttribute('data-menu-value') === value)!.click();
    return readOn();
  };
  const points = () => getBlueCardPoints(storyFlags);
  return { hud, inventory, storyFlags, save, talk, yesNo, pick, options, points, waiting };
}

const nextDay = () => vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));

describe("Buena's Password (maps__RadioTower2F.asm)", () => {
  it('uses the original cap and prize table', () => {
    expect(SCRIPT).toContain(`DEF BLUE_CARD_POINT_CAP EQU ${BLUE_CARD_POINT_CAP}`);
    expect(SCRIPT).toMatch(/addval 1\s+writevar VAR_BLUECARDBALANCE/);
    expect(ASM_PRIZES).toHaveLength(9);
    expect(BUENA_PRIZES.map(({ id, cost }) => ({ id, cost }))).toEqual(ASM_PRIZES);
  });

  it('places the prize receptionist on the original tile', () => {
    expect(SCRIPT).toMatch(/object_event 12,\s+7, SPRITE_RECEPTIONIST.*RadioTowerBuenaPrizeReceptionist/);
    const npc = createNpcsByMap().radio_tower_2f.find((n) => n.id === 'buena_prize_receptionist')!;
    expect([npc.x, npc.y]).toEqual([12, 7]);
    expect(MAP.collisionGrid[7 * MAP.width + 12]).toBe(0);
  });

  it('gives the Blue Card on the first talk, with no points', () => {
    const r = rig([]);
    expect(r.talk('buena')).toContain('GOLD received the BLUE CARD!');
    expect(r.inventory.keyItems).toEqual(['BLUE_CARD']);
    expect(r.points()).toBe(0);
  });

  it('a right password gives exactly one point and no item, once a day', () => {
    const r = rig();
    r.talk('buena');
    r.yesNo('yes');
    expect(r.options()).toEqual(['CYNDAQUIL', 'TOTODILE', 'CHIKORITA']);
    expect(r.pick('CYNDAQUIL')).toContain('You earned one point!');
    expect(r.points()).toBe(1);
    expect(r.inventory.balls).toEqual({});
    expect(r.save).toHaveBeenCalled();

    expect(r.talk('buena')).toContain('just one chance each day');
    expect(r.waiting()).toBe(false);
    expect(r.points()).toBe(1);

    nextDay();
    r.talk('buena');
    r.yesNo('yes');
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(2);
  });

  it.each(['TOTODILE', 'CHIKORITA'])('the wrong password %s gives nothing and uses up the day', (wrong) => {
    const r = rig();
    r.talk('buena');
    r.yesNo('yes');
    expect(r.pick(wrong)).toContain("That's not it");
    expect(r.points()).toBe(0);
    expect(r.talk('buena')).toContain('just one chance each day');
  });

  it('saying you forgot it keeps the day', () => {
    const r = rig();
    r.talk('buena');
    r.yesNo('no');
    r.talk('buena');
    r.yesNo('yes');
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(1);
  });

  it('B on the password list does not leave it, as in the original', () => {
    const r = rig();
    r.talk('buena');
    r.yesNo('yes');
    r.hud.cancelChoice();
    for (let i = 0; i < 5 && !r.waiting(); i++) r.hud.advanceDialogue();
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(1);
  });

  it('reaches 30 points and then says the card is full', () => {
    const r = rig(['HAS_BLUE_CARD', 'BLUE_CARD_POINTS:29']);
    r.talk('buena');
    r.yesNo('yes');
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(30);
    nextDay();
    expect(r.talk('buena')).toContain("BLUE CARD's full");
    expect(r.waiting()).toBe(false);
    expect(r.points()).toBe(30);
  });

  it('an old save with a Blue Card starts at 0 points and can play', () => {
    const r = rig(['HAS_BLUE_CARD', 'BUENA_ANSWERED_TODAY']);
    expect(r.points()).toBe(0);
    r.talk('buena');
    r.yesNo('yes');
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(1);
  });
});

function bagShows(inventory: BagInventory, tab: 'ITEMS' | 'BALLS', label: string): boolean {
  resetDefaultContainers(doc);
  new BagAndMartUI('modal-container', inventory, [], vi.fn()).open(tab);
  const text = (el: MockElement): string =>
    `${el.textContent ?? ''} ${el.innerHTML ?? ''} ${el.children.map(text).join(' ')}`;
  return text(doc.querySelector('#bag-content') as MockElement).toUpperCase().includes(label);
}

describe('Blue Card prize exchange (engine/events/buena.asm BuenaPrize)', () => {
  it('lists all nine prizes and CANCEL', () => {
    const r = rig();
    r.talk('buena_prize_receptionist');
    expect(r.options()).toEqual([...ASM_PRIZES.map((p) => p.id), 'CANCEL']);
  });

  it.each(BUENA_PRIZES)('trades $cost points for $label and shows it in the Bag', (prize) => {
    const r = rig(['HAS_BLUE_CARD', `BLUE_CARD_POINTS:${prize.cost}`]);
    r.talk('buena_prize_receptionist');
    expect(r.pick(prize.id)).toContain('Is that right?');
    expect(r.yesNo('yes')).toContain('Here you go!');
    expect(r.points()).toBe(0);
    expect(r.save).toHaveBeenCalled();
    expect(prize.pocket === 'balls' ? r.inventory.balls : r.inventory.items).toEqual({ [prize.id]: 1 });
    // back on the prize list
    expect(r.options()).toHaveLength(10);
    expect(bagShows(r.inventory, prize.pocket === 'balls' ? 'BALLS' : 'ITEMS', prize.label)).toBe(true);
  });

  it.each(BUENA_PRIZES)('refuses $label one point short', (prize) => {
    const r = rig(['HAS_BLUE_CARD', `BLUE_CARD_POINTS:${prize.cost - 1}`]);
    r.talk('buena_prize_receptionist');
    r.pick(prize.id);
    expect(r.yesNo('yes')).toContain("You don't have enough points.");
    expect(r.points()).toBe(prize.cost - 1);
    expect([r.inventory.items, r.inventory.balls]).toEqual([{}, {}]);
  });

  it('refuses when the pocket holds 99, keeping the points', () => {
    const r = rig(['HAS_BLUE_CARD', 'BLUE_CARD_POINTS:10']);
    r.inventory.items!.nugget = 99;
    r.talk('buena_prize_receptionist');
    r.pick('nugget');
    expect(r.yesNo('yes')).toContain('no room for it');
    expect(r.points()).toBe(10);
  });

  it('NO returns to the list and CANCEL or B leaves, spending nothing', () => {
    const r = rig(['HAS_BLUE_CARD', 'BLUE_CARD_POINTS:10']);
    r.talk('buena_prize_receptionist');
    r.pick('iron');
    r.yesNo('no');
    expect(r.pick('CANCEL')).toContain('Please come back again!');
    r.talk('buena_prize_receptionist');
    r.hud.cancelChoice();
    expect(r.waiting()).toBe(false);
    expect(r.points()).toBe(10);
    expect([r.inventory.items, r.inventory.balls]).toEqual([{}, {}]);
  });

  it('turns away a player without a Blue Card', () => {
    const r = rig([]);
    expect(r.talk('buena_prize_receptionist')).toContain('without your BLUE CARD');
    expect(r.waiting()).toBe(false);
  });
});

describe('points and the daily try survive saving', () => {
  async function saveAndLoad(storyFlags: string[]) {
    const manager = new SaveManager();
    const save = SaveManager.createFreshSaveData('GOLD', 'BOY');
    save.storyFlags = storyFlags;
    save.inventory.keyItems = ['BLUE_CARD'];
    await manager.saveGame(save);
    return (await manager.loadGame())!;
  }

  it('keeps the points and the day’s try after a reload', async () => {
    const before = rig();
    before.talk('buena');
    before.yesNo('yes');
    before.pick('CYNDAQUIL');
    const loaded = await saveAndLoad([...before.storyFlags]);

    resetDefaultContainers(doc);
    const after = rig(loaded.storyFlags);
    expect(after.points()).toBe(1);
    expect(after.talk('buena')).toContain('just one chance each day');
    expect(after.talk('buena_prize_receptionist')).toContain('Points: 1');
  });

  it('loads an old save with only a Blue Card at 0 points', async () => {
    const loaded = await saveAndLoad(['BUENA_ANSWERED_TODAY']);

    const r = rig(loaded.storyFlags);
    r.inventory.keyItems = loaded.inventory.keyItems;
    expect(r.talk('buena_prize_receptionist')).toContain('Points: 0');
    r.pick('CANCEL');
    r.talk('buena');
    r.yesNo('yes');
    r.pick('CYNDAQUIL');
    expect(r.points()).toBe(1);
  });
});
