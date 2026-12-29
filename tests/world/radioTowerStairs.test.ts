/**
 * Radio Tower stairs and card key shutter, played through held arrow keys, the real
 * ticker/warp controller and the A-press dispatcher on the real map files.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { Direction, MapData } from '../../src/types/game';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap, filterInitialMapNpcs } from '../../src/world/npcData';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { createHarness } from './playthroughHarness';

const root = path.resolve(__dirname, '../..');
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(root, `public/assets/data/maps/${id}.json`), 'utf8'));
const bundle: MapData[] = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/world_maps.json'), 'utf8'));
const FLOORS = [1, 2, 3, 4, 5];

const globals = globalThis as unknown as Record<string, unknown>;
const previousWindow = globals.window;
const listeners: Record<string, ((e: unknown) => void)[]> = {};
let controller: OverworldTouchAndKeyController;
let onZ: () => void = () => {};

beforeAll(() => {
  globals.window = { addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] ??= []).push(fn) };
  controller = new OverworldTouchAndKeyController({
    rootElement: { querySelector: () => null } as unknown as HTMLElement,
    isDialogueOpen: () => false,
    isVisible: () => true,
    onInteract: () => onZ(),
  });
  controller.initDOM();
});
afterAll(() => {
  globals.window = previousWindow;
});

const key = (type: 'keydown' | 'keyup', dir: Direction) => {
  const code = `Arrow${dir[0]}${dir.slice(1).toLowerCase()}`;
  listeners[type].forEach((fn) => fn({ code, key: code, repeat: false, preventDefault: () => {} }));
};

type Harness = ReturnType<typeof createHarness>;

/** Game state after the real Director handed over the CARD KEY, standing on 3F. */
function startOn3F(cardKey: boolean): Harness {
  const h = createHarness();
  for (const f of ['pryce_defeated', 'fake_director_defeated', 'rocket_guard_bluffed', 'rival_radio_defeated']) {
    h.storyFlags.add(f);
  }
  if (cardKey) {
    h.storyFlags.add('card_key_obtained');
    h.inventory.keyItems.push('CARD KEY');
  }
  Object.assign(h.npcsByMap, createNpcsByMap());
  filterInitialMapNpcs(h.npcsByMap, h.storyFlags);
  h.activeNpcCache.invalidateAll();
  h.playerParty.push(PokemonFactory.create('typhlosion', 40));
  h.mapManager.getMap('radio_tower_3f');
  h.mapManager.setCurrentMap('radio_tower_3f');
  Object.assign(h.player, { x: 0, y: 1, targetX: 0, targetY: 1, renderX: 0, renderY: 1 });
  return h;
}

const here = (h: Harness) => `${h.mapManager.getCurrentMap()!.id}@${h.player.x},${h.player.y}`;
const route = (h: Harness, x: number, y: number) =>
  h.findPath(h.mapManager.getCurrentMap()!, h.player.x, h.player.y, (px, py) => px === x && py === y, { allowWarpAtGoal: true });

/** Holds the arrow keys along the path to (x, y); stepping on a staircase changes floor. */
async function walk(h: Harness, x: number, y: number): Promise<void> {
  const map = h.mapManager.getCurrentMap()!;
  const steps = route(h, x, y);
  expect(steps, `no way from ${here(h)} to ${x},${y}`).not.toBeNull();
  for (const dir of steps!) {
    key('keydown', dir);
    await h.stepDir(controller.getHeldDirection()!);
    key('keyup', dir);
    if (h.mapManager.getCurrentMap() !== map) break;
  }
}

/** A real Z keydown; like `main.ts`, the field dispatcher answers for the faced cell. */
function pressZ(h: Harness, facing: Direction, x: number, y: number, ctx = h.makeFieldCtx()): boolean {
  h.player.direction = facing;
  let handled = false;
  onZ = () => {
    handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, h.mapManager.getCurrentMap()!, x, y);
  };
  listeners.keydown.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
  return handled;
}

