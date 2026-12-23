/**
 * TMs can be sold, so no giver may hand a sold TM out again.
 * Every giver is talked to through the real router and NPC, the TM is sold through real Mart
 * clicks, and the giver is talked to again. Prices come from the original's item attributes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap, applyStoryRecoveryFlags } from '../../src/world/npcData';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** `; TMxx` label -> buy price, from data/items/attributes.asm. */
const PRICES = new Map<string, number>(
  [...read('scripts/pokecrystal_raw/pending/data__items__attributes.asm').matchAll(
    /^; ((?:TM|HM)\d\d)\s*\n\s*item_attribute\s+(\d+)/gm
  )].map((m) => [m[1], Number(m[2])])
);

interface Giver {
  map: string;
  npc: string;
  tm: string;
  flags?: string[];
  friendship?: number;
  coins?: number;
  keyItems?: string[];
  /** Other NPCs who could hand out the same TM afterwards. */
  then?: Array<[string, string]>;
}

const gym = (map: string, npc: string, tm: string, flags?: string[]): Giver => ({ map, npc, tm, flags });

const GIVERS: Giver[] = [
  gym('violet_gym', 'falkner', 'TM31'),
  gym('azalea_gym', 'bugsy', 'TM49'),
  gym('goldenrod_gym', 'whitney', 'TM45', ['whitney_defeated', 'whitney_calmed']),
  gym('ecruteak_gym', 'morty', 'TM30', ['beasts_awakened']),
  gym('cianwood_gym', 'leader_chuck', 'TM01'),
  gym('olivine_gym', 'leader_jasmine', 'TM23', ['amphy_cured']),
  gym('mahogany_gym', 'mahogany_gym_pryce_0', 'TM16'),
  gym('pewter_gym', 'pewter_gym_brock_0', 'TM34'),
  gym('vermilion_gym', 'vermilion_gym_surge', 'TM34', ['vermilion_gym_barrier_open']),
  gym('celadon_gym', 'celadon_gym_erika', 'TM19'),
  gym('fuchsia_gym', 'fuchsia_gym_janine', 'TM06'),
  gym('seafoam_gym', 'seafoam_gym_boy_0', 'TM38'),
  gym('viridian_gym', 'viridian_gym_blue_0', 'TM26'),
  { map: 'dragon_shrine', npc: 'dragon_elder', tm: 'TM24', flags: ['clair_defeated'], then: [['dragon_shrine', 'dragon_shrine_clair_3'], ['blackthorn_gym_1f', 'blackthorn_gym_1f_clair_0']] },
  { map: 'dragon_shrine', npc: 'dragon_shrine_clair_3', tm: 'TM24', flags: ['clair_conceded'], then: [['dragon_shrine', 'dragon_elder']] },
  { map: 'route_32', npc: 'route_32_roar_tm_guy', tm: 'TM05' },
  { map: 'ilex_forest', npc: 'headbutt_tutor', tm: 'TM02' },
  { map: 'route_34_ilex_forest_gate', npc: 'gate_teacher', tm: 'TM12' },
  { map: 'route_36', npc: 'hard_rock_guy', tm: 'TM08', flags: ['sudowoodo_cleared'] },
  { map: 'route_31', npc: 'r31_sleepy_man', tm: 'TM50', flags: ['EVENT_GOT_KENYA'], then: [['route_31', 'r31_mail_guy']] },
  { map: 'goldenrod_dept_store_5f', npc: 'dept_5f_receptionist', tm: 'TM27', friendship: 200 },
  { map: 'goldenrod_dept_store_5f', npc: 'dept_5f_receptionist', tm: 'TM21', friendship: 0 },
  { map: 'goldenrod_game_corner', npc: 'game_corner_tm_clerk', tm: 'TM25', coins: 500 },
  { map: 'radio_tower_3f', npc: 'radio_tower_3f_cooltrainer_f', tm: 'TM11', flags: ['radio_tower_liberated'] },
  { map: 'route_39_farmhouse', npc: 'farmer_wife', tm: 'TM13', flags: ['moomoo_healed'], then: [['route_39_farmhouse', 'dairy_farmer']] },
  { map: 'route_39_farmhouse', npc: 'dairy_farmer', tm: 'TM13', flags: ['moomoo_healed'], then: [['route_39_farmhouse', 'farmer_wife']] },
  { map: 'route_43_gate', npc: 'route_43_gate_officer_0', tm: 'TM36', flags: ['rocket_base_generator_cleared', 'EVENT_CLEARED_ROCKET_HIDEOUT'] },
  { map: 'lake_of_rage_hidden_power_house', npc: 'lake_of_rage_hidden_power_house_fisher_0', tm: 'TM10' },
  { map: 'route_27_sandstorm_house', npc: 'route_27_sandstorm_woman', tm: 'TM37' },
  { map: 'viridian_city', npc: 'viridian_city_dream_eater_fisher', tm: 'TM42' },
  { map: 'route_28_steel_wing_house', npc: 'route_28_celebrity', tm: 'TM47' },
  { map: 'mr_psychics_house', npc: 'mr_psychic', tm: 'TM29' },
  { map: 'celadon_mansion_roof_house', npc: 'celadon_mansion_storyteller', tm: 'TM03' },
  { map: 'route_16_fuchsia_speech_house', npc: 'route_16_recluse', tm: 'TM02' },
  { map: 'power_plant', npc: 'power_plant_manager', tm: 'TM07', keyItems: ['machine-part'], flags: ['EVENT_FOUND_MACHINE_PART'] },
];

