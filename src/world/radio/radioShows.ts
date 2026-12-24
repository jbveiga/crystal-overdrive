/**
 * @fileoverview The radio programmes, one text line at a time (`engine/pokegear/radio.asm`).
 * @layer world
 */

import { forgetBuenaBroadcast, getBuenaPassword, rollBuenaPassword } from './buenaPassword';
import { OAK_ROUTES, PNP_PEOPLE, PNP_PLACES, RADIO_TEXT } from './radioData';
import { DEX_RADIO } from './radioDexData';
import type { RadioContext, StationId } from './radioStations';
import { formatLuckyNumber, refreshLuckyNumber } from '../luckyNumber';

/** What the show writes on screen: the next line, and the station name if the show sets it. */
export interface RadioLine {
  text: string;
  name?: string;
}

type Show = Generator<RadioLine, void, undefined>;
type TextKey = keyof typeof RADIO_TEXT;

const line = (key: TextKey, values: Record<string, string> = {}, name?: string): RadioLine => ({
  text: RADIO_TEXT[key].replace(/\{(\w+)\}/g, (_, slot: string) => values[slot] ?? ''),
  name,
});

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)];

const OAK_ADVERBS: readonly TextKey[] = [
  'OPT_SweetAdorablyText', 'OPT_WigglySlicklyText', 'OPT_AptlyNamedText', 'OPT_UndeniablyKindOfText',
  'OPT_UnbearablyText', 'OPT_WowImpressivelyText', 'OPT_AlmostPoisonouslyText', 'OPT_SensuallyText',
  'OPT_MischievouslyText', 'OPT_TopicallyText', 'OPT_AddictivelyText', 'OPT_LooksInWaterText',
  'OPT_EvolutionMustBeText', 'OPT_ProvocativelyText', 'OPT_FlippedOutText', 'OPT_HeartMeltinglyText',
];
const OAK_ADJECTIVES: readonly TextKey[] = [
  'OPT_CuteText', 'OPT_WeirdText', 'OPT_PleasantText', 'OPT_BoldSortOfText', 'OPT_FrighteningText',
  'OPT_SuaveDebonairText', 'OPT_PowerfulText', 'OPT_ExcitingText', 'OPT_GroovyText', 'OPT_InspiringText',
  'OPT_FriendlyText', 'OPT_HotHotHotText', 'OPT_StimulatingText', 'OPT_GuardedText', 'OPT_LovelyText',
  'OPT_SpeedyText',
];
const PNP_ADJECTIVES: readonly TextKey[] = [
  'PnP_CuteText', 'PnP_LazyText', 'PnP_HappyText', 'PnP_NoisyText', 'PnP_PrecociousText', 'PnP_BoldText',
  'PnP_PickyText', 'PnP_SortOfOKText', 'PnP_SoSoText', 'PnP_GreatText', 'PnP_MyTypeText', 'PnP_CoolText',
  'PnP_InspiringText', 'PnP_WeirdText', 'PnP_RightForMeText', 'PnP_OddText',
];
const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

function* oakTalk(random: () => number): Show {
  yield line('OPT_IntroText1');
  yield line('OPT_IntroText2');
  yield line('OPT_IntroText3');
  for (;;) {
    for (let i = 0; i < 5; i++) {
      const route = pick(OAK_ROUTES, random);
      const species = pick<string>(pick<readonly string[]>(route.times, random), random);
      yield line('OPT_OakText1', { wMonOrItemNameBuffer: species });
      yield line('OPT_OakText2');
      yield line('OPT_OakText3', { wStringBuffer1: route.route });
      yield line('OPT_MaryText1', { wStringBuffer1: species });
      yield line(pick(OAK_ADVERBS, random));
      yield line(pick(OAK_ADJECTIVES, random));
    }
    yield line('OPT_PokemonChannelText');
    yield { text: 'POKéMON Channel' };
  }
}

function* pokedexShow(context: () => RadioContext, random: () => number): Show {
  for (;;) {
    const caught = [...context().caughtSpecies]
      .map((id) => DEX_RADIO[id.toLowerCase().replace(/[^a-z0-9]/g, '')])
      .filter(Boolean);
    if (caught.length === 0) return;
    for (const text of pick(caught, random)) yield { text };
  }
}

