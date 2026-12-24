/**
 * Third Kanto map events pass: Copycat's monster doll (CopycatsHouse2F.asm object_event 2,1),
 * read with real KeyZ presses through the key controller and the NPC router.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import type { MapData } from '../../src/types/game';
import type { Direction } from '../../src/types/map';

const ROOT = path.resolve(__dirname, '../..');
const map: MapData = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/copycats_house_2f.json'), 'utf8')
);
const asm = fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw/maps__CopycatsHouse2F.asm'), 'utf8');
const walkable = (x: number, y: number) =>
  x >= 0 && y >= 0 && x < map.width && y < map.height && [0, 2].includes(map.collisionGrid[y * map.width + x]);

const DIRS: Array<[Direction, number, number]> = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]];

describe("Copycat's monster doll", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says the original text when the player presses Z from any open side', () => {
    const original = asm
      .split('CopycatsHouse2FDollText:')[1]
      .split('done')[0]
      .match(/"(.*)"/g)!
      .map((s) => s.slice(1, -1));
    const people = getNpcsForMap(map.id, new Set());
    const doll = people.find((n) => n.id === 'copycats_monster_doll')!;
    expect([doll.x, doll.y]).toEqual([2, 1]);
    const sides = DIRS.filter(([, dx, dy]) => walkable(doll.x - dx, doll.y - dy));
    expect(sides.length).toBeGreaterThan(0);

    for (const [direction, dx, dy] of sides) {
      const listeners: Array<(e: unknown) => void> = [];
      vi.stubGlobal('window', {
        addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
      });
      const shown: string[] = [];
      const player = { x: doll.x - dx, y: doll.y - dy, direction };
      const router = createDefaultNpcInteractionRouter();
      const ctx: any = {
        player,
        storyFlags: new Set(),
        openDialogue: (pages: string[]) => shown.push(...pages),
        getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
      };
      const controller = new OverworldTouchAndKeyController({
        rootElement: {} as HTMLElement,
        isVisible: () => true,
        isDialogueOpen: () => false,
        advanceDialogue: () => {},
        onInteract: () => {
          const target = people.find((n) => n.x === player.x + dx && n.y === player.y + dy)!;
          // A person with no registered handler just says their lines, as main.ts does.
          if (!router.dispatch(target, map, ctx)) ctx.openDialogue(target.pages ?? []);
        },
      } as any);
      (controller as any).setupControls();
      listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));
      expect(shown.join(' ').replace(/POKé/g, '#'), direction).toBe(original.join(' '));
    }
  });

  it('leaves the stairs, bookshelves and people reachable from the stairs', () => {
    const people = getNpcsForMap(map.id, new Set());
    const reach = (blocked: Set<string>) => {
      const seen = new Set<string>();
      const queue = map.warps.map((w) => [w.x, w.y]);
      for (const [x, y] of queue) {
        for (const [, dx, dy] of DIRS) {
          const k = `${x + dx},${y + dy}`;
          if (!seen.has(k) && walkable(x + dx, y + dy) && !blocked.has(k)) {
            seen.add(k);
            queue.push([x + dx, y + dy]);
          }
        }
      }
      return seen;
    };
    const after = reach(new Set(people.map((n) => `${n.x},${n.y}`)));
    const targets = [...map.bgEvents!, ...people];
    for (const t of targets) {
      expect(DIRS.some(([, dx, dy]) => after.has(`${t.x - dx},${t.y - dy}`)), `${t.x},${t.y}`).toBe(true);
    }
  });
});
