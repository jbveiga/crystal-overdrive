/**
 * Player-path verification for OPEN_ITEMS (a)–(d) against scripts/pokecrystal_raw/:
 *  (a) Single dragon_elder / DRAGON_ELDER_EVENT handler (dead duplicate removed).
 *  (b) Misty & Sabrina give no TMs in Crystal; TM03 comes from Celadon Mansion Roof House,
 *      TM29 comes from Mr. Psychic.
 *  (c) Kurt's Lure Ball: original gives it in Kurt's House, not in Slowpoke Well.
 *      Verifies live path warps to Kurt's House; documents router path pinned by aidePotionAndSingleGifts.test.ts.
 *  (d) Using Escape Rope from the Bag inside Kabuto Chamber opens the hidden wall
 *      (SpecialKabutoChamber); the other 3 Ruins of Alph chambers do not.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { getMidToLateJohtoQuestInteractions } from '../../src/world/interactions/MidToLateJohtoQuestInteractions';
import { getBlackthornGymAndDragonDenInteractions } from '../../src/world/interactions/BlackthornGymAndDragonDenInteractions';
import { OverworldTrainerSightAndTourController as TST } from '../../src/world/OverworldTrainerSightAndTourController';
import { OverworldWarpAndMapTransitionController as Warps } from '../../src/world/OverworldWarpAndMapTransitionController';
import { prepareEscapeRope } from '../../src/world/escapeRope';
import { resolveWarpTransition } from '../../src/world/map/MapClassificationAndWarpRules';
import { setDigWarp } from '../../src/core/digWarp';
import { createNpcsByMap } from '../../src/world/npcData';
import type { MapData, WarpEvent } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const loadMap = (id: string) => JSON.parse(read(`public/assets/data/maps/${id}.json`)) as MapData;

function makeNpcCtx(overrides: Partial<NpcInteractionContext> = {}): {
  ctx: NpcInteractionContext;
  inventory: BagInventory;
  storyFlags: Set<string>;
  defeatedTrainers: Set<string>;
  dialogues: string[][];
} {
  const inventory: BagInventory = {
    money: 0,
    badges: [],
    balls: {},
    berries: {},
    items: {},
    keyItems: [],
    tms: [],
  };
  const storyFlags = new Set<string>();
  const defeatedTrainers = new Set<string>();
  const dialogues: string[][] = [];

  const ctx: any = {
    player: { x: 0, y: 0, direction: 'UP' },
    playerName: 'GOLD',
    playerParty: [],
    inventory,
    storyFlags,
    defeatedTrainers,
    npcsByMap: {},
    getOppositeDirection: () => 'DOWN',
    mapManager: { getCurrentMap: () => undefined },
    missionManager: { checkStoryFlags: vi.fn(), completeMission: vi.fn(), markGoalComplete: vi.fn() },
    audioManager: { playSfx: vi.fn(), playBattleBgm: vi.fn(), playMapBgm: vi.fn() },
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      dialogues.push(pages);
      done?.();
    },
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    addOverworldItemToInventory: (id: string) => {
      if (/^tm\d\d$/i.test(id)) {
        const up = id.toUpperCase();
        if (!inventory.tms.includes(up)) inventory.tms.push(up);
      } else {
        inventory.items[id] = ((inventory.items as Record<string, number>)[id] || 0) + 1;
      }
    },
    buildTrainerTeamInstances: () => [{}],
    triggerBattle: (_foe: unknown, opts: any) => {
      opts.onVictory?.();
      opts.onBattleEnd?.({ winner: 'PLAYER' });
    },
    ...overrides,
  };
  return { ctx: ctx as NpcInteractionContext, inventory, storyFlags, defeatedTrainers, dialogues };
}

describe('(a) single dragon_elder / DRAGON_ELDER_EVENT handler', () => {
  it('removes the dead duplicate from MidToLateJohtoQuestInteractions and keeps one in BlackthornGymAndDragonDenInteractions', () => {
    const mid = getMidToLateJohtoQuestInteractions();
    const midHits = mid.filter(
      (r) => r.npcIds?.includes('dragon_elder') || r.actions?.includes('DRAGON_ELDER_EVENT')
    );
    expect(midHits).toEqual([]);

    const blackthorn = getBlackthornGymAndDragonDenInteractions();
    const btHits = blackthorn.filter(
      (r) => r.npcIds?.includes('dragon_elder') || r.actions?.includes('DRAGON_ELDER_EVENT')
    );
    expect(btHits).toHaveLength(1);
  });

  it('routes dragon_elder through Blackthorn handler without granting an uncanonical Master Ball', () => {
    const router = createDefaultNpcInteractionRouter();
    const npcsByMap = createNpcsByMap();
    const elder = npcsByMap.dragon_shrine.find((n) => n.id === 'dragon_elder')!;
    const map = loadMap('dragon_shrine');
    const { ctx, inventory, storyFlags } = makeNpcCtx();
    storyFlags.add('clair_defeated');

    expect(router.dispatch(elder, map, ctx)).toBe(true);
    expect(storyFlags.has('dragon_elder_quiz_passed')).toBe(true);
    expect(inventory.badges).toContain('rising');
    expect(inventory.tms).toContain('TM24');
    // Dead duplicate in MidToLateJohtoQuestInteractions used to add 'master-ball' directly.
    expect((inventory.items as Record<string, number>)['master-ball']).toBeUndefined();
    expect(ctx.playerParty[0]?.speciesId).toBe('dratini');
    expect(ctx.playerParty[0]?.level).toBe(15);
    expect(ctx.playerParty[0]?.moves.map((m: any) => m.moveId ?? m.id)).toContain('extremespeed');
  });
});

describe('(b) Misty & Sabrina TMs vs. original scripts', () => {
  it('matches original asm: CeruleanGym & SaffronGym give no TMs; TM03 & TM29 come from gift houses', () => {
    expect(read('scripts/pokecrystal_raw/maps__CeruleanGym.asm')).not.toMatch(/giveitem\s+TM_/);
    expect(read('scripts/pokecrystal_raw/maps__SaffronGym.asm')).not.toMatch(/giveitem\s+TM_/);
    expect(read('scripts/pokecrystal_raw/maps__CeladonMansionRoofHouse.asm')).toMatch(/verbosegiveitem\s+TM_CURSE/);
    expect(read('scripts/pokecrystal_raw/maps__MrPsychicsHouse.asm')).toMatch(/verbosegiveitem\s+TM_PSYCHIC_M/);
  });

  const CASES = [
    { map: 'cerulean_gym', npc: 'cerulean_gym_misty', badge: 'cascade', tms: [] as string[] },
    { map: 'saffron_gym', npc: 'saffron_gym_sabrina', badge: 'marsh', tms: [] as string[] },
    { map: 'celadon_mansion_roof_house', npc: 'celadon_mansion_storyteller', badge: null, tms: ['TM03'] },
    { map: 'mr_psychics_house', npc: 'mr_psychic', badge: null, tms: ['TM29'] },
  ];

  it.each(CASES)('$map/$npc grants badge=$badge tms=$tms (shown in Bag TM pocket)', async (c) => {
    const router = createDefaultNpcInteractionRouter();
    const npc = createNpcsByMap()[c.map].find((n) => n.id === c.npc)!;
    const { ctx, inventory } = makeNpcCtx();

    expect(router.dispatch(npc, loadMap(c.map), ctx)).toBe(true);
    expect(inventory.badges).toEqual(c.badge ? [c.badge] : []);
    expect(inventory.tms).toEqual(c.tms);

    resetDefaultContainers(mockDoc);
    new BagAndMartUI('modal-container', inventory, [], vi.fn()).open();
    (mockDoc.querySelector('#tab-tms') as MockElement).click();
    await new Promise((r) => setTimeout(r, 0));
    const shown = [...new Set([...((mockDoc.querySelector('#bag-content') as MockElement).innerHTML).matchAll(/TM\d\d/g)].map((m) => m[0]))].sort();
    expect(shown).toEqual(c.tms);
  });
});

describe("(c) Kurt's Lure Ball timing vs. original scripts", () => {
  it('original gives LURE_BALL in KurtsHouse, not in SlowpokeWellB1F', () => {
    expect(read('scripts/pokecrystal_raw/maps__SlowpokeWellB1F.asm')).not.toContain('LURE_BALL');
    expect(read('scripts/pokecrystal_raw/maps__SlowpokeWellB1F.asm')).toContain('warp KURTS_HOUSE, 3, 3');
    expect(read('scripts/pokecrystal_raw/maps__KurtsHouse.asm')).toMatch(/\.ClearedSlowpokeWell:[\s\S]*?verbosegiveitem\s+LURE_BALL/);
  });

  it('live trainer-sight path warps to kurts_house and awards exactly 1 Lure Ball there', () => {
    const storyFlags = new Set<string>();
    const defeatedTrainers = new Set<string>();
    const inventory: BagInventory = { money: 0, badges: [], balls: {}, berries: {}, items: {}, keyItems: [], tms: [] };
    let currentMapId = 'slowpoke_well_b1f';
    const kurtMap = loadMap('kurts_house');

    const ctx: any = {
      defeatedTrainers,
      storyFlags,
      npcsByMap: { slowpoke_well_b1f: [], azalea_town: [] },
      missionManager: { checkStoryFlags: vi.fn() },
      overworldHUD: {
        openDialogue: (_pages: string[], _speaker?: string, done?: () => void) => done?.(),
        playFieldRestAnimation: (done?: () => void) => done?.(),
        updateRouteName: vi.fn(),
        showToast: vi.fn(),
      },
      healPlayerParty: vi.fn(),
      mapManager: {
        setCurrentMap: (id: string) => {
          currentMapId = id;
          return kurtMap;
        },
      },
      player: { x: 5, y: 3, targetX: 5, targetY: 3, renderX: 5, renderY: 3, direction: 'UP' },
      overworldRenderer: { renderMap: vi.fn() },
      lookupMap: {},
      syncMapOverworldItems: vi.fn(),
      audioManager: { playMapBgm: vi.fn() },
      inventory,
      playerName: 'GOLD',
      saveCurrentGame: vi.fn(),
    };

    TST.completeSlowpokeWellProtonVictory(ctx);
    expect(currentMapId).toBe('kurts_house');
    expect(storyFlags.has('slowpoke_well_cleared')).toBe(true);
    expect(storyFlags.has('EVENT_KURT_GAVE_YOU_LURE_BALL')).toBe(true);
    expect(inventory.balls['lure-ball']).toBe(1);
  });
});

describe('(d) Escape Rope used from the Bag in Ruins of Alph chambers', () => {
  it('original overworld.asm calls SpecialKabutoChamber to set EVENT_WALL_OPENED_IN_KABUTO_CHAMBER', () => {
    expect(read('scripts/pokecrystal_raw/engine__events__overworld.asm')).toMatch(/\.escaperope[\s\S]*?farcall SpecialKabutoChamber/);
    expect(read('scripts/pokecrystal_raw/engine__events__unown_walls.asm')).toMatch(/SpecialKabutoChamber:[\s\S]*?RuinsOfAlphKabutoChamber_MapAttributes[\s\S]*?EVENT_WALL_OPENED_IN_KABUTO_CHAMBER/);
  });

  const CHAMBERS = [
    { key: 'kabuto', mapId: 'ruins_of_alph_kabuto_chamber', wallFlag: 'EVENT_WALL_OPENED_IN_KABUTO_CHAMBER', vaultFlag: 'ruins_kabuto_vault_opened', opensOnRope: true },
    { key: 'omanyte', mapId: 'ruins_of_alph_omanyte_chamber', wallFlag: 'EVENT_WALL_OPENED_IN_OMANYTE_CHAMBER', vaultFlag: 'ruins_omanyte_vault_opened', opensOnRope: false },
    { key: 'aerodactyl', mapId: 'ruins_of_alph_aerodactyl_chamber', wallFlag: 'EVENT_WALL_OPENED_IN_AERODACTYL_CHAMBER', vaultFlag: 'ruins_aerodactyl_vault_opened', opensOnRope: false },
    { key: 'ho_oh', mapId: 'ruins_of_alph_ho_oh_chamber', wallFlag: 'EVENT_WALL_OPENED_IN_HO_OH_CHAMBER', vaultFlag: 'ruins_ho_oh_vault_opened', opensOnRope: false },
  ];

  it.each(CHAMBERS)('$key chamber: opens wall on Escape Rope use = $opensOnRope', async (c) => {
    setDigWarp(null);
    const outside = loadMap('ruins_of_alph_outside');
    const chamber = loadMap(c.mapId);
    const maps = new Map<string, MapData>([
      [outside.id, outside],
      [chamber.id, chamber],
    ]);
    let current = outside;
    const player = { x: 0, y: 0, targetX: 0, targetY: 0, renderX: 0, renderY: 0, direction: 'DOWN', isMoving: false, progress: 0 };
    const storyFlags = new Set<string>();
    const save = vi.fn();

    const ctx: any = {
      mapManager: {
        getCurrentMap: () => current,
        setCurrentMap: (id: string) => (current = maps.get(id)!),
        getMap: (id: string) => maps.get(id),
        resolveWarpTransition: (w: WarpEvent) => resolveWarpTransition(w, current, maps.get(w.targetMapId)),
        ensureZoneAndConnectionsLoaded: async (id: string) => maps.get(id),
        evictDistantMaps: () => {},
        getProtectedMapIds: () => [],
      },
      overworldRenderer: {
        playDoorwayFade: async (mid: () => Promise<void>) => mid(),
        ensureMapTilesLoaded: async () => {},
        renderMap: () => {},
        evictDistantTileTextures: () => {},
        renderOverworldItems: () => {},
      },
      overworldHUD: { updateRouteName: () => {}, showRoamerAlert: () => {}, hideRoamerAlert: () => {}, showToast: vi.fn(), openDialogue: () => {} },
      overworldItemManager: { getActiveItemBalls: () => [], getFruitTreesForMap: () => [], getHarvestedTreeIds: () => [] },
      missionManager: { registerMapEntry: () => {} },
      activeNpcCache: { invalidate: () => {}, evictMapsNotIn: () => {} },
      audioManager: { playMapBgm: () => {} },
      storyFlags,
      visitedMaps: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      npcsByMap: {},
      inventory: { badges: [], items: {}, keyItems: [] },
      playerParty: [],
      playerName: 'GOLD',
      player,
      isCutsceneLocked: () => false,
      setCutsceneLocked: () => {},
      setLastVisitedPokecenter: () => {},
      detectChosenStarterSpecies: () => undefined,
      triggerAzaleaRivalAmbush: () => {},
      saveCurrentGame: save,
    };

    const entrance = outside.warps.find((w) => w.targetMapId === c.mapId)!;
    player.x = entrance.x;
    player.y = entrance.y;
    await Warps.executeWarpTransition(ctx, entrance);
    await new Promise((r) => setTimeout(r, 0));
    expect(current.id).toBe(c.mapId);

    resetDefaultContainers(mockDoc);
    const inventory: BagInventory = { balls: {}, items: { escape_rope: 2 } as any, berries: {}, tms: [], money: 0, badges: [] };
    const ui = new BagAndMartUI('modal-container', inventory, []);
    ui.fieldHooks = { onUseEscapeRope: () => prepareEscapeRope(ctx) };
    ui.open('ITEMS');
    (mockDoc.querySelector('#bag-content') as MockElement).querySelector('.use-field-btn')!.click();
    await new Promise((r) => setTimeout(r, 0));

    expect(current.id).toBe('ruins_of_alph_outside');
    expect((inventory.items as any).escape_rope).toBe(1);
    expect(save).toHaveBeenCalled();
    expect(storyFlags.has(c.wallFlag)).toBe(c.opensOnRope);
    expect(storyFlags.has(c.vaultFlag)).toBe(c.opensOnRope);
  });
});
