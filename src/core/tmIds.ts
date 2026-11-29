/**
 * @fileoverview TM/HM identifier normalization shared by save migration and the Bag UI.
 * @module core/tmIds
 * @role TM/HM Identifier Utilities
 * @exports normalizeTmId, deduplicateAndSortTms
 * @layer core
 */

/**
 * Normalizes raw or legacy TM/HM strings (e.g. 'TM02_HEADBUTT', 'HM01_CUT', 'tm05')
 * to their canonical short identifier (e.g. 'TM02', 'HM01', 'TM05').
 */
export function normalizeTmId(rawId: string): string {
  if (!rawId) return '';
  const trimmed = rawId.trim().toUpperCase();
  const match = trimmed.match(/^(TM|HM)\d{2}/);
  if (match) {
    return match[0];
  }
  return trimmed;
}

/**
 * Deduplicates and sorts an array of TM/HM identifiers alphanumerically by TM/HM ID.
 * Standard Gen 2 order: HM01..HM07 followed by TM01..TM50, then any bonus TMs.
 */
export function deduplicateAndSortTms(tms: string[]): string[] {
  if (!Array.isArray(tms)) return [];
  const uniqueNormalized = new Set<string>();
  for (const raw of tms) {
    const norm = normalizeTmId(raw);
    if (norm) {
      uniqueNormalized.add(norm);
    }
  }
  return Array.from(uniqueNormalized).sort((a, b) => {
    return a.localeCompare(b, undefined, { numeric: true });
  });
}
