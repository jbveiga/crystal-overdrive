import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleHUD } from '../../src/ui/BattleHUD';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { EVOLUTION_STONE_CATALOG } from '../../src/ui/bag/BagItemCatalogs';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { GameClock } from '../../src/core/GameClock';
import type { BattleSessionContext } from '../../src/types/gameContext';
import type { PokemonInstance } from '../../src/types/game';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const gen2 = Dex.forGen(2);

/** The original's learnsets, read straight from the asm. */
const ORIGINAL = new Map<string, Array<[number, string]>>(
  fs
    .readFileSync(path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__pokemon__evos_attacks.asm'), 'utf8')
    .split(/^(?=\w+EvosAttacks:)/m)
    .slice(1)
    .map((block) => {
      const id = Dex.species.get(block.slice(0, block.indexOf('EvosAttacks:')).replace(/_/g, '')).id;
      const moveLines = block.split(/^\s*db 0\b.*$/m)[1];
      const learnset = [...moveLines.matchAll(/^\s*db (\d+), (\w+)/gm)].map(([, level, name]): [number, string] => [
        Number(level),
        Dex.moves.get(name === 'PSYCHIC_M' ? 'psychic' : name === 'VICEGRIP' ? 'visegrip' : name.replace(/_/g, '')).id,
      ]);
      return [id, learnset];
    })
);

function atLevel(id: string, level: number): string[] {
  const learnset = ORIGINAL.get(id);
  if (!learnset) throw new Error(`No original learnset for "${id}"`);
  return [...new Set(learnset.filter(([at]) => at === level).map(([, move]) => move))];
}

/** A damaging TM move in no level-up learnset (checked below), so it never hides a learned move. */
const FILLER = 'shadowball';
const expected = (id: string, level: number) => [FILLER, ...atLevel(id, level)];
const moveIds = (p: PokemonInstance) => p.moves.map((m) => m.moveId);

/** Where @pkmn/dex has a level move that Crystal does not. */
const DEX_ONLY: Array<[string, number, string]> = [
  ['ariados', 53, 'screech'], ['eevee', 36, 'focusenergy'], ['magneton', 35, 'swift'], ['spinarak', 45, 'screech'],
  ['suicune', 11, 'watergun'], ['suicune', 21, 'roar'], ['suicune', 41, 'bubblebeam'], ['yanma', 37, 'swift'],
];

const species = gen2.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
// The Dex also names later-generation pre-evolutions (Wynaut, Azurill); the original has none.
const evolved = species.filter((s) => s.prevo && Dex.species.get(s.prevo).num <= 251);
const prevoId = (s: (typeof species)[number]) => Dex.species.get(s.prevo).id;
const LEVEL_EVOLUTIONS = evolved
  .filter((s) => s.evoLevel && !s.evoType)
  .map((s) => [prevoId(s), s.id, s.evoLevel!, 70] as const);
const FRIENDSHIP_EVOLUTIONS = evolved
  .filter((s) => s.evoType === 'levelFriendship')
  .map((s) => [prevoId(s), s.id, 21, 220, /night/i.test(s.evoCondition ?? '') ? 23 : 12] as const);

/** Tyrogue's branch depends on its stats after the level up. */
function setTyrogueStats(mon: PokemonInstance, to: string) {
  if (mon.speciesId !== 'tyrogue') return;
  mon.baseStats.attack = to === 'hitmonlee' ? 200 : to === 'hitmonchan' ? 10 : 35;
  mon.baseStats.defense = to === 'hitmonlee' ? 10 : to === 'hitmonchan' ? 200 : 35;
}

let doc: MockDocument;

beforeEach(() => {
  ({ doc } = installMockDomGlobals());
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  resetDefaultContainers(doc);
});
afterEach(() => vi.restoreAllMocks());

describe('battle level-ups and evolutions', () => {
  let battleHUD: BattleHUD;

  beforeEach(() => {
    battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
  });

  /** Wins a real battle from the FIGHT menu, with the lead one EXP short of the next level. */
  async function winOneLevel(lead: PokemonInstance, hour = 12, evolveTo?: string) {
    lead.moves = [PokemonFactory.createMoveInstance(FILLER)];
    lead.exp = lead.nextLevelExp! - 1;
    const level = lead.level;
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const gameClock = new GameClock();
    gameClock.setSimulatedHour(hour);
    const done = vi.fn();
    const ctx = {
      setGameState: noop,
      overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop },
      player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop },
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      playerParty: [lead],
      playerBox: [],
      battleHUD,
      battleRenderer: {
        setSpeedMultiplier: noop, startBattle: anim, animateAttack: anim, animateDamage: anim,
        animateFaint: anim, animateStatChange: anim, endBattle: noop,
      },
      inventory: { money: 0, items: {}, balls: {}, badges: [], berries: {} },
      gameClock,
      gameOptions: {},
      eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null },
      storyFlags: new Set<string>(),
      bugContestManager: { state: { isActive: false } },
      roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD',
      cycleBattleSpeed: () => 1,
      saveCurrentGame: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: Boolean(evolveTo), targetSpecies: evolveTo })),
      openMoveReplacementModal: vi.fn(async () => null),
    };
    const foe = PokemonFactory.create('magikarp', 2, ['splash']);
    foe.currentHp = 1;
    await BattleSessionController.runBattleSession(ctx as unknown as BattleSessionContext, foe, { onBattleEnd: done });
    const root = (battleHUD as any).rootElement;
    root.querySelector('#btn-fight').click();
    root.querySelector('#move-btn-0').click();
    for (let i = 0; i < 50 && !done.mock.calls.length; i++) await new Promise((r) => setTimeout(r, 0));
    expect(done, lead.speciesId).toHaveBeenCalled();
    expect(lead.level, lead.speciesId).toBe(level + 1);
    return ctx;
  }

  it('teaches the original level moves to all 251 species', async () => {
    expect([...ORIGINAL.values()].flat().filter(([, move]) => move === FILLER)).toEqual([]);
    let checked = 0;
    for (const [id, learnset] of ORIGINAL) {
      // Lv. 10 for the few species that learn nothing after Lv. 1
      const level = learnset.map(([at]) => at).find((at) => at > 1) ?? 10;
      const lead = PokemonFactory.create(id, level - 1);
      await winOneLevel(lead);
      expect(moveIds(lead), `${id} Lv${level}`).toEqual(expected(id, level));
      checked++;
    }
    expect(checked).toBe(251);
  });

  it.each(DEX_ONLY)('%s does not learn anything extra at Lv. %i (%s is Dex-only)', async (id, level, move) => {
    const lead = PokemonFactory.create(id, level - 1);
    await winOneLevel(lead);
    expect(moveIds(lead)).toEqual(expected(id, level));
    expect(moveIds(lead)).not.toContain(move);
  });

  it('marks every level and friendship evolution seen and caught, with its new moves', async () => {
    const rows = [...LEVEL_EVOLUTIONS, ...FRIENDSHIP_EVOLUTIONS];
    // evos_attacks.asm lists 94 EVOLVE_LEVEL, EVOLVE_STAT and EVOLVE_HAPPINESS entries
    expect(rows).toHaveLength(94);
    for (const [from, to, level, friendship, hour] of rows) {
      const lead = PokemonFactory.create(from, level - 1);
      lead.friendship = friendship;
      setTyrogueStats(lead, to);
      const ctx = await winOneLevel(lead, hour, to);
      expect(lead.speciesId).toBe(to);
      expect([...ctx.seenSpecies], to).toContain(to);
      expect([...ctx.caughtSpecies], to).toEqual([to]);
      // The level's moves of the old species, then those of the new one
      expect(moveIds(lead).slice(0, 4), `${from} -> ${to}`).toEqual(
        [...new Set([...expected(from, level), ...atLevel(to, level)])].slice(0, 4)
      );
    }
  });

  it('records nothing when the battle evolution is cancelled', async () => {
    const lead = PokemonFactory.create('cyndaquil', 13);
    const ctx = await winOneLevel(lead);
    expect(ctx.playEvolutionScene).toHaveBeenCalled();
    expect(lead.speciesId).toBe('cyndaquil');
    expect([...ctx.caughtSpecies]).toEqual([]);
    expect(ctx.seenSpecies.has('quilava')).toBe(false);
  });
});

