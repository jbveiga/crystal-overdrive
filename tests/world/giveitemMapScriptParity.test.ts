/**
 * @fileoverview Parity test between original pokecrystal `giveitem`/`verbosegiveitem`
 * map scripts (`scripts/pokecrystal_raw/maps__*.asm`) and Crystal Overdrive givers.
 *
 * Also exercises the 5 newly added plain-gift NPCs through the real
 * `createDefaultNpcInteractionRouter()` + `createNpcsByMap()` + map JSON data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import type { BagInventory, MapData } from '../../src/types/game';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const INTERACTIONS_DIR = path.join(ROOT, 'src/world/interactions');

const MAP_OVERRIDES: Record<string, string> = {
  GoldenrodPokecenter1F: 'goldenrod_poke_center',
  Route32Pokecenter1F: 'route_32_poke_center',
};

const TM_CODES: Record<string, string> = {
  TM_DYNAMICPUNCH: 'tm01',
  TM_HEADBUTT: 'tm02',
  TM_CURSE: 'tm03',
  TM_ROLLOUT: 'tm04',
  TM_ROAR: 'tm05',
  TM_TOXIC: 'tm06',
  TM_ZAP_CANNON: 'tm07',
  TM_ROCK_SMASH: 'tm08',
  TM_PSYCH_UP: 'tm09',
  TM_HIDDEN_POWER: 'tm10',
  TM_SUNNY_DAY: 'tm11',
  TM_SWEET_SCENT: 'tm12',
  TM_SNORE: 'tm13',
  TM_BLIZZARD: 'tm14',
  TM_HYPER_BEAM: 'tm15',
  TM_ICY_WIND: 'tm16',
  TM_PROTECT: 'tm17',
  TM_RAIN_DANCE: 'tm18',
  TM_GIGA_DRAIN: 'tm19',
  TM_ENDURE: 'tm20',
  TM_FRUSTRATION: 'tm21',
  TM_SOLARBEAM: 'tm22',
  TM_IRON_TAIL: 'tm23',
  TM_DRAGONBREATH: 'tm24',
  TM_THUNDER: 'tm25',
  TM_EARTHQUAKE: 'tm26',
  TM_RETURN: 'tm27',
  TM_DIG: 'tm28',
  TM_PSYCHIC_M: 'tm29',
  TM_SHADOW_BALL: 'tm30',
  TM_MUD_SLAP: 'tm31',
  TM_DOUBLE_TEAM: 'tm32',
  TM_ICE_PUNCH: 'tm33',
  TM_SWAGGER: 'tm34',
  TM_SLEEP_TALK: 'tm35',
  TM_SLUDGE_BOMB: 'tm36',
  TM_SANDSTORM: 'tm37',
  TM_FIRE_BLAST: 'tm38',
  TM_SWIFT: 'tm39',
  TM_DEFENSE_CURL: 'tm40',
  TM_THUNDERPUNCH: 'tm41',
  TM_DREAM_EATER: 'tm42',
  TM_DETECT: 'tm43',
  TM_REST: 'tm44',
  TM_ATTRACT: 'tm45',
  TM_THIEF: 'tm46',
  TM_STEEL_WING: 'tm47',
  TM_FIRE_PUNCH: 'tm48',
  TM_FURY_CUTTER: 'tm49',
  TM_NIGHTMARE: 'tm50',
  HM_CUT: 'hm01',
  HM_FLY: 'hm02',
  HM_SURF: 'hm03',
  HM_STRENGTH: 'hm04',
  HM_FLASH: 'hm05',
  HM_WHIRLPOOL: 'hm06',
  HM_WATERFALL: 'hm07',
};

interface GiveItemScriptEntry {
  mapAsm: string;
  mapId: string;
  label: string;
  item: string;
  key: string;
}

/**
 * Explicit allow-list for `giveitem`/`verbosegiveitem` script entries that are
 * either not yet implemented (tracked in OPEN_ITEMS.md) or intentionally differ.
 * Key format: `${mapId}:${label}:${item}`.
 */
