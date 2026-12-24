import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import {
  B1F_BLOCKED_OFF_FLAG,
  B1F_CARD_KEY_FLAG,
  B1F_LAYOUT_1_FLAG,
  B1F_LAYOUT_2_FLAG,
  B1F_LAYOUT_3_FLAG,
  type GoldenrodB1FLayout,
  getGoldenrodDeptStoreB1FLayout,
  setGoldenrodDeptStoreB1FLayout,
} from '../../src/world/goldenrodDeptStoreB1F';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { getGoldenrodAndRoute34Interactions } from '../../src/world/interactions/GoldenrodAndRoute34Interactions';
import { handleRealDirectorRescue } from '../../src/world/interactions/GoldenrodTakeoverInteractions';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController as Items } from '../../src/world/OverworldTrainerSightAndTourController';
import { DeptStoreElevatorUI } from '../../src/ui/DeptStoreElevatorUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

vi.mock('../../src/audio/BattleAudio', () => ({
  BattleAudio: new Proxy({}, { get: () => () => {} }),
}));

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const loadB1F = (): MapData => JSON.parse(read('public/assets/data/maps/goldenrod_dept_store_b1f.json'));
const B1F_ASM = read('scripts/pokecrystal_raw/maps__GoldenrodDeptStoreB1F.asm');

const BALLS = [...B1F_ASM.matchAll(/object_event\s+(\d+),\s+(\d+),.*OBJECTTYPE_ITEMBALL, 0, (\w+), (EVENT_\w+)/g)].map(
  (m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
    itemId: new RegExp(`${m[3]}:\\s+itemball (\\w+)`).exec(B1F_ASM)![1].toLowerCase(),
    eventFlag: m[4],
  })
);

function bfsReachable(map: MapData, startX: number, startY: number): Set<string> {
  const seen = new Set<string>();
  if (map.collisionGrid[startY * map.width + startX] !== 0) return seen;
  const q: Array<[number, number]> = [[startX, startY]];
  seen.add(`${startX},${startY}`);
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && !seen.has(key) && map.collisionGrid[ny * map.width + nx] === 0) {
        seen.add(key);
        q.push([nx, ny]);
      }
    }
  }
  return seen;
}

function canReachAdjacent(seen: Set<string>, tx: number, ty: number): boolean {
  return (
    seen.has(`${tx + 1},${ty}`) ||
    seen.has(`${tx - 1},${ty}`) ||
    seen.has(`${tx},${ty + 1}`) ||
    seen.has(`${tx},${ty - 1}`)
  );
}

/** Find a shortest walkable path on `map` from `(sx,sy)` to a tile adjacent to `(tx,ty)`. */
function findPathToAdjacent(
  map: MapData,
  sx: number,
  sy: number,
  tx: number,
  ty: number
): Array<{ x: number; y: number; dx: number; dy: number }> | null {
  const prev = new Map<string, string | null>([[`${sx},${sy}`, null]]);
  const q: Array<[number, number]> = [[sx, sy]];
  let goal: string | null = null;
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    if (Math.abs(x - tx) + Math.abs(y - ty) === 1) {
      goal = `${x},${y}`;
      break;
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && !prev.has(key) && map.collisionGrid[ny * map.width + nx] === 0) {
        prev.set(key, `${x},${y}`);
        q.push([nx, ny]);
      }
    }
  }
  if (!goal) return null;
  const cells: Array<[number, number]> = [];
  for (let cur: string | null = goal; cur !== null; cur = prev.get(cur) ?? null) {
    const [x, y] = cur.split(',').map(Number);
    cells.push([x, y]);
  }
  cells.reverse();
  const steps: Array<{ x: number; y: number; dx: number; dy: number }> = [];
  for (let i = 1; i < cells.length; i++) {
    steps.push({ x: cells[i][0], y: cells[i][1], dx: cells[i][0] - cells[i - 1][0], dy: cells[i][1] - cells[i - 1][1] });
  }
  return steps;
}

const LAYOUT_MATRIX: Array<{
  cardKey: boolean;
  layout: GoldenrodB1FLayout;
  warp17_2: boolean;
  items: Record<string, boolean>;
}> = [
  { cardKey: false, layout: 1, warp17_2: false, items: { ether: false, amulet_coin: false, burn_heal: false, ultra_ball: false } },
  { cardKey: false, layout: 2, warp17_2: false, items: { ether: true, amulet_coin: false, burn_heal: true, ultra_ball: false } },
  { cardKey: false, layout: 3, warp17_2: false, items: { ether: false, amulet_coin: false, burn_heal: false, ultra_ball: true } },
  { cardKey: true, layout: 1, warp17_2: true, items: { ether: false, amulet_coin: true, burn_heal: false, ultra_ball: false } },
  { cardKey: true, layout: 2, warp17_2: false, items: { ether: true, amulet_coin: false, burn_heal: true, ultra_ball: false } },
  { cardKey: true, layout: 3, warp17_2: false, items: { ether: false, amulet_coin: false, burn_heal: false, ultra_ball: true } },
];

