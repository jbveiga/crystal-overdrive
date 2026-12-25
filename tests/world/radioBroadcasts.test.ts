import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { getBlueCardPoints } from '../../src/world/interactions/BuenaInteractions';
import { BUENA_PASSWORDS, OAK_ROUTES, RADIO_TEXT } from '../../src/world/radio/radioData';
import { DEX_RADIO } from '../../src/world/radio/radioDexData';
import type { RadioContext } from '../../src/world/radio/radioStations';
import { RADIO_LINE_MS } from '../../src/ui/hud/PokegearRadioPanel';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const raw = (name: string) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', name), 'utf8');
const MAP_IDS = fs.readdirSync(path.join(ROOT, 'public/assets/data/maps')).map((f) => f.replace('.json', ''));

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

function rig(flags: string[] = ['has_radio_card']) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const ctx: RadioContext = {
    mapId: 'new_bark_town',
    hour: 20,
    weekday: 3,
    date: new Date(),
    flags: new Set(flags),
    badgeCount: 0,
    caughtSpecies: new Set(['cyndaquil']),
    save: vi.fn(),
  };
  hud.setRadioContext(() => ctx);

  const el = (id: string) => doc.getElementById(id) as MockElement;
  const press = (code: string) => {
    for (const listener of [...keyListeners]) listener({ code, key: code, repeat: false, preventDefault: () => {} });
  };
  const frequency = () => Number(el('pokegear-radio-frequency').innerText.split(' ')[0]);
  const tuneTo = (mhz: number) => {
    for (let i = 0; i < 41 && frequency() < mhz; i++) press('ArrowUp');
    for (let i = 0; i < 41 && frequency() > mhz; i++) press('ArrowDown');
    expect(frequency()).toBe(mhz);
  };
  const name = () => el('pokegear-radio-name').innerText;
  const newest = () => el('pokegear-radio-line-2').innerText || el('pokegear-radio-line-1').innerText;
  /** The next `count` lines, starting with the one on screen. */
  const listen = (count: number) => {
    const lines = [newest()];
    while (lines.length < count) {
      vi.advanceTimersByTime(RADIO_LINE_MS);
      lines.push(newest());
    }
    return lines;
  };
  /** Turns the dial away and back so the show starts again. */
  const retune = (mhz: number) => {
    press('ArrowDown');
    tuneTo(mhz);
  };
  return { hud, ctx, el, press, tuneTo, retune, name, listen, frequency };
}

// Station name expected on each frequency, from RadioChannels and its landmark checks
const LANDMARKS = [...raw('constants__landmark_constants.asm').matchAll(/^\tconst (LANDMARK_\w+)/gm)].map((m) => m[1]);
const plain = (s: string) => s.toLowerCase().replace(/_/g, '');
const LANDMARK_OF = new Map(
  [...raw('data__maps__maps.asm').matchAll(/^\tmap (\w+), *\w+, *\w+, *(LANDMARK_\w+)/gm)].map((m) => [plain(m[1]), m[2]])
);
const ALIASES: Record<string, string> = {
  battle_tower_lobby: 'BattleTower1F', cerulean_badge_house: 'CeruleanGymBadgeSpeechHouse',
  cerulean_trade_house: 'CeruleanTradeSpeechHouse', goldenrod_bill_house: 'BillsFamilysHouse',
  lavender_radio_tower_1f: 'LavRadioTower1F', mahogany_mart: 'MahoganyMart1F',
  pewter_nidoran_house: 'PewterNidoranSpeechHouse', pewter_snooze_house: 'PewterSnoozeSpeechHouse',
  route_5_underground_entrance: 'Route5UndergroundPathEntrance', route_6_underground_entrance: 'Route6UndergroundPathEntrance',
  vermilion_digletts_house: 'VermilionDiglettsCaveSpeechHouse', vermilion_fishing_house: 'VermilionFishingSpeechHouse',
  vermilion_magnet_train_house: 'VermilionMagnetTrainSpeechHouse', viridian_nickname_house: 'ViridianNicknameSpeechHouse',
};
function landmarkOf(mapId: string): string {
  const original = ALIASES[mapId] ?? (mapId.endsWith('_poke_center') ? mapId.replace('_poke_center', 'pokecenter1f') : mapId);
  const landmark = LANDMARK_OF.get(plain(original));
  if (!landmark) throw new Error(`no original landmark for ${mapId}`);
  return landmark;
}

