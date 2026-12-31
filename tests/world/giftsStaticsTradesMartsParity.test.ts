/**
 * @fileoverview Dataset-wide parity audit comparing every map in `scripts/pokecrystal_raw/maps__*.asm`
 * against Crystal Overdrive for:
 *   1. Gift Pokémon (`givepoke`, `giveegg`, `special GiveOddEgg`, `special GiveShuckle`)
 *   2. Static encounters (`loadwildmon`, including Route 29 tutorial and Team Rocket Base B1F traps)
 *   3. In-game trades (`trade` + `data__events__npc_trades.asm`)
 *   4. Poké Mart stock (`pokemart` + `data__items__marts.asm`, `bargain_shop.asm`, `buena_prizes.asm`, `rooftop_sale.asm`)
 *
 * Reads ONLY from `scripts/pokecrystal_raw/`. Never removes deliberate extras; pins known
 * contradictions where existing tests lock the current behaviour.
 */
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { MART_STOCK, martForClerk } from '../../src/core/martStock';
import { NPC_TRADES } from '../../src/core/npcTrades';
import {
  BARGAIN_SHOP_ITEMS,
  BITTER_HERB_SHOP_ITEMS,
} from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import { BUENA_PRIZES } from '../../src/world/interactions/BuenaInteractions';
import { CELADON_PRIZE_MONS } from '../../src/world/interactions/CeladonPrizeRoomInteractions';
import { GOLDENROD_PRIZE_MONS } from '../../src/world/interactions/GoldenrodExpansionInteractions';
import { TEAM_ROCKET_BASE_B1F_TRAPS } from '../../src/world/OverworldItemfinderAndNpcStepper';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import type { MapData } from '../../src/types/map';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { PokemonInstance } from '../../src/types/pokemon';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const readRaw = (name: string): string => fs.readFileSync(path.join(RAW_DIR, name), 'utf8');

function rawMapFiles(): string[] {
  return fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();
}

const TM_ID: Record<string, string> = {
  TM_HEADBUTT: 'TM02',
  TM_ROCK_SMASH: 'TM08',
  TM_HIDDEN_POWER: 'TM10',
  TM_SUNNY_DAY: 'TM11',
  TM_PROTECT: 'TM17',
  TM_RAIN_DANCE: 'TM18',
  TM_ICE_PUNCH: 'TM33',
  TM_SANDSTORM: 'TM37',
  TM_THUNDERPUNCH: 'TM41',
  TM_FIRE_PUNCH: 'TM48',
};
const ITEM_SPECIAL: Record<string, string> = {
  TINYMUSHROOM: 'tiny-mushroom',
  RAGECANDYBAR: 'rage-candy-bar',
};
const toItemId = (asm: string): string => TM_ID[asm] ?? ITEM_SPECIAL[asm] ?? asm.toLowerCase().replace(/_/g, '-');
const flat = (s: string): string => s.toLowerCase().replace(/_/g, '');

function parsePriceTable(file: string): Record<string, Array<{ item: string; price: number }>> {
  const result: Record<string, Array<{ item: string; price: number }>> = {};
  let current: string | null = null;
  for (const rawLine of readRaw(file).split(/\r?\n/)) {
    const line = rawLine.trim();
    const header = /^(\w+):$/.exec(line);
    if (header) {
      current = header[1];
      result[current] = [];
    } else if (/^db\s+-1\b/.test(line)) {
      current = null;
    } else if (current) {
      const m = /^dbw\s+([A-Z0-9_]+),\s*(\d+)/.exec(line);
      if (m) result[current].push({ item: m[1], price: Number(m[2]) });
    }
  }
  return result;
}

