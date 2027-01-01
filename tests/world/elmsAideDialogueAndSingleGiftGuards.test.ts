import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BagInventory, MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { handleCeruleanGymMachinePart } from '../../src/world/interactions/CeruleanPowerPlantAndMistyInteractions';
import { bestowRainbowWing } from '../../src/world/interactions/TinTowerHoOhInteractions';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ELMS_LAB_ASM = read('scripts/pokecrystal_raw/maps__ElmsLab.asm');
const SLOWPOKE_WELL_ASM = read('scripts/pokecrystal_raw/maps__SlowpokeWellB1F.asm');
const KURTS_HOUSE_ASM = read('scripts/pokecrystal_raw/maps__KurtsHouse.asm');
const LAB_MAP: MapData = JSON.parse(read('public/assets/data/maps/elms_lab.json'));
const KURT_MAP: MapData = JSON.parse(read('public/assets/data/maps/kurts_house.json'));

let doc: MockDocument;
beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
});

const emptyBag = (): BagInventory => ({
  money: 0,
  badges: [],
  items: {},
  balls: {},
  berries: {},
  tms: [],
  keyItems: [],
});

function readAllDialogue(hud: OverworldHUD): string {
  const pages: string[] = [];
  for (let i = 0; i < 20 && hud.isDialogueOpen(); i++) {
    const el = doc.getElementById('dialogue-text') as MockElement | null;
    if (el?.innerText) pages.push(el.innerText);
    hud.advanceDialogue();
  }
  return pages.join('\n');
}

function makeGiftCtx(flags: string[], beaten: string[], inventory: BagInventory) {
  const storyFlags = new Set(flags);
  const defeatedTrainers = new Set(beaten);
  const open = (_p: unknown, _s?: unknown, done?: () => void) => done?.();
  return {
    player: { x: 0, y: 0, direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    playerParty: [PokemonFactory.create('cyndaquil', 5)],
    inventory,
    storyFlags,
    defeatedTrainers,
    npcsByMap: createNpcsByMap(),
    missionManager: { checkStoryFlags: vi.fn(), markGoalComplete: vi.fn(), completeMission: vi.fn() },
    openDialogue: open,
    openChoiceDialogue: (_p: unknown, _s: unknown, answer: (c: 'YES') => void) => answer('YES'),
    overworldHUD: { openDialogue: open, showToast: vi.fn() },
    mapManager: { getCurrentMap: () => null },
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    openKurtCraftingModal: vi.fn(),
    audioManager: { playSfx: vi.fn() },
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, inventory, storyFlags, {
        markGoalComplete: vi.fn(),
        checkStoryFlags: vi.fn(),
        completeMission: vi.fn(),
      } as any),
  } as unknown as NpcInteractionContext;
}

const allNpcs = () => Object.values(createNpcsByMap()).flat();
const npcById = (id: string) => {
  const npc = allNpcs().find((n) => n.id === id);
  if (!npc) throw new Error(`Missing NPC ${id}`);
  return npc;
};
const talk = (id: string) => (ctx: NpcInteractionContext) => {
  expect(createDefaultNpcInteractionRouter().dispatch(npcById(id), LAB_MAP, ctx)).toBe(true);
};
const beat = (trainerId: string) => (ctx: NpcInteractionContext) => {
  const trainer = allNpcs().find((n) => n.trainerId === trainerId);
  if (!trainer) throw new Error(`Missing trainer ${trainerId}`);
  OverworldTrainerSightAndTourController.handleTrainerDefeatRewards(trainer, ctx as any);
};

