/**
 * @fileoverview Strips HTML markup characters from untrusted text before it reaches UI templates.
 * @module core/textSanitizer
 * @role Untrusted Text Sanitizer
 * @exports stripMarkupChars, stripMarkupDeep
 * @layer core
 */

/** Apostrophes, ♀, ♂ and parentheses stay: canonical names use them. */
const MARKUP_CHARS = /[<>"&]/g;

export function stripMarkupChars(text: string): string {
  return text.replace(MARKUP_CHARS, '');
}

/**
 * Returns a copy of JSON-like data with markup characters removed from every string and key.
 * Save files are player-supplied (the signing key ships with the game), and many of their
 * fields are interpolated into innerHTML.
 */
export function stripMarkupDeep<T>(value: T): T {
  if (typeof value === 'string') return stripMarkupChars(value) as T;
  if (Array.isArray(value)) return value.map((item) => stripMarkupDeep(item)) as T;
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [stripMarkupChars(key), stripMarkupDeep(item)])
    ) as T;
  }
  return value;
}