function makeMockCtx(overrides: Partial<NpcInteractionContext> = {}): {
  ctx: NpcInteractionContext;
  triggeredBattles: Array<{ mon: PokemonInstance }>;
} {
  const triggeredBattles: Array<{ mon: PokemonInstance }> = [];
  const ctx = {
    playerName: 'GOLD',
    player: { x: 0, y: 1, direction: 'UP' },
    getOppositeDirection: (dir: string) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    playerParty: [],
    playerBox: [],
    storyFlags: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    inventory: { money: 50000, items: {}, keyItems: [], badges: [], tms: [] },
    npcsByMap: {},
    audioManager: { playSfx: vi.fn(), playBgm: vi.fn() },
    missionManager: { checkStoryFlags: vi.fn(), completeMission: vi.fn(), reconcileStarterState: vi.fn() },
    mapManager: { getCurrentMap: () => null },
    openDialogue: (_pages: string[], _speaker?: string, onClose?: () => void) => onClose?.(),
    openChoiceDialogue: (_pages: string[], _speaker: string, onChoice: (c: 'YES' | 'NO') => void) => onChoice('YES'),
    triggerBattle: (mon: PokemonInstance, opts?: { onBattleEnd?: (r: { winner: string; caught: boolean }) => void }) => {
      triggeredBattles.push({ mon });
      opts?.onBattleEnd?.({ winner: 'PLAYER', caught: false });
    },
    saveCurrentGame: vi.fn(),
    showToast: vi.fn(),
    shakeScreen: vi.fn(),
    ...overrides,
  } as unknown as NpcInteractionContext;
  return { ctx, triggeredBattles };
}

const dummyMap = { id: 'test_map', width: 10, height: 10, tiles: [], bgEvents: [], npcs: [] } as unknown as MapData;