const ALLOW_LIST: Record<string, string> = {
  // Intentional divergence: tests/EcruteakCityAndMorty.test.ts pins item_man's upgraded Dowsing Machine dialogue
  'ecruteak_itemfinder_house:EcruteakItemfinderGuy:ITEMFINDER': 'Existing test asserts upgraded Dowsing Machine text',
  // Phone callbacks / Pokégear gift events (not yet implemented in overworld scripts)
  'national_park:TrainerPokefanfBeverly1:NUGGET': 'Phone callback gift (OPEN_ITEMS.md)',
  'olivine_lighthouse_2f:TrainerSailorHuey:PROTEIN': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_25:TrainerCooltrainermKevin:NUGGET': 'Not yet implemented (OPEN_ITEMS.md)',
  'route_27:TrainerBirdKeeperJose2:STAR_PIECE': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_30:TrainerYoungsterJoey:HP_UP': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_31:TrainerBugCatcherWade1:BERRY': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_31:TrainerBugCatcherWade1:PSNCUREBERRY': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_31:TrainerBugCatcherWade1:PRZCUREBERRY': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_31:TrainerBugCatcherWade1:BITTER_BERRY': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_34:TrainerPicnickerGina1:LEAF_STONE': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_34:TrainerCooltrainerfKate:SOFT_SAND': 'Not yet implemented (OPEN_ITEMS.md)',
  'route_36:TrainerSchoolboyAlan1:FIRE_STONE': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_38:TrainerLassDana1:THUNDERSTONE': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_39:TrainerPokefanmDerek:NUGGET': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_42:TrainerFisherTully:WATER_STONE': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_43:TrainerPicnickerTiffany:PINK_BOW': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_44:TrainerBirdKeeperVance1:CARBOS': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_44:TrainerFisherWilton1:ULTRA_BALL': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_44:TrainerFisherWilton1:GREAT_BALL': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_44:TrainerFisherWilton1:POKE_BALL': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_45:TrainerBlackbeltKenji:PP_UP': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_45:TrainerHikerParry:IRON': 'Phone callback gift (OPEN_ITEMS.md)',
  'route_46:TrainerPicnickerErin1:CALCIUM': 'Phone callback gift (OPEN_ITEMS.md)',
  // Vending machines & Game Corner prize counters (separate UI/shop mechanics)
  'celadon_dept_store_6f:CeladonDeptStore6FVendingMachine:FRESH_WATER': 'Vending machine (OPEN_ITEMS.md)',
  'celadon_dept_store_6f:CeladonDeptStore6FVendingMachine:SODA_POP': 'Vending machine (OPEN_ITEMS.md)',
  'celadon_dept_store_6f:CeladonDeptStore6FVendingMachine:LEMONADE': 'Vending machine (OPEN_ITEMS.md)',
  'celadon_game_corner_prize_room:CeladonPrizeRoom_tmcounterloop:TM_DOUBLE_TEAM': 'Game Corner prize counter (OPEN_ITEMS.md)',
  'celadon_game_corner_prize_room:CeladonPrizeRoom_tmcounterloop:TM_HYPER_BEAM': 'Game Corner prize counter (OPEN_ITEMS.md)',
  'goldenrod_dept_store_6f:GoldenrodVendingMachine:FRESH_WATER': 'Vending machine (OPEN_ITEMS.md)',
  'goldenrod_dept_store_6f:GoldenrodVendingMachine:SODA_POP': 'Vending machine (OPEN_ITEMS.md)',
  'goldenrod_dept_store_6f:GoldenrodVendingMachine:LEMONADE': 'Vending machine (OPEN_ITEMS.md)',
  // Conditional / multi-step scripts (OPEN_ITEMS.md)
  'bills_house:BillsGrandpa:LEAF_STONE': 'Conditional show-a-mon sequence (OPEN_ITEMS.md)',
  'bills_house:BillsGrandpa:FIRE_STONE': 'Conditional show-a-mon sequence (OPEN_ITEMS.md)',
  'bills_house:BillsGrandpa:THUNDERSTONE': 'Conditional show-a-mon sequence (OPEN_ITEMS.md)',
  'dragons_den_b1f:DragonsDenB1FDragonFangScript:DRAGON_FANG': 'GS leftover scripted item ball (OPEN_ITEMS.md)',
  'goldenrod_poke_center:GoldenrodPokecenter1FPokefanF:EON_MAIL': 'Eon Mail trade script (OPEN_ITEMS.md)',
  'goldenrod_poke_center:GoldenrodPokecenter1FPokefanF:REVIVE': 'Eon Mail trade reward (OPEN_ITEMS.md)',
  'lake_of_rage_magikarp_house:MagikarpLengthRaterScript:ELIXER': 'Magikarp length record reward (OPEN_ITEMS.md)',
  'mahogany_town:RageCandyBarMerchantScript:RAGECANDYBAR': 'Paid merchant script (OPEN_ITEMS.md)',
  'mr_pokemons_house:MrPokemonsHouseMrPokemonEventScript:MYSTERY_EGG': 'Handled via Mr. Pokémon cutscene flag',
  'radio_tower_1f:RadioTower1FLuckyNumberManScript:PP_UP': 'Lucky Number lottery reward (OPEN_ITEMS.md)',
  'vermilion_city:VermilionGymBadgeGuy:HP_UP': '16-badge reward not yet wired (OPEN_ITEMS.md)',
};