function* pokemonMusic(context: () => RadioContext, host: 'ben' | 'fern'): Show {
  if (host === 'ben') {
    yield line('BenIntroText1');
    yield line('BenIntroText2');
    yield line('BenIntroText3');
  } else {
    yield line('FernIntroText1');
    yield line('FernIntroText2');
  }
  // Sunday, Tuesday, Thursday and Saturday play the March, the other days the Lullaby
  yield line('BenFernText1', { today: WEEKDAYS[context().weekday] });
  yield line(context().weekday % 2 === 0 ? 'BenFernText2A' : 'BenFernText2B');
  yield line(context().weekday % 2 === 0 ? 'BenFernText3A' : 'BenFernText3B');
}

function* luckyShow(context: () => RadioContext, random: () => number): Show {
  for (;;) {
    const ctx = context();
    const number = formatLuckyNumber(refreshLuckyNumber(ctx.flags, ctx.date, ctx.weekday, random));
    ctx.save?.();
    const values = { wStringBuffer1: number };
    for (const key of ['LC_Text1', 'LC_Text2', 'LC_Text3', 'LC_Text4', 'LC_Text5', 'LC_Text6', 'LC_Text7', 'LC_Text8',
      'LC_Text9', 'LC_Text7', 'LC_Text8', 'LC_Text10', 'LC_Text11'] as const) {
      yield line(key, values);
    }
    if (Math.floor(random() * 256) === 0) {
      yield line('LC_DragText1');
      yield line('LC_DragText2');
    }
  }
}

const BUENA_NAME = "BUENA'S PASSWORD";
const onAir = (ctx: RadioContext): boolean => ctx.hour >= 18;

function* buenaShow(context: () => RadioContext, random: () => number): Show {
  for (;;) {
    while (!onAir(context())) {
      forgetBuenaBroadcast(context().flags);
      yield line('BuenaOffTheAirText', {}, '');
    }
    // One round per loop until midnight cuts it off
    while (onAir(context())) {
      yield line('BuenaRadioText1', {}, BUENA_NAME);
      yield line('BuenaRadioText2');
      yield line('BuenaRadioText3');
      if (!onAir(context())) break;
      const ctx = context();
      if (rollBuenaPassword(ctx.flags, ctx.date.toDateString(), random)) ctx.save?.();
      yield line('BuenaRadioText4', { wStringBuffer1: getBuenaPassword(ctx.flags).answer });
      yield line('BuenaRadioText5');
      yield line('BuenaRadioText6');
      yield line('BuenaRadioText7');
    }
    forgetBuenaBroadcast(context().flags);
    yield line('BuenaRadioMidnightText10');
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10] as const) yield line(`BuenaRadioMidnightText${n}`);
  }
}

function* placesAndPeople(context: () => RadioContext, random: () => number): Show {
  const byte = () => Math.floor(random() * 256);
  for (;;) {
    yield line('PnP_Text1');
    yield line('PnP_Text2');
    yield line('PnP_Text3');
    do {
      if (byte() < 123) {
        const { flags, badgeCount } = context();
        const champion = flags.has('hall_of_fame_inducted') || flags.has('champion_defeated');
        const rank = champion ? (badgeCount >= 16 ? 2 : 1) : 0;
        // hiddenUntil: 0 never hidden, 1 until the Hall of Fame, 2 until all badges, 3 always
        const people = PNP_PEOPLE.filter((p) => p.hiddenUntil === 0 || p.hiddenUntil <= rank);
        yield { text: pick(people, random).text };
      } else {
        yield line('PnP_Text5', { wStringBuffer1: pick(PNP_PLACES, random) });
      }
      yield line(pick(PNP_ADJECTIVES, random));
    } while (byte() >= 10);
  }
}

function* rocketRadio(): Show {
  for (;;) {
    for (let n = 1; n <= 10; n++) yield line(`RocketRadioText${n}` as TextKey);
  }
}

/** The programme behind a station; the Poké Flute and the strange signals have no words. */
export function playShow(id: StationId, context: () => RadioContext, random: () => number = Math.random): Show | null {
  switch (id) {
    case 'oak': return oakTalk(random);
    case 'pokedex': return pokedexShow(context, random);
    case 'music': return pokemonMusic(context, 'ben');
    case 'sing': return pokemonMusic(context, 'fern');
    case 'lucky': return luckyShow(context, random);
    case 'buena': return buenaShow(context, random);
    case 'places': return placesAndPeople(context, random);
    case 'rocket': return rocketRadio();
    default: return null;
  }
}
