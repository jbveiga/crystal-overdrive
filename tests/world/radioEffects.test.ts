import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/worldContext';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import {
  getHouseRadioLines,
  getHouseRadioStation,
  getRadioEncounterMultiplier,
  HOUSE_RADIO_MAPS,
  isNearSleepingSnorlax,
  isPersistentRadioMusic,
  isPokeFlutePlaying,
} from '../../src/world/radio/radioEffects';
import type { RadioContext, StationId } from '../../src/world/radio/radioStations';
import { handleSleepingSnorlaxAwakening } from '../../src/world/interactions/LavenderAndSnorlaxInteractions';
import {
  installMockDomGlobals,
  resetDefaultContainers,
  type MockDocument,
  type MockElement,
} from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const raw = (name: string) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', name), 'utf8');
const loadMap = (mapId: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps', `${mapId}.json`), 'utf8'));

let doc: MockDocument;
let keyListeners: Function[];

beforeEach(() => {
  ({ doc, keyListeners } = installMockDomGlobals());
  resetDefaultContainers(doc);
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(2026, 11, 23, 20, 0));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function press(code: string) {
  for (const listener of [...keyListeners]) {
    listener({ code, key: code, repeat: false, preventDefault: () => {} });
  }
}

function makeHudRig(overrides: Partial<RadioContext> = {}) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const ctx: RadioContext = {
    mapId: 'route_29',
    hour: 20,
    weekday: 0,
    date: new Date(),
    flags: new Set(['has_radio_card', 'has_expn_card']),
    badgeCount: 0,
    caughtSpecies: new Set(['cyndaquil']),
    save: vi.fn(),
    ...overrides,
  };
  hud.setRadioContext(() => ctx);
  const el = (id: string) => doc.getElementById(id) as MockElement;
  const frequency = () => Number(el('pokegear-radio-frequency').innerText.split(' ')[0]);
  const tuneTo = (mhz: number) => {
    for (let i = 0; i < 41 && frequency() < mhz; i++) press('ArrowUp');
    for (let i = 0; i < 41 && frequency() > mhz; i++) press('ArrowDown');
    expect(frequency()).toBe(mhz);
  };
  return { hud, ctx, el, frequency, tuneTo };
}

describe('radio encounter-rate effects (wildmons.asm ApplyMusicEffectOnEncounterRate)', () => {
  const ALL_STATIONS: ReadonlyArray<StationId | null> = [
    null, 'oak', 'pokedex', 'music', 'lucky', 'buena', 'unown', 'places', 'sing', 'flute', 'evolution', 'rocket',
  ];

  it('matches original wildmons.asm and radio.asm for every station and weekday', () => {
    const wildmons = raw('engine__overworld__wildmons.asm');
    expect(wildmons).toContain('cp MUSIC_POKEMON_MARCH');
    expect(wildmons).toContain('cp MUSIC_RUINS_OF_ALPH_RADIO');
    expect(wildmons).toContain('cp MUSIC_POKEMON_LULLABY');
    const radioAsm = raw('engine__pokegear__radio.asm');
    expect(radioAsm).toContain('ld de, MUSIC_POKEMON_MARCH');
    expect(radioAsm).toContain('ld de, MUSIC_POKEMON_LULLABY');

    for (const station of ALL_STATIONS) {
      for (let weekday = 0; weekday < 7; weekday++) {
        const expected =
          station === 'unown'
            ? 2
            : station === 'music' || station === 'sing'
              ? weekday % 2 === 0 ? 2 : 0.5
              : 1;
        expect(getRadioEncounterMultiplier(station, weekday), `${String(station)} day ${weekday}`).toBe(expected);
      }
    }
  });

  it('doubles encounters with March and Ruins signal, halves with Lullaby, and keeps music after closing Pokégear', () => {
    const mapData = loadMap('route_29');
    const mm = new MapManager();
    mm.registerMap(mapData);
    mm.setCurrentMap('route_29');
    const baseRate = mm.getMaxEncounterCap(false, false, 'DAY', false, mapData.encounterRates);
    expect(baseRate).toBeGreaterThan(0);

    // Helper: probe exact threshold independently past the 4-step grace buffer
    const triggersAt = (rngVal: number, mult: number, cleanseTag = false): boolean => {
      mm.activateEncounterGracePeriod(0);
      for (let i = 0; i < 4; i++) {
        mm.rollWildEncounter(2, undefined, () => 1, 'DAY', false, false, undefined, 1);
      }
      return mm.rollWildEncounter(2, undefined, () => rngVal, 'DAY', false, cleanseTag, undefined, mult) !== null;
    };

    // March (2x) via real Pokégear tuning on Sunday (weekday=0)
    const r = makeHudRig({ mapId: 'route_29', weekday: 0 });
    r.hud.openPokegear();
    r.tuneTo(7.5); // POKéMON Music (Ben)
    expect(r.hud.getActiveRadioStation()).toBe('music');
    r.hud.closePokegear();
    expect(r.hud.getActiveRadioStation()).toBe('music');
    expect(isPersistentRadioMusic('music')).toBe(true);

    const marchMult = getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 0);
    expect(marchMult).toBe(2);
    expect(triggersAt(baseRate * 1.5, marchMult)).toBe(true);
    expect(triggersAt(baseRate * 1.5, 1)).toBe(false);
    // March (2x) + Cleanse Tag (0.5x) = 1x
    expect(triggersAt(baseRate * 1.1, marchMult, true)).toBe(false);
    expect(triggersAt(baseRate * 0.9, marchMult, true)).toBe(true);

    // Lullaby (0.5x) on Monday (weekday=1)
    const lullabyMult = getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 1);
    expect(lullabyMult).toBe(0.5);
    expect(triggersAt(baseRate * 0.75, lullabyMult)).toBe(false);
    expect(triggersAt(baseRate * 0.25, lullabyMult)).toBe(true);
    // Lullaby (0.5x) + Cleanse Tag (0.5x) = 0.25x
    expect(triggersAt(baseRate * 0.3, lullabyMult, true)).toBe(false);
    expect(triggersAt(baseRate * 0.2, lullabyMult, true)).toBe(true);

    // Kanto Let's All Sing! (18.5 MHz) shares StartPokemonMusicChannel
    r.ctx.mapId = 'route_1';
    r.hud.openPokegear();
    r.tuneTo(18.5);
    expect(r.hud.getActiveRadioStation()).toBe('sing');
    r.hud.closePokegear();
    expect(getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 2)).toBe(2);
    expect(getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 3)).toBe(0.5);

    // Ruins of Alph signal (13.5 MHz) doubles encounters
    r.ctx.mapId = 'ruins_of_alph_inner_chamber';
    r.hud.openPokegear();
    r.tuneTo(13.5);
    expect(r.hud.getActiveRadioStation()).toBe('unown');
    r.hud.closePokegear();
    expect(getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 3)).toBe(2);

    // Non-music station clears active station when closed
    r.ctx.mapId = 'route_29';
    r.hud.openPokegear();
    r.tuneTo(4.5); // Oak's PKMN Talk
    expect(r.hud.getActiveRadioStation()).toBe('oak');
    r.hud.closePokegear();
    expect(r.hud.getActiveRadioStation()).toBeNull();
    expect(getRadioEncounterMultiplier(r.hud.getActiveRadioStation(), 0)).toBe(1);
  });

  it('does not boost or halve encounters when Rocket Radio hijacks 7.5 MHz', () => {
    const r = makeHudRig({
      mapId: 'route_29',
      weekday: 0,
      flags: new Set(['has_radio_card', 'pryce_defeated']),
    });
    r.hud.openPokegear();
    r.tuneTo(7.5);
    expect(r.hud.getActiveRadioStation()).toBe('rocket');
    r.hud.closePokegear();
    expect(r.hud.getActiveRadioStation()).toBeNull();
    expect(getRadioEncounterMultiplier('rocket', 0)).toBe(1);
  });
});

