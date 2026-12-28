/**
 * @fileoverview Today's password of Buena's show (`engine/pokegear/radio.asm` BuenasPassword4,
 * `data/radio/buenas_passwords.asm`). It lives in story flags, so it saves and loads with the game.
 * A save that never heard the show holds the original's starting value: the first category.
 * @layer world
 */

import { BUENA_PASSWORDS } from './radioData';

const PASSWORD_FLAG = 'BUENA_PASSWORD:';
const HEARD_FLAG = 'BUENA_PASSWORD_ON:';

function flagValue(flags: Set<string>, prefix: string): string | undefined {
  for (const flag of flags) if (flag.startsWith(prefix)) return flag.slice(prefix.length);
  return undefined;
}

function clearFlag(flags: Set<string>, prefix: string): void {
  for (const flag of flags) if (flag.startsWith(prefix)) flags.delete(flag);
}

/** The three words Buena offers and the one her show announced. */
export function getBuenaPassword(flags: Set<string>): { options: readonly string[]; answer: string } {
  const stored = Number(flagValue(flags, PASSWORD_FLAG)) || 0;
  const options = BUENA_PASSWORDS[stored >> 4] ?? BUENA_PASSWORDS[0];
  return { options, answer: options[stored & 15] ?? options[0] };
}

/** Draws a password for `day` unless the show already announced one that day. Returns true if it drew. */
export function rollBuenaPassword(flags: Set<string>, day: string, random: () => number): boolean {
  if (flagValue(flags, HEARD_FLAG) === day) return false;
  const category = Math.floor(random() * BUENA_PASSWORDS.length);
  const word = Math.floor(random() * 3);
  clearFlag(flags, PASSWORD_FLAG);
  clearFlag(flags, HEARD_FLAG);
  flags.add(PASSWORD_FLAG + (category * 16 + word));
  flags.add(HEARD_FLAG + day);
  return true;
}

/** ENGINE_BUENAS_PASSWORD: the player heard the password on `day`'s broadcast. */
export function heardBuenaPasswordOn(flags: Set<string>, day: string): boolean {
  return flags.has(HEARD_FLAG + day);
}

/** Going off the air lets the next broadcast draw a new password. */
export function forgetBuenaBroadcast(flags: Set<string>): void {
  clearFlag(flags, HEARD_FLAG);
}