function makeGame(g: Giver) {
  const inventory: BagInventory = {
    money: 0, badges: [], balls: {}, berries: {}, tms: [],
    items: g.coins ? { coins: g.coins } : {}, keyItems: [...(g.keyItems ?? [])],
  };
  const storyFlags = new Set<string>(g.flags ?? []);
  const ctx = {
    player: { direction: 'UP', x: 0, y: 0 },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    rivalName: 'SILVER',
    playerParty: [{ speciesId: 'cyndaquil', friendship: g.friendship ?? 70 }],
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    mapManager: { getCurrentMap: () => undefined },
    missionManager: { markGoalComplete: vi.fn(), checkStoryFlags: vi.fn(), completeMission: vi.fn(), getActiveMission: () => null },
    audioManager: { playSfx: vi.fn(), restoreOverworldBgm: vi.fn() },
    openDialogue: (_pages: string[], _speaker?: string, done?: () => void) => done?.(),
    openChoicePrompt: vi.fn(),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    buildTrainerTeamInstances: () => [{}],
    triggerBattle: (_foe: unknown, opts: { onVictory?: () => void }) => opts.onVictory?.(),
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, inventory, storyFlags, {
        markGoalComplete: vi.fn(), checkStoryFlags: vi.fn(),
      } as any),
  } as unknown as NpcInteractionContext;
  return { ctx, inventory, storyFlags };
}

const router = createDefaultNpcInteractionRouter();
const npcsByMap = createNpcsByMap();
function talk(map: string, npcId: string, ctx: NpcInteractionContext): void {
  const npc = (npcsByMap[map] ?? []).find((n) => n.id === npcId);
  if (!npc) throw new Error(`no NPC ${map}/${npcId}`);
  const data = JSON.parse(read(`public/assets/data/maps/${map}.json`));
  router.dispatch(npc, data, ctx);
}

const content = () => mockDoc.querySelector('#bag-content') as MockElement;
const press = (selector: string, root: MockElement = content()) => (root.querySelector(selector) as MockElement).click();
const sellRows = () => content().querySelectorAll('.mart-sell-row');
const rowFor = (id: string) => sellRows().find((r) => r.getAttribute('data-sell-id') === id);
const has = (inventory: BagInventory, tm: string) => inventory.tms.some((t) => t.startsWith(tm));

function openSell(inventory: BagInventory, martId?: string) {
  resetDefaultContainers(mockDoc);
  new BagAndMartUI('modal-container', inventory, [], vi.fn()).openMart(martId);
  press('.mart-mode-sell');
}
function sell(inventory: BagInventory, tm: string) {
  openSell(inventory);
  press('.mart-sell-btn', rowFor(tm));
  press('.mart-qty-plus');
  press('.mart-sell-confirm-btn');
}

describe('selling TMs', () => {
  beforeEach(() => resetDefaultContainers(mockDoc));

  const TMS = Array.from({ length: 50 }, (_, i) => `TM${String(i + 1).padStart(2, '0')}`);

  it.each(TMS)('%s sells once for half the original price', (tm) => {
    const price = PRICES.get(tm)!;
    expect(price).toBeGreaterThan(0);
    const { inventory } = makeGame({ map: '', npc: '', tm });
    inventory.tms = [tm];
    openSell(inventory);
    expect(rowFor(tm)!.querySelector('.mart-sell-price')!.textContent).toBe(`$${price / 2} each`);
    expect(rowFor(tm)!.querySelector('.mart-sell-name')!.textContent.startsWith(`${tm} `)).toBe(true);
    sell(inventory, tm);
    expect(inventory.tms).toEqual([]);
    expect(inventory.money).toBe(price / 2);
    expect(sellRows()).toHaveLength(0);
  });

  it('never lists HMs or the TM numbers Crystal does not have, and removes old spellings', () => {
    const { inventory } = makeGame({ map: '', npc: '', tm: 'TM12' });
    inventory.tms = ['HM01', 'HM01_CUT', 'HM07', 'TM54', 'TM73', 'TM99', 'TM12', 'TM12_SWEET_SCENT'];
    inventory.items = { TM07: 1 };
    openSell(inventory);
    expect(sellRows().map((r) => r.getAttribute('data-sell-id'))).toEqual(['TM12']);
    sell(inventory, 'TM12');
    expect(inventory.tms).toEqual(['HM01', 'HM01_CUT', 'HM07', 'TM54', 'TM73', 'TM99']);
  });
});

