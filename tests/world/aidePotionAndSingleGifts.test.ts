import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BagInventory, MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { ELMS_AIDE_POTION_FLAG } from '../../src/world/interactions/ElmsLabAideInteractions';
import { handleCeruleanGymMachinePart } from '../../src/world/interactions/CeruleanPowerPlantAndMistyInteractions';
import { bestowRainbowWing } from '../../src/world/interactions/TinTowerHoOhInteractions';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { MapManager } from '../../src/world/MapManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { BagAndMartUI } from '../../src/ui/BagAndMartUI';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const LAB: MapData = JSON.parse(read('public/assets/data/maps/elms_lab.json'));
const ASM = read('scripts/pokecrystal_raw/maps__ElmsLab.asm');

let doc: MockDocument;
beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
});

const emptyBag = (): BagInventory => ({ money: 0, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [] });

/** Walks with a real arrow key through the real ticker, one tile. */
function labRig(flags: string[], startX: number) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const globals = globalThis as any;
  const previousWindow = globals.window;
  globals.window = { addEventListener: (t: string, fn: (e: unknown) => void) => (listeners[t] ??= []).push(fn) };
  const keys = new OverworldTouchAndKeyController({
    rootElement: { querySelector: () => null } as unknown as HTMLElement,
    isDialogueOpen: () => hud.isDialogueOpen(),
    isVisible: () => true,
  });
  keys.initDOM();
  globals.window = previousWindow;

  const mapManager = new MapManager();
  mapManager.registerMap(LAB);
  mapManager.setCurrentMap('elms_lab');
  const npcsByMap = createNpcsByMap();
  const player = {
    id: 'player', x: startX, y: 7, gridX: startX, gridY: 7, renderX: startX, renderY: 7, targetX: startX, targetY: 7,
    direction: 'DOWN', isMoving: false, progress: 0, speed: 4, spriteType: 'boy', isPlayer: true,
  };
  const noop = () => {};
  const inventory = emptyBag();
  const storyFlags = new Set(flags);
  const saveCurrentGame = vi.fn();
  const ctx = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    player, mapManager, npcsByMap, inventory, storyFlags, saveCurrentGame,
    playerName: 'GOLD',
    playerParty: [] as unknown[],
    gameClock: { tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }), getTimeOfDay: () => 'DAY' },
    overworldRenderer: {
      updateAmbientLighting: noop, spawnGrassRustle: noop, updateCamera: noop,
      updatePlayerSprite: noop, updateNpcSprites: noop,
    },
    overworldHUD: {
      getHeldDirection: () => keys.getHeldDirection(), consumePendingTouchTurnDirection: () => null,
      setPlayerDirection: noop, isDialogueOpen: () => hud.isDialogueOpen(), showToast: noop,
      openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    },
    getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
    populateWorldNpcs: noop, handleMapTransition: noop, addPlayTimeDelta: noop,
    overworldItemManager: { isSolidObstacle: () => false, isBlockingTile: () => false, hasItemAt: () => false },
    itemfinderHUD: { isActive: () => false },
    dayCareManager: { onStepTaken: () => 1 },
    seenSpecies: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    roamingManager: { getActiveRoamerOnRoute: () => undefined },
    bugContestManager: { state: { isActive: false } },
    executeWarpTransition: noop,
  };
  const key = (type: 'keydown' | 'keyup') =>
    listeners[type].forEach((fn) => fn({ code: 'ArrowDown', key: 'ArrowDown', repeat: false, preventDefault: noop }));
  const stepDown = () => {
    key('keydown');
    OverworldTickerCoordinator.updateOverworldTick(0.01, ctx as any);
    key('keyup');
    for (let i = 0; i < 20 && player.isMoving; i++) OverworldTickerCoordinator.updateOverworldTick(0.1, ctx as any);
  };
  const readDialogue = () => {
    const seen: string[] = [];
    for (let i = 0; i < 40 && hud.isDialogueOpen(); i++) {
      hud.advanceDialogue();
      seen.push((doc.getElementById('dialogue-text') as MockElement | null)?.innerText ?? '');
    }
    return seen.join('\n');
  };
  const aide = npcsByMap.elms_lab.find((n) => n.id === 'elm_aide')!;
  return { player, inventory, storyFlags, saveCurrentGame, hud, stepDown, readDialogue, aide, ctx };
}