const content = () => doc.querySelector('#bag-content') as unknown as MockElement;

/** The Bag as main.ts wires it: an evolution is added to both Pokédex sets. */
function openBag(items: Record<string, number>, target: PokemonInstance) {
  resetDefaultContainers(doc);
  const inventory: BagInventory = { balls: {}, items: items as any, berries: {}, tms: [], money: 0, badges: [] };
  const onChange = vi.fn();
  const ui = new BagAndMartUI('modal-container', inventory, [target], onChange);
  const seen = new Set<string>();
  const caught = new Set<string>();
  ui.fieldHooks = { onEvolved: (id) => { seen.add(id); caught.add(id); } };
  ui.open('ITEMS');
  return { onChange, seen, caught, items: inventory.items as any };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('Rare Candy from the Bag', () => {
  it('teaches exactly the original moves at every learnset level of every species', async () => {
    vi.spyOn(EvolutionSceneUI.prototype, 'play').mockResolvedValue({ evolved: false } as any);
    const rows = [...ORIGINAL].flatMap(([id, learnset]) =>
      [...new Set(learnset.map(([at]) => at))].filter((at) => at > 1).map((level) => [id, level] as const)
    );
    rows.push(...DEX_ONLY.map(([id, level]) => [id, level] as const));
    expect(rows.length).toBeGreaterThan(1500);
    const wrong: string[] = [];
    for (const [id, level] of rows) {
      const target = PokemonFactory.create(id, level - 1, [FILLER]);
      openBag({ rare_candy: 1 }, target);
      content().querySelector('.use-field-btn')!.click();
      await tick();
      const want = expected(id, level);
      if (moveIds(target).join() !== want.join()) wrong.push(`${id} Lv${level}: ${moveIds(target)} != ${want}`);
    }
    expect(wrong).toEqual([]);
  }, 30000);
});

/** Every Gen 1/2 stone and trade evolution, with the stone that triggers it. */
const STONE_EVOLUTIONS = evolved
  .filter((s) => s.evoType === 'useItem' || s.evoType === 'trade')
  .map((s) => ({
    from: prevoId(s),
    to: s.id,
    stone: EVOLUTION_STONE_CATALOG.find((c) => (s.evoType === 'trade' ? c.isLinkStone : c.name === s.evoItem))!,
    held: s.evoType === 'trade' ? s.evoItem : undefined,
  }));

async function useStone(row: (typeof STONE_EVOLUTIONS)[number]) {
  const target = PokemonFactory.create(row.from, 30, [FILLER]);
  if (row.held) target.heldItem = row.held;
  const bag = openBag({ [row.stone.id]: 1 }, target);
  const card = content().children.find((c) => c.querySelector('.use-stone-btn'))!;
  card.querySelector('.use-stone-btn')!.click();
  for (let i = 0; i < 20 && !bag.onChange.mock.calls.length; i++) await tick();
  return { target, ...bag };
}

describe('evolution items used from the Bag', () => {
  it('marks every stone and Link Stone evolution seen and caught', async () => {
    vi.spyOn(EvolutionSceneUI.prototype, 'play').mockImplementation(
      async (_p, targetSpecies) => ({ evolved: true, targetSpecies }) as any
    );
    expect(STONE_EVOLUTIONS).toHaveLength(28);
    expect(STONE_EVOLUTIONS.filter((r) => !r.stone)).toEqual([]);
    for (const row of STONE_EVOLUTIONS) {
      const { target, seen, caught } = await useStone(row);
      expect(target.speciesId, `${row.from} + ${row.stone.name}`).toBe(row.to);
      expect([...seen], row.to).toEqual([row.to]);
      expect([...caught], row.to).toEqual([row.to]);
    }
  });

  it('records nothing and keeps the stone when the evolution is cancelled', async () => {
    vi.spyOn(EvolutionSceneUI.prototype, 'play').mockResolvedValue({ evolved: false } as any);
    const row = STONE_EVOLUTIONS[0];
    const { target, seen, caught, items } = await useStone(row);
    expect(target.speciesId).toBe(row.from);
    expect([...seen, ...caught]).toEqual([]);
    expect(items[row.stone.id]).toBe(1);
  });
});