describe('a sold TM is never given again', () => {
  it.each(GIVERS)('$tm from $npc', (g) => {
    const { ctx, inventory } = makeGame(g);
    talk(g.map, g.npc, ctx);
    expect(has(inventory, g.tm), 'gift received').toBe(true);
    sell(inventory, g.tm);
    expect(has(inventory, g.tm)).toBe(false);
    for (const [map, npc] of [[g.map, g.npc], ...(g.then ?? []), [g.map, g.npc]]) {
      talk(map, npc, ctx);
      expect(has(inventory, g.tm), `again from ${npc}`).toBe(false);
    }
  });

  it('gives the 500-coin TM discount once, so selling back cannot pay for the next one', () => {
    const { ctx, inventory } = makeGame({
      map: '', npc: '', tm: 'TM25', coins: 500, flags: ['EVENT_GOT_COIN_CASE', 'EVENT_GAME_CORNER_STARTER_COINS'],
    });
    talk('goldenrod_game_corner', 'game_corner_tm_clerk', ctx);
    sell(inventory, 'TM25');
    expect(inventory.money).toBe(1000);
    talk('goldenrod_game_corner', 'game_corner_coin_clerk', ctx);
    expect([inventory.money, inventory.items.coins]).toEqual([0, 500]);
    talk('goldenrod_game_corner', 'game_corner_tm_clerk', ctx);
    expect(inventory.tms).toEqual([]);
    expect(inventory.items.coins).toBe(500);
  });

  it('covers every TM an original map script gives', () => {
    // Paid counters, which may sell the same TM again.
    const SHOPS = ['celadon_game_corner_prize_room', 'goldenrod_game_corner', 'celadon_dept_store_6f'];
    const codes: Record<string, string> = {};
    const names = read('tests/world/giveitemMapScriptParity.test.ts');
    for (const m of names.matchAll(/^ {2}(TM_[A-Z_]+): 'tm(\d\d)'/gm)) codes[m[1]] = `TM${m[2]}`;
    const given = new Set<string>();
    const rawDir = 'scripts/pokecrystal_raw';
    for (const file of fs.readdirSync(path.join(ROOT, rawDir)).filter((f) => /^maps__.*\.asm$/.test(f))) {
      const flat = file.slice(6, -4).toLowerCase();
      if (SHOPS.some((s) => s.replace(/_/g, '') === flat)) continue;
      for (const m of read(`${rawDir}/${file}`).matchAll(/^\s+(?:verbose)?giveitem\s+(TM_[A-Z_]+)/gm)) {
        given.add(codes[m[1]]);
      }
    }
    const covered = new Set(GIVERS.map((g) => g.tm));
    expect(given.size).toBeGreaterThan(20);
    expect([...given].filter((tm) => !covered.has(tm))).toEqual([]);
  });

  it('counts a save that already owns the TM as having received the gift', () => {
    const elder = GIVERS.find((g) => g.npc === 'dragon_shrine_clair_3')!;
    const clair = makeGame(elder);
    clair.inventory.tms = ['TM24'];
    applyStoryRecoveryFlags(clair.storyFlags, new Set(), clair.inventory);
    sell(clair.inventory, 'TM24');
    talk(elder.map, elder.npc, clair.ctx);
    expect(clair.inventory.tms).toEqual([]);

    const clerk = GIVERS.find((g) => g.npc === 'game_corner_tm_clerk')!;
    const corner = makeGame(clerk);
    corner.inventory.tms = ['TM25'];
    applyStoryRecoveryFlags(corner.storyFlags, new Set(), corner.inventory);
    talk(clerk.map, clerk.npc, corner.ctx);
    expect(corner.inventory.tms).toEqual(['TM25']);
    expect(corner.inventory.items.coins).toBe(500);
  });
});
