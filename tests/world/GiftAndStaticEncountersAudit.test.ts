import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcShared';
import { RoamingManager } from '../../src/world/RoamingManager';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import type { MapData } from '../../src/types/map';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { PokemonInstance } from '../../src/types/pokemon';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

interface RawAsmEntry {
  file: string;
  line: number;
  kind: 'givepoke' | 'giveegg' | 'loadwildmon';
  species: string;
  level: string;
  heldItem?: string;
}

function parseRawAsmGiftsAndStaticEncounters(): RawAsmEntry[] {
  const files = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();
  const entries: RawAsmEntry[] = [];
  const pattern = /^\s*(givepoke|giveegg|loadwildmon)\s+([A-Z0-9_]+),\s*([A-Z0-9_]+)(?:,\s*([A-Z0-9_]+))?/;

  for (const file of files) {
    const content = fs.readFileSync(path.join(RAW_DIR, file), 'utf8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const m = pattern.exec(lines[i]);
      if (m) {
        entries.push({
          file,
          line: i + 1,
          kind: m[1] as RawAsmEntry['kind'],
          species: m[2],
          level: m[3],
          heldItem: m[4],
        });
      }
    }
  }
  return entries;
}

/**
 * Explicit allow-list of ASM entries that are documented gaps in OPEN_ITEMS.md.
 * Every other givepoke / giveegg / loadwildmon entry in maps__*.asm is listed in
 * COVERED_KEYS and asserted either below or in its dedicated feature test file:
 * - Celadon Game Corner prizes (PIKACHU, PORYGON, LARVITAR): tests/world/celadonGameCornerPrizeRoom.test.ts
 * - Route 29 catching tutorial (RATTATA Lv. 5): tests/world/route29CatchingTutorial.test.ts
 * - Team Rocket Base B1F traps (VOLTORB, GEODUDE, KOFFING): tests/world/teamRocketBaseB1FTraps.test.ts
 * All 27 entries are also cross-checked in tests/world/giftsStaticsTradesMartsParity.test.ts.
 */
const ALLOWED_GAPS = new Set<string>([]);

const COVERED_KEYS = new Set<string>([
  'maps__ElmsLab.asm:givepoke:CYNDAQUIL:5',
  'maps__ElmsLab.asm:givepoke:TOTODILE:5',
  'maps__ElmsLab.asm:givepoke:CHIKORITA:5',
  'maps__VioletPokecenter1F.asm:giveegg:TOGEPI:EGG_LEVEL',
  'maps__BillsFamilysHouse.asm:givepoke:EEVEE:20',
  'maps__GoldenrodGameCorner.asm:givepoke:ABRA:5',
  'maps__GoldenrodGameCorner.asm:givepoke:CUBONE:15',
  'maps__GoldenrodGameCorner.asm:givepoke:WOBBUFFET:15',
  'maps__MountMortarB1F.asm:givepoke:TYROGUE:10',
  'maps__DragonShrine.asm:givepoke:DRATINI:15',
  'maps__Route35GoldenrodGate.asm:givepoke:SPEAROW:10',
  'maps__IlexForest.asm:loadwildmon:CELEBI:30',
  'maps__LakeOfRage.asm:loadwildmon:GYARADOS:30',
  'maps__Route36.asm:loadwildmon:SUDOWOODO:20',
  'maps__TeamRocketBaseB2F.asm:loadwildmon:ELECTRODE:23',
  'maps__TinTower1F.asm:loadwildmon:SUICUNE:40',
  'maps__TinTowerRoof.asm:loadwildmon:HO_OH:60',
  'maps__UnionCaveB2F.asm:loadwildmon:LAPRAS:20',
  'maps__VermilionCity.asm:loadwildmon:SNORLAX:50',
  'maps__WhirlIslandLugiaChamber.asm:loadwildmon:LUGIA:60',
  'maps__CeladonGameCornerPrizeRoom.asm:givepoke:PIKACHU:25',
  'maps__CeladonGameCornerPrizeRoom.asm:givepoke:PORYGON:15',
  'maps__CeladonGameCornerPrizeRoom.asm:givepoke:LARVITAR:40',
  'maps__Route29.asm:loadwildmon:RATTATA:5',
  'maps__TeamRocketBaseB1F.asm:loadwildmon:VOLTORB:23',
  'maps__TeamRocketBaseB1F.asm:loadwildmon:GEODUDE:21',
  'maps__TeamRocketBaseB1F.asm:loadwildmon:KOFFING:21',
]);