function parseOriginalGiveItems(): GiveItemScriptEntry[] {
  const existingMaps = new Set(
    fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, ''))
  );
  const asmFiles = fs.readdirSync(RAW_DIR).filter((f) => f.startsWith('maps__') && f.endsWith('.asm')).sort();
  const seen = new Set<string>();
  const out: GiveItemScriptEntry[] = [];

  for (const file of asmFiles) {
    const mapAsm = file.replace(/^maps__/, '').replace(/\.asm$/, '');
    const mapId =
      MAP_OVERRIDES[mapAsm] ||
      [...existingMaps].find((m) => m.replace(/[^a-z0-9]/g, '') === mapAsm.toLowerCase().replace(/[^a-z0-9]/g, '')) ||
      mapAsm.toLowerCase();
    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split(/\r?\n/);
    let label = '(top)';
    for (const line of lines) {
      const lm = line.match(/^([A-Za-z0-9_]+):/);
      if (lm) label = lm[1];
      const gm = line.match(/^\s+(verbosegiveitem|giveitem)\s+([A-Z_0-9]+)(?:\s*,\s*\d+)?/);
      if (!gm) continue;
      const key = `${mapId}:${label}:${gm[2]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ mapAsm, mapId, label, item: gm[2], key });
    }
  }
  return out;
}

function itemTokens(item: string): string[] {
  const low = item.toLowerCase();
  const set = new Set<string>([low, low.replace(/_/g, '-'), low.replace(/_/g, '')]);
  if (TM_CODES[item]) set.add(TM_CODES[item]);
  if (item === 'S_S_TICKET') { set.add('ss_ticket'); set.add('ss-ticket'); }
  if (item === 'THUNDERSTONE') { set.add('thunder_stone'); set.add('thunder-stone'); }
  if (item === 'SECRETPOTION') { set.add('secret_potion'); set.add('secret-potion'); }
  if (item === 'SQUIRTBOTTLE') { set.add('squirt_bottle'); set.add('squirt-bottle'); }
  if (item === 'BLACKBELT_I') { set.add('blackbelt'); set.add('black_belt'); set.add('black-belt'); }
  if (item === 'BLACKGLASSES') { set.add('black_glasses'); set.add('black-glasses'); }
  if (item === 'BRIGHTPOWDER') { set.add('bright_powder'); set.add('bright-powder'); }
  if (item === 'SILVERPOWDER') { set.add('silver_powder'); set.add('silver-powder'); }
  if (item === 'NEVERMELTICE') { set.add('nevermelt_ice'); set.add('nevermelt-ice'); }
  if (item === 'TWISTEDSPOON') { set.add('twisted_spoon'); set.add('twisted-spoon'); }
  if (item === 'ITEMFINDER') { set.add('item_finder'); set.add('item-finder'); }
  if (item === 'TM_PSYCHIC_M') { set.add('tm_psychic'); set.add('tm-psychic'); }
  if (item === 'TM_SANDSTORM') { set.add('tm37_sandstorm'); }
  if (item === 'UP_GRADE') set.add('upgrade');
  if (item === 'ELIXER') set.add('elixir');
  return [...set];
}

function createMockCtx(storyFlags: Set<string>, inventory: BagInventory): NpcInteractionContext {
  const dialogues: string[][] = [];
  return {
    player: { direction: 'UP', x: 0, y: 0 },
    getOppositeDirection: (dir: string) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    playerName: 'GOLD',
    rivalName: 'SILVER',
    playerParty: [],
    inventory,
    storyFlags,
    missionManager: { markGoalComplete: vi.fn(), getActiveMission: () => null } as any,
    openDialogue: vi.fn((pages: string[]) => {
      dialogues.push(pages);
    }),
    openChoicePrompt: vi.fn(),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    audioManager: { playSfx: vi.fn() } as any,
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(
        id,
        inventory,
        storyFlags,
        { markGoalComplete: vi.fn() } as any
      ),
    dialogues,
  } as unknown as NpcInteractionContext;
}

describe('giveitem/verbosegiveitem map script parity', () => {
  const entries = parseOriginalGiveItems();
  const owRaw = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/overworld_items.json'), 'utf8'));
  const owByMap: Record<string, { itemBalls?: Array<{ itemId?: string }>; hiddenItems?: Array<{ itemId?: string }> }> =
    owRaw.byMap || {};

  const worldCorpus = [
    ...fs.readdirSync(INTERACTIONS_DIR).filter((f) => f.endsWith('.ts')).map((f) => fs.readFileSync(path.join(INTERACTIONS_DIR, f), 'utf8')),
    fs.readFileSync(path.join(ROOT, 'src/world/BugContestManager.ts'), 'utf8'),
    fs.readFileSync(path.join(ROOT, 'src/world/npcs/daySiblingsAndElmDialogue.ts'), 'utf8'),
  ]
    .join('\n')
    .toLowerCase();

  it('finds all original giveitem/verbosegiveitem map scripts and has a giver or allow-list entry for each', () => {
    expect(entries.length).toBeGreaterThanOrEqual(100);
    const missing: string[] = [];
    for (const e of entries) {
      if (ALLOW_LIST[e.key]) continue;
      const toks = itemTokens(e.item);
      const mapOwEntry = owByMap[e.mapId];
      const mapOwItems = [...(mapOwEntry?.itemBalls || []), ...(mapOwEntry?.hiddenItems || [])];
      const mapOw = mapOwItems.some((it) => toks.includes(String(it.itemId || '').toLowerCase()));
      const inWorld = toks.some((t) => worldCorpus.includes(`'${t}'`) || worldCorpus.includes(`"${t}"`));
      if (!mapOw && !inWorld) {
        missing.push(e.key);
      }
    }
    expect(missing).toEqual([]);
  });

  const NEW_PLAIN_GIFTS = [
    {
      mapId: 'route_32',
      npcId: 'route_32_roar_tm_guy',
      flag: 'EVENT_GOT_TM05_ROAR',
      pocket: 'tms' as const,
      expectedItem: 'TM05',
      prereqFlags: [] as string[],
      repeatSubstring: 'ROAR',
    },
    {
      mapId: 'route_28_steel_wing_house',
      npcId: 'route_28_celebrity',
      flag: 'EVENT_GOT_TM47_STEEL_WING',
      pocket: 'tms' as const,
      expectedItem: 'TM47',
      prereqFlags: [] as string[],
      repeatSubstring: 'celebrity',
    },
    {
      mapId: 'viridian_city',
      npcId: 'viridian_city_dream_eater_fisher',
      flag: 'EVENT_GOT_TM42_DREAM_EATER',
      pocket: 'tms' as const,
      expectedItem: 'TM42',
      prereqFlags: [] as string[],
      repeatSubstring: 'DREAM EATER',
    },
    {
      mapId: 'route_2_nugget_house',
      npcId: 'route_2_nugget_house_fisher',
      flag: 'EVENT_GOT_NUGGET_FROM_GUY',
      pocket: 'items' as const,
      expectedItem: 'nugget',
      prereqFlags: [] as string[],
      repeatSubstring: 'NUGGET',
    },
    {
      mapId: 'radio_tower_3f',
      npcId: 'radio_tower_3f_cooltrainer_f',
      flag: 'EVENT_GOT_SUNNY_DAY_FROM_RADIO_TOWER',
      pocket: 'tms' as const,
      expectedItem: 'TM11',
      prereqFlags: ['radio_tower_liberated'],
      repeatSubstring: 'marvelous',
    },
  ];

  it.each(NEW_PLAIN_GIFTS)(
    'grants $expectedItem once on $mapId via $npcId on a walkable tile and sets $flag',
    (g) => {
      const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${g.mapId}.json`), 'utf8')) as MapData;
      const npcsByMap = createNpcsByMap();
      const npc = (npcsByMap[g.mapId] || []).find((n) => n.id === g.npcId);
      expect(npc).toBeDefined();
      const tile = mapData.collisionGrid[npc!.y * mapData.width + npc!.x];
      expect([0, 2]).toContain(tile);

      const router = createDefaultNpcInteractionRouter();
      const storyFlags = new Set<string>(g.prereqFlags);
      const inventory: BagInventory = {
        money: 0,
        badges: [],
        items: {},
        balls: {},
        tms: [],
        keyItems: [],
      };
      const ctx = createMockCtx(storyFlags, inventory);

      const handledFirst = router.dispatch(npc!, mapData, ctx);
      expect(handledFirst).toBe(true);
      expect(storyFlags.has(g.flag)).toBe(true);
      if (g.pocket === 'tms') {
        expect(inventory.tms).toContain(g.expectedItem);
      } else {
        expect(inventory.items[g.expectedItem]).toBe(1);
      }

      // Repeat talk must not duplicate the gift
      const handledSecond = router.dispatch(npc!, mapData, ctx);
      expect(handledSecond).toBe(true);
      if (g.pocket === 'tms') {
        expect(inventory.tms.filter((t) => t === g.expectedItem)).toHaveLength(1);
      } else {
        expect(inventory.items[g.expectedItem]).toBe(1);
      }
      const lastCall = (ctx.openDialogue as ReturnType<typeof vi.fn>).mock.calls.at(-1);
      expect(lastCall?.[0].join(' ')).toContain(g.repeatSubstring);
    }
  );

  it('gates radio_tower_3f TM11 Sunny Day behind radio_tower_liberated', () => {
    const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, 'radio_tower_3f.json'), 'utf8')) as MapData;
    const npc = (createNpcsByMap().radio_tower_3f || []).find((n) => n.id === 'radio_tower_3f_cooltrainer_f');
    expect(npc).toBeDefined();
    const router = createDefaultNpcInteractionRouter();
    const storyFlags = new Set<string>();
    const inventory: BagInventory = { money: 0, badges: [], items: {}, balls: {}, tms: [], keyItems: [] };
    const ctx = createMockCtx(storyFlags, inventory);

    expect(router.dispatch(npc!, mapData, ctx)).toBe(true);
    expect(storyFlags.has('EVENT_GOT_SUNNY_DAY_FROM_RADIO_TOWER')).toBe(false);
    expect(inventory.tms).not.toContain('TM11');
  });
});
