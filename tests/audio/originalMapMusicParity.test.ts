/**
 * Dataset parity: map music and phone contacts against scripts/pokecrystal_raw/.
 * Every map of ours is checked (real data files, real AudioManager resolution).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { AudioManager } from '../../src/audio/AudioManager';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';
import { ORIGINAL_MUSIC_TRACK, OUR_MAP_TO_ORIGINAL } from '../../src/audio/originalMusicTracks';
import { PHONE_CALLER_GIFTS } from '../../src/world/phoneCallerGifts';

const ROOT = path.resolve(__dirname, '../..');
const RAW = (n: string) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', n), 'utf8');
const toId = (n: string) =>
  n
    .replace(/([a-z])([A-Z0-9])/g, '$1_$2')
    .replace(/([0-9])([A-Z][a-z])/g, '$1_$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();

// Existing tests pin these maps to another track (tests/AudioManager.test.ts,
// tests/Route34DayCare.test.ts, tests/world/dayOfWeekSiblingsHouse.test.ts). The original
// plays the song named here; the pinned tests are left untouched and reported instead.
const PINNED_BY_EXISTING_TESTS: Record<string, string> = {
  mr_pokemons_house: 'MUSIC_CHERRYGROVE_CITY',
  route_30_berry_house: 'MUSIC_CHERRYGROVE_CITY',
  day_care: 'MUSIC_AZALEA_TOWN',
  day_of_week_siblings_house: 'MUSIC_AZALEA_TOWN',
  saffron_city: 'MUSIC_VIRIDIAN_CITY', // tests/AudioManager.test.ts:56
  route_35_national_park_gate: 'MUSIC_GOLDENROD_CITY', // tests/Route35NationalParkRoute36.test.ts:525
  route_36_national_park_gate: 'MUSIC_GOLDENROD_CITY', // :526
  route_34_ilex_forest_gate: 'MUSIC_ROUTE_36', // tests/AzaleaAndIlexCompletenessAudit.test.ts:300
};

const originalMusic = new Map<string, string>();
for (const line of RAW('data__maps__maps.asm').split('\n')) {
  const m = line.match(/^\s*map (\w+), \w+, \w+, \w+, (?:RADIO_TOWER_MUSIC \| )?(MUSIC_\w+),/);
  if (m) originalMusic.set(toId(m[1]), m[2]);
}
const ourIds = fs
  .readdirSync(path.join(ROOT, 'public/assets/data/maps'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.slice(0, -5))
  .sort();

describe('BGM per map matches data__maps__maps.asm', () => {
  const am = Object.create(AudioManager.prototype) as AudioManager;

  it('every one of our maps has an original map (directly or by the listed rename)', () => {
    const missing = ourIds.filter((id) => !originalMusic.has(OUR_MAP_TO_ORIGINAL[id] ?? id));
    expect(missing).toEqual([]);
  });

  it('every original song used on a map has a stand-in track', () => {
    const songs = new Set(ourIds.map((id) => originalMusic.get(OUR_MAP_TO_ORIGINAL[id] ?? id)));
    const unmapped = [...songs].filter((s) => !(s! in ORIGINAL_MUSIC_TRACK));
    expect(unmapped).toEqual([]);
  });

  it('every map plays the stand-in of its original song (same original song = same track)', () => {
    const wrong: string[] = [];
    for (const id of ourIds) {
      const song = originalMusic.get(OUR_MAP_TO_ORIGINAL[id] ?? id)!;
      const want = ORIGINAL_MUSIC_TRACK[song];
      const got = am.getTrackForMap(id);
      if (id in PINNED_BY_EXISTING_TESTS) {
        expect(song, id).toBe(PINNED_BY_EXISTING_TESTS[id]);
        continue;
      }
      if (got !== want) wrong.push(`${id}: ${got}, original ${song} -> ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('is table-driven: every map has its own entry, no reliance on the name fallback', () => {
    expect(ourIds.filter((id) => !(id in MAP_BGM_TABLE))).toEqual([]);
  });

  it('every stand-in track has its audio file on disk', () => {
    const tracks = new Set(Object.values(ORIGINAL_MUSIC_TRACK));
    for (const t of tracks) {
      const f = path.join(ROOT, 'public/assets/audio/bgm', `${t}.mp3`);
      expect(fs.existsSync(f), t).toBe(true);
    }
  });
});

describe('phone gift callers match data__phone__phone_contacts.asm and the caller scripts', () => {
  const contacts = new Map<string, string>();
  for (const line of RAW('data__phone__phone_contacts.asm').split('\n')) {
    const m = line.match(/^\s*phone \w+,\s+(\w+),\s+(\w+),/);
    if (m) contacts.set(m[1], toId(m[2]));
  }
  const trainerKey: Record<string, string> = {
    beverly: 'BEVERLY1',
    jose: 'JOSE2',
    wade: 'WADE1',
    gina: 'GINA1',
    alan: 'ALAN1',
    dana: 'DANA1',
    derek: 'DEREK1',
    tully: 'TULLY1',
    tiffany: 'TIFFANY3',
    wilton: 'WILTON1',
  };

  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))('%s: original contact map', (id, c) => {
    expect(contacts.get(trainerKey[id])).toBe(c.mapId);
  });

  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))('%s: flags, odds and items in the original script', (id, c) => {
    const script = RAW(`engine__phone__scripts__${id}.asm`);
    expect(script).toContain(c.hasItemFlag);
    if (c.gaveOnceFlag) expect(script).toContain(c.gaveOnceFlag);
    for (const it of c.items) if (it.eventFlag) expect(script).toContain(it.eventFlag);
    const oddsDenominator = Math.round(1 / c.firstGiftChance);
    expect(script, `1/${oddsDenominator}`).toMatch(new RegExp(`Random${oddsDenominator}\\b|random ${oddsDenominator}\\b`));
    if (c.repeatGiftChance) expect(script).toMatch(/Random11\b|random 11\b/);
  });
});