describe("Elm's aide talking dialogue (maps__ElmsLab.asm ElmsAideScript)", () => {
  it('verifies original ElmsAideScript branch order in scripts/pokecrystal_raw/', () => {
    expect(ELMS_LAB_ASM).toMatch(
      /ElmsAideScript:[\s\S]*?EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE[\s\S]*?iftrue AideScript_AfterTheft[\s\S]*?EVENT_GAVE_MYSTERY_EGG_TO_ELM[\s\S]*?iftrue AideScript_ExplainBalls[\s\S]*?EVENT_GOT_MYSTERY_EGG_FROM_MR_POKEMON[\s\S]*?iftrue AideScript_TheftTestimony[\s\S]*?writetext AideText_AlwaysBusy/
    );
  });

  const CASES: Array<{ label: string; flags: string[]; expected: string[]; unexpected: string[] }> = [
    {
      label: 'default (before Mystery Egg)',
      flags: [],
      expected: ["There are only two of us, so we're always busy."],
      unexpected: ['loud noise outside', 'Throw POKé BALLS'],
    },
    {
      label: 'Mystery Egg received (EVENT_GOT_MYSTERY_EGG_FROM_MR_POKEMON)',
      flags: ['EVENT_GOT_MYSTERY_EGG_FROM_MR_POKEMON'],
      expected: ['There was a loud noise outside…', 'someone stole a POKéMON', 'turns bad itself.'],
      unexpected: ['Throw POKé BALLS'],
    },
    {
      label: 'Mystery Egg received (HAS_MYSTERY_EGG)',
      flags: ['HAS_MYSTERY_EGG'],
      expected: ['There was a loud noise outside…', 'someone stole a POKéMON'],
      unexpected: ['Throw POKé BALLS'],
    },
    {
      label: 'Mystery Egg received (mystery_egg_received)',
      flags: ['mystery_egg_received'],
      expected: ['There was a loud noise outside…', 'someone stole a POKéMON'],
      unexpected: ['Throw POKé BALLS'],
    },
    {
      label: 'Mystery Egg delivered (EVENT_GAVE_MYSTERY_EGG_TO_ELM)',
      flags: ['HAS_MYSTERY_EGG', 'EVENT_GAVE_MYSTERY_EGG_TO_ELM'],
      expected: ['To add to your POKéDEX, you have to catch POKéMON.', 'Throw POKé BALLS at wild POKéMON to get them.'],
      unexpected: ['loud noise outside', 'stolen POKéMON'],
    },
    {
      label: 'Togepi Egg received (EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE)',
      flags: ['EVENT_GAVE_MYSTERY_EGG_TO_ELM', 'EVENT_GOT_TOGEPI_EGG_FROM_ELMS_AIDE'],
      expected: ['…sigh… That stolen POKéMON.', 'turns bad itself.'],
      unexpected: ['Throw POKé BALLS', 'loud noise outside'],
    },
    {
      label: 'Togepi Egg received (togepi_egg_received)',
      flags: ['EVENT_GAVE_MYSTERY_EGG_TO_ELM', 'togepi_egg_received'],
      expected: ['…sigh… That stolen POKéMON.', 'turns bad itself.'],
      unexpected: ['Throw POKé BALLS', 'loud noise outside'],
    },
  ];

  it.each(CASES)('shows the original lines for: $label', ({ flags, expected, unexpected }) => {
    const hud = new OverworldHUD('overworld-hud-container', {});
    const ctx = makeGiftCtx(flags, [], emptyBag());
    (ctx as any).openDialogue = (pages: string[], speaker?: string, onComplete?: () => void) =>
      hud.openDialogue(pages, speaker, onComplete);

    const aide = npcById('elm_aide');
    expect(createDefaultNpcInteractionRouter().dispatch(aide, LAB_MAP, ctx)).toBe(true);
    const spoken = readAllDialogue(hud);
    for (const line of expected) expect(spoken).toContain(line);
    for (const line of unexpected) expect(spoken).not.toContain(line);
  });
});

describe("Slowpoke Well victory Lure Ball duplicate guard", () => {
  it('verifies original SlowpokeWellB1F warps to KurtsHouse where LURE_BALL is given', () => {
    expect(SLOWPOKE_WELL_ASM).toContain('warp KURTS_HOUSE, 3, 3');
    expect(SLOWPOKE_WELL_ASM).not.toContain('LURE_BALL');
    expect(KURTS_HOUSE_ASM).toMatch(/\.ClearedSlowpokeWell:[\s\S]*?verbosegiveitem LURE_BALL[\s\S]*?setevent EVENT_KURT_GAVE_YOU_LURE_BALL/);
  });

  function makeWellVictoryCtx(flags: string[], inventory: BagInventory) {
    const storyFlags = new Set(flags);
    const defeatedTrainers = new Set<string>();
    return {
      ctx: {
        defeatedTrainers,
        storyFlags,
        npcsByMap: createNpcsByMap(),
        missionManager: { checkStoryFlags: vi.fn(), markGoalComplete: vi.fn(), completeMission: vi.fn() },
        overworldHUD: {
          openDialogue: (_p: string[], _s: string, cb?: () => void) => cb?.(),
          playFieldRestAnimation: (cb: () => void) => cb(),
          updateRouteName: vi.fn(),
          showToast: vi.fn(),
        },
        healPlayerParty: vi.fn(),
        mapManager: { setCurrentMap: () => KURT_MAP },
        player: { x: 5, y: 3, targetX: 5, targetY: 3, renderX: 5, renderY: 3, direction: 'UP' },
        overworldRenderer: { renderMap: vi.fn() },
        lookupMap: {},
        syncMapOverworldItems: vi.fn(),
        audioManager: { playMapBgm: vi.fn() },
        inventory,
        playerName: 'GOLD',
        saveCurrentGame: vi.fn(),
      } as any,
      storyFlags,
    };
  }

  it('gives one Lure Ball when EVENT_KURT_GAVE_YOU_LURE_BALL is unset, and zero when already set', () => {
    const firstInv = emptyBag();
    const first = makeWellVictoryCtx([], firstInv);
    OverworldTrainerSightAndTourController.completeSlowpokeWellProtonVictory(first.ctx);
    expect(firstInv.balls).toEqual({ 'lure-ball': 1 });
    expect(first.storyFlags.has('EVENT_KURT_GAVE_YOU_LURE_BALL')).toBe(true);

    // Triggering victory a second time (or after already receiving Lure Ball) must NOT duplicate it.
    OverworldTrainerSightAndTourController.completeSlowpokeWellProtonVictory(first.ctx);
    expect(firstInv.balls).toEqual({ 'lure-ball': 1 });

    const preOwnedInv = emptyBag();
    const preOwned = makeWellVictoryCtx(['EVENT_KURT_GAVE_YOU_LURE_BALL'], preOwnedInv);
    OverworldTrainerSightAndTourController.completeSlowpokeWellProtonVictory(preOwned.ctx);
    expect(preOwnedInv.balls).toEqual({});
  });
});