describe('Poké Flute channel wakes Snorlax (specials.asm SnorlaxAwake)', () => {
  it('matches original ProximityCoords and wakes Snorlax on tuning 20.0 MHz', () => {
    const specials = raw('engine__events__specials.asm');
    expect(specials).toContain('cp MUSIC_POKE_FLUTE_CHANNEL');
    const coords = [...specials.matchAll(/^\tdb (\d+),\s*(\d+) ; (?:left|below|right)$/gm)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(coords.length).toBeGreaterThanOrEqual(5);

    const snorlax = { id: 'vermilion_city_snorlax', x: 34, y: 8, speaker: '💤 SNORLAX' } as any;
    for (const [x, y] of coords) {
      expect(isNearSleepingSnorlax('vermilion_city', x, y, snorlax), `(${x},${y})`).toBe(true);
    }
    expect(isNearSleepingSnorlax('vermilion_city', 10, 10, snorlax)).toBe(false);
    expect(isNearSleepingSnorlax('route_11', 33, 8, snorlax)).toBe(false);

    // Wire real Pokégear radio onTune callback -> wakes Snorlax when tuned to 20.0 MHz
    const flags = new Set(['has_radio_card', 'has_expn_card']);
    const triggeredBattles: any[] = [];
    const hud = new OverworldHUD('overworld-hud-container', {});
    const npcCtx: any = {
      playerName: 'GOLD',
      storyFlags: flags,
      inventory: { keyItems: ['expn-card'], items: {}, badges: [], money: 0 },
      npcsByMap: { vermilion_city: [snorlax] },
      mapManager: { getCurrentMap: () => ({ id: 'vermilion_city' }) },
      openDialogue: (p: string[], s?: string, cb?: () => void) => hud.openDialogue(p, s, cb),
      triggerBattle: (mon: any, opts: any) => {
        triggeredBattles.push(mon);
        opts?.onBattleEnd?.({ winner: 'PLAYER', caught: false, fled: false });
      },
      showToast: vi.fn(),
      saveCurrentGame: vi.fn(),
      renderMap: vi.fn(),
      syncMapOverworldItems: vi.fn(),
    };

    hud.setRadioContext(() => ({
      mapId: 'vermilion_city',
      hour: 12,
      weekday: 2,
      date: new Date(),
      flags,
      badgeCount: 8,
      caughtSpecies: new Set(),
      onTune: (stationId) => {
        if (isPokeFlutePlaying(stationId) && isNearSleepingSnorlax('vermilion_city', 34, 9, snorlax)) {
          hud.closePokegear();
          handleSleepingSnorlaxAwakening(snorlax, npcCtx);
        }
      },
    }));

    hud.openPokegear();
    const el = (id: string) => doc.getElementById(id) as MockElement;
    const freq = () => Number(el('pokegear-radio-frequency').innerText.split(' ')[0]);
    for (let i = 0; i < 41 && freq() < 20; i++) press('ArrowUp');
    expect(freq()).toBe(20);
    expect(hud.getActiveRadioStation()).toBe('flute');
    // Pokégear closed automatically and Snorlax dialogue opened
    expect(hud.isPokegearOpen()).toBe(false);
    expect(hud.isDialogueOpen()).toBe(true);

    // Advance dialogue with real Enter presses (typewriter finish + next page) until battle triggers
    for (let i = 0; i < 12 && hud.isDialogueOpen(); i++) press('Enter');
    expect(hud.isDialogueOpen()).toBe(false);
    expect(triggeredBattles).toHaveLength(1);
    expect(triggeredBattles[0].speciesId).toBe('snorlax');
    expect(triggeredBattles[0].level).toBe(50);
    expect(flags.has('snorlax_cleared')).toBe(true);
    expect(flags.has('EVENT_FOUGHT_SNORLAX')).toBe(true);
  });
});

describe('house radios (std_scripts.asm Radio1Script / Radio2Script)', () => {
  const HOUSE_MAPS = Object.keys(HOUSE_RADIO_MAPS);

  it('matches std_scripts.asm definitions and has all 10 referenced house radios', () => {
    const std = raw('engine__events__std_scripts.asm');
    expect(std).toContain('Radio1Script:\n\topentext\n\tsetval MAPRADIO_POKEMON_CHANNEL');
    expect(std).toContain('Radio2Script:\n; Lucky Channel\n\topentext\n\tsetval MAPRADIO_LUCKY_CHANNEL');
    expect(HOUSE_MAPS.length).toBe(10);
  });

  it.each(HOUSE_MAPS)('plays the current show on %s and advances with real Enter keys', (mapId) => {
    const mapData = loadMap(mapId);
    const radioBg = mapData.bgEvents?.find((b) => (b.speaker ?? '').includes('RADIO'));
    expect(radioBg, `${mapId} should have a RADIO bgEvent`).toBeDefined();

    const kind = HOUSE_RADIO_MAPS[mapId];
    const flags = new Set<string>(['has_radio_card']);
    const radioCtx: RadioContext = {
      mapId,
      hour: 20, // evening -> Oak's PKMN Talk for Radio1Script
      weekday: 3,
      date: new Date(),
      flags,
      badgeCount: 0,
      caughtSpecies: new Set(['cyndaquil']),
      save: vi.fn(),
    };

    const hud = new OverworldHUD('overworld-hud-container', {});
    const ctx = {
      playerName: 'GOLD',
      storyFlags: flags,
      mapManager: { checkBgEvent: (x: number, y: number) => mapData.bgEvents?.find((b) => b.x === x && b.y === y) },
      openDialogue: (pages: string[], speaker?: string, cb?: () => void) => hud.openDialogue(pages, speaker, cb),
      getRadioContext: () => radioCtx,
    } as unknown as FieldObstacleContext;

    const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, mapData, radioBg!.x, radioBg!.y);
    expect(handled).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);

    const expectedStation = kind === 'pokemon_channel' ? 'oak' : 'lucky';
    expect(getHouseRadioStation(mapId, radioCtx)).toBe(expectedStation);

    const expectedLines = getHouseRadioLines(mapId, radioCtx, () => 0);
    expect(expectedLines.length).toBeGreaterThan(0);

    // Advance every page with real Enter key (typewriter finish + next page) until closed
    let steps = 0;
    while (hud.isDialogueOpen() && steps < 40) {
      press('Enter');
      steps++;
    }
    expect(hud.isDialogueOpen()).toBe(false);
    expect(steps).toBeGreaterThanOrEqual(expectedLines.length);

    // Morning switch for Radio1Script (Pokédex Show)
    if (kind === 'pokemon_channel') {
      radioCtx.hour = 6;
      expect(getHouseRadioStation(mapId, radioCtx)).toBe('pokedex');
      expect(getHouseRadioLines(mapId, radioCtx, () => 0).length).toBeGreaterThan(0);
    }

    // Rocket Radio takeover overrides every house radio
    flags.add('pryce_defeated');
    expect(getHouseRadioStation(mapId, radioCtx)).toBe('rocket');
    expect(getHouseRadioLines(mapId, radioCtx, () => 0)[0]).toContain('Ahem');
  });
});
