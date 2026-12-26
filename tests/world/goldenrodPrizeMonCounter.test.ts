/**
 * Goldenrod Game Corner Pokémon prize counter: the real clerk NPC, router, HUD and menu clicks.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { GOLDENROD_PRIZE_MONS } from '../../src/world/interactions/GoldenrodExpansionInteractions';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const map = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/maps/goldenrod_game_corner.json'), 'utf8'));
const asm = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/maps__GoldenrodGameCorner.asm'), 'utf8');
const PRIZES = [...asm.matchAll(/^\s+givepoke (\w+), (\d+)/gm)].map((m, index) => ({
  index,
  name: m[1],
  species: m[1].toLowerCase(),
  level: Number(m[2]),
  cost: Number(asm.match(new RegExp(`GOLDENRODGAMECORNER_${m[1]}_COINS\\s+EQU\\s+(\\d+)`))![1]),
}));

// Level-up moves at the prize level (data/pokemon/evos_attacks.asm), sorted.
const MOVES: Record<string, string[]> = {
  abra: ['teleport'],
  cubone: ['boneclub', 'growl', 'headbutt', 'tailwhip'],
  wobbuffet: ['counter', 'destinybond', 'mirrorcoat', 'safeguard'],
};

function setup(opts: { coins: number; money?: number; party?: number; coinCase?: boolean }) {
  vi.useFakeTimers();
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.show();
  const said: string[] = [];
  const ctx: any = {
    playerName: 'GOLD',
    playerParty: Array.from({ length: opts.party ?? 0 }, () => PokemonFactory.create('rattata', 3)),
    inventory: { money: opts.money ?? 0, items: { coins: opts.coins }, keyItems: opts.coinCase === false ? [] : ['coin_case'], tms: [] },
    storyFlags: new Set<string>(), seenSpecies: new Set<string>(), caughtSpecies: new Set<string>(),
    player: { direction: 'UP', x: 18, y: 4 }, getOppositeDirection: () => 'DOWN',
    openDialogue: (p: string[], s?: string, cb?: () => void) => { said.push(...p); hud.openDialogue(p, s, cb); },
    openChoiceDialogue: (p: string[], s: string | undefined, cb: any, o?: any) => { said.push(...p); hud.openChoiceDialogue(p, s, cb, o); },
    openMenuDialogue: (p: string[], s: string | undefined, o: any, cb: any) => { said.push(...p); hud.openMenuDialogue(p, s, o, cb); },
    showToast: () => {}, saveCurrentGame: () => {},
  };
  // A real Z key: the player stands at (18, 4) facing up, across the counter from the clerk at (18, 2).
  const clerk = createNpcsByMap()['goldenrod_game_corner'].find((n) => n.id === 'game_corner_mon_clerk')!;
  expect([clerk.x, clerk.y, clerk.talkAcrossCounter]).toEqual([18, 2, true]);
  expect([0, 2]).toContain(map.collisionGrid[ctx.player.y * map.width + ctx.player.x]);
  const router = createDefaultNpcInteractionRouter();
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
      talking = router.dispatch(clerk, map, ctx);
    },
  } as any);
  (controller as any).setupControls();
  const pressZ = () => listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  pressZ();
  expect(talking).toBe(true);
  // Press Z until a menu or YES/NO is on screen, or the dialogue closes.
  const shown = (id: string) => doc.getElementById(id)?.style.display === 'flex';
  const next = () => {
    for (let i = 0; i < 12; i++) {
      if (shown('dialogue-menu-box') || shown('dialogue-choice-box')) return;
      pressZ();
    }
  };
  const click = (id: string) => {
    doc.getElementById(id)!.click();
    next();
  };
  next();
  return {
    ctx, said, click,
    pick: (i: number) => click(`dialogue-menu-option-${i}`),
    menuOpen: () => shown('dialogue-menu-box'),
    got: () => ctx.playerParty.slice(opts.party ?? 0).map((p: any) => `${p.speciesId}:${p.level}`),
  };
}

describe('Goldenrod Game Corner Pokémon prize counter', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('lists the original three prizes and prices', () => {
    expect(PRIZES).toHaveLength(3);
    expect(GOLDENROD_PRIZE_MONS.map((p) => [p.speciesId, p.level, p.cost])).toEqual(PRIZES.map((p) => [p.species, p.level, p.cost]));
  });

  it.each(PRIZES)('$name can be bought twice in a row for $cost coins each', (p) => {
    const t = setup({ coins: p.cost * 2 + 1 });
    for (let n = 0; n < 2; n++) {
      t.pick(p.index);
      t.click('dialogue-choice-yes');
      expect(t.menuOpen(), 'menu loops back').toBe(true);
    }
    expect(t.got()).toEqual([`${p.species}:${p.level}`, `${p.species}:${p.level}`]);
    expect(t.ctx.playerParty[0].moves.map((m: any) => m.moveId ?? m.id).sort()).toEqual(MOVES[p.species]);
    expect(t.ctx.inventory.items.coins).toBe(1);
    expect([...t.ctx.caughtSpecies]).toEqual([p.species]);
    expect([...t.ctx.seenSpecies]).toEqual([p.species]);
  });

  it.each(PRIZES)('$name is refused one coin short, then the counter closes', (p) => {
    const t = setup({ coins: p.cost - 1 });
    t.pick(p.index);
    expect(t.said).toContain('Sorry! You need more coins.');
    expect(t.menuOpen()).toBe(false);
    expect(t.got()).toEqual([]);
    expect(t.ctx.inventory.items.coins).toBe(p.cost - 1);
  });

  it.each(PRIZES)('$name is refused with a full party and nothing is taken', (p) => {
    const t = setup({ coins: p.cost, money: p.cost * 10, party: 6 });
    t.pick(p.index);
    expect(t.said).toContain("Sorry. You can't carry any more.");
    expect(t.ctx.playerParty).toHaveLength(6);
    expect(t.ctx.inventory).toMatchObject({ money: p.cost * 10, items: { coins: p.cost } });
  });

  it.each(PRIZES)('$name goes to the PC when the party is full', (p) => {
    const t = setup({ coins: p.cost, party: 6 });
    const box: unknown[] = [];
    (t.ctx as { playerBox?: unknown[] }).playerBox = box;
    t.pick(p.index);
    t.click('dialogue-choice-yes');
    expect(t.ctx.playerParty).toHaveLength(6);
    expect(box).toHaveLength(1);
    expect(t.ctx.inventory.items.coins).toBe(0);
  });

  it.each(PRIZES)('$name: NO keeps the coins', (p) => {
    const t = setup({ coins: p.cost });
    t.pick(p.index);
    t.click('dialogue-choice-no');
    expect(t.said).toContain('OK. Please save your coins and come again!');
    expect(t.got()).toEqual([]);
    expect(t.ctx.inventory.items.coins).toBe(p.cost);
  });

  // Decided 2026-12-26: the "pay ¥10 per missing coin" offer was removed; the original takes coins only.
  it.each(PRIZES)('$name cannot be paid with money when coins are short', (p) => {
    const t = setup({ coins: p.cost - 1, money: p.cost * 10 });
    t.pick(p.index);
    expect(t.said).toContain('Sorry! You need more coins.');
    expect(t.said.join(' ')).not.toMatch(/¥|instead/);
    expect(t.got()).toEqual([]);
    expect(t.ctx.inventory).toMatchObject({ money: p.cost * 10, items: { coins: p.cost - 1 } });
  });

  it('CANCEL takes nothing', () => {
    const t = setup({ coins: 9999 });
    t.pick(3);
    expect(t.said).toContain('OK. Please save your coins and come again!');
    expect(t.ctx.inventory.items.coins).toBe(9999);
    expect(t.got()).toEqual([]);
  });

  it('needs a Coin Case', () => {
    const t = setup({ coins: 9999, coinCase: false });
    expect(t.said).toContain("Oh? You don't have a COIN CASE.");
    expect(t.menuOpen()).toBe(false);
  });
});