function expectedDial(mapId: string): Record<string, string> {
  const landmark = landmarkOf(mapId);
  const kanto =
    landmark !== 'LANDMARK_FAST_SHIP' && LANDMARKS.indexOf(landmark) >= LANDMARKS.indexOf('LANDMARK_PALLET_TOWN');
  const dial: Record<string, string> = kanto
    ? { '16.5': 'Places & People', '18.5': "Let's All Sing!", '20': 'POKé FLUTE' }
    : { '4.5': "OAK's PKMN Talk", '7.5': 'POKéMON Music', '8.5': 'Lucky Channel', '10.5': "BUENA'S PASSWORD" };
  if (landmark === 'LANDMARK_RUINS_OF_ALPH') dial['13.5'] = '?????';
  if (['LANDMARK_MAHOGANY_TOWN', 'LANDMARK_ROUTE_43', 'LANDMARK_LAKE_OF_RAGE'].includes(landmark)) dial['20.5'] = '?????';
  return dial;
}

describe('radio reception', () => {
  it('receives the original stations on every map, tuning with the arrow keys', () => {
    const r = rig(['has_radio_card', 'has_expn_card']);
    for (const mapId of MAP_IDS) {
      r.ctx.mapId = mapId;
      r.hud.openPokegear();
      r.tuneTo(0.5);
      const heard: Record<string, string> = {};
      for (let i = 0; i <= 40; i++) {
        if (r.name()) heard[String(r.frequency())] = r.name();
        r.press('ArrowUp');
      }
      expect(heard, mapId).toEqual(expectedDial(mapId));
      expect(r.frequency()).toBe(20.5);
      r.hud.closePokegear();
    }
  }, 60_000);

  it('needs the Radio Card, the EXPN Card in Kanto and the Rocket signal at the lake', () => {
    const r = rig([]);
    r.hud.openPokegear();
    expect(r.el('pokegear-radio').style.display).toBe('none');
    r.hud.closePokegear();

    r.ctx.flags.add('has_radio_card');
    r.ctx.mapId = 'saffron_city';
    r.hud.openPokegear();
    r.tuneTo(20);
    expect(r.name()).toBe('');
    r.ctx.flags.add('EVENT_GOT_EXPN_CARD');
    r.retune(20);
    expect(r.name()).toBe('POKé FLUTE');

    r.ctx.mapId = 'lake_of_rage';
    r.tuneTo(20.5);
    expect(r.name()).toBe('?????');
    r.ctx.flags.add('rocket_base_generator_cleared');
    r.retune(20.5);
    expect(r.name()).toBe('');
  });

  it('gives the Johto stations to Team Rocket during the takeover, keeping their names', () => {
    const r = rig(['has_radio_card', 'has_expn_card', 'pryce_defeated']);
    r.hud.openPokegear();
    const rocket = Array.from({ length: 10 }, (_, i) => RADIO_TEXT[`RocketRadioText${i + 1}` as keyof typeof RADIO_TEXT]);
    for (const [mhz, title] of [[4.5, "OAK's PKMN Talk"], [7.5, 'POKéMON Music'], [8.5, 'Lucky Channel'], [10.5, "BUENA'S PASSWORD"]] as const) {
      r.tuneTo(mhz);
      expect(r.name()).toBe(title);
      expect(r.listen(11)).toEqual([...rocket, rocket[0]]);
    }
    r.ctx.mapId = 'saffron_city';
    r.retune(18.5);
    expect(r.listen(1)).toEqual(['FERN: POKéMUSIC!']);
    r.ctx.mapId = 'new_bark_town';
    r.ctx.flags.add('radio_tower_liberated');
    r.retune(8.5);
    expect(r.listen(1)).toEqual(['REED: Yeehaw! How']);
  });

  it('closes with Escape, stops the show, and leaves the dial where it was', () => {
    const r = rig();
    r.hud.openPokegear();
    r.tuneTo(7.5);
    r.press('Escape');
    expect(r.hud.isPokegearOpen()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    r.press('ArrowUp');
    r.hud.openPokegear();
    expect(r.frequency()).toBe(7.5);
    r.el('pokegear-radio-up').click();
    expect(r.frequency()).toBe(8);
    r.el('pokegear-radio-down').click();
    expect(r.name()).toBe('POKéMON Music');
  });
});

describe('radio shows', () => {
  it('airs the Pokédex Show in the morning and Oak the rest of the day', () => {
    const r = rig();
    r.hud.openPokegear();
    for (let hour = 0; hour < 24; hour++) {
      r.ctx.hour = hour;
      r.tuneTo(4.5);
      r.retune(4.5);
      expect(r.name(), String(hour)).toBe(hour >= 4 && hour < 10 ? 'POKéDEX Show' : "OAK's PKMN Talk");
    }
  });

  it('reads the original entry of every caught Pokémon on the Pokédex Show', () => {
    const r = rig();
    r.ctx.hour = 8;
    r.hud.openPokegear();
    r.tuneTo(4.5);
    const files = new Map(
      fs.readdirSync(path.join(ROOT, 'scripts/pokecrystal_raw'))
        .filter((f) => f.startsWith('data__pokemon__dex_entries__'))
        .map((f) => [plain(f.split('__').slice(3).join('').replace('.asm', '')), f])
    );
    for (const [species, entry] of Object.entries(DEX_RADIO)) {
      const source = raw(files.get(species)!);
      const original = [...source.matchAll(/^\t(?:db|next|page)\s+"([^"]*)"/gm)]
        .slice(1)
        .map((m) => m[1].replace(/@/g, '').replace(/#MON/g, 'POKéMON').replace(/#/g, 'POKé'));
      expect(entry.slice(1), species).toEqual(original);
      expect(entry.length, species).toBe(7);
      r.ctx.caughtSpecies = [species];
      r.retune(4.5);
      expect(r.listen(7), species).toEqual(entry);
    }
    expect(Object.keys(DEX_RADIO)).toHaveLength(251);
  });

  it('has Oak talk about each listed route with a Pokémon found there', () => {
    const r = rig();
    r.hud.openPokegear();
    r.tuneTo(4.5);
    let roll = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => roll);
    for (let i = 0; i < OAK_ROUTES.length; i++) {
      roll = (i + 0.01) / OAK_ROUTES.length;
      r.retune(4.5);
      const lines = r.listen(9);
      expect(lines.slice(0, 3)).toEqual(["MARY: PROF.OAK'S", 'POKéMON TALK!', 'With me, MARY!']);
      expect(lines[3]).toMatch(/^OAK: \S/);
      expect(lines[4]).toBe('may be seen around');
      expect(lines[5]).toBe(`${OAK_ROUTES[i].route}.`);
      expect(lines[6]).toBe(`MARY: ${lines[3].slice(5)}'s`);
    }
  });

  it('plays the March or the Lullaby by weekday, for Ben in Johto and Fern in Kanto', () => {
    const r = rig(['has_radio_card', 'has_expn_card']);
    r.hud.openPokegear();
    const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    for (let weekday = 0; weekday < 7; weekday++) {
      r.ctx.weekday = weekday;
      const tail = [
        `Today's ${days[weekday]},`,
        weekday % 2 === 0 ? 'so let us jam to' : 'so chill out to',
        weekday % 2 === 0 ? 'POKéMON March!' : 'POKéMON Lullaby!',
      ];
      r.ctx.mapId = 'new_bark_town';
      r.tuneTo(7.5);
      r.retune(7.5);
      expect(r.listen(6)).toEqual(['BEN: POKéMON MUSIC', 'CHANNEL!', "It's me, DJ BEN!", ...tail]);
      r.ctx.mapId = 'saffron_city';
      r.tuneTo(18.5);
      r.retune(18.5);
      expect(r.listen(6)).toEqual(['FERN: POKéMUSIC!', 'With DJ FERN!', ...tail, tail[2]]);
    }
  });

  it('announces the week\'s Lucky Number that the Radio Tower checks', () => {
    const r = rig();
    r.hud.openPokegear();
    r.tuneTo(8.5);
    const lines = r.listen(14);
    const number = [...r.ctx.flags].find((f) => f.startsWith('LUCKY_NUMBER:'))!.split(':')[1].padStart(5, '0');
    expect(lines[7]).toBe(`Number is ${number}!`);
    expect(lines[10]).toBe(`Number is ${number}!`);
    expect(lines[12]).toBe('the RADIO TOWER!');
    expect(r.ctx.save).toHaveBeenCalled();
  });

  it('matches every Lucky Channel line from common_1.asm including the 1/256 drag lines', () => {
    const source = raw('data__text__common_1.asm');
    const getText = (label: string) => {
      const m = source.match(new RegExp(`^_${label}::[\\s\\S]*?line "([^"]*)"`, 'm'));
      if (!m) throw new Error(`missing ${label}`);
      return m[1];
    };
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    const r = rig();
    r.hud.openPokegear();
    r.tuneTo(8.5);
    const lines = r.listen(16);
    random.mockRestore();
    const expectedNumber = '00000';
    expect(lines.slice(0, 15)).toEqual([
      getText('LC_Text1'),
      getText('LC_Text2'),
      getText('LC_Text3'),
      getText('LC_Text4'),
      getText('LC_Text5'),
      getText('LC_Text6'),
      getText('LC_Text7'),
      `Number is ${expectedNumber}!`,
      getText('LC_Text9'),
      getText('LC_Text7'),
      `Number is ${expectedNumber}!`,
      getText('LC_Text10'),
      getText('LC_Text11'),
      getText('LC_DragText1'),
      getText('LC_DragText2'),
    ]);
    expect(lines[15]).toBe(getText('LC_Text1'));
  });

  it('talks about people and places, hiding the League until the Hall of Fame', () => {
    const r = rig(['has_radio_card', 'has_expn_card']);
    r.ctx.mapId = 'saffron_city';
    r.hud.openPokegear();
    r.tuneTo(16.5);
    let next = 0;
    // People (low roll), the last name on the list, the last adjective, carry on
    const rolls = [0, 0.999, 0.999, 0.5];
    vi.spyOn(Math, 'random').mockImplementation(() => rolls[next++ % rolls.length]);
    r.retune(16.5);
    expect(r.listen(5)).toEqual(['PLACES AND PEOPLE!', 'Brought to you by', 'me, DJ LILY!', 'ROCKET GRUNT', 'is definitely odd!']);
    r.ctx.flags.add('hall_of_fame_inducted');
    r.ctx.badgeCount = 16;
    rolls.splice(0, 4, 0.999, 0.999, 0, 0.5);
    next = 0;
    r.retune(16.5);
    expect(r.listen(5).slice(3)).toEqual(['CINNABAR ISLAND', 'is cute.']);
  });

  it('keeps Buena off the air until 18:00 and signs off at midnight', () => {
    const r = rig();
    r.hud.openPokegear();
    r.ctx.hour = 17;
    r.tuneTo(10.5);
    expect(r.name()).toBe('');
    expect(r.listen(3)).toEqual(['', '', '']);
    r.ctx.hour = 18;
    expect(r.listen(2)[1]).toBe('BUENA: BUENA here!');
    expect(r.name()).toBe("BUENA'S PASSWORD");
    r.ctx.hour = 0;
    const night = r.listen(17);
    expect(night).toContain("It's midnight! I");
    expect(night).toContain("I'm outta here!");
    expect(night.at(-1)).toBe('');
    expect(r.name()).toBe('');
  });
});

describe("Buena's password", () => {
  const all = BUENA_PASSWORDS.flatMap((words, category) => words.map((answer, word) => ({ category, word, answer, words })));

  it('matches the original table of 11 groups of three', () => {
    const table = raw('data__radio__buenas_passwords.asm');
    expect(all).toHaveLength(33);
    expect([...table.matchAll(/^\.\w+:\s+db BUENA_/gm)]).toHaveLength(BUENA_PASSWORDS.length);
    const word = (text: string) => text.replace(/#MON/g, 'POKEMON').replace(/é/g, 'E').toUpperCase().replace(/[^A-Z]/g, '');
    const original = [...table.matchAll(/^\.\w+:\s+db BUENA_\w+,\s+\d+, (.*)$/gm)].flatMap((m) => m[1].split(',').map(word));
    expect(all.map((p) => word(p.answer))).toEqual(original);
  });

  it.each(all)('$answer is heard on 10.5 and then accepted by Buena', ({ category, word, answer, words }) => {
    const map: MapData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/radio_tower_2f.json'), 'utf8'));
    const npc = createNpcsByMap().radio_tower_2f.find((n) => n.id === 'buena')!;
    const router = createDefaultNpcInteractionRouter();
    for (const choice of words) {
      resetDefaultContainers(doc);
      const r = rig(['has_radio_card', 'HAS_BLUE_CARD']);
      r.hud.openPokegear();
      r.tuneTo(10);
      // Tuning past the Lucky Channel draws its number, so the dice are loaded only now
      const rolls = [(category + 0.01) / 11, (word + 0.01) / 3];
      const random = vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
      r.press('ArrowUp');
      expect(r.listen(4)[3]).toBe(`${answer}!`);
      r.hud.closePokegear();
      random.mockRestore();

      const ctx = {
        player: { x: 0, y: 0, direction: 'UP' },
        getOppositeDirection: () => 'DOWN',
        inventory: { money: 0, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [] },
        storyFlags: r.ctx.flags,
        playerName: 'GOLD',
        saveCurrentGame: () => {},
        showToast: () => {},
        openDialogue: (p: string[], s?: string, c?: () => void) => r.hud.openDialogue(p, s, c),
        openChoiceDialogue: (...a: Parameters<OverworldHUD['openChoiceDialogue']>) => r.hud.openChoiceDialogue(...a),
        openMenuDialogue: (...a: Parameters<OverworldHUD['openMenuDialogue']>) => r.hud.openMenuDialogue(...a),
      } as unknown as NpcInteractionContext;
      const shown = (id: string) => (doc.getElementById(id) as MockElement | null)?.style.display === 'flex';
      const readOn = () => {
        for (let i = 0; i < 60 && r.hud.isDialogueOpen() && !shown('dialogue-choice-box') && !shown('dialogue-menu-box'); i++) {
          r.hud.advanceDialogue();
        }
      };
      expect(router.dispatch(npc, map, ctx)).toBe(true);
      readOn();
      r.el('dialogue-choice-yes').click();
      readOn();
      const options = r.el('dialogue-menu-box').children as MockElement[];
      expect(options.map((o) => o.getAttribute('data-menu-value'))).toEqual(words);
      options.find((o) => o.getAttribute('data-menu-value') === choice)!.click();
      expect(getBlueCardPoints(r.ctx.flags)).toBe(choice === answer ? 1 : 0);
    }
  });
});

describe('getting to the radio from the Pokégear', () => {
  it('has a RADIO button and the T key on the town map once the Radio Card is in', () => {
    const r = rig([]);
    let map: TownMapUI;
    map = new TownMapUI({
      containerId: 'modal-container',
      hasRadio: () => r.ctx.flags.has('has_radio_card'),
      onOpenRadio: () => r.hud.openPokegear(),
    });
    map.open('new_bark_town');
    expect(doc.getElementById('town-map-radio-btn')).toBeNull();
    map.close();
    r.ctx.flags.add('has_radio_card');
    map.open('new_bark_town');
    (doc.getElementById('town-map-radio-btn') as MockElement).click();
    expect(map.isOpen()).toBe(false);
    expect(r.hud.isPokegearOpen()).toBe(true);
    r.hud.closePokegear();
    map.open('new_bark_town');
    r.press('KeyT');
    expect(r.hud.isPokegearOpen()).toBe(true);
  });

  it.each([true, false])('opens from the start menu POKéGEAR entry (map card: %s)', (mapCard) => {
    const r = rig(mapCard ? ['has_radio_card', 'has_map_card'] : ['has_radio_card']);
    const none = { hide: () => {}, isOpen: () => false };
    const registry = new OverworldModalRegistry({
      containerId: 'modal-container',
      storyFlags: r.ctx.flags,
      inventory: { money: 0, items: {}, badges: [], keyItems: [] },
      getPlayerName: () => 'GOLD',
      mapManager: { getCurrentMap: () => ({ id: 'new_bark_town', name: 'New Bark Town' }) },
      roamingManager: { getAllRoamers: () => [] },
      visitedMaps: new Set(),
      initialMapId: 'new_bark_town',
      getOverworldHUD: () => r.hud,
      getPartyUI: () => none,
      getBagUI: () => none,
      getMissionLogUI: () => none,
      getCaughtSpeciesSet: () => new Set(),
      getPlayTimeSeconds: () => 0,
      audioManager: { isMuted: () => false },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      gameOptions: {},
    } as unknown as ConstructorParameters<typeof OverworldModalRegistry>[0]);
    registry.startMenuUI.open();
    r.press('KeyG');
    if (!r.hud.isPokegearOpen() && !registry.townMapUI.isOpen()) (doc.getElementById('start-opt-pokegear') as MockElement).click();
    if (mapCard) (doc.getElementById('town-map-radio-btn') as MockElement).click();
    expect(r.hud.isPokegearOpen()).toBe(true);
    expect(r.el('pokegear-radio').style.display).toBe('block');
  });
});