function makeMockCtx(overrides: Partial<NpcInteractionContext> = {}): {
  ctx: NpcInteractionContext;
  triggeredBattles: Array<{ mon: PokemonInstance; opts: unknown }>;
  dialogueCallbacks: Array<() => void>;
} {
  const triggeredBattles: Array<{ mon: PokemonInstance; opts: unknown }> = [];
  const dialogueCallbacks: Array<() => void> = [];
  const party: PokemonInstance[] = [];
  const storyFlags = new Set<string>();

  const ctx = {
    playerName: 'GOLD',
    player: { x: 0, y: 1, direction: 'UP' },
    getOppositeDirection: (dir: string) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    playerParty: party,
    playerBox: [],
    storyFlags,
    defeatedTrainers: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    inventory: {
      money: 50000,
      items: {},
      keyItems: [],
      badges: [],
      tms: [],
    },
    npcsByMap: {},
    audioManager: { playSfx: vi.fn(), playBgm: vi.fn() },
    missionManager: {
      checkStoryFlags: vi.fn(),
      completeMission: vi.fn(),
      reconcileStarterState: vi.fn(),
    },
    mapManager: { getCurrentMap: () => null },
    openDialogue: (_pages: string[], _speaker?: string, onClose?: () => void) => {
      if (onClose) {
        dialogueCallbacks.push(onClose);
        onClose();
      }
    },
    openChoiceDialogue: (_pages: string[], _speaker: string, onChoice: (c: 'YES' | 'NO') => void) => {
      onChoice('YES');
    },
    openStarterChoiceModal: (_sp: string, _n: string, _t: string, onConfirm: () => void) => {
      onConfirm();
    },
    triggerBattle: (mon: PokemonInstance, opts?: any) => {
      triggeredBattles.push({ mon, opts });
      opts?.onBattleEnd?.({ winner: 'PLAYER', caught: false });
      opts?.onVictory?.();
    },
    saveCurrentGame: vi.fn(),
    showToast: vi.fn(),
    shakeScreen: vi.fn(),
    removeItemBall: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    addOverworldItemToInventory: vi.fn(),
    renderMap: vi.fn(),
    ...overrides,
  } as unknown as NpcInteractionContext;

  return { ctx, triggeredBattles, dialogueCallbacks };
}

function makeNpc(id: string, action?: string, speaker = 'NPC'): GridEntity {
  return {
    id,
    x: 0,
    y: 0,
    facing: 'DOWN',
    spriteKey: 'boy',
    speaker,
    dialogue: [],
    action,
  } as unknown as GridEntity;
}

const dummyMap = { id: 'test_map', width: 10, height: 10, tiles: [], bgEvents: [], npcs: [] } as unknown as MapData;

