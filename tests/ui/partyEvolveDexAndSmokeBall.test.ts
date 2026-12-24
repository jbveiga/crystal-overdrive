import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { SaveData }from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { MART_POKEBALL_CATALOG }from '../../src/ui/bag/BagItemCatalogs';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController as Sight }from '../../src/world/OverworldTrainerSightAndTourController';
import { MockElement, installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

let doc: MockDocument;

beforeEach(() => {
  ({ doc } = installMockDomGlobals());
  (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
  if (!('dataset' in MockElement.prototype)) {
    Object.defineProperty(MockElement.prototype, 'dataset', {
      get(this: any) {
        return (this.data ??= {});
      },
    });
  }
  resetDefaultContainers(doc);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const tick = () => new Promise((r) => setTimeout(r, 0));
const $ = (selector: string) => doc.querySelector(selector) as unknown as MockElement | null;

/** Runs the real evolution scene, finishing it the way the player would (watch it, or press B). */
function playScene(cancel: boolean) {
  const play = EvolutionSceneUI.prototype.play;
  vi.spyOn(EvolutionSceneUI.prototype, 'play').mockImplementation(function (this: any, ...args: any[]) {
    const result = play.apply(this, args as any);
    if (cancel) {
      this.cancel();
      this.finishCancelled();
    } else {
      for (let i = 0; i < 4; i++) this.advance();
    }
    return result;
  });
}

/** Opens the party menu, clicks the card and its EVOLVE button. */
async function pressEvolve(mon: ReturnType<typeof PokemonFactory.create>) {
  resetDefaultContainers(doc);
  const caught = new Set<string>();
  const savedWith: string[][] = [];
  const ui = new PartyManagementUI('modal-container', [mon], () => savedWith.push([...caught]));
  ui.onEvolved = (id) => caught.add(id);
  ui.open();
  $('.party-slot-card')!.click();
  $('.party-action-evolve-btn')!.click();
  for (let i = 0; i < 5; i++) await tick();
  return { caught, savedWith };
}

/** Every Gen 1/2 species the party menu offers EVOLVE for, at a high level and full friendship. */
function offeredEvolutions() {
  return Dex.forGen(2)
    .species.all()
    .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme)
    .flatMap((s) => {
      const mon = PokemonFactory.create(s.id, 70);
      mon.friendship = 255;
      const to = EvolutionManager.canEvolve(mon, { trigger: 'LEVEL_UP', level: mon.level })?.targetSpeciesId;
      return to ? [{ from: s.id, to }] : [];
    });
}

describe('EVOLVE from the party menu', () => {
  it('registers every offered evolution as caught before the game saves', async () => {
    playScene(false);
    const rows = offeredEvolutions();
    expect(rows).toHaveLength(91);
    const wrong: string[] = [];
    for (const { from, to } of rows) {
      const mon = PokemonFactory.create(from, 70);
      mon.friendship = 255;
      const { caught, savedWith } = await pressEvolve(mon);
      const got = `${mon.speciesId} caught=${[...caught]} saved=${savedWith.join('|')}`;
      if (got !== `${to} caught=${to} saved=${to}`) wrong.push(`${from}->${to}: ${got}`);
    }
    expect(wrong).toEqual([]);
  }, 30000);

  it('records nothing when the evolution is cancelled', async () => {
    playScene(true);
    const mon = PokemonFactory.create('cyndaquil', 70);
    const { caught, savedWith } = await pressEvolve(mon);
    expect(mon.speciesId).toBe('cyndaquil');
    expect([...caught]).toEqual([]);
    expect(savedWith).toEqual([]);
  });

  it('is wired in main.ts to the same Pokédex hook the Bag uses', () => {
    const main = fs.readFileSync(path.resolve(process.cwd(), 'src/main.ts'), 'utf8');
    expect(main).toContain('partyUI.onEvolved = bagUI.fieldHooks.onEvolved;');
  });
});

const emptyBag = (): BagInventory => ({ balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 0, badges: [] });

/** The rendered Bag tab's item ids and text. */
function bagTab(inventory: BagInventory, tab: 'ITEMS' | 'BALLS') {
  resetDefaultContainers(doc);
  new BagAndMartUI('modal-container', inventory, [PokemonFactory.create('cyndaquil', 5)], () => {}).open(tab);
  return ($('#bag-content') as MockElement).innerHTML + ($('#bag-content') as any).textContent;
}

const itemCard = () => $('#bag-content')!.children.find((c: any) => c.getAttribute('data-item-id') === 'smoke-ball');

describe('Smoke Ball is a held item', () => {
  it('goes to the Items pocket when picked up in the Goldenrod Underground', () => {
    const manager = new OverworldItemManager();
    const inventory = emptyBag();
    const storyFlags = new Set<string>();
    const lines: string[] = [];
    const mapId = 'goldenrod_underground_switch_room_entrances';
    const ctx: any = {
      overworldItemManager: manager,
      storyFlags,
      playerName: 'GOLD',
      openDialogue: (text: string[]) => lines.push(...text),
      removeItemBall: () => {},
      addOverworldItemToInventory: (id: string) =>
        Sight.addOverworldItemToInventory({ inventory, storyFlags, missionManager: { evaluate() {} } } as any, id),
    };
    expect(handleOverworldItemsAndHMObstacles(ctx, { id: mapId } as any, 1, 12)).toBe(true);
    expect(lines).toContain('GOLD put the SMOKE BALL in the ITEMS POCKET.');
    expect(inventory.items).toEqual({ 'smoke-ball': 1 });
    expect(inventory.balls).toEqual({});
    bagTab(inventory, 'ITEMS');
    expect(itemCard()).toBeDefined();
  });

  it('leaves every Poké Ball in the Balls pocket', () => {
    const ids = MART_POKEBALL_CATALOG.map((b) => b.id).filter((id) => id.endsWith('-ball'));
    expect(ids.length).toBeGreaterThan(10);
    for (const id of ids) expect(OverworldItemManager.resolveItemPocket(id), id).toBe('BALLS');
    for (const id of ['smoke-ball', 'smoke_ball', 'SMOKE_BALL']) {
      expect(OverworldItemManager.resolveItemPocket(id), id).toBe('ITEMS');
    }
  });

  /** Loads a save through the real reconciler. */
  function loadSave(balls: Record<string, number>, items: Record<string, number>): BagInventory {
    const inventory = emptyBag();
    const save = {
      player: { name: 'GOLD', mapId: 'new_bark_town', x: 5, y: 5 },
      party: [],
      inventory: { balls, items },
    } as unknown as SaveData;
    const noop: any = new Proxy({}, { get: () => () => undefined });
    SaveStateReconciler.hydrateGameState(save, {
      playTimeSeconds: { val: 0 },
      playerName: { val: '' },
      playerGender: { val: 'BOY' },
      rivalName: { val: '' },
      playerParty: [],
      gameOptions: {} as any,
      inventory,
      defeatedTrainers: new Set(),
      storyFlags: new Set(),
      seenSpecies: new Set(),
      overworldItemManager: noop,
      missionManager: noop,
      gameClock: {},
      roamingManager: noop,
    });
    return inventory;
  }

  it.each(['smoke-ball', 'smoke_ball', 'SMOKE_BALL'])('moves %s out of the Balls pocket in an older save', (key) => {
    const inventory = loadSave({ [key]: 2, 'poke-ball': 5 }, { 'smoke-ball': 1 });
    expect(inventory.balls).toEqual({ 'poke-ball': 5 });
    expect(inventory.items).toEqual({ 'smoke-ball': 3 });
    expect(bagTab(inventory, 'BALLS')).not.toContain('Smoke Ball');
    bagTab(inventory, 'ITEMS');
    expect(itemCard()).toBeDefined();
  });

  it('adds no Smoke Ball to a save that has none', () => {
    const inventory = loadSave({ 'poke-ball': 5 }, {});
    expect(inventory.items).toEqual({});
    expect(inventory.balls).toEqual({ 'poke-ball': 5 });
  });
});
