import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PHONE_CALLER_GIFTS } from '../../src/world/phoneCallerGifts';
import { pickPokegearCall } from '../../src/world/PokegearCalls';

const RAW = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const read = (name: string) => fs.readFileSync(path.join(RAW, name), 'utf8');
const CONTACTS = read('data__phone__phone_contacts.asm');

/** Original roll structure of one `XPhoneCallerScript`, read from the real .asm. */
function parseCaller(id: string) {
  const asm = read(`engine__phone__scripts__${id}.asm`);
  const caller = asm.slice(asm.indexOf('PhoneCallerScript:'));
  const lines = caller
    .split('\n')
    .map((l) => l.replace(/;.*/, '').trim())
    .filter(Boolean);
  // label -> body lines until the next label
  const bodies = new Map<string, string[]>();
  let cur = '';
  for (const l of lines) {
    const m = l.match(/^\.?(\w+):$/);
    if (m) {
      cur = m[1];
      bodies.set(cur, []);
    } else if (cur) bodies.get(cur)!.push(l);
  }
  const setsFlag = (label: string, re: RegExp) => {
    // follow fall-through labels (Tuesday/Wants* labels set their flag then fall into the next)
    const names = [...bodies.keys()];
    for (let i = names.indexOf(label); i >= 0 && i < names.length; i++) {
      const body = bodies.get(names[i])!;
      if (body.some((b) => re.test(b))) return true;
      if (body.some((b) => /^farsjump|^sjump/.test(b))) return false;
    }
    return false;
  };
  const rolls: Array<{ n: number; label: string; kind: 'battle' | 'gift' | 'other' }> = [];
  let greetAt = -1;
  lines.forEach((l, i) => {
    if (/PhoneScript_Greet/.test(l)) greetAt = i;
    const r = l.match(/PhoneScript_Random(\d+)/);
    if (r) {
      const next = lines[i + 1]?.match(/^ifequal 0, \.?(\w+)/);
      const label = next?.[1] ?? '';
      const kind = setsFlag(label, /^setflag \w*READY_FOR_REMATCH/)
        ? 'battle'
        : setsFlag(label, /^setflag \w*_HAS_/)
          ? 'gift'
          : 'other';
      rolls.push({ n: Number(r[1]), label, kind });
      if (greetAt < 0 && kind === 'other' && i < lines.findIndex((x) => /Greet/.test(x))) {
        (rolls[rolls.length - 1] as { label: string }).label = 'BEFORE_GREET:' + label;
      }
    }
  });
  const hasFlag = caller.match(/setflag (ENGINE_\w+_HAS_\w+)/)?.[1];
  return { rolls, hasFlag, asm };
}

describe('phone gift callers roll exactly like the original caller scripts', () => {
  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))('%s: rolls match the .asm', (id, c) => {
    const { rolls, hasFlag } = parseCaller(id);
    expect(hasFlag).toBe(c.hasItemFlag);

    const gifts = rolls.filter((r) => r.kind === 'gift');
    const firstGiftRoll = rolls.findIndex((r) => r.kind === 'gift');
    // the gift roll that is not the 1/11 repeat roll
    const main = gifts.find((r) => r.n !== 11)!;
    expect(1 / main.n).toBeCloseTo(c.firstGiftChance, 10);
    const hasRepeat = rolls.some((r) => r.n === 11);
    expect(Boolean(c.repeatGiftChance)).toBe(hasRepeat);
    if (hasRepeat) expect(c.repeatGiftChance).toBeCloseTo(1 / 11, 10);

    // rematch roll placed before the gift roll changes the gift odds; after it (gina, wade) it does not
    const battleBefore = rolls.slice(0, firstGiftRoll).find((r) => r.kind === 'battle');
    expect(c.wantsBattleChance ?? 0).toBeCloseTo(battleBefore ? 1 / battleBefore.n : 0, 10);

    // Tiffany: Random4 before the greeting picks a family-member call instead
    const family = rolls.find((r) => r.label.startsWith('BEFORE_GREET'));
    expect(c.familyCallChance ?? 0).toBeCloseTo(family ? 1 / family.n : 0, 10);

    // original fall-through: a first-time miss of the 1/2 roll continues into the 1/11 roll
    expect(Boolean(c.retryRepeatRollOnMiss)).toBe(Boolean(c.gaveOnceFlag));
  });

  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))(
    '%s: contact map and trainer class match data__phone__phone_contacts.asm',
    (_id, c) => {
      const row = CONTACTS.split('\n').find((l) => new RegExp(`\\b${c.id}PhoneCalleeScript`, 'i').test(l));
      expect(row, c.id).toBeTruthy();
      expect(row).toContain(`${c.mapId.toUpperCase()},`);
      expect(row).toMatch(/ANYTIME, \w+,\s+ANYTIME/);
    }
  );

  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))(
    '%s: picker outcomes follow the original order (player path: ring -> call or nothing)',
    (_id, c) => {
      const flags = () => new Set([c.phoneFlag]);
      const run = (draws: number[]) => {
        let i = 0;
        return pickPokegearCall({ storyFlags: flags(), rng: () => draws[i++] ?? 0, callerChance: 1 });
      };
      // [ring, caller pick, gift roll, ...]; a gift roll of 0 is a gift, 0.999 a miss
      expect(run([0, 0, 0])?.flag).toBe(c.hasItemFlag);
      if (c.wantsBattleChance) {
        // a rematch roll that hits (draw >= 1 - p) cancels the gift: the original makes it a rematch call instead
        const hitDraw = 1 - c.wantsBattleChance + 1e-9;
        const draws = c.familyCallChance ? [0, 0, 0, 0, hitDraw] : [0, 0, 0, hitDraw];
        expect(run(draws)).toBeNull();
      }
      if (c.familyCallChance) {
        expect(run([0, 0, 0, 1 - c.familyCallChance + 1e-9])).toBeNull();
      }
      if (c.retryRepeatRollOnMiss) {
        // miss the 1/2 roll, hit the 1/11 fall-through roll
        expect(run([0, 0, 0.999, 0])?.flag).toBe(c.hasItemFlag);
        expect(run([0, 0, 0.999, 0.999])).toBeNull();
      } else {
        expect(run([0, 0, 0.999])).toBeNull();
      }
    }
  );
});
