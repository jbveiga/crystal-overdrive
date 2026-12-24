/**
 * @fileoverview Adds mission-log flags to saves made before the game set them.
 * @module core/missionFlagBackfill
 * @exports MISSION_FLAG_BACKFILL, backfillMissionFlags
 * @layer core
 *
 * `dark_cave_cleared` and `kurt_crafted_ball` have no row: old saves keep no record of either
 * (the FLASH flag resets on leaving the cave; a collected order leaves nothing behind).
 */

/** Mission flag -> older story flags that prove the same event happened. */
export const MISSION_FLAG_BACKFILL: Readonly<Record<string, readonly string[]>> = {
  power_restored_to_kanto: ['EVENT_RESTORED_POWER_TO_KANTO', 'power_plant_restored'],
  power_plant_investigated: ['EVENT_LEARNED_ABOUT_MACHINE_PART', 'EVENT_RESTORED_POWER_TO_KANTO', 'power_plant_restored'],
  cerulean_grunt_defeated: ['EVENT_DEFEATED_ROUTE24_GRUNT', 'route_24_grunt_defeated'],
  ruins_unown_unlocked: ['ENGINE_UNOWN_DEX', 'unown_dex_upgraded'],
  received_bills_eevee: ['HAS_BILLS_EEVEE', 'EVENT_GOT_EEVEE'],
  miltank_cured: ['moomoo_healed'],
  caught_friday_lapras: ['defeated_lapras_union_cave', 'caught_lapras'],
  received_pass: ['got_magnet_train_pass'],
  reached_lighthouse_summit: ['entered_olivine_lighthouse_6f', 'amphy_cured', 'jasmine_defeated'],
  won_bug_contest: ['EVENT_BUG_CATCHING_CONTEST_1ST_PRIZE'],
  reached_silver_cave_summit: ['entered_silver_cave_room_3', 'red_defeated'],
};

export function backfillMissionFlags(
  storyFlags: Set<string>,
  bugContestRecords?: ReadonlyArray<{ isPlayer?: boolean; rank?: number }>
): void {
  for (const [flag, proofs] of Object.entries(MISSION_FLAG_BACKFILL)) {
    if (proofs.some((p) => storyFlags.has(p))) storyFlags.add(flag);
  }
  if (Array.isArray(bugContestRecords) && bugContestRecords.some((r) => r?.isPlayer && r.rank === 1)) {
    storyFlags.add('won_bug_contest');
  }
}
