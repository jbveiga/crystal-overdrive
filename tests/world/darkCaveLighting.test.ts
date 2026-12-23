import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/map';
import type { BagInventory } from '../../src/ui/BagAndMartUI';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { FLASH_FLAG, getCaveLighting, useFlashFromParty } from '../../src/world/caveLighting';
import { OverworldRenderer } from '../../src/render/OverworldRenderer';
import { OverworldParticleAndVfxPool } from '../../src/render/OverworldParticleAndVfxPool';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MockDocument, MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const maps: MapData[] = JSON.parse(read('public/assets/data/world_maps.json'));

// Original name → PALETTE constant, from data/maps/maps.asm. Our ids are those names with underscores.
const palettes = new Map(
  [...read('scripts/pokecrystal_raw/data__maps__maps.asm').matchAll(/^\tmap (\w+),.*\b(PALETTE_\w+),/gm)].map((m) => [
    m[1].toLowerCase(),
    m[2],
  ])
);
const paletteOf = (id: string) => palettes.get(id.replace(/_/g, ''));
const darkIds = maps.map((m) => m.id).filter((id) => paletteOf(id) === 'PALETTE_DARK');

let doc: MockDocument;
beforeEach(() => {
  vi.useFakeTimers();
  doc = installMockDomGlobals().doc;
  // PartyManagementUI writes element.dataset.slotIndex; MockElement omits dataset.
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => Object.assign(create(tag), { dataset: {} });
  resetDefaultContainers(doc);
});
afterEach(() => vi.useRealTimers());

/** The real renderer's lighting method over a stand-in scene (PixiJS has no canvas here). */
function fakeScene() {
  const renderer = new OverworldRenderer() as any;
  renderer.mapContainer = { visible: true, tint: 0xffffff };
  renderer.app = { renderer: { background: { color: 0x0f172a } } };
  return renderer;
}

/** The game's wiring (main.ts) around the real party menu, dialogue box, frame tick and renderer method. */
function game(mapId: string, badges: string[] = ['zephyr'], user = PokemonFactory.create('pikachu', 20, ['flash'])) {
  const manager = new MapManager();
  // MapManager keeps only a few maps resident, so each one is registered as it is entered.
  const renderer = fakeScene();
  const enter = (id: string) => {
    manager.registerMap(maps.find((m) => m.id === id)!);
    manager.setCurrentMap(id);
    renderer.mapContainer.tint = 0xffffff; // renderMap() does this for a newly drawn cave
  };
  enter(mapId);
  const storyFlags = new Set<string>();
  const inventory = { money: 0, badges, items: {}, balls: {}, tms: ['HM05'], keyItems: [] } as BagInventory;
  const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedToggle: () => {} });
  const closeMenus = vi.fn();
  const playFlashEffect = vi.fn();
  const save = vi.fn();
  const party = [user];
  const ui = new PartyManagementUI('modal-container', party);
  ui.onUseFlash = (mon) =>
    useFlashFromParty(
      mon,
      {
        mapManager: manager, playerParty: party, inventory, storyFlags, playFlashEffect, saveCurrentGame: save,
        openDialogue: (pages, speaker, done) => hud.openDialogue(pages, speaker, done),
      },
      closeMenus
    );
  const modal = (doc.getElementById('modal-container') as MockElement).querySelector('#party-management-modal')!;
  const tick = () => {
    // 'BATTLE' stops the tick after the drawing calls, which is where lighting is applied.
    OverworldTickerCoordinator.updateOverworldTick(0.016, {
      getGameState: () => 'BATTLE', addPlayTimeDelta: () => {}, mapManager: manager, storyFlags,
      gameClock: { tick: () => ({ dtWorld: 0.016, dtPlayer: 0.016 }), getTimeOfDay: () => 'DAY' },
      overworldRenderer: Object.assign(renderer, { updateAmbientLighting: () => {}, update: () => {} }),
    } as any);
    return !renderer.mapContainer.visible ? 'dark' : renderer.mapContainer.tint === 0x9aa8f8 ? 'lit' : 'normal';
  };
  const openCard = () => {
    ui.open();
    modal.querySelector('.party-slot-card')!.click();
    return modal.querySelector('.party-action-flash-btn');
  };
  const banner = () => modal.querySelector('#party-prompt-banner')!.innerText;
  const readDialogue = () => {
    let text = '';
    for (let i = 0; i < 40 && hud.isDialogueOpen(); i++) {
      doc.getElementById('dialogue-box')!.click();
      text += ` ${doc.getElementById('dialogue-text')!.innerText}`;
      vi.advanceTimersByTime(2000);
    }
    expect(hud.isDialogueOpen()).toBe(false);
    return text;
  };
  return { enter, renderer, storyFlags, ui, hud, tick, openCard, banner, readDialogue, closeMenus, playFlashEffect, save };
}