describe('Dataset-wide parity: gifts, static encounters, trades, and marts', () => {
  it('1. Scans every maps__*.asm file and accounts for all givepoke, giveegg, GiveOddEgg, and GiveShuckle gifts', () => {
    const gifts: string[] = [];
    const giveRe = /^\s*(givepoke|giveegg)\s+([A-Z0-9_]+),\s*([A-Z0-9_]+)(?:,\s*([A-Z0-9_]+))?/;
    const specialRe = /^\s*special\s+(GiveOddEgg|GiveShuckle)\b/;

    for (const file of rawMapFiles()) {
      for (const line of readRaw(file).split(/\r?\n/)) {
        const gm = giveRe.exec(line);
        if (gm) gifts.push(`${file}:${gm[1]}:${gm[2]}:${gm[3]}:${gm[4] ?? 'NO_ITEM'}`);
        const sm = specialRe.exec(line);
        if (sm) gifts.push(`${file}:special:${sm[1]}`);
      }
    }

    expect(gifts.sort()).toEqual([
      'maps__BillsFamilysHouse.asm:givepoke:EEVEE:20:NO_ITEM',
      'maps__CeladonGameCornerPrizeRoom.asm:givepoke:LARVITAR:40:NO_ITEM',
      'maps__CeladonGameCornerPrizeRoom.asm:givepoke:PIKACHU:25:NO_ITEM',
      'maps__CeladonGameCornerPrizeRoom.asm:givepoke:PORYGON:15:NO_ITEM',
      'maps__DayCare.asm:special:GiveOddEgg',
      'maps__DragonShrine.asm:givepoke:DRATINI:15:NO_ITEM',
      'maps__ElmsLab.asm:givepoke:CHIKORITA:5:BERRY',
      'maps__ElmsLab.asm:givepoke:CYNDAQUIL:5:BERRY',
      'maps__ElmsLab.asm:givepoke:TOTODILE:5:BERRY',
      'maps__GoldenrodGameCorner.asm:givepoke:ABRA:5:NO_ITEM',
      'maps__GoldenrodGameCorner.asm:givepoke:CUBONE:15:NO_ITEM',
      'maps__GoldenrodGameCorner.asm:givepoke:WOBBUFFET:15:NO_ITEM',
      'maps__ManiasHouse.asm:special:GiveShuckle',
      'maps__MountMortarB1F.asm:givepoke:TYROGUE:10:NO_ITEM',
      'maps__Route35GoldenrodGate.asm:givepoke:SPEAROW:10:NO_ITEM',
      'maps__VioletPokecenter1F.asm:giveegg:TOGEPI:EGG_LEVEL:NO_ITEM',
    ]);
  });

  it('1b. Game Corner prize Pokémon catalogs match original species, levels, and coin costs', () => {
    const parseCoins = (file: string, prefix: string): Record<string, number> => {
      const out: Record<string, number> = {};
      const re = new RegExp(`^DEF\\s+${prefix}_([A-Z0-9_]+)_COINS\\s+EQU\\s+(\\d+)`);
      for (const line of readRaw(file).split(/\r?\n/)) {
        const m = re.exec(line);
        if (m) out[m[1].toLowerCase()] = Number(m[2]);
      }
      return out;
    };

    const gCoins = parseCoins('maps__GoldenrodGameCorner.asm', 'GOLDENRODGAMECORNER');
    expect(GOLDENROD_PRIZE_MONS.map((p) => [p.speciesId, p.level, p.cost])).toEqual([
      ['abra', 5, gCoins.abra],
      ['cubone', 15, gCoins.cubone],
      ['wobbuffet', 15, gCoins.wobbuffet],
    ]);

    const cCoins = parseCoins('maps__CeladonGameCornerPrizeRoom.asm', 'CELADONGAMECORNERPRIZEROOM');
    expect(CELADON_PRIZE_MONS.map((p) => [p.speciesId, p.level, p.cost])).toEqual([
      ['pikachu', 25, cCoins.pikachu],
      ['porygon', 15, cCoins.porygon],
      ['larvitar', 40, cCoins.larvitar],
    ]);
  });

  it('1c. Documents Shuckie (GiveShuckle) level and OT pin vs engine__events__shuckle.asm', () => {
    const shuckleAsm = readRaw('engine__events__shuckle.asm');
    expect(shuckleAsm).toContain('DEF MANIA_OT_ID EQU 00518');
    expect(shuckleAsm).toContain('ld a, 15');
    expect(shuckleAsm).toContain('db "MANIA@"');
    expect(shuckleAsm).toContain('db "SHUCKIE@"');
    expect(shuckleAsm).toContain('ld [hl], BERRY');

    const router = createDefaultNpcInteractionRouter();
    const { ctx } = makeMockCtx();
    const npc = { id: 'cianwood_kirk', x: 0, y: 0, action: 'MANIA_SHUCKLE_EVENT', speaker: 'KIRK', dialogue: [] } as unknown as GridEntity;
    expect(router.dispatch(npc, dummyMap, ctx)).toBe(true);
    const shuckie = ctx.playerParty[0];
    // Pinned by tests/world/cianwoodCityAndPharmacy.test.ts:262,265 and worldSecondHalfMissingParity.test.ts:167
    expect(shuckie).toMatchObject({
      speciesId: 'shuckle',
      nickname: 'SHUCKIE',
      heldItem: 'berry',
      otId: '518',
      level: 20,
      originalTrainer: 'KIRK',
    });
  });

  it('2. Scans every maps__*.asm file for loadwildmon and verifies TeamRocketBaseB1F traps match', () => {
    const statics: string[] = [];
    const re = /^\s*loadwildmon\s+([A-Z0-9_]+),\s*(\d+)/;
    for (const file of rawMapFiles()) {
      for (const line of readRaw(file).split(/\r?\n/)) {
        const m = re.exec(line);
        if (m) statics.push(`${file}:${m[1]}:${m[2]}`);
      }
    }

    expect(statics.length).toBe(17);
    expect(new Set(statics)).toEqual(new Set([
      'maps__IlexForest.asm:CELEBI:30',
      'maps__LakeOfRage.asm:GYARADOS:30',
      'maps__Route29.asm:RATTATA:5',
      'maps__Route36.asm:SUDOWOODO:20',
      'maps__TeamRocketBaseB1F.asm:VOLTORB:23',
      'maps__TeamRocketBaseB1F.asm:GEODUDE:21',
      'maps__TeamRocketBaseB1F.asm:KOFFING:21',
      'maps__TeamRocketBaseB2F.asm:ELECTRODE:23',
      'maps__TinTower1F.asm:SUICUNE:40',
      'maps__TinTowerRoof.asm:HO_OH:60',
      'maps__UnionCaveB2F.asm:LAPRAS:20',
      'maps__VermilionCity.asm:SNORLAX:50',
      'maps__WhirlIslandLugiaChamber.asm:LUGIA:60',
    ]));

    expect(TEAM_ROCKET_BASE_B1F_TRAPS).toHaveLength(22);
    const trapPairs = new Set(TEAM_ROCKET_BASE_B1F_TRAPS.map((t) => `${t.speciesId.toUpperCase()}:${t.level}`));
    expect(trapPairs).toEqual(new Set(['VOLTORB:23', 'GEODUDE:21', 'KOFFING:21']));
  });

  it('3. Scans every maps__*.asm file for trade commands and matches all 7 NPC_TRADES rows', () => {
    const mapTrades: string[] = [];
    const re = /^\s*trade\s+(NPC_TRADE_\w+)/;
    for (const file of rawMapFiles()) {
      for (const line of readRaw(file).split(/\r?\n/)) {
        const m = re.exec(line);
        if (m) mapTrades.push(`${file}:${m[1]}`);
      }
    }

    expect(mapTrades.sort()).toEqual([
      'maps__BlackthornEmysHouse.asm:NPC_TRADE_EMY',
      'maps__GoldenrodDeptStore5F.asm:NPC_TRADE_MIKE',
      'maps__OlivineTimsHouse.asm:NPC_TRADE_TIM',
      'maps__PewterPokecenter1F.asm:NPC_TRADE_CHRIS',
      'maps__PowerPlant.asm:NPC_TRADE_FOREST',
      'maps__Route14.asm:NPC_TRADE_KIM',
      'maps__VioletKylesHouse.asm:NPC_TRADE_KYLE',
    ]);

    const rawTrades = readRaw('data__events__npc_trades.asm');
    const rows = [
      ...rawTrades.matchAll(
        /npctrade\s+(\w+),\s*(\w+),\s*(\w+),\s*"(\w+)",\s*\$([0-9A-F])([0-9A-F]),\s*\$([0-9A-F])([0-9A-F]),\s*(\w+),\s*(\d+),\s*"(\w+)",\s*TRADE_GENDER_(\w+)/g
      ),
    ];
    expect(rows).toHaveLength(7);
    expect(Object.keys(NPC_TRADES).sort()).toEqual(rows.map((r) => r[4]).sort());
    for (const r of rows) {
      const t = NPC_TRADES[r[4]];
      expect(t.requested).toBe(r[2].toLowerCase());
      expect(t.given).toBe(r[3].toLowerCase());
      expect(t.dvs).toEqual([parseInt(r[5], 16), parseInt(r[6], 16), parseInt(r[7], 16), parseInt(r[8], 16)]);
      expect(t.item).toBe(toItemId(r[9]));
      expect(t.otId).toBe(Number(r[10]));
      expect(t.otName).toBe(r[11]);
      expect(t.gender).toBe(r[12]);
      expect(t.dialogSet).toBe(r[1].replace('TRADE_DIALOGSET_', ''));
    }
  });

  it('4. Scans every maps__*.asm file for pokemart calls and matches marts, bargain shop, and Buena prizes', () => {
    const martCalls: Array<{ file: string; martType: string; martId: string }> = [];
    const re = /^\s*pokemart\s+(MARTTYPE_\w+),\s*(\w+)/;
    for (const file of rawMapFiles()) {
      for (const line of readRaw(file).split(/\r?\n/)) {
        const m = re.exec(line);
        if (m) martCalls.push({ file, martType: m[1], martId: m[2] });
      }
    }
    expect(martCalls).toHaveLength(36);

    const standardOrPharmacy = martCalls.filter((c) => c.martType === 'MARTTYPE_STANDARD' || c.martType === 'MARTTYPE_PHARMACY');
    expect(standardOrPharmacy).toHaveLength(33);
    expect(martCalls.filter((c) => c.martType === 'MARTTYPE_BITTER').map((c) => c.martId)).toEqual(['MART_UNDERGROUND']);
    expect(martCalls.filter((c) => c.martType === 'MARTTYPE_BARGAIN').map((c) => c.file)).toEqual(['maps__GoldenrodUnderground.asm']);
    // MARTTYPE_ROOFTOP (data__items__rooftop_sale.asm) is tracked as not yet implemented in OPEN_ITEMS.md.
    expect(martCalls.filter((c) => c.martType === 'MARTTYPE_ROOFTOP').map((c) => c.file)).toEqual(['maps__GoldenrodDeptStoreRoof.asm']);

    // Verify all 34 MART_* lists match data__items__marts.asm item-for-item and in exact order.
    const originalMarts = new Map<string, string[]>();
    let cur: string[] | null = null;
    for (const rawLine of readRaw('data__items__marts.asm').split(/\r?\n/)) {
      const line = rawLine.trim();
      const hdr = /^(Mart\w+):$/.exec(line);
      if (hdr) originalMarts.set(flat(hdr[1]), (cur = []));
      else if (/^db\s+-1\b/.test(line)) cur = null;
      else {
        const item = /^db\s+([A-Z]\w*)/.exec(line);
        if (item) cur?.push(item[1]);
      }
    }
    originalMarts.delete('marts');
    expect(originalMarts.size).toBe(34);
    expect(Object.keys(MART_STOCK).map(flat).sort()).toEqual([...originalMarts.keys()].sort());
    for (const [martId, stock] of Object.entries(MART_STOCK)) {
      expect(stock, martId).toEqual(originalMarts.get(flat(martId))!.map(toItemId));
    }

    // Verify every standard/pharmacy martId is reachable through at least one real NPC clerk.
    const clerkIds = Object.values(createNpcsByMap())
      .flat()
      .map((n) => n.id);
    const flagVariants = [
      new Set<string>(),
      new Set(['EVENT_GAVE_MYSTERY_EGG_TO_ELM']),
      new Set(['has_tm02_headbutt']),
      new Set(['EVENT_GOT_TM08_ROCK_SMASH']),
      new Set(['has_tm02_headbutt', 'EVENT_GOT_TM08_ROCK_SMASH']),
      new Set(['EVENT_CLEARED_ROCKET_HIDEOUT']),
    ];
    const reachableMarts = new Set<string>();
    for (const id of clerkIds) {
      for (const flags of flagVariants) {
        const m = martForClerk(id, flags);
        if (m) reachableMarts.add(m);
      }
    }
    for (const call of standardOrPharmacy) {
      expect(reachableMarts.has(call.martId), `${call.file}: ${call.martId}`).toBe(true);
    }

    // Bitter Herb Shop, Bargain Shop, Buena Prizes, and Rooftop Sale data integrity.
    expect(BITTER_HERB_SHOP_ITEMS.map((i) => i.id.replace('_', '-'))).toEqual(MART_STOCK.MART_UNDERGROUND);

    const bargain = parsePriceTable('data__items__bargain_shop.asm').BargainShopData;
    expect(BARGAIN_SHOP_ITEMS.map((i) => [i.id.replace(/_/g, '-'), i.price])).toEqual(
      bargain.map((b) => [toItemId(b.item), b.price])
    );

    const buenaRaw: Array<[string, number]> = [];
    for (const line of readRaw('data__items__buena_prizes.asm').split(/\r?\n/)) {
      const m = /^\s*db\s+([A-Z0-9_]+),\s*(\d+)/.exec(line);
      if (m) buenaRaw.push([toItemId(m[1]), Number(m[2])]);
    }
    expect(BUENA_PRIZES.map((p) => [p.id, p.cost])).toEqual(buenaRaw);

    const rooftop = parsePriceTable('data__items__rooftop_sale.asm');
    expect(Object.keys(rooftop)).toEqual(['RooftopSaleMart1', 'RooftopSaleMart2']);
    expect(rooftop.RooftopSaleMart1).toHaveLength(5);
    expect(rooftop.RooftopSaleMart2).toHaveLength(5);
  });
});