describe('Gift Pokémon & Static Encounters vs pokecrystal_raw', () => {
  it('accounts for every givepoke, giveegg, and loadwildmon in maps__*.asm', () => {
    const entries = parseRawAsmGiftsAndStaticEncounters();
    expect(entries.length).toBeGreaterThan(20);

    const unaccounted = entries
      .map((e) => `${e.file}:${e.kind}:${e.species}:${e.level}`)
      .filter((key) => !COVERED_KEYS.has(key) && !ALLOWED_GAPS.has(key));

    expect(unaccounted).toEqual([]);
  });

  it.each([
    ['STARTER_CYNDAQUIL', 'cyndaquil', 'starter_cyndaquil'],
    ['STARTER_TOTODILE', 'totodile', 'starter_totodile'],
    ['STARTER_CHIKORITA', 'chikorita', 'starter_chikorita'],
  ] as const)('grants Elm Lab starter %s at Lv. 5 holding BERRY', (action, speciesId, flag) => {
    const { ctx } = makeMockCtx();
    const mapWithBall = {
      ...dummyMap,
      id: 'elms_lab',
      bgEvents: [{ x: 1, y: 0, action, speaker: 'POKé BALL', pages: ['A Poké Ball!'] }],
    } as unknown as MapData;

    const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
      ctx as any,
      mapWithBall,
      1,
      0
    );

    expect(handled).toBe(true);
    expect(ctx.playerParty).toHaveLength(1);
    expect(ctx.playerParty[0].speciesId).toBe(speciesId);
    expect(ctx.playerParty[0].level).toBe(5);
    expect(ctx.playerParty[0].heldItem).toBe('berry');
    expect(ctx.storyFlags.has('starter_chosen')).toBe(true);
    expect(ctx.storyFlags.has(flag)).toBe(true);
  });

  it('grants Togepi Egg from Elm Aide with canonical flag', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx({ storyFlags: new Set(['falkner_defeated']) });
    const handled = router.dispatch(makeNpc('elms_aide', 'ELMS_AIDE_EVENT'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty).toHaveLength(1);
    expect(ctx.playerParty[0].isEgg).toBe(true);
    expect(ctx.playerParty[0].speciesId).toBe('togepi');
    expect(ctx.storyFlags.has('togepi_egg_received')).toBe(true);
    expect(ctx.storyFlags.has('EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE')).toBe(true);
  });

  it('grants Day-Care Odd Egg with canonical flag', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx();
    const handled = router.dispatch(makeNpc('day_care_man'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty).toHaveLength(1);
    expect(ctx.playerParty[0].isOddEgg).toBe(true);
    expect(ctx.storyFlags.has('HAS_ODD_EGG')).toBe(true);
    expect(ctx.storyFlags.has('EVENT_GOT_ODD_EGG')).toBe(true);
  });

  it('grants Bill Eevee at Lv. 20 with EVENT_GOT_EEVEE', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx();
    const handled = router.dispatch(makeNpc('bill'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty[0].speciesId).toBe('eevee');
    expect(ctx.playerParty[0].level).toBe(20);
    expect(ctx.storyFlags.has('EVENT_GOT_EEVEE')).toBe(true);
  });

  it.each([
    ['abra', 5, 100, 'EVENT_GOT_GAME_CORNER_ABRA'],
    ['cubone', 15, 800, 'EVENT_GOT_GAME_CORNER_CUBONE'],
    ['wobbuffet', 15, 1500, 'EVENT_GOT_GAME_CORNER_WOBBUFFET'],
  ] as const)(
    'grants Goldenrod Game Corner prize %s Lv. %i',
    (speciesId, level, cost, flag) => {
      const router = createDefaultNpcInteractionRouter();
      const priorFlags = new Set<string>();
      if (speciesId === 'cubone') priorFlags.add('EVENT_GOT_GAME_CORNER_ABRA');
      if (speciesId === 'wobbuffet') {
        priorFlags.add('EVENT_GOT_GAME_CORNER_ABRA');
        priorFlags.add('EVENT_GOT_GAME_CORNER_CUBONE');
      }
      // maps__GoldenrodGameCorner.asm: checkitem COIN_CASE, then a menu choice before givepoke.
      let picks = 0;
      const { ctx } = makeMockCtx({
        storyFlags: priorFlags,
        inventory: { money: 0, items: { coins: cost }, keyItems: ['coin_case'], badges: [], tms: [] },
        openMenuDialogue: (_p: string[], _s: unknown, _o: unknown, onSelect: (v: string) => void) =>
          onSelect(picks++ === 0 ? speciesId : 'CANCEL'),
      } as Partial<NpcInteractionContext>);
      const handled = router.dispatch(
        makeNpc('game_corner_mon_clerk', 'GAME_CORNER_MON_PRIZE'),
        dummyMap,
        ctx
      );

      expect(handled).toBe(true);
      expect(ctx.playerParty[0].speciesId).toBe(speciesId);
      expect(ctx.playerParty[0].level).toBe(level);
      expect(ctx.storyFlags.has(flag)).toBe(true);
    }
  );

  it('grants Kiyo Tyrogue at Lv. 10 after defeating him', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx({ storyFlags: new Set(['EVENT_BEAT_BLACKBELT_KIYO']) });
    const handled = router.dispatch(makeNpc('mount_mortar_b1f_kiyo', 'KARATE_KING_KIYO'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty[0].speciesId).toBe('tyrogue');
    expect(ctx.playerParty[0].level).toBe(10);
    expect(ctx.storyFlags.has('EVENT_GOT_TYROGUE_FROM_KIYO')).toBe(true);
  });

  it('grants Dragon Shrine Dratini at Lv. 15 with ExtremeSpeed and EVENT_GOT_DRATINI', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx({ storyFlags: new Set(['clair_defeated']) });
    const handled = router.dispatch(makeNpc('dragon_elder', 'DRAGON_ELDER_EVENT'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty[0].speciesId).toBe('dratini');
    expect(ctx.playerParty[0].level).toBe(15);
    expect(ctx.playerParty[0].moves.map((m: any) => m.moveId ?? m.id)).toContain('extremespeed');
    expect(ctx.storyFlags.has('EVENT_GOT_DRATINI')).toBe(true);
    expect(ctx.storyFlags.has('gift_dratini_extremespeed')).toBe(true);
  });

  it('grants Officer Randy Spearow (KENYA) at Lv. 10 holding flower-mail with EVENT_GOT_KENYA', () => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx();
    const handled = router.dispatch(makeNpc('officer_randy', 'OFFICER_RANDY_KENYA'), dummyMap, ctx);

    expect(handled).toBe(true);
    expect(ctx.playerParty[0].speciesId).toBe('spearow');
    expect(ctx.playerParty[0].level).toBe(10);
    expect(ctx.playerParty[0].nickname).toBe('KENYA');
    expect(ctx.playerParty[0].originalTrainer).toBe('RANDY');
    expect(ctx.playerParty[0].heldItem).toBe('flower-mail');
    expect(ctx.storyFlags.has('EVENT_GOT_KENYA')).toBe(true);
  });

  it.each([
    {
      name: 'Route 36 Sudowoodo',
      npc: makeNpc('sudowoodo', 'SUDOWOODO_EVENT'),
      flags: ['HAS_SQUIRTBOTTLE'],
      keyItems: ['squirtbottle'],
      species: 'sudowoodo',
      level: 20,
      endFlag: 'EVENT_FOUGHT_SUDOWOODO',
    },
    {
      name: 'Union Cave B2F Lapras',
      npc: makeNpc('union_cave_lapras', 'LAPRAS_EVENT'),
      flags: [],
      keyItems: [],
      species: 'lapras',
      level: 20,
      endFlag: 'defeated_lapras_union_cave',
    },
    {
      name: 'Lake of Rage Red Gyarados',
      npc: makeNpc('lake_of_rage_red_gyarados', 'RED_GYARADOS_EVENT'),
      flags: [],
      keyItems: [],
      species: 'gyarados',
      level: 30,
      endFlag: 'EVENT_LAKE_OF_RAGE_RED_GYARADOS',
    },
    {
      name: 'Team Rocket Base B2F Electrode',
      npc: makeNpc('b2f_electrode_1', 'ROCKET_GENERATOR_ELECTRODE'),
      flags: [],
      keyItems: [],
      species: 'electrode',
      level: 23,
      endFlag: 'b2f_electrode_1_cleared',
    },
    {
      name: 'Tin Tower Suicune',
      npc: makeNpc('tin_tower_suicune', 'SUICUNE_TIN_TOWER_EVENT'),
      flags: ['wise_trio_cleared'],
      keyItems: [],
      species: 'suicune',
      level: 40,
      endFlag: 'EVENT_FOUGHT_SUICUNE',
    },
    {
      name: 'Vermilion Snorlax',
      npc: makeNpc('vermilion_city_snorlax', 'SNORLAX_OBSTACLE'),
      flags: ['HAS_EXPN_CARD'],
      keyItems: ['expn-card'],
      species: 'snorlax',
      level: 50,
      endFlag: 'EVENT_FOUGHT_SNORLAX',
    },
    {
      name: 'Whirl Island Lugia',
      npc: makeNpc('lugia_shrine', 'LUGIA_SHRINE_EVENT'),
      flags: [],
      keyItems: ['silver-wing'],
      species: 'lugia',
      level: 60,
      endFlag: 'EVENT_FOUGHT_LUGIA',
    },
    {
      name: 'Tin Tower Roof Ho-Oh',
      npc: makeNpc('tin_tower_ho_oh', 'HO_OH_BOSS_EVENT'),
      flags: [],
      keyItems: ['rainbow-wing'],
      species: 'hooh',
      level: 60,
      endFlag: 'EVENT_FOUGHT_HO_OH',
    },
  ])('triggers static encounter: $name', ({ npc, flags, keyItems, species, level, endFlag }) => {
    const router = createDefaultNpcInteractionRouter();
    const { ctx, triggeredBattles } = makeMockCtx({
      storyFlags: new Set(flags),
      inventory: { money: 0, items: {}, keyItems, badges: [], tms: [] },
    });
    const handled = router.dispatch(npc, dummyMap, ctx);

    expect(handled).toBe(true);
    expect(triggeredBattles).toHaveLength(1);
    expect(triggeredBattles[0].mon.speciesId).toBe(species);
    expect(triggeredBattles[0].mon.level).toBe(level);
    if (species === 'gyarados') {
      expect(triggeredBattles[0].mon.isShiny).toBe(true);
    }
    if (species === 'snorlax') {
      expect(triggeredBattles[0].mon.heldItem).toBe('leftovers');
    }
    expect(ctx.storyFlags.has(endFlag)).toBe(true);
  });

  it('triggers Ilex Forest Celebi Lv. 30 with GS Ball', () => {
    const { ctx, triggeredBattles } = makeMockCtx({
      storyFlags: new Set(['HAS_GS_BALL', 'KURT_CHECKED_GS_BALL']),
      inventory: { money: 0, items: {}, keyItems: ['GS_BALL'], badges: [], tms: [] },
    });
    const mapWithShrine = {
      ...dummyMap,
      id: 'ilex_forest',
      bgEvents: [{ x: 8, y: 22, action: 'ILEX_SHRINE_EVENT', speaker: 'SHRINE', pages: ['Ilex Shrine'] }],
    } as unknown as MapData;

    const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
      ctx as any,
      mapWithShrine,
      8,
      22
    );

    expect(handled).toBe(true);
    expect(triggeredBattles).toHaveLength(1);
    expect(triggeredBattles[0].mon.speciesId).toBe('celebi');
    expect(triggeredBattles[0].mon.level).toBe(30);
    expect(ctx.storyFlags.has('EVENT_FOUGHT_CELEBI')).toBe(true);
  });

  it('enforces Friday-only spawn for Union Cave Lapras', () => {
    expect(isNpcActiveForStoryFlags('union_cave_lapras', new Set(), true)).toBe(true);
    expect(isNpcActiveForStoryFlags('union_cave_lapras', new Set(), false)).toBe(false);
    expect(
      isNpcActiveForStoryFlags('union_cave_lapras', new Set(['defeated_lapras_union_cave']), true)
    ).toBe(false);
  });

  it('initializes roaming beasts Raikou & Entei at Lv. 40', () => {
    const manager = new RoamingManager(undefined, true);
    const raikou = manager.getRoamer('raikou');
    const entei = manager.getRoamer('entei');
    expect(raikou?.pokemon.level).toBe(40);
    expect(entei?.pokemon.level).toBe(40);
  });
});
