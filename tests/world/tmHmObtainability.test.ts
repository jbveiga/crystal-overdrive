/**
 * Dataset test proving that all 57 TMs and HMs (TM01–TM50, HM01–HM07) match
 * original Pokémon Crystal obtainability from `scripts/pokecrystal_raw/`:
 * - 16 item balls (`maps__*.asm` -> `overworld_items.json` via OverworldItemManager)
 * - Marts (`data__items__marts.asm` -> `MART_STOCK` / `martForClerk`)
 * - Game Corner prize rooms (Goldenrod + Celadon via real handlers & map bg_events)
 * - Gym leaders (9 TM-giving leaders; Brock, Lt. Surge, Blaine, Blue give none per owner decision)
 * - NPC gifts (including both TM21 Frustration and TM27 Return on the same save)
 * - TM09 (PSYCH_UP): verified unobtainable in both original maps/shops and our game
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MART_STOCK, martForClerk } from '../../src/core/martStock';
import { normalizeTmId } from '../../src/core/tmIds';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { CELADON_PRIZE_TMS, handleCeladonPrizeTmVendor } from '../../src/world/interactions/CeladonPrizeRoomInteractions';
import { createNpcsByMap } from '../../src/world/npcData';
import type { BagInventory } from '../../src/ui/BagAndMartUI';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const readRaw = (file: string) => fs.readFileSync(path.join(RAW_DIR, file), 'utf8');
const readJson = <T>(relPath: string): T =>
  JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8')) as T;

// 1. Canonical 57 TM/HM list from scripts/pokecrystal_raw/constants__item_constants.asm
const itemConstants = readRaw('constants__item_constants.asm');
const TM_MOVES = [...itemConstants.matchAll(/^\s*add_tm\s+([A-Z0-9_]+)/gm)].map((m) => m[1]);
const HM_MOVES = [...itemConstants.matchAll(/^\s*add_hm\s+([A-Z0-9_]+)/gm)].map((m) => m[1]);
const NAME_TO_CODE = new Map<string, string>();
TM_MOVES.forEach((m, i) => NAME_TO_CODE.set(`TM_${m}`, `TM${String(i + 1).padStart(2, '0')}`));
HM_MOVES.forEach((m, i) => NAME_TO_CODE.set(`HM_${m}`, `HM${String(i + 1).padStart(2, '0')}`));
const ALL_57 = [
  ...TM_MOVES.map((_, i) => `TM${String(i + 1).padStart(2, '0')}`),
  ...HM_MOVES.map((_, i) => `HM${String(i + 1).padStart(2, '0')}`),
];

// 2. Scan original maps__*.asm + data__items__*.asm
function scanOriginalSources(): Map<string, string[]> {
  const byCode = new Map<string, string[]>();
  for (const code of ALL_57) byCode.set(code, []);
  const re = /\b(?:TM|HM)_[A-Z0-9_]+\b/g;
  for (const fn of fs.readdirSync(RAW_DIR)) {
    const isMap = fn.startsWith('maps__') && fn.endsWith('.asm');
    const isItemData =
      fn === 'data__items__marts.asm' ||
      fn === 'data__items__bargain_shop.asm' ||
      fn === 'data__items__rooftop_sale.asm' ||
      fn === 'data__items__buena_prizes.asm';
    if (!isMap && !isItemData) continue;
    const lines = readRaw(fn).split(/\r?\n/);
    for (const line of lines) {
      const code = line.split(';')[0];
      for (const m of code.matchAll(re)) {
        const id = NAME_TO_CODE.get(m[0]);
        if (id) byCode.get(id)!.push(`${fn}: ${code.trim()}`);
      }
    }
  }
  return byCode;
}

const ORIG_SOURCES = scanOriginalSources();
const router = createDefaultNpcInteractionRouter();
const npcsByMap = createNpcsByMap();

function makeCtx(opts: { flags?: string[]; friendship?: number; coins?: number; keyItems?: string[] } = {}) {
  const inventory: BagInventory = {
    money: 0,
    badges: [],
    balls: {},
    berries: {},
    tms: [],
    items: opts.coins ? { coins: opts.coins } : {},
    keyItems: [...(opts.keyItems ?? [])],
  };
  const storyFlags = new Set<string>(opts.flags ?? []);
  const missionManager = {
    markGoalComplete: vi.fn(),
    checkStoryFlags: vi.fn(),
    completeMission: vi.fn(),
    getActiveMission: () => null,
  };
  const ctx = {
    player: { direction: 'UP', x: 0, y: 0 },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    rivalName: 'SILVER',
    playerParty: [{ speciesId: 'cyndaquil', friendship: opts.friendship ?? 70, moves: [], types: ['Fire'] }],
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    mapManager: { getCurrentMap: () => undefined },
    missionManager,
    audioManager: { playSfx: vi.fn(), restoreOverworldBgm: vi.fn() },
    openDialogue: (_pages: string[], _speaker?: string, done?: () => void) => done?.(),
    openChoicePrompt: (_title: string, choices: Array<{ value: string }>, cb: (v: string) => void) => {
      cb(choices[0]?.value);
    },
    openChoiceDialogue: (_p: string, _opts: string[], cb: (i: number) => void) => cb(0),
    openMenuDialogue: vi.fn(),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    buildTrainerTeamInstances: () => [{}],
    triggerBattle: (
      _foe: unknown,
      bopts: { onVictory?: () => void; onBattleEnd?: (r: { winner: string }) => void }
    ) => {
      bopts.onVictory?.();
      bopts.onBattleEnd?.({ winner: 'PLAYER' });
    },
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, inventory, storyFlags, missionManager as any),
  } as unknown as NpcInteractionContext;
  return { ctx, inventory, storyFlags, missionManager };
}

function talkToNpc(mapId: string, npcId: string, ctx: NpcInteractionContext): void {
  const npc = (npcsByMap[mapId] ?? []).find((n) => n.id === npcId);
  if (!npc) throw new Error(`Missing NPC ${npcId} on map ${mapId}`);
  const mapData = readJson<any>(`public/assets/data/maps/${mapId}.json`);
  router.dispatch(npc, mapData, ctx);
}

// 3. Item ball table (16 canonical item balls from maps__*.asm)
const ITEM_BALLS = [
  { code: 'TM04', asm: 'maps__Route35.asm', label: 'Route35TMRollout', mapId: 'route_35' },
  { code: 'TM13', asm: 'maps__DarkCaveBlackthornEntrance.asm', label: 'DarkCaveBlackthornEntranceTMSnore', mapId: 'dark_cave_blackthorn_entrance' },
  { code: 'TM18', asm: 'maps__SlowpokeWellB2F.asm', label: 'SlowpokeWellB2FTMRainDance', mapId: 'slowpoke_well_b2f' },
  { code: 'TM20', asm: 'maps__BurnedTowerB1F.asm', label: 'BurnedTowerB1FTMEndure', mapId: 'burned_tower_b1f' },
  { code: 'TM22', asm: 'maps__Route27.asm', label: 'Route27TMSolarbeam', mapId: 'route_27' },
  { code: 'TM26', asm: 'maps__VictoryRoad.asm', label: 'VictoryRoadTMEarthquake', mapId: 'victory_road' },
  { code: 'TM28', asm: 'maps__NationalPark.asm', label: 'NationalParkTMDig', mapId: 'national_park' },
  { code: 'TM34', asm: 'maps__OlivineLighthouse5F.asm', label: 'OlivineLighthouse5FTMSwagger', mapId: 'olivine_lighthouse_5f' },
  { code: 'TM35', asm: 'maps__GoldenrodUndergroundWarehouse.asm', label: 'GoldenrodUndergroundWarehouseTMSleepTalk', mapId: 'goldenrod_underground_warehouse' },
  { code: 'TM39', asm: 'maps__UnionCaveB1F.asm', label: 'UnionCaveB1FTMSwift', mapId: 'union_cave_b1f' },
  { code: 'TM40', asm: 'maps__MountMortar2FInside.asm', label: 'MountMortar2FInsideTMDefenseCurl', mapId: 'mount_mortar_2f_inside' },
  { code: 'TM43', asm: 'maps__LakeOfRage.asm', label: 'LakeOfRageTMDetect', mapId: 'lake_of_rage' },
  { code: 'TM44', asm: 'maps__IcePathB2FBlackthornSide.asm', label: 'IcePathB2FBlackthornSideTMRest', mapId: 'ice_path_b2f_blackthorn_side' },
  { code: 'TM46', asm: 'maps__TeamRocketBaseB2F.asm', label: 'TeamRocketBaseB2FTMThief', mapId: 'team_rocket_base_b2f' },
  { code: 'TM47', asm: 'maps__RockTunnel1F.asm', label: 'RockTunnel1FTMSteelWing', mapId: 'rock_tunnel_1f' },
  { code: 'HM07', asm: 'maps__IcePath1F.asm', label: 'IcePath1FHMWaterfall', mapId: 'ice_path_1f' },
];

// 4. NPC / Gym Leader gift table (Brock, Lt. Surge, Blaine, Blue give no TM per owner decision)
const NPC_GIFTS: Array<{
  code: string;
  mapId: string;
  npcId: string;
  flags?: string[];
  friendship?: number;
  keyItems?: string[];
}> = [
  { code: 'TM01', mapId: 'cianwood_gym', npcId: 'leader_chuck' },
  { code: 'TM02', mapId: 'ilex_forest', npcId: 'headbutt_tutor' },
  { code: 'TM03', mapId: 'celadon_mansion_roof_house', npcId: 'celadon_mansion_storyteller' },
  { code: 'TM05', mapId: 'route_32', npcId: 'route_32_roar_tm_guy' },
  { code: 'TM06', mapId: 'fuchsia_gym', npcId: 'fuchsia_gym_janine' },
  { code: 'TM07', mapId: 'power_plant', npcId: 'power_plant_manager', keyItems: ['machine-part'], flags: ['EVENT_FOUND_MACHINE_PART'] },
  { code: 'TM08', mapId: 'route_36', npcId: 'hard_rock_guy', flags: ['sudowoodo_cleared'] },
  { code: 'TM10', mapId: 'lake_of_rage_hidden_power_house', npcId: 'lake_of_rage_hidden_power_house_fisher_0' },
  { code: 'TM11', mapId: 'radio_tower_3f', npcId: 'radio_tower_3f_cooltrainer_f', flags: ['radio_tower_liberated'] },
  { code: 'TM12', mapId: 'route_34_ilex_forest_gate', npcId: 'gate_teacher' },
  { code: 'TM13', mapId: 'route_39_farmhouse', npcId: 'farmer_wife', flags: ['moomoo_healed'] },
  { code: 'TM16', mapId: 'mahogany_gym', npcId: 'mahogany_gym_pryce_0' },
  { code: 'TM19', mapId: 'celadon_gym', npcId: 'celadon_gym_erika' },
  { code: 'TM21', mapId: 'goldenrod_dept_store_5f', npcId: 'dept_5f_receptionist', friendship: 0 },
  { code: 'TM23', mapId: 'olivine_gym', npcId: 'leader_jasmine', flags: ['amphy_cured'] },
  { code: 'TM24', mapId: 'dragon_shrine', npcId: 'dragon_elder', flags: ['clair_defeated'] },
  { code: 'TM27', mapId: 'goldenrod_dept_store_5f', npcId: 'dept_5f_receptionist', friendship: 200 },
  { code: 'TM29', mapId: 'mr_psychics_house', npcId: 'mr_psychic' },
  { code: 'TM30', mapId: 'ecruteak_gym', npcId: 'morty', flags: ['beasts_awakened'] },
  { code: 'TM31', mapId: 'violet_gym', npcId: 'falkner' },
  { code: 'TM36', mapId: 'route_43_gate', npcId: 'route_43_gate_officer_0', flags: ['rocket_base_generator_cleared', 'EVENT_CLEARED_ROCKET_HIDEOUT'] },
  { code: 'TM37', mapId: 'route_27_sandstorm_house', npcId: 'route_27_sandstorm_woman' },
  { code: 'TM42', mapId: 'viridian_city', npcId: 'viridian_city_dream_eater_fisher' },
  { code: 'TM45', mapId: 'goldenrod_gym', npcId: 'whitney', flags: ['whitney_defeated', 'whitney_calmed'] },
  { code: 'TM47', mapId: 'route_28_steel_wing_house', npcId: 'route_28_celebrity' },
  { code: 'TM49', mapId: 'azalea_gym', npcId: 'bugsy' },
  { code: 'TM50', mapId: 'route_31', npcId: 'r31_sleepy_man', flags: ['EVENT_GOT_KENYA'] },
  { code: 'HM01', mapId: 'ilex_forest', npcId: 'cut_master', flags: ['EVENT_HERDED_FARFETCHD'] },
  { code: 'HM02', mapId: 'cianwood_city', npcId: 'chucks_wife', flags: ['chuck_defeated'] },
  { code: 'HM03', mapId: 'dance_theater', npcId: 'surf_gentleman', flags: ['DEFEATED_ALL_KIMONO_GIRLS'] },
  { code: 'HM04', mapId: 'olivine_cafe', npcId: 'cafe_sailor' },
  { code: 'HM05', mapId: 'sprout_tower_3f', npcId: 'elder_li' },
  { code: 'HM06', mapId: 'team_rocket_base_b2f', npcId: 'b2f_electrode_3', flags: ['b2f_electrode_1_cleared', 'b2f_electrode_2_cleared'] },
];

describe('TM01–TM50 and HM01–HM07 obtainability matches pokecrystal_raw', () => {
  it('constants__item_constants.asm defines exactly 50 TMs and 7 HMs (57 total)', () => {
    expect(TM_MOVES).toHaveLength(50);
    expect(HM_MOVES).toHaveLength(7);
    expect(ALL_57).toHaveLength(57);
  });

  it('every TM/HM except TM09 (PSYCH_UP) has at least one source in original maps/marts', () => {
    const missing = ALL_57.filter((id) => (ORIG_SOURCES.get(id)?.length ?? 0) === 0);
    expect(missing).toEqual(['TM09']);
  });

  it('all 16 item balls exist at their exact original coordinates and award the right TM/HM', () => {
    const manager = new OverworldItemManager();
    for (const entry of ITEM_BALLS) {
      const asm = readRaw(entry.asm);
      const m = asm.match(new RegExp(`object_event\\s+(\\d+),\\s*(\\d+),.*?\\b${entry.label}\\b`));
      expect(m, `${entry.asm} should contain ${entry.label}`).not.toBeNull();
      const origX = Number(m![1]);
      const origY = Number(m![2]);

      const ball = manager.checkItemBall(entry.mapId, origX, origY, new Set());
      expect(ball, `${entry.mapId} (${origX},${origY}) should have item ball for ${entry.code}`).not.toBeNull();

      const { inventory, storyFlags, missionManager } = makeCtx();
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(
        ball!.itemId,
        inventory,
        storyFlags,
        missionManager as any
      );
      expect(inventory.tms.map(normalizeTmId)).toContain(entry.code);
    }
  });

  it('mart TM stocks match data__items__marts.asm exactly', () => {
    expect(MART_STOCK.MART_GOLDENROD_5F_1).toEqual(['TM41', 'TM48', 'TM33']);
    expect(MART_STOCK.MART_GOLDENROD_5F_2).toEqual(['TM41', 'TM48', 'TM33', 'TM02']);
    expect(MART_STOCK.MART_GOLDENROD_5F_3).toEqual(['TM41', 'TM48', 'TM33', 'TM08']);
    expect(MART_STOCK.MART_GOLDENROD_5F_4).toEqual(['TM41', 'TM48', 'TM33', 'TM02', 'TM08']);
    expect(MART_STOCK.MART_CELADON_3F).toEqual(['TM10', 'TM11', 'TM17', 'TM18', 'TM37']);

    expect(martForClerk('dept_clerk_5f', new Set())).toBe('MART_GOLDENROD_5F_1');
    expect(martForClerk('dept_clerk_5f', new Set(['has_tm02_headbutt']))).toBe('MART_GOLDENROD_5F_2');
    expect(martForClerk('dept_clerk_5f', new Set(['EVENT_GOT_TM08_ROCK_SMASH']))).toBe('MART_GOLDENROD_5F_3');
    expect(
      martForClerk('dept_clerk_5f', new Set(['has_tm02_headbutt', 'EVENT_GOT_TM08_ROCK_SMASH']))
    ).toBe('MART_GOLDENROD_5F_4');
    expect(martForClerk('celadon_dept_store_3f_clerk', new Set())).toBe('MART_CELADON_3F');

    // No TMs in bargain shop, rooftop sale, or Buena's prizes
    for (const fn of ['data__items__bargain_shop.asm', 'data__items__rooftop_sale.asm', 'data__items__buena_prizes.asm']) {
      expect(readRaw(fn).match(/\b(?:TM|HM)_[A-Z0-9_]+\b/g) ?? []).toEqual([]);
    }
  });

  it('Goldenrod and Celadon Game Corner prize rooms sell TM25/TM14/TM38 and TM32/TM29/TM15 at original coin costs', () => {
    // Goldenrod: TM25, TM14, TM38 at 5500 coins each
    const gCorner = makeCtx({ coins: 5500 * 3 });
    for (const tm of ['TM25', 'TM14', 'TM38']) {
      talkToNpc('goldenrod_game_corner', 'game_corner_tm_clerk', gCorner.ctx);
      expect(gCorner.inventory.tms).toContain(tm);
    }
    expect(gCorner.inventory.items['coins']).toBe(0);

    // Celadon: bg_event exists on real map json and catalog costs match original
    const celadonMap = readJson<{ bgEvents?: Array<{ action?: string }> }>(
      'public/assets/data/maps/celadon_game_corner_prize_room.json'
    );
    expect(celadonMap.bgEvents?.some((b) => b.action === 'CELADON_PRIZE_TM_VENDOR')).toBe(true);
    expect(CELADON_PRIZE_TMS.map((t) => [t.tmId, t.cost])).toEqual([
      ['TM32', 1500],
      ['TM29', 3500],
      ['TM15', 7500],
    ]);

    // Purchase each Celadon TM through handleCeladonPrizeTmVendor menu callback
    const cCorner = makeCtx({ coins: 1500 + 3500 + 7500, keyItems: ['coin_case'] });
    for (let i = 0; i < CELADON_PRIZE_TMS.length; i++) {
      const target = CELADON_PRIZE_TMS[i];
      let picked = false;
      (cCorner.ctx as any).openMenuDialogue = (
        _p: string[],
        _speaker: string,
        opts: Array<{ value: string }>,
        cb: (selected: string) => void
      ) => {
        if (!picked) {
          picked = true;
          cb(opts[i].value);
        } else {
          cb('CANCEL');
        }
      };
      (cCorner.ctx as any).openChoiceDialogue = (
        _p: string[],
        _speaker: string,
        cb: (choice: string) => void
      ) => cb('YES');
      handleCeladonPrizeTmVendor('🎩 PRIZE CLERK', cCorner.ctx);
      expect(cCorner.inventory.tms).toContain(target.tmId);
    }
    expect(cCorner.inventory.items['coins']).toBe(0);
  });

  it('Goldenrod Dept. Store 5F receptionist allows obtaining BOTH TM27 Return and TM21 Frustration on the same save', () => {
    const { ctx, inventory } = makeCtx({ friendship: 200 });
    talkToNpc('goldenrod_dept_store_5f', 'dept_5f_receptionist', ctx);
    expect(inventory.tms).toContain('TM27');

    // Lower friendship to 0 and talk again -> can also receive TM21
    ctx.playerParty[0].friendship = 0;
    talkToNpc('goldenrod_dept_store_5f', 'dept_5f_receptionist', ctx);
    expect(inventory.tms).toContain('TM21');
    expect(inventory.tms).toContain('TM27');
  });

  it('all gym leaders and NPC gifts award their canonical TM/HM through the real router', () => {
    for (const g of NPC_GIFTS) {
      const { ctx, inventory } = makeCtx({
        flags: g.flags,
        friendship: g.friendship,
        keyItems: g.keyItems,
      });
      talkToNpc(g.mapId, g.npcId, ctx);
      expect(
        inventory.tms.map(normalizeTmId),
        `${g.mapId}/${g.npcId} should award ${g.code}`
      ).toContain(g.code);
    }
  });

  it('union of all verified obtainable sources covers all 56 obtainable TMs/HMs (57 minus TM09)', () => {
    const covered = new Set<string>([
      ...ITEM_BALLS.map((b) => b.code),
      ...NPC_GIFTS.map((g) => g.code),
      ...MART_STOCK.MART_GOLDENROD_5F_4,
      ...MART_STOCK.MART_CELADON_3F,
      'TM25', 'TM14', 'TM38',
      ...CELADON_PRIZE_TMS.map((t) => t.tmId),
    ]);
    const missing = ALL_57.filter((id) => !covered.has(id));
    expect(missing).toEqual(['TM09']);
  });
});
