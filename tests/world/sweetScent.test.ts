import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/map';
import { MapManager } from '../../src/world/MapManager';
import { useSweetScentFromParty } from '../../src/world/sweetScent';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MockDocument, MockElement, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const maps: MapData[] = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/world_maps.json'), 'utf8'));
// The original text, read from the copied source (data/text/common_2.asm, engine/events/sweet_scent.asm).
const textAsm = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/data__text__common_2.asm'), 'utf8');
const sweetScentAsm = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/engine__events__sweet_scent.asm'), 'utf8');

let doc: MockDocument;
beforeEach(() => {
  vi.useFakeTimers();
  doc = installMockDomGlobals().doc;
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => Object.assign(create(tag), { dataset: {} });
  resetDefaultContainers(doc);
});
afterEach(() => vi.useRealTimers());

/** main.ts's wiring around the real party menu and dialogue box; `stand` puts the player on a tile. */
function game() {
  const manager = new MapManager();
  let tile = 0;
  const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedToggle: () => {} });
  const party = [PokemonFactory.create('bulbasaur', 25, ['sweetscent', 'tackle'])];
  const battles: { speciesId: string; level: number }[] = [];
  const closeMenus = vi.fn();
  const ui = new PartyManagementUI('modal-container', party);
  ui.onUseSweetScent = (mon) =>
    useSweetScentFromParty(
      mon,
      {
        getCurrentMap: () => manager.getCurrentMap(),
        getPlayerTileType: () => tile,
        getTimeOfDay: () => 'DAY',
        storyFlags: new Set<string>(),
        openDialogue: (pages, speaker, done) => hud.openDialogue(pages, speaker, done),
        startWildBattle: (wild) => battles.push({ speciesId: wild.speciesId, level: wild.level }),
        createWild: (id, lv) => PokemonFactory.create(id, lv),
      },
      closeMenus
    );
  const modal = (doc.getElementById('modal-container') as MockElement).querySelector('#party-management-modal')!;
  const stand = (mapId: string, tileType: number) => {
    manager.registerMap(maps.find((m) => m.id === mapId)!);
    manager.setCurrentMap(mapId);
    tile = tileType;
  };
  /** The player's path: open the party, pick the mon, press SWEET SCENT, read every box. */
  const useIt = () => {
    ui.open();
    modal.querySelector('.party-slot-card')!.click();
    modal.querySelector('.party-action-sweetscent-btn')!.click();
    let text = '';
    for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) {
      doc.getElementById('dialogue-box')!.click();
      text += ` ${doc.getElementById('dialogue-text')!.innerText}`;
      vi.advanceTimersByTime(2000);
    }
    expect(hud.isDialogueOpen()).toBe(false);
    return text;
  };
  return { stand, useIt, battles, ui, closeMenus, modal, party };
}

describe('SWEET SCENT texts are the original ones', () => {
  it('has the two texts and the encounter script of the original', () => {
    expect(textAsm).toContain('text " used"\n\tline "SWEET SCENT!"');
    expect(textAsm).toContain('text "Looks like there\'s"\n\tline "nothing here…"');
    expect(sweetScentAsm).toContain('callasm SweetScentEncounter\n\tiffalse SweetScentNothing');
  });
});

describe('SWEET SCENT from the party menu', () => {
  it('shows the button only for a Pokémon that knows the move', () => {
    const g = game();
    g.party.push(PokemonFactory.create('pikachu', 10, ['thundershock']));
    g.ui.open();
    g.modal.querySelectorAll('.party-slot-card')[1].click();
    expect(g.modal.querySelector('.party-action-sweetscent-btn')).toBeNull();
  });

  it('prints the use text, closes the menu, and does not need a badge', () => {
    const g = game();
    g.stand('route_29', 2);
    const text = g.useIt();
    expect(text).toContain('BULBASAUR used SWEET SCENT!');
    expect(g.ui.isOpen()).toBe(false);
    expect(g.closeMenus).toHaveBeenCalledOnce();
  });

  /** One row per map and tile type present on it, built from the real map files. */
  const tileOf = (m: MapData, type: number) => {
    const i = m.collisionGrid.indexOf(type);
    return i >= 0 ? type : -1;
  };
  const rows = maps.flatMap((m) =>
    [2, 3, 0].filter((t) => tileOf(m, t) >= 0).map((t) => [m.id, t] as const)
  );

  it('covers a row for grass, water and floor on every map that has them', () => {
    expect(rows.length).toBeGreaterThan(300);
  });

  it('every map and tile: a battle from its own table where the original has one, else "nothing here"', () => {
    const g = game();
    const mistakes: string[] = [];
    for (const [id, tileType] of rows) {
      const m = maps.find((x) => x.id === id)!;
      g.battles.length = 0;
      g.stand(id, tileType);
      const text = g.useIt();
      const slots = (tileType === 3 ? m.waterEncounters : m.grassEncounters) ?? [];
      const rate = tileType === 3 ? m.encounterRates?.water : m.encounterRates?.grass?.DAY;
      const allowed = tileType === 2 || tileType === 3 || (tileType === 0 && MapManager.isDungeonOrCaveMap(id));
      const expectBattle = allowed && slots.length > 0 && rate !== 0;
      if (expectBattle) {
        const b = g.battles[0];
        const slot = slots.find(
          (s) => s.speciesId === b?.speciesId && b.level >= s.minLevel && b.level <= s.maxLevel
        );
        if (g.battles.length !== 1 || !slot || text.includes('nothing here')) mistakes.push(`${id}/${tileType}: no battle from table`);
      } else if (g.battles.length !== 0 || !text.includes("Looks like there's nothing here…")) {
        mistakes.push(`${id}/${tileType}: should find nothing`);
      }
    }
    expect(mistakes).toEqual([]);
  });

  it.each([
    ['grass', 'route_29', 2, true],
    ['water', 'route_40', 3, true],
    ['cave floor', 'union_cave_1f', 0, true],
    ['indoors', 'players_house_1f', 0, false],
    ['town path', 'new_bark_town', 0, false],
  ])('%s (%s): battle %s', (_label, id, tileType, battle) => {
    const g = game();
    g.stand(id as string, tileType as number);
    const text = g.useIt();
    expect(g.battles.length).toBe(battle ? 1 : 0);
    expect(text.includes('nothing here')).toBe(!battle);
  });
});
