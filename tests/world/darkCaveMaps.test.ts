import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { BagInventory } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { formatBagItemName } from '../../src/ui/bag/BagItemCatalogs';
import { MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const maps: MapData[] = JSON.parse(
  fs.readFileSync(path.join(root, 'public/assets/data/world_maps.json'), 'utf8')
);
const byId = new Map(maps.map((m) => [m.id, m]));
const cell = (id: string, x: number, y: number) => byId.get(id)!.collisionGrid[y * byId.get(id)!.width + x];

// Every warp_event of the two original scripts, and the three route doors that lead back.
const WARPS: [string, number, number, string, number, number][] = [
  ['dark_cave_violet_entrance', 3, 15, 'route_31', 34, 6],
  ['dark_cave_violet_entrance', 17, 1, 'dark_cave_blackthorn_entrance', 3, 25],
  ['dark_cave_violet_entrance', 35, 33, 'route_46', 14, 6],
  ['dark_cave_blackthorn_entrance', 23, 3, 'route_45', 2, 6],
  ['dark_cave_blackthorn_entrance', 3, 25, 'dark_cave_violet_entrance', 17, 1],
  ['route_31', 34, 5, 'dark_cave_violet_entrance', 3, 15],
  ['route_46', 14, 5, 'dark_cave_violet_entrance', 35, 33],
  ['route_45', 2, 5, 'dark_cave_blackthorn_entrance', 23, 3],
];

describe('Dark Cave is built from the original layouts', () => {
  it.each(WARPS)('%s (%i,%i) leads to %s (%i,%i), with a way off the landing cell', (from, x, y, to, tx, ty) => {
    expect(byId.get(from)!.warps).toContainEqual({ x, y, targetMapId: to, targetX: tx, targetY: ty });
    expect(cell(from, x, y)).toBe(0);
    expect(cell(to, tx, ty)).toBe(0);
    // Warp cells are floor by construction, so also require a neighbouring floor cell.
    const doors = new Set(byId.get(to)!.warps.map((w) => `${w.x},${w.y}`));
    const exits = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(
      ([dx, dy]) => cell(to, tx + dx, ty + dy) === 0 && !doors.has(`${tx + dx},${ty + dy}`)
    );
    expect(exits.length).toBeGreaterThan(0);
  });

  it.each(['dark_cave_violet_entrance', 'dark_cave_blackthorn_entrance'])(
    '%s: a save on any cell, including the old 20x18 area, loads on land',
    (id) => {
      const map = byId.get(id)!;
      const stuck: string[] = [];
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          const player = { x, y, targetX: x, targetY: y, renderX: x, renderY: y };
          SaveStateReconciler.rescueFromRebuiltTerrain(map, player);
          if (![0, 2].includes(cell(id, player.x, player.y))) stuck.push(`${x},${y}`);
        }
      }
      expect(stuck).toEqual([]);
    }
  );
});

describe('Dark Cave Pharmacist gives BlackGlasses once', () => {
  let doc: MockDocument;
  beforeEach(() => {
    vi.useFakeTimers();
    doc = installMockDomGlobals().doc;
    resetDefaultContainers(doc);
  });
  afterEach(() => vi.useRealTimers());

  it('on the first talk, then only explains them', () => {
    const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onSpeedToggle: () => {} });
    const map = byId.get('dark_cave_blackthorn_entrance')!;
    const npc = createNpcsByMap()[map.id].find((n) => n.id === 'dark_cave_blackthorn_pharmacist')!;
    expect([npc.x, npc.y]).toEqual([7, 3]);
    expect(cell(map.id, npc.x, npc.y)).toBe(0);

    const bag: BagInventory = { money: 0, badges: [], items: {}, balls: {}, tms: [], keyItems: [] };
    const storyFlags = new Set<string>();
    const ctx = {
      playerName: 'GOLD',
      player: { x: 7, y: 4, direction: 'UP' },
      getOppositeDirection: () => 'DOWN',
      storyFlags,
      addOverworldItemToInventory: (id: string) =>
        OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, bag, storyFlags, {
          markGoalComplete: () => {},
        } as never),
      openDialogue: (pages: string[], speaker: string, done?: () => void) => hud.openDialogue(pages, speaker, done),
    } as unknown as NpcInteractionContext;
    const router = createDefaultNpcInteractionRouter();
    const readAll = () => {
      let text = '';
      for (let i = 0; i < 40 && hud.isDialogueOpen(); i++) {
        doc.getElementById('dialogue-box')!.click();
        text += ` ${doc.getElementById('dialogue-text')!.innerText}`;
      }
      expect(hud.isDialogueOpen()).toBe(false);
      return text;
    };

    router.dispatch(npc, map, ctx);
    expect(readAll()).toContain('received BLACKGLASSES');
    expect(bag.items).toEqual({ blackglasses: 1 });
    router.dispatch(npc, map, ctx);
    const again = readAll();
    expect(again).toContain('ups the power of dark-type moves');
    expect(again).not.toContain('received');
    expect(bag.items).toEqual({ blackglasses: 1 });
    expect(formatBagItemName('blackglasses')).toBe('BlackGlasses');
  });
});