describe('dark maps are the original PALETTE_DARK maps', () => {
  it('has all 13 of them in the game', () => {
    expect([...palettes.values()].filter((p) => p === 'PALETTE_DARK')).toHaveLength(13);
    expect(darkIds).toHaveLength(13);
  });

  it('darkens exactly those, of every map in the game', () => {
    const darkened = maps.map((m) => m.id).filter((id) => getCaveLighting(id, new Set()) !== 'normal');
    expect(darkened).toEqual(darkIds);
  });
});

describe('FLASH from the party menu', () => {
  it.each(darkIds)('%s is dark until FLASH is chosen and read, then lit', (id) => {
    const g = game(id);
    expect(g.tick()).toBe('dark');
    expect(g.renderer.app.renderer.background.color).toBe(0x080810);

    g.openCard()!.click();
    expect(g.ui.isOpen()).toBe(false);
    expect(g.closeMenus).toHaveBeenCalledOnce();
    expect(g.tick()).toBe('dark');
    expect(g.readDialogue()).toContain('A blinding FLASH lights the area!');
    expect(g.tick()).toBe('lit');
    expect(g.renderer.app.renderer.background.color).toBe(0x0f172a);
    expect(g.playFlashEffect).toHaveBeenCalledOnce();
    expect(g.save).toHaveBeenCalledOnce();

    g.openCard()!.click();
    expect(g.banner()).toBe("Can't use that here.");
    expect(g.ui.isOpen()).toBe(true);
  });

  it.each(['union_cave_1f', 'route_31', 'violet_city'])('%s: cannot be used where it is not dark', (id) => {
    const g = game(id);
    g.openCard()!.click();
    expect(g.banner()).toBe("Can't use that here.");
    expect(g.hud.isDialogueOpen()).toBe(false);
    expect(g.storyFlags.has(FLASH_FLAG)).toBe(false);
  });

  it('needs the ZEPHYR badge', () => {
    const g = game('dark_cave_violet_entrance', []);
    g.openCard()!.click();
    expect(g.banner()).toBe('Sorry! A new BADGE is required.');
    expect(g.tick()).toBe('dark');
  });

  it('stays lit from cave to cave, and goes out once outside', () => {
    const g = game('dark_cave_violet_entrance');
    g.openCard()!.click();
    g.readDialogue();
    g.enter('dark_cave_blackthorn_entrance');
    expect(g.tick()).toBe('lit');
    g.enter('union_cave_1f');
    expect(g.tick()).toBe('normal');
    g.enter('rock_tunnel_1f');
    expect(g.tick()).toBe('lit');
    g.enter('route_31');
    expect(g.tick()).toBe('normal');
    expect(g.storyFlags.has(FLASH_FLAG)).toBe(false);
    g.enter('dark_cave_violet_entrance');
    expect(g.tick()).toBe('dark');
  });

  it('is offered for every species that knows FLASH, and not without the move or from an EGG', () => {
    const species = getCompleteDexSpecies().map((s) => s.id);
    expect(species.length).toBeGreaterThanOrEqual(251);
    const card = (mon: ReturnType<typeof PokemonFactory.create>) => {
      resetDefaultContainers(doc);
      const ui = new PartyManagementUI('modal-container', [mon]);
      ui.open();
      const modal = doc.getElementById('modal-container')!;
      modal.querySelector('.party-slot-card')!.click();
      return modal.querySelector('.party-action-flash-btn');
    };
    const missing = species.filter((id) => !card(PokemonFactory.create(id, 20, ['flash'])));
    expect(missing).toEqual([]);
    expect(card(PokemonFactory.create('pikachu', 20, ['thundershock']))).toBeNull();
    const egg = PokemonFactory.createEgg('togepi');
    egg.moves = PokemonFactory.create('togepi', 5, ['flash']).moves;
    expect(card(egg)).toBeNull();
  });

  it('is wired into the game', () => {
    expect(read('src/main.ts')).toMatch(/partyUI\.onUseFlash = \(u\) => useFlashFromParty\(/);
  });
});

describe('reduced motion', () => {
  it('skips the flash fade', async () => {
    const pool = new OverworldParticleAndVfxPool() as any;
    pool.app = { screen: { width: 10, height: 10 } };
    pool.fadeOverlay = { clear: vi.fn() };
    (window as any).matchMedia = () => ({ matches: true });
    await pool.playFlashEffect();
    expect(pool.fadeOverlay.clear).not.toHaveBeenCalled();
  });
});