describe('Goldenrod Dept. Store B1F changing box layouts', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];
  let keyListeners: Function[];

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });

  it('matches the original changeblock coordinates in maps__GoldenrodDeptStoreB1F.asm', () => {
    const blocks = [...B1F_ASM.matchAll(/changeblock\s+(\d+),\s+(\d+),\s+\$0d/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(blocks).toEqual([
      [16, 4],
      [10, 8],
      [4, 10],
      [10, 12],
    ]);
  });

  it.each(LAYOUT_MATRIX)(
    'cardKey=$cardKey layout=$layout gives exact original reachability for warp and all 4 item balls',
    ({ cardKey, layout, warp17_2, items }) => {
      const map = loadB1F();
      const storyFlags = new Set<string>();
      setGoldenrodDeptStoreB1FLayout(storyFlags, layout);
      if (cardKey) storyFlags.add(B1F_CARD_KEY_FLAG);

      OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, map);

      // Verify exact 2x2 block states
      const cell = (x: number, y: number) => map.collisionGrid[y * map.width + x];
      expect([cell(16, 4), cell(17, 4)]).toEqual(cardKey ? [0, 0] : [1, 1]);
      expect([cell(10, 8), cell(11, 8), cell(10, 9), cell(11, 9)]).toEqual(layout === 1 ? [0, 0, 0, 0] : [1, 1, 1, 1]);
      expect([cell(4, 10), cell(5, 10), cell(4, 11), cell(5, 11)]).toEqual(layout === 2 ? [0, 0, 0, 0] : [1, 1, 1, 1]);
      expect([cell(10, 12), cell(11, 12), cell(10, 13), cell(11, 13)]).toEqual(layout === 3 ? [0, 0, 0, 0] : [1, 1, 1, 1]);

      const seen = bfsReachable(map, 9, 5);
      expect(seen.has('17,2')).toBe(warp17_2);
      for (const ball of BALLS) {
        expect(canReachAdjacent(seen, ball.x, ball.y), `${ball.itemId} (${ball.x},${ball.y})`).toBe(items[ball.itemId]);
      }
    }
  );

  it('cycles layouts 1 -> 2 -> 3 -> 1 through real DeptStoreElevatorUI DOM clicks and updates cached map', () => {
    const storyFlags = new Set<string>([B1F_LAYOUT_1_FLAG]);
    const b1f = loadB1F();
    const ui = new DeptStoreElevatorUI('modal-container');
    let currentMapId = 'goldenrod_dept_store_1f';

    const rideElevator = (targetId: string) => {
      const targetBtnId = `#elevator-floor-btn-${targetId}`;
      FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          player: { x: 2, y: 1, direction: 'UP', isMoving: false },
          storyFlags,
          mapManager: { getCurrentMap: () => ({ id: currentMapId }) },
          openDeptElevatorModal: (id: string, onSelect: (mapId: string) => void) => {
            ui.open({ currentMapId: id, onSelectFloor: (f) => onSelect(f.mapId), onClose: () => {} });
          },
          executeWarpTransition: (warp: { targetMapId: string }) => {
            currentMapId = warp.targetMapId;
            if (currentMapId === 'goldenrod_dept_store_b1f') {
              OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, b1f);
            }
          },
        } as any,
        { id: currentMapId, width: 8, height: 8, collisionGrid: [], warps: [], bgEvents: [] } as any,
        currentMapId === 'goldenrod_dept_store_b1f' ? 9 : 2,
        currentMapId === 'goldenrod_dept_store_b1f' ? 4 : 0
      );
      const modal = doc.getElementById('dept-store-elevator-overlay');
      expect(modal).toBeTruthy();
      modal!.querySelector(targetBtnId)!.click();
      doc.getElementById('dept-store-elevator-overlay')!.querySelector('#elevator-travel-btn')!.click();
    };

    // 1F -> B1F (1 -> 2): Burn Heal & Ether reachable
    rideElevator('b1f');
    expect(currentMapId).toBe('goldenrod_dept_store_b1f');
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(2);
    expect(canReachAdjacent(bfsReachable(b1f, 9, 5), 6, 3)).toBe(true);
    expect(canReachAdjacent(bfsReachable(b1f, 9, 5), 10, 15)).toBe(true);

    // Selecting the same floor (B1F -> B1F) does not cycle
    rideElevator('b1f');
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(2);

    // B1F -> 1F (2 -> 3) -> B1F (3 -> 1)
    rideElevator('1f');
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(3);
    rideElevator('2f');
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(1);
    rideElevator('b1f');
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(2);

    // B1F -> 1F (2 -> 3) via attendant NPC handler, then 1F -> B1F (3 -> 1) -> check blocked toggle
    const attendant = getGoldenrodAndRoute34Interactions().find((i) => i.actions?.includes('DEPT_ELEVATOR'))!;
    attendant.handler(
      { id: 'dept_elevator_b1f', speaker: 'ATTENDANT' } as any,
      b1f,
      {
        player: { x: 2, y: 1, direction: 'UP', isMoving: false },
        storyFlags,
        mapManager: { getCurrentMap: () => ({ id: 'goldenrod_dept_store_b1f' }) },
        openDeptElevatorModal: (_id: string, onSelect: (mapId: string) => void) => onSelect('goldenrod_dept_store_2f'),
        executeWarpTransition: vi.fn(),
        openDialogue: vi.fn(),
      } as any
    );
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(3);
    OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, b1f);
    expect(canReachAdjacent(bfsReachable(b1f, 9, 5), 15, 15)).toBe(true);
    expect(canReachAdjacent(bfsReachable(b1f, 9, 5), 6, 3)).toBe(false);
    expect(storyFlags.has(B1F_LAYOUT_1_FLAG)).toBe(false);
    expect(storyFlags.has(B1F_LAYOUT_2_FLAG)).toBe(false);
    expect(storyFlags.has(B1F_LAYOUT_3_FLAG)).toBe(true);
  });

  it('respects EVENT_GOLDENROD_UNDERGROUND_WAREHOUSE_BLOCKED_OFF until entering B1F and ignores Celadon elevator', () => {
    const storyFlags = new Set<string>([B1F_LAYOUT_1_FLAG, B1F_BLOCKED_OFF_FLAG]);
    const b1f = loadB1F();
    const attendant = getGoldenrodAndRoute34Interactions().find((i) => i.actions?.includes('DEPT_ELEVATOR'))!;

    // Celadon ride does not change Goldenrod B1F
    attendant.handler(
      { id: 'dept_elevator_1f', speaker: 'ATTENDANT' } as any,
      b1f,
      {
        player: { x: 2, y: 1, direction: 'UP', isMoving: false },
        storyFlags,
        mapManager: { getCurrentMap: () => ({ id: 'celadon_dept_store_1f' }) },
        openDeptElevatorModal: (_id: string, onSelect: (mapId: string) => void) => onSelect('celadon_dept_store_2f'),
        executeWarpTransition: vi.fn(),
        openDialogue: vi.fn(),
      } as any
    );
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(1);

    // Goldenrod ride while BLOCKED_OFF stays at Layout 1
    attendant.handler(
      { id: 'dept_elevator_1f', speaker: 'ATTENDANT' } as any,
      b1f,
      {
        player: { x: 2, y: 1, direction: 'UP', isMoving: false },
        storyFlags,
        mapManager: { getCurrentMap: () => ({ id: 'goldenrod_dept_store_1f' }) },
        openDeptElevatorModal: (_id: string, onSelect: (mapId: string) => void) => onSelect('goldenrod_dept_store_b1f'),
        executeWarpTransition: vi.fn(),
        openDialogue: vi.fn(),
      } as any
    );
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(1);

    // Entering B1F clears BLOCKED_OFF
    OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, b1f);
    expect(storyFlags.has(B1F_BLOCKED_OFF_FLAG)).toBe(false);

    // Next Goldenrod elevator ride advances to Layout 2
    attendant.handler(
      { id: 'dept_elevator_b1f', speaker: 'ATTENDANT' } as any,
      b1f,
      {
        player: { x: 2, y: 1, direction: 'UP', isMoving: false },
        storyFlags,
        mapManager: { getCurrentMap: () => ({ id: 'goldenrod_dept_store_b1f' }) },
        openDeptElevatorModal: (_id: string, onSelect: (mapId: string) => void) => onSelect('goldenrod_dept_store_1f'),
        executeWarpTransition: vi.fn(),
        openDialogue: vi.fn(),
      } as any
    );
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(2);
  });

  it('rescuing the Real Director sets Card Key and resets B1F to Layout 1 so the exit to the elevator is open', () => {
    const storyFlags = new Set<string>([B1F_LAYOUT_3_FLAG]);
    const inventory = { balls: {}, items: {}, keyItems: [] as string[], tms: [], berries: {} };
    handleRealDirectorRescue(
      { id: 'warehouse_real_director', speaker: 'DIRECTOR' } as any,
      {} as any,
      {
        playerName: 'GOLD',
        storyFlags,
        inventory,
        openDialogue: (_p: string[], _s: string, cb?: () => void) => cb?.(),
        saveCurrentGame: vi.fn(),
        showToast: vi.fn(),
      } as any
    );
    expect(storyFlags.has(B1F_CARD_KEY_FLAG)).toBe(true);
    expect(getGoldenrodDeptStoreB1FLayout(storyFlags)).toBe(1);

    const b1f = loadB1F();
    OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, b1f);
    const seenFromWarehouse = bfsReachable(b1f, 17, 2);
    expect(seenFromWarehouse.has('9,5')).toBe(true);
    expect(canReachAdjacent(seenFromWarehouse, 14, 2)).toBe(true);
  });

  it('walks from elevator arrival (9,5) to every one of the 4 item balls across layouts and picks each up with KeyZ', () => {
    const plan: Array<{ itemId: string; layout: GoldenrodB1FLayout; cardKey: boolean }> = [
      { itemId: 'amulet_coin', layout: 1, cardKey: true },
      { itemId: 'burn_heal', layout: 2, cardKey: false },
      { itemId: 'ether', layout: 2, cardKey: false },
      { itemId: 'ultra_ball', layout: 3, cardKey: false },
    ];
    expect(plan.map((p) => p.itemId).sort()).toEqual(BALLS.map((b) => b.itemId).sort());

    const inventory = { balls: {}, items: {}, keyItems: [], tms: [], berries: {} } as any;
    const overworldItemManager = new OverworldItemManager();

    for (const step of plan) {
      const ball = BALLS.find((b) => b.itemId === step.itemId)!;
      const map = loadB1F();
      const storyFlags = new Set<string>();
      setGoldenrodDeptStoreB1FLayout(storyFlags, step.layout);
      if (step.cardKey) storyFlags.add(B1F_CARD_KEY_FLAG);
      OverworldWarpAndMapTransitionController.applyMapStoryMutations({ storyFlags } as any, map);

      const pathSteps = findPathToAdjacent(map, 9, 5, ball.x, ball.y);
      expect(pathSteps, `path to ${ball.itemId} in layout ${step.layout}`).not.toBeNull();
      const end = pathSteps!.length > 0 ? pathSteps![pathSteps!.length - 1] : { x: 9, y: 5 };
      const dx = ball.x - end.x;
      const dy = ball.y - end.y;
      const direction = dx === 1 ? 'RIGHT' : dx === -1 ? 'LEFT' : dy === 1 ? 'DOWN' : 'UP';

      const player = { x: end.x, y: end.y, direction, isMoving: false } as GridEntity;
      const mapManager = new MapManager();
      mapManager.registerMap(map);
      mapManager.setCurrentMap(map.id);
      const hud = new OverworldHUD('overworld-hud-container', {
        onMenuToggle: () => {},
        onSpeedCycle: () => {},
        onInteract: () => {
          const d = GridPhysics.getDirectionDelta(player.direction);
          FieldObstacleDispatcher.handleFieldAndBgInteraction(
            {
              playerName: 'GOLD',
              player,
              playerParty: [],
              inventory,
              storyFlags,
              mapManager,
              overworldItemManager,
              addOverworldItemToInventory: (id: string) =>
                Items.addOverworldItemToInventory(id, inventory, storyFlags, { checkStoryFlags: vi.fn() } as any),
              openDialogue: (pages: string[], speaker?: string, onClose?: () => void) =>
                hud.openDialogue(pages, speaker, onClose),
              showToast: vi.fn(),
              removeItemBall: vi.fn(),
              saveCurrentGame: vi.fn(),
              isItemfinderActive: () => false,
            } as any,
            map,
            player.x + d.dx,
            player.y + d.dy
          );
        },
      } as any);
      hud.setTextSpeed('INSTANT');
      hud.show();

      const pressA = () => {
        for (const l of [...keyListeners]) {
          l({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
        }
      };
      pressA();
      for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) pressA();
      expect(storyFlags.has(ball.eventFlag), `${ball.itemId} flag`).toBe(true);
    }

    expect(inventory.items).toEqual({ 'amulet-coin': 1, 'burn-heal': 1, ether: 1 });
    expect(inventory.balls).toEqual({ 'ultra-ball': 1 });
  });
});
