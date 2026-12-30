/**
 * Parity tests for the second-half World, Maps, NPCs & Puzzles fixes:
 * 1. Mt. Moon Square Clefairy dance `slow_jump_step` / `jump_step` hops (`maps__MountMoonSquare.asm`, `engine__overworld__movement.asm`)
 * 2. Radio Tower 4F DJ Mary canonical position `(14, 6)` and `SPINRANDOM` (`maps__RadioTower4F.asm`)
 * 3. Tin Tower 1F canonical positions & movement types for Eusine, Tower Sage, Wise Trio, Sage 4 & Sage 6 (`maps__TinTower1F.asm`)
 * 4. Story-flag visibility gating & dialogue parity verified via real DOM KeyZ interaction.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Direction, MapData } from '../../src/types/game';
import { CLEFAIRY_DANCE_MOVES, CLEFAIRY_FLEE_MOVES } from '../../src/world/MountMoonCutscenes';
import { ScriptedWalk } from '../../src/world/ScriptedWalk';
import type { GridEntity } from '../../src/world/GridPhysics';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { BattleController } from '../../src/battle/BattleController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';

const ROOT = path.resolve(__dirname, '../..');
const readRaw = (file: string): string =>
  fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', file), 'utf8');
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8'));

function parseObjectEvents(asm: string): Array<{ x: number; y: number; move: string; script: string; flag: string }> {
  return asm
    .split('\n')
    .filter((line) => line.trim().startsWith('object_event'))
    .map((line) => {
      const m = line.match(
        /object_event\s+(\d+),\s*(\d+),\s*\w+,\s*(\w+),\s*\d+,\s*\d+,\s*-?\d+,\s*-?\d+,\s*[^,]+,\s*\w+,\s*\d+,\s*(\w+),\s*(\S+)/
      );
      if (!m) throw new Error(`Unparsed object_event: ${line}`);
      return { x: Number(m[1]), y: Number(m[2]), move: m[3], script: m[4], flag: m[5] };
    });
}

function parseMovementBlock(asm: string, label: string): Array<{ dir: Direction; tiles: number; hop: boolean }> {
  const block = asm.split(`${label}:`)[1].split('step_end')[0];
  const steps: Array<{ dir: Direction; tiles: number; hop: boolean }> = [];
  for (const line of block.split('\n')) {
    const trimmed = line.trim();
    const jump = trimmed.match(/^(?:slow_)?jump_step\s+(UP|DOWN|LEFT|RIGHT)$/);
    if (jump) {
      steps.push({ dir: jump[1] as Direction, tiles: 2, hop: true });
      continue;
    }
    const walk = trimmed.match(/^(?:slow_)?step\s+(UP|DOWN|LEFT|RIGHT)$/);
    if (walk) {
      steps.push({ dir: walk[1] as Direction, tiles: 1, hop: false });
    }
  }
  return steps;
}

describe('World second-half MISSING parity fixes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('matches every Clefairy dance & flee step in maps__MountMoonSquare.asm and sets isJumping on jump steps', async () => {
    const squareAsm = readRaw('maps__MountMoonSquare.asm');
    const movementAsm = readRaw('engine__overworld__movement.asm');
    expect(movementAsm).toContain('Movement_slow_jump_step_down:');
    expect(movementAsm).toContain('Movement_jump_step_right:');

    const expectedDance = [1, 2, 3, 4, 5].map((n) => parseMovementBlock(squareAsm, `ClefairyDanceStep${n}`));
    expect(CLEFAIRY_DANCE_MOVES.map((seg) => seg.map(([dir, tiles, hop]) => ({ dir, tiles, hop: Boolean(hop) })))).toEqual(
      expectedDance
    );

    const expectedFlee = parseMovementBlock(squareAsm, 'ClefairyFleeMovement');
    expect(CLEFAIRY_FLEE_MOVES.map(([dir, tiles, hop]) => ({ dir, tiles, hop: Boolean(hop) }))).toEqual(expectedFlee);

    // Exercise every step in both sequences through ScriptedWalk.walkPath and observe entity.isJumping mid-step.
    const entity: GridEntity = {
      id: 'fairy_test',
      x: 6,
      y: 6,
      gridX: 6,
      gridY: 6,
      targetX: 6,
      targetY: 6,
      renderX: 6,
      renderY: 6,
      direction: 'DOWN',
      isMoving: false,
      progress: 0,
      speed: 4,
      spriteType: 'fairy',
    };

    const allSteps = [...CLEFAIRY_DANCE_MOVES.flat(), ...CLEFAIRY_FLEE_MOVES];
    expect(allSteps.filter(([, , hop]) => hop).length).toBe(6);

    for (const [dir, tiles, hop] of allSteps) {
      const observedJump: boolean[] = [];
      await ScriptedWalk.walkPath(entity, new Array<Direction>(tiles).fill(dir), {
        speed: 4,
        jump: Boolean(hop),
        schedule: (cb) => {
          observedJump.push(Boolean(entity.isJumping));
          cb();
        },
      });
      expect(observedJump).toEqual(new Array<boolean>(tiles).fill(Boolean(hop)));
      expect(entity.isJumping).toBe(false);
    }
  });

  it('places DJ Mary in radio_tower_4f at canonical (14, 6) with SPINRANDOM and walkable/reachable access', () => {
    const map = loadMap('radio_tower_4f');
    const events = parseObjectEvents(readRaw('maps__RadioTower4F.asm'));
    const orig = events.find((e) => e.script === 'RadioTower4FDJMaryScript')!;
    expect([orig.x, orig.y, orig.move]).toEqual([14, 6, 'SPRITEMOVEDATA_SPINRANDOM_SLOW']);

    const mary = getNpcsForMap('radio_tower_4f', new Set()).find((n) => n.id === 'dj_mary')!;
    expect(mary).toBeDefined();
    expect([mary.x, mary.y]).toEqual([orig.x, orig.y]);
    expect(mary.movementType).toBe('SPINRANDOM');
    expect(map.collisionGrid[mary.y * map.width + mary.x]).toBe(0);

    // Confirm BFS reachability from east stairwell warp landing (12, 1) to a tile adjacent to DJ Mary (14, 6).
    const visited = new Set<string>(['12,1']);
    const queue: Array<[number, number]> = [[12, 1]];
    let reachedAdjacent = false;
    while (queue.length > 0) {
      const [cx, cy] = queue.shift()!;
      if (Math.abs(cx - mary.x) + Math.abs(cy - mary.y) === 1) {
        reachedAdjacent = true;
        break;
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx;
        const ny = cy + dy;
        const key = `${nx},${ny}`;
        if (
          nx >= 0 &&
          ny >= 0 &&
          nx < map.width &&
          ny < map.height &&
          map.collisionGrid[ny * map.width + nx] === 0 &&
          !visited.has(key)
        ) {
          visited.add(key);
          queue.push([nx, ny]);
        }
      }
    }
    expect(reachedAdjacent).toBe(true);
  });

  it('places Tin Tower 1F Eusine, Tower Sage, Wise Trio, Sage 4, and Sage 6 at canonical maps__TinTower1F.asm tiles', () => {
    const map = loadMap('tin_tower_1f');
    const events = parseObjectEvents(readRaw('maps__TinTower1F.asm'));
    const table: Array<[string, string, string]> = [
      ['tin_tower_eusine', 'TinTower1FEusine', 'SPINRANDOM'],
      ['tin_tower_sage', 'TinTower1FSage5Script', 'STILL'],
      ['wise_trio_gaku', 'TinTower1FSage1Script', 'SPINRANDOM'],
      ['wise_trio_masa', 'TinTower1FSage2Script', 'SPINRANDOM'],
      ['wise_trio_koji', 'TinTower1FSage3Script', 'SPINRANDOM'],
      ['tin_tower_1f_sage_4', 'TinTower1FSage4Script', 'WALK_UP_DOWN'],
      ['tin_tower_1f_sage_6', 'TinTower1FSage6Script', 'WALK_LEFT_RIGHT'],
    ];

    const resolvedFlags = new Set(['suicune_caught_or_defeated']);
    const npcs = getNpcsForMap('tin_tower_1f', resolvedFlags);

    for (const [npcId, asmScript, expectedMove] of table) {
      const orig = events.find((e) => e.script === asmScript)!;
      const npc = npcs.find((n) => n.id === npcId)!;
      expect(npc, `${npcId} missing`).toBeDefined();
      expect([npc.x, npc.y], `${npcId} coords`).toEqual([orig.x, orig.y]);
      expect(npc.movementType, `${npcId} movementType`).toBe(expectedMove);
      expect(map.collisionGrid[npc.y * map.width + npc.x], `${npcId} walkable`).toBe(0);
    }

    // Sage 4 and Sage 6 appear only after Suicune is resolved (matching EVENT_TIN_TOWER_1F_WISE_TRIO_2).
    const preFlags = new Set<string>();
    expect(isNpcActiveForStoryFlags('tin_tower_1f_sage_4', preFlags)).toBe(false);
    expect(isNpcActiveForStoryFlags('tin_tower_1f_sage_6', preFlags)).toBe(false);
    expect(isNpcActiveForStoryFlags('tin_tower_1f_sage_4', resolvedFlags)).toBe(true);
    expect(isNpcActiveForStoryFlags('tin_tower_1f_sage_6', resolvedFlags)).toBe(true);
  });

  it('opens Tin Tower 1F Sage 4 & Sage 6 dialogue when pressing Z via OverworldTouchAndKeyController', () => {
    const resolvedFlags = new Set(['suicune_caught_or_defeated']);
    const npcs = getNpcsForMap('tin_tower_1f', resolvedFlags);
    const router = createDefaultNpcInteractionRouter();

    for (const npcId of ['tin_tower_1f_sage_4', 'tin_tower_1f_sage_6']) {
      const npc = npcs.find((n) => n.id === npcId)!;
      const listeners: Array<(e: unknown) => void> = [];
      vi.stubGlobal('window', {
        addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && listeners.push(fn),
      });
      const shown: string[] = [];
      const controller = new OverworldTouchAndKeyController({
        rootElement: { querySelector: () => null } as unknown as HTMLElement,
        isVisible: () => true,
        isDialogueOpen: () => false,
        advanceDialogue: () => {},
        onInteract: () => {
          const ctx: any = {
            player: { x: npc.x, y: npc.y + 1, direction: 'UP' },
            storyFlags: resolvedFlags,
            openDialogue: (pages: string[]) => shown.push(...pages),
            getOppositeDirection: (d: Direction) => BattleController.getOppositeDirection(d),
          };
          router.dispatch(npc, loadMap('tin_tower_1f'), ctx);
        },
      });
      controller.initDOM();
      listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', preventDefault: () => {} }));
      expect(shown.length).toBeGreaterThan(0);
    }
  });
});
