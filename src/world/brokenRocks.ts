/**
 * @fileoverview Transient broken-rock state for canonical Rock Smash boulders.
 * Broken rocks disappear only until the player leaves and re-enters the map.
 * Kept in a standalone dependency-free module so both NPC lifecycle checks
 * (`src/world/npcs/npcShared.ts`) and interaction handlers
 * (`src/world/interactions/RockSmashInteractions.ts`) share state without
 * introducing a value import from `../npcs/`.
 *
 * @module world/brokenRocks
 * @role Transient Rock Smash State Registry
 * @exports markRockBroken, isRockBroken, resetBrokenRocksForMap, clearAllBrokenRocks
 * @layer world
 */

const brokenRockIds = new Set<string>();

export function markRockBroken(rockId: string): void {
  brokenRockIds.add(rockId);
}

export function isRockBroken(rockId: string): boolean {
  return brokenRockIds.has(rockId);
}

export function resetBrokenRocksForMap(mapId: string): void {
  const prefix = `${mapId}_rock_`;
  for (const id of Array.from(brokenRockIds)) {
    if (id.startsWith(prefix)) {
      brokenRockIds.delete(id);
    }
  }
}

export function clearAllBrokenRocks(): void {
  brokenRockIds.clear();
}