describe('every one-time gift grants once, sets its flag, and never grants twice', () => {
  const ONE_TIME_GIFTS: Array<{
    name: string;
    give: (ctx: NpcInteractionContext) => void;
    expectedFlag: string;
    snapshot: (inv: BagInventory) => string[];
    flags?: string[];
    beaten?: string[];
  }> = [
    {
      name: 'Alan Fire Stone',
      give: beat('schoolboy_alan'),
      expectedFlag: 'ALAN_GAVE_FIRE_STONE',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Gina Leaf Stone',
      give: beat('picnicker_gina'),
      expectedFlag: 'GINA_GAVE_LEAF_STONE',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Dana Thunder Stone',
      give: beat('lass_dana'),
      expectedFlag: 'DANA_GAVE_THUNDERSTONE',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Tully Water Stone',
      give: beat('fisher_tully'),
      expectedFlag: 'TULLY_GAVE_WATER_STONE',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Kate Soft Sand (defeat)',
      give: beat('cooltrainer_kate'),
      expectedFlag: 'KATE_DEFEATED_REWARD',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Kate Soft Sand (talk)',
      give: talk('cooltrainer_kate'),
      expectedFlag: 'EVENT_GOT_SOFT_SAND_FROM_KATE',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
      beaten: ['cooltrainer_kate'],
    },
    {
      name: "Slowpoke Well explorer King's Rock",
      give: talk('well_guide'),
      expectedFlag: 'GOT_KINGS_ROCK_IN_SLOWPOKE_WELL',
      snapshot: (inv) => Object.entries(inv.items).map(([k, n]) => `items:${k}:${n}`),
    },
    {
      name: 'Kurt Lure Ball (house)',
      give: talk('kurt_house_kurt'),
      expectedFlag: 'EVENT_KURT_GAVE_YOU_LURE_BALL',
      snapshot: (inv) => Object.entries(inv.balls).map(([k, n]) => `balls:${k}:${n}`),
      flags: ['slowpoke_well_cleared'],
    },
    {
      name: 'Power Plant Manager TM07',
      give: talk('power_plant_manager'),
      expectedFlag: 'EVENT_RESTORED_POWER_TO_KANTO',
      snapshot: (inv) => inv.tms.map((k) => `tms:${k}`),
      flags: ['EVENT_FOUND_MACHINE_PART'],
    },
    {
      name: 'Lavender EXPN Card',
      give: talk('lavender_radio_tower_director'),
      expectedFlag: 'EVENT_GOT_EXPN_CARD',
      snapshot: (inv) => (inv.keyItems ?? []).map((k) => `keyItems:${k}`),
      flags: ['EVENT_RESTORED_POWER_TO_KANTO', 'power_plant_restored'],
    },
    {
      name: 'Cerulean Gym Machine Part',
      give: (ctx) => { handleCeruleanGymMachinePart(ctx, 4, 8); },
      expectedFlag: 'EVENT_FOUND_MACHINE_PART_IN_CERULEAN_GYM',
      snapshot: (inv) => (inv.keyItems ?? []).map((k) => `keyItems:${k}`),
      flags: ['EVENT_DEFEATED_ROUTE24_GRUNT'],
    },
    {
      name: 'Tin Tower Rainbow Wing',
      give: (ctx) => { bestowRainbowWing(ctx, 'SAGE'); },
      expectedFlag: 'EVENT_GOT_RAINBOW_WING',
      snapshot: (inv) => (inv.keyItems ?? []).map((k) => `keyItems:${k}`),
    },
  ];

  it.each(ONE_TIME_GIFTS)('$name: gives once, sets $expectedFlag, never twice', (gift) => {
    const inventory = emptyBag();
    const ctx = makeGiftCtx(gift.flags ?? [], gift.beaten ?? [], inventory);

    gift.give(ctx);
    const afterFirst = gift.snapshot(inventory);
    expect(afterFirst).toHaveLength(1);
    expect(ctx.storyFlags.has(gift.expectedFlag)).toBe(true);

    gift.give(ctx);
    expect(gift.snapshot(inventory)).toEqual(afterFirst);
  });
});