describe('Radio Tower stairs (original warp_events)', () => {
  it.each(FLOORS)('%iF has exactly the original stairs, each leading back to its pair', (floor) => {
    const asm = fs.readFileSync(path.join(root, `scripts/pokecrystal_raw/maps__RadioTower${floor}F.asm`), 'utf8');
    const events = (text: string) =>
      [...text.matchAll(/warp_event\s+(\d+),\s*(\d+),\s*(\w+),\s*(\d+)/g)].map((m) => ({
        x: Number(m[1]), y: Number(m[2]), target: m[3], index: Number(m[4]),
      }));
    const map = loadMap(`radio_tower_${floor}f`);
    const stairs = events(asm).filter((e) => e.target.startsWith('RADIO_TOWER_'));
    const ours = map.warps.filter((w) => w.targetMapId.startsWith('radio_tower_'));
    expect(ours.map((w) => `${w.x},${w.y}`).sort()).toEqual(stairs.map((e) => `${e.x},${e.y}`).sort());
    for (const e of stairs) {
      const targetFloor = /RADIO_TOWER_(\d)F/.exec(e.target)![1];
      const otherAsm = fs.readFileSync(path.join(root, `scripts/pokecrystal_raw/maps__RadioTower${targetFloor}F.asm`), 'utf8');
      const pair = events(otherAsm)[e.index - 1];
      const warp = ours.find((w) => w.x === e.x && w.y === e.y)!;
      expect(warp, `${floor}F ${e.x},${e.y}`).toMatchObject({
        targetMapId: `radio_tower_${targetFloor}f`, targetX: pair.x, targetY: pair.y + 1,
      });
    }
    expect(bundle.find((m) => m.id === map.id)!.warps).toEqual(map.warps);
  });
});

