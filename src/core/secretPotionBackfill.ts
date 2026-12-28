/**
 * Old-save backfill for the Cianwood Pharmacy order (maps/CianwoodPharmacy.asm): a save that is already
 * past the SecretPotion must skip the "Jasmine explained Amphy's sickness" gate.
 */
const PAST_POTION_FLAGS = ['has_secret_potion', 'EVENT_GOT_SECRETPOTION_FROM_PHARMACY', 'amphy_cured', 'EVENT_JASMINE_RETURNED_TO_GYM'];

export function backfillSecretPotionFlags(
  storyFlags: Set<string>,
  inventory: { keyItems?: string[]; items?: object }
): void {
  const hasPotionItem =
    inventory.keyItems?.some((k) => k.toLowerCase().includes('secretpotion')) ||
    (inventory.items as Record<string, number | undefined> | undefined)?.secretpotion;
  if (PAST_POTION_FLAGS.some((k) => storyFlags.has(k)) || hasPotionItem) {
    storyFlags.add('EVENT_JASMINE_EXPLAINED_AMPHYS_SICKNESS');
    storyFlags.add('EVENT_GOT_SECRETPOTION_FROM_PHARMACY');
  }
}