describe("Elm's aide gives the POTION (maps__ElmsLab.asm AideScript_GivePotion)", () => {
  it('matches the original coordinates, item and lines', () => {
    expect(ASM).toContain('coord_event  4,  8, SCENE_ELMSLAB_AIDE_GIVES_POTION, AideScript_WalkPotion1');
    expect(ASM).toContain('coord_event  5,  8, SCENE_ELMSLAB_AIDE_GIVES_POTION, AideScript_WalkPotion2');
    expect(ASM).toMatch(/AideScript_GivePotion:[\s\S]*?verbosegiveitem POTION/);
    expect(ASM).toContain('text "<PLAY_G>, I want"');
    expect(ASM).toContain('text "There are only two"');
  });

  it("gets the player's current name from the live game's step context", () => {
    expect(read('src/main.ts')).toMatch(/const getTickerContext[\s\S]{0,300}cachedTickerContext\.playerName = playerName/);
  });

  it.each([4, 5])('walking onto (%i, 8) with a starter gives one POTION, once', async (x) => {
    vi.useFakeTimers();
    try {
      const rig = labRig(['starter_chosen'], x);
      rig.stepDown();
      expect([rig.player.x, rig.player.y]).toEqual([x, 8]);
      // Aide begins walking from (2, 9) instead of teleporting straight to (x, 9).
      expect(rig.aide.x).toBeLessThan(x);
      await vi.advanceTimersByTimeAsync((x - 2) * 250);
      expect([rig.aide.x, rig.aide.y, rig.aide.direction]).toEqual([x, 9, 'UP']);
      expect(rig.inventory.items).toEqual({ potion: 1 });
      expect(rig.storyFlags.has(ELMS_AIDE_POTION_FLAG)).toBe(true);
      const spoken = rig.readDialogue();
      expect(spoken).toContain('GOLD, I want you to have this for your errand.');
      expect(spoken).toContain("There are only two of us, so we're always busy.");
      expect(rig.hud.isDialogueOpen()).toBe(false);
      await vi.advanceTimersByTimeAsync((x - 2) * 250);
      expect([rig.aide.x, rig.aide.y]).toEqual([2, 9]);
      expect(rig.saveCurrentGame).toHaveBeenCalled();

      // Back up and down again
      Object.assign(rig.player, { y: 7, gridY: 7, targetY: 7, renderY: 7 });
      rig.stepDown();
      await vi.advanceTimersByTimeAsync(1500);
      expect(rig.player.y).toBe(8);
      expect(rig.inventory.items).toEqual({ potion: 1 });
      expect(rig.hud.isDialogueOpen()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['before choosing a starter', [] as string[]],
    ['after the Mystery Egg was delivered (the scene is replaced)', ['starter_chosen', 'EVENT_GAVE_MYSTERY_EGG_TO_ELM']],
  ])('gives nothing %s', (_label, flags) => {
    const rig = labRig(flags, 4);
    rig.stepDown();
    expect(rig.player.y).toBe(8);
    expect(rig.inventory.items).toEqual({});
    expect(rig.hud.isDialogueOpen()).toBe(false);
  });
});

// ---------------------------------------------------------------------------

function giftCtx(flags: string[], beaten: string[], inventory: BagInventory) {
  const storyFlags = new Set(flags);
  const defeatedTrainers = new Set(beaten);
  const open = (_p: unknown, _s?: unknown, done?: () => void) => done?.();
  return {
    player: { x: 0, y: 0, direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    playerParty: [PokemonFactory.create('cyndaquil', 5)],
    inventory, storyFlags, defeatedTrainers,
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
        markGoalComplete: vi.fn(), checkStoryFlags: vi.fn(), completeMission: vi.fn(),
      } as any),
  } as unknown as NpcInteractionContext;
}

const allNpcs = () => Object.values(createNpcsByMap()).flat();
const npcById = (id: string) => {
  const npc = allNpcs().find((n) => n.id === id);
  if (!npc) throw new Error(`no NPC ${id}`);
  return npc;
};
const talk = (id: string) => (ctx: NpcInteractionContext) => {
  expect(createDefaultNpcInteractionRouter().dispatch(npcById(id), LAB, ctx)).toBe(true);
};
const beat = (trainerId: string) => (ctx: NpcInteractionContext) => {
  const trainer = allNpcs().find((n) => n.trainerId === trainerId);
  if (!trainer) throw new Error(`no trainer ${trainerId}`);
  OverworldTrainerSightAndTourController.handleTrainerDefeatRewards(trainer, ctx as any);
};

interface Gift {
  name: string;
  give: (ctx: NpcInteractionContext) => void;
  pocket: 'items' | 'balls' | 'tms' | 'keyItems';
  key: string;
  shown: RegExp;
  tab?: 'ITEMS' | 'BALLS' | 'TMS';
  flags?: string[];
  beaten?: string[];
}

const GIFTS: Gift[] = [
  { name: 'Alan fire stone', give: beat('schoolboy_alan'), pocket: 'items', key: 'fire-stone', shown: /Fire Stone/ },
  { name: 'Gina leaf stone', give: beat('picnicker_gina'), pocket: 'items', key: 'leaf-stone', shown: /Leaf Stone/ },
  { name: 'Dana thunderstone', give: beat('lass_dana'), pocket: 'items', key: 'thunder-stone', shown: /Thunder Stone/ },
  { name: 'Tully water stone', give: beat('fisher_tully'), pocket: 'items', key: 'water-stone', shown: /Water Stone/ },
  { name: 'Kate on defeat', give: beat('cooltrainer_kate'), pocket: 'items', key: 'soft_sand', shown: /Soft Sand/ },
  { name: 'Kate on talk', give: talk('cooltrainer_kate'), pocket: 'items', key: 'soft-sand', shown: /Soft Sand/, beaten: ['cooltrainer_kate'] },
  { name: "Cavern explorer King's Rock", give: talk('well_guide'), pocket: 'items', key: 'kings-rock', shown: /King's Rock/ },
  { name: 'Well victory Lure Ball', give: talk('well_kurt'), pocket: 'balls', key: 'lure-ball', shown: /Lure Ball/i, tab: 'BALLS', beaten: ['executive_proton'] },
  { name: 'Power Plant TM07', give: talk('power_plant_manager'), pocket: 'tms', key: 'TM07', shown: /TM07/, tab: 'TMS', flags: ['EVENT_FOUND_MACHINE_PART'] },
  { name: 'Lavender EXPN Card', give: talk('lavender_radio_tower_director'), pocket: 'keyItems', key: 'expn-card', shown: /EXPN Card/i, flags: ['EVENT_RESTORED_POWER_TO_KANTO', 'power_plant_restored'] },
  {
    name: 'Cerulean Gym Machine Part',
    give: (ctx) => expect(handleCeruleanGymMachinePart(ctx, 4, 8)).toBe(true),
    pocket: 'keyItems', key: 'machine-part', shown: /Machine Part/i, flags: ['EVENT_DEFEATED_ROUTE24_GRUNT'],
  },
  {
    name: 'Tin Tower Rainbow Wing',
    give: (ctx) => expect(bestowRainbowWing(ctx, 'SAGE')).toBe(true),
    pocket: 'keyItems', key: 'RAINBOW WING', shown: /Rainbow Wing/i,
  },
];

function bagCards(inventory: BagInventory, tab: 'ITEMS' | 'BALLS' | 'TMS', shown: RegExp): string[] {
  resetDefaultContainers(doc);
  const ui = new BagAndMartUI('modal-container', inventory, [], vi.fn());
  ui.open(tab);
  const content = doc.querySelector('#bag-content') as MockElement;
  const textOf = (el: MockElement): string =>
    `${el.textContent ?? ''} ${el.innerHTML ?? ''} ${el.children.map(textOf).join(' ')}`;
  return content.children.map(textOf).filter((t) => shown.test(t));
}

describe('every gift that was stored twice is now stored once', () => {
  it.each(GIFTS)('$name: one $pocket entry ($key), one Bag row', (gift) => {
    const inventory = emptyBag();
    gift.give(giftCtx(gift.flags ?? [], gift.beaten ?? [], inventory));

    const stored = [
      ...Object.entries(inventory.items).map(([k, n]) => `items:${k}:${n}`),
      ...Object.entries(inventory.balls).map(([k, n]) => `balls:${k}:${n}`),
      ...inventory.tms.map((k) => `tms:${k}:1`),
      ...(inventory.keyItems ?? []).map((k) => `keyItems:${k}:1`),
    ];
    expect(stored).toEqual([`${gift.pocket}:${gift.key}:1`]);

    const cards = bagCards(inventory, gift.tab ?? 'ITEMS', gift.shown);
    expect(cards).toHaveLength(1);
    expect(cards[0]).not.toMatch(/x2\b/);
  });

  it('gives one Lure Ball in total across the well victory and Kurt at home', () => {
    const inventory = emptyBag();
    const ctx = giftCtx(['EVENT_KURT_LEFT_FOR_WELL'], ['executive_proton'], inventory);
    talk('well_kurt')(ctx);
    const kurt = (createNpcsByMap().kurts_house ?? []).find((n) => /kurt/i.test(n.id))!;
    createDefaultNpcInteractionRouter().dispatch(kurt, LAB, ctx);
    expect(inventory.balls).toEqual({ 'lure-ball': 1 });
  });

  it('does not add a second Rainbow Wing after the Radio Tower one', () => {
    const inventory = emptyBag();
    const ctx = giftCtx([], [], inventory);
    ctx.addOverworldItemToInventory!('rainbow-wing');
    bestowRainbowWing(ctx, 'SAGE');
    expect(inventory.keyItems).toEqual(['rainbow-wing']);
  });

  it('leaves what old saves already hold', () => {
    const inventory = { ...emptyBag(), items: { fire_stone: 1, 'fire-stone': 1 } };
    beat('schoolboy_alan')(giftCtx([], [], inventory));
    expect(inventory.items).toEqual({ fire_stone: 1, 'fire-stone': 2 });
  });
});

// ---------------------------------------------------------------------------

const WRITE = new RegExp(
  [
    String.raw`inventory\??\.(?:items|balls|berries)!?(?:\.(\w+)|\[['"]([\w-]+)['"]\])\s*=(?!=)`,
    String.raw`(?:inventory\??\.(?:keyItems|tms)|inv\.items)!?\.(?:push\(['"]([^'"]+)['"]|(rainbow_wing)\s*=(?!=))`,
    String.raw`addOverworldItemToInventory\??\.?\(['"]([\w-]+)['"]`,
  ].join('|')
);

/**
 * Two writes of one item (any spelling, any pocket) within a few lines of each other.
 * Not counted: either/or branches (an `else` between them), and TMs/HMs pushed twice
 * into the duplicate-free TM list.
 */
function doubleWrites(source: string): string[] {
  const lines = source.split('\n');
  const writes: { id: string; line: number; tmSet: boolean }[] = [];
  lines.forEach((text, line) => {
    const m = text.match(WRITE);
    if (!m) return;
    const id = m.slice(1).find(Boolean)!.toLowerCase().replace(/[^a-z0-9]/g, '');
    writes.push({ id, line, tmSet: /^(tm|hm)\d+$/.test(id) && /tms\.push|addOverworldItemToInventory/.test(text) });
  });
  return writes
    .filter((w, i) =>
      writes.slice(0, i).some(
        (p) =>
          p.id === w.id &&
          w.line - p.line <= 8 &&
          !(p.tmSet && w.tmSet) &&
          !lines.slice(p.line + 1, w.line).some((l) => /\belse\b/.test(l))
      )
    )
    .map((w) => `${w.id} at line ${w.line + 1}`);
}

describe('scan: no gift in src/world writes two keys', () => {
  const files = (dir: string): string[] =>
    fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(`${dir}/${e.name}`) : e.name.endsWith('.ts') ? [`${dir}/${e.name}`] : []
    );

  it('recognises the old shapes', () => {
    expect(doubleWrites("inventory.items['a-b'] = 1;\ninventory.items['a_b'] = 1;")).toHaveLength(1);
    expect(doubleWrites("ctx.inventory.keyItems.push('expn-card');\nctx.inventory.items['expn-card'] = 1;")).toHaveLength(1);
    expect(doubleWrites("ctx.inventory.items['m_b'] = 1;\nctx.inventory.balls['m_b'] = 1;")).toHaveLength(1);
  });

  it('finds none', () => {
    expect(files('src/world').flatMap((f) => doubleWrites(read(f)).map((d) => `${f}: ${d}`))).toEqual([]);
  });
});
