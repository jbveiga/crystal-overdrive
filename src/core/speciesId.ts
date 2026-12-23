/**
 * @fileoverview The one species id form used in state: the Dex id (lowercase letters and digits).
 * @module core/speciesId
 * @layer core
 */

/** 'ho-oh' / 'HO_OH' -> 'hooh', 'mr-mime' -> 'mrmime', "farfetch'd" -> 'farfetchd'. */
export function toSpeciesId(id: string): string {
  return id.toLowerCase().replace(/[^a-z0-9]/g, '');
}
