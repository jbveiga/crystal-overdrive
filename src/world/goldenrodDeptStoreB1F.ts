/**
 * @fileoverview Goldenrod Dept. Store B1F changing box layouts and Card Key passage.
 * Original: `scripts/pokecrystal_raw/maps__GoldenrodDeptStoreB1F.asm`
 * (`GoldenRodDeptStoreB1FClearBoxesCallback`, `GoldenRodDeptStoreUnblockCallback`),
 * `scripts/pokecrystal_raw/maps__GoldenrodDeptStoreElevator.asm`, and
 * `scripts/pokecrystal_raw/maps__GoldenrodUndergroundWarehouse.asm`.
 * @layer world
 */
import type { MapData } from '../types/game';

export type GoldenrodB1FLayout = 1 | 2 | 3;

export const B1F_LAYOUT_1_FLAG = 'EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_1';
export const B1F_LAYOUT_2_FLAG = 'EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_2';
export const B1F_LAYOUT_3_FLAG = 'EVENT_GOLDENROD_DEPT_STORE_B1F_LAYOUT_3';
export const B1F_BLOCKED_OFF_FLAG = 'EVENT_GOLDENROD_UNDERGROUND_WAREHOUSE_BLOCKED_OFF';
export const B1F_CARD_KEY_FLAG = 'EVENT_RECEIVED_CARD_KEY';

const FLOOR_TILE = 'in_underground_10_10_10_10';
const BOX_TILE = 'in_underground_43_44_53_54';
const CARD_KEY_WALL_TILE = 'in_underground_03_05_03_05';

export function hasGoldenrodCardKey(storyFlags: ReadonlySet<string>): boolean {
  return (
    storyFlags.has(B1F_CARD_KEY_FLAG) ||
    storyFlags.has('card_key_obtained') ||
    storyFlags.has('has_card_key')
  );
}

/** Matches `GoldenRodDeptStoreB1FClearBoxesCallback` priority (Layout 2, then 3, default 1). */
export function getGoldenrodDeptStoreB1FLayout(
  storyFlags: ReadonlySet<string>
): GoldenrodB1FLayout {
  if (storyFlags.has(B1F_LAYOUT_2_FLAG)) return 2;
  if (storyFlags.has(B1F_LAYOUT_3_FLAG)) return 3;
  return 1;
}

export function setGoldenrodDeptStoreB1FLayout(
  storyFlags: Set<string>,
  layout: GoldenrodB1FLayout
): void {
  storyFlags.delete(B1F_LAYOUT_1_FLAG);
  storyFlags.delete(B1F_LAYOUT_2_FLAG);
  storyFlags.delete(B1F_LAYOUT_3_FLAG);
  if (layout === 1) storyFlags.add(B1F_LAYOUT_1_FLAG);
  else if (layout === 2) storyFlags.add(B1F_LAYOUT_2_FLAG);
  else storyFlags.add(B1F_LAYOUT_3_FLAG);
}

/**
 * Matches `GoldenrodDeptStoreElevatorScript`: when the warehouse is not blocked off,
 * riding the Goldenrod Dept. Store elevator to another floor cycles layouts 1 -> 2 -> 3 -> 1.
 */
export function advanceGoldenrodDeptStoreB1FLayout(
  storyFlags: Set<string>
): GoldenrodB1FLayout {
  const current = getGoldenrodDeptStoreB1FLayout(storyFlags);
  if (storyFlags.has(B1F_BLOCKED_OFF_FLAG)) return current;
  const next: GoldenrodB1FLayout = current === 1 ? 2 : current === 2 ? 3 : 1;
  setGoldenrodDeptStoreB1FLayout(storyFlags, next);
  return next;
}

/**
 * Advances the B1F layout when travelling via Goldenrod Dept. Store / Warehouse elevator
 * and returns the destination warp payload.
 */
export function prepareDeptStoreElevatorWarp(
  storyFlags: Set<string>,
  playerX: number,
  playerY: number,
  targetMapId: string
) {
  if (
    targetMapId.startsWith('goldenrod_dept_store_') ||
    targetMapId === 'goldenrod_underground_warehouse'
  ) {
    advanceGoldenrodDeptStoreB1FLayout(storyFlags);
  }
  const targetX =
    targetMapId === 'goldenrod_dept_store_roof'
      ? 13
      : targetMapId === 'goldenrod_dept_store_b1f'
        ? 9
        : targetMapId === 'goldenrod_underground_warehouse'
          ? 17
          : 2;
  const targetY =
    targetMapId === 'goldenrod_dept_store_roof' || targetMapId === 'goldenrod_underground_warehouse'
      ? 2
      : targetMapId === 'goldenrod_dept_store_b1f'
        ? 5
        : 1;
  return { x: playerX, y: playerY, targetMapId, targetX, targetY, direction: 'DOWN' as const };
}

function setBlock2x2(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>,
  x: number,
  y: number,
  open: boolean,
  closedTile: string
): void {
  const col = open ? 0 : 1;
  const tile = open ? FLOOR_TILE : closedTile;
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const idx = (y + dy) * map.width + (x + dx);
      map.collisionGrid[idx] = col;
      if (map.tileMap) map.tileMap[idx] = tile;
    }
  }
}

/**
 * Applies the 4 `changeblock` rules from `GoldenRodDeptStoreB1FClearBoxesCallback`
 * idempotently to `goldenrod_dept_store_b1f`.
 */
export function applyGoldenrodDeptStoreB1FLayout(
  map: Pick<MapData, 'width' | 'collisionGrid' | 'tileMap'>,
  storyFlags: ReadonlySet<string>
): GoldenrodB1FLayout {
  const layout = getGoldenrodDeptStoreB1FLayout(storyFlags);
  const cardKeyOpen = hasGoldenrodCardKey(storyFlags);

  // changeblock 16, 4, $0d (top row gates passage to Amulet Coin & Underground Warehouse)
  for (let dx = 0; dx < 2; dx++) {
    const idx = 4 * map.width + (16 + dx);
    map.collisionGrid[idx] = cardKeyOpen ? 0 : 1;
    if (map.tileMap) map.tileMap[idx] = cardKeyOpen ? FLOOR_TILE : CARD_KEY_WALL_TILE;
  }

  // Layout 1: changeblock 10, 8, $0d
  setBlock2x2(map, 10, 8, layout === 1, BOX_TILE);
  // Layout 2: changeblock 4, 10, $0d
  setBlock2x2(map, 4, 10, layout === 2, BOX_TILE);
  // Layout 3: changeblock 10, 12, $0d
  setBlock2x2(map, 10, 12, layout === 3, BOX_TILE);

  return layout;
}