describe('Radio Tower card key shutter and east halves', () => {
  it('stays shut without the CARD KEY and shows the original slot text', async () => {
    const h = startOn3F(false);
    await walk(h, 14, 3);
    expect(pressZ(h, 'UP', 14, 2)).toBe(true);
    expect(h.dialogues.at(-1)!.pages).toEqual(["It's the CARD KEY slot."]);
    expect(h.storyFlags.has('EVENT_USED_CARD_KEY')).toBe(false);
    expect(route(h, 17, 0)).toBeNull();
  });

  it('opens at the slot, leads to 4F and 5F east, survives a reload and still finishes the takeover', async () => {
    const h = startOn3F(true);
    await walk(h, 14, 3);
    expect(route(h, 17, 0)).toBeNull();
    expect(pressZ(h, 'UP', 14, 2)).toBe(true);
    expect(h.storyFlags.has('EVENT_USED_CARD_KEY')).toBe(true);
    h.activeNpcCache.invalidateAll();

    await walk(h, 17, 0);
    expect(here(h)).toBe('radio_tower_4f@17,1');
    expect(await h.talkToNpc('executive_proton_radio_4f')).toBe(true);
    expect(h.storyFlags.has('radio_tower_proton_defeated')).toBe(true);

    await walk(h, 12, 0);
    expect(here(h)).toBe('radio_tower_5f@12,1');

    await walk(h, 12, 0);
    expect(here(h)).toBe('radio_tower_4f@12,1');
    // 3F is read from disk again (as after a map eviction): the flag must reopen the wall.
    h.mapManager.registerMap(loadMap('radio_tower_3f'));
    await walk(h, 17, 0);
    expect(here(h)).toBe('radio_tower_3f@17,1');
    await walk(h, 14, 3);

    // Ariana & Archer are on 5F (original maps__RadioTower5F.asm:441-442)
    await walk(h, 17, 0);
    expect(here(h)).toBe('radio_tower_4f@17,1');
    await walk(h, 12, 0);
    expect(here(h)).toBe('radio_tower_5f@12,1');

    expect(await h.talkToNpc('executive_ariana_radio_3f')).toBe(true);
    expect(h.storyFlags.has('ariana_defeated')).toBe(true);
    expect(await h.talkToNpc('archer_radio_3f')).toBe(true);
    expect(h.storyFlags.has('radio_tower_liberated')).toBe(true);
    expect(h.storyFlags.has('has_clear_bell')).toBe(true);

    // After liberation Ben (5F) and Meowth (4F) can be walked up to and talked to.
    await walk(h, 12, 0);
    expect(here(h)).toBe('radio_tower_4f@12,1');
    await walk(h, 17, 0);
    expect(here(h)).toBe('radio_tower_3f@17,1');
    await walk(h, 17, 0);
    expect(here(h)).toBe('radio_tower_4f@17,1');
    expect(await h.talkToNpc('radio_4f_meowth')).toBe(true);
    await walk(h, 12, 0);
    expect(await h.talkToNpc('after_tower_ben')).toBe(true);
  });

  it.each([4, 5])('%iF: every sign, bookshelf and item ball in the real files answers Z on foot', async (floor) => {
    const id = `radio_tower_${floor}f`;
    const map = loadMap(id);
    const items = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/data/overworld_items.json'), 'utf8'));
    const balls: Array<{ x: number; y: number; itemId: string }> = items.byMap[id]?.itemBalls ?? [];
    expect(balls.map((b) => b.itemId)).toEqual(floor === 5 ? ['ultra_ball'] : []);

    for (const target of [...(map.bgEvents ?? []), ...balls]) {
      const h = startOn3F(true);
      // 3F -> 4F east by the right-hand stair, then 5F by the matching stair.
      await walk(h, 14, 3);
      pressZ(h, 'UP', 14, 2);
      h.activeNpcCache.invalidateAll();
      await walk(h, 17, 0);
      // 4F west is reached down the middle stair from 3F; 5F west by the left stair from 4F west.
      const east = target.x >= (floor === 4 ? 12 : 7);
      if (floor === 4 && !east) {
        await walk(h, 17, 0);
        await walk(h, 7, 0);
      }
      if (floor === 5 && east) await walk(h, 12, 0);
      if (floor === 5 && !east) {
        await walk(h, 17, 0);
        await walk(h, 7, 0);
        await walk(h, 0, 0);
      }
      expect(h.mapManager.getCurrentMap()!.id).toBe(id);

      // In original maps__RadioTower5F.asm:442, Ariana stands at (17, 2) in front of the (17, 1) bookshelf.
      if (id === 'radio_tower_5f' && target.x === 17 && target.y === 1) {
        expect(await h.talkToNpc('executive_ariana_radio_3f')).toBe(true);
        h.activeNpcCache.invalidateAll();
      }

      const sides: Array<[Direction, number, number]> = [['UP', 0, 1], ['LEFT', 1, 0], ['RIGHT', -1, 0], ['DOWN', 0, -1]];
      const side = sides.find(([, dx, dy]) => route(h, target.x + dx, target.y + dy) !== null);
      expect(side, `${id} ${target.x},${target.y} cannot be walked up to`).toBeDefined();
      const [facing, dx, dy] = side!;
      await walk(h, target.x + dx, target.y + dy);

      const ctx = h.makeFieldCtx();
      const before = h.dialogues.length;
      expect(pressZ(h, facing, target.x, target.y, ctx), `${id} ${target.x},${target.y}`).toBe(true);
      if ('itemId' in target) expect(JSON.stringify(ctx.inventory)).toContain('ultra');
      else expect(h.dialogues.slice(before)[0].pages).toEqual((target as { pages: string[] }).pages);
    }
  });

  it('a save made behind the shutter boots on the same spot', () => {
    const mapManager = new MapManager();
    mapManager.registerMap(loadMap('radio_tower_3f'));
    const player = { x: 15, y: 4, targetX: 15, targetY: 4, renderX: 15, renderY: 4 };
    const boot = SaveStateReconciler.resolveBootInitialMap(mapManager, player, 'radio_tower_3f', 15, 4, []);
    expect([boot.initialMapId, boot.initialPlayerX, boot.initialPlayerY]).toEqual(['radio_tower_3f', 15, 4]);
  });
});
