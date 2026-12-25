import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/map';
import { MissionManager } from '../../src/world/MissionManager';
import { MapManager } from '../../src/world/MapManager';
import { createDefaultMissions } from '../../src/world/missionData';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { useFlashFromParty } from '../../src/world/caveLighting';
import { KurtCraftingManager } from '../../src/world/KurtCraftingManager';
import { BugContestManager } from '../../src/world/BugContestManager';
import { OverworldTrainerSightAndTourController as Tour } from '../../src/world/OverworldTrainerSightAndTourController';
import { OverworldWarpAndMapTransitionController as Warps } from '../../src/world/OverworldWarpAndMapTransitionController';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MISSION_FLAG_BACKFILL } from '../../src/core/missionFlagBackfill';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { BoxManager } from '../../src/world/StorageManager';
import { MockDocument, installMockDomGlobals, resetDefaultContainers, createMockContainer } from '../helpers/MockDomEnv';

const maps: MapData[] = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/world_maps.json'), 'utf8')
);

let doc: MockDocument;
let keys: Function[];
beforeEach(() => {
  const installed = installMockDomGlobals();
  doc = installed.doc;
  keys = installed.keyListeners;
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => Object.assign(create(tag), { dataset: {} });
  resetDefaultContainers(doc);
});
afterEach(() => vi.useRealTimers());

/** Every mission step (and completion) tied to the flag is done, and the rendered log shows it. */
function expectMissionProgress(missions: MissionManager, flag: string) {
  const referencing = createDefaultMissions().filter(
    (m) => m.completedAtStoryFlag === flag || m.steps.some((s) => s.storyFlag === flag)
  );
  expect(referencing.length).toBeGreaterThan(0);
  createMockContainer('modal-container', doc);
  const log = new MissionLogUI('modal-container', missions);
  for (const ref of referencing) {
    const live = missions.getMission(ref.id)!;
    live.steps.forEach((s) => {
      if (s.storyFlag === flag) expect(s.completed).toBe(true);
    });
    if (ref.completedAtStoryFlag === flag) {
      expect(live.status).toBe('COMPLETED');
      log.open('ALL');
      doc.getElementById('mission-tab-completed')!.click();
      const list = doc.getElementById('mission-list-pane')!;
      expect(list.children.map((c) => c.innerHTML).join('')).toContain(ref.title.split("'")[0]);
      log.hide();
    }
  }
}

function talk(
  npcId: string,
  setup: { flags?: string[]; ctx?: Record<string, unknown>; presses?: number; talks?: number } = {}
) {
  const npcsByMap = createNpcsByMap();
  const mapId = Object.keys(npcsByMap).find((m) => npcsByMap[m].some((n) => n.id === npcId))!;
  const npc = npcsByMap[mapId].find((n) => n.id === npcId)!;
  const map = maps.find((m) => m.id === mapId)!;
  const storyFlags = new Set<string>(setup.flags);
  const missions = new MissionManager();
  const inventory: any = { balls: {}, items: {}, berries: {}, keyItems: [], tms: [], money: 100, badges: [] };
  let pending: (() => void) | undefined;
  let open = false;
  const openDialogue = (_p: string[], _s?: string, done?: () => void) => {
    open = true;
    pending = done;
  };
  const ctx: any = {
    playerName: 'GOLD',
    player: { x: npc.x, y: npc.y + 1, direction: 'UP' },
    playerParty: [], seenSpecies: new Set(), caughtSpecies: new Set(),
    storyFlags, inventory, missionManager: missions, npcsByMap, defeatedTrainers: new Set(),
    mapManager: { getCurrentMap: () => map },
    gameClock: { getDayOfWeek: () => 2, getTimeOfDay: () => 'DAY' },
    getOppositeDirection: () => 'DOWN',
    openDialogue,
    openChoiceDialogue: (p: string[], s: string, pick: (c: 'YES' | 'NO') => void) => openDialogue(p, s, () => pick('YES')),
    triggerBattle: (_enemy: unknown, opts: any) => opts?.onBattleEnd?.({ winner: 'PLAYER' }),
    addOverworldItemToInventory: (id: string) => Tour.addOverworldItemToInventory(id, inventory, storyFlags, missions),
    saveCurrentGame: () => {}, showToast: () => {}, renderMap: () => {}, syncMapOverworldItems: () => {},
    ...setup.ctx,
  };
  const router = createDefaultNpcInteractionRouter();
  const hud = createMockContainer('overworld-hud-container', doc);
  new OverworldTouchAndKeyController({
    rootElement: hud as unknown as HTMLElement,
    isVisible: () => true,
    isDialogueOpen: () => open,
    advanceDialogue: () => {
      const cb = pending;
      pending = undefined;
      open = false;
      cb?.();
    },
    onInteract: () => router.dispatch(npc, map, ctx),
    getPlayerDirection: () => 'UP',
  }).initDOM();
  const press = () => {
    const ev = { code: 'KeyZ', key: 'z', preventDefault: () => {}, stopPropagation: () => {} };
    for (const fn of [...keys]) fn(ev);
  };
  const totalTalks = setup.talks ?? 1;
  for (let t = 0; t < totalTalks; t++) {
    press(); // talk
    for (let i = 0; i < 10 && open; i++) press(); // read to the end
  }
  return { storyFlags, missions, inventory };
}

describe('NPC events set their mission flag (KeyZ on the real NPC)', () => {
  const contest = () => {
    const manager = new BugContestManager();
    manager.startContest();
    manager.recordCatch(PokemonFactory.create('scyther', 100));
    return manager;
  };
  const kurt = () => {
    const manager = new KurtCraftingManager();
    manager.placeOrder('wht_apricorn', 1);
    manager.markReady();
    return manager;
  };
  const rows: Array<[string, string, () => Parameters<typeof talk>[1]]> = [
    ['power_plant_investigated', 'power_plant_manager', () => ({ flags: ['champion_defeated'] })],
    ['cerulean_grunt_defeated', 'route_24_rocket_grunt', () => ({ flags: ['EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM', 'EVENT_LEARNED_ABOUT_MACHINE_PART'] })],
    ['ruins_unown_unlocked', 'research_scientist1', () => ({ flags: ['EVENT_SOLVED_KABUTO_PUZZLE'] })],
    ['received_bills_eevee', 'bill', () => ({})],
    ['miltank_cured', 'moomoo_miltank', () => ({ talks: 7, ctx: { inventory: { items: { berry: 7 }, berries: {}, balls: {} } } })],
    ['caught_friday_lapras', 'union_cave_lapras', () => ({})],
    ['received_pass', 'copycat', () => ({ ctx: { inventory: { keyItems: ['lost-item'], items: {}, balls: {}, tms: [] } } })],
    ['kurt_crafted_ball', 'kurt_house_kurt', () => ({ flags: ['slowpoke_well_cleared', 'EVENT_KURT_GAVE_YOU_LURE_BALL'], ctx: { kurtCraftingManager: kurt() } })],
    ['won_bug_contest', 'park_gate_officer', () => ({ ctx: { bugContestManager: contest() } })],
    ['EVENT_GOT_MYSTIC_WATER', 'cg_fisher', () => ({})],
  ];

  it.each(rows)('%s (%s)', (flag, npcId, setup) => {
    const { storyFlags, missions } = talk(npcId, setup());
    expect(storyFlags.has(flag)).toBe(true);
    expectMissionProgress(missions, flag);
  });

  it('the Cherrygrove fisherman gives one MYSTIC WATER, once', () => {
    const first = talk('cg_fisher');
    expect(first.inventory.items['mystic-water']).toBe(1);
    expect(first.storyFlags.has('EVENT_GOT_MYSTIC_WATER_IN_CHERRYGROVE')).toBe(true);
    const again = talk('cg_fisher', { flags: ['EVENT_GOT_MYSTIC_WATER_IN_CHERRYGROVE'] });
    expect(again.inventory.items['mystic-water']).toBeUndefined();
  });
});

describe('places that set their mission flag', () => {
  it.each([
    ['reached_lighthouse_summit', 'olivine_lighthouse_5f', 'olivine_lighthouse_6f'],
    ['reached_silver_cave_summit', 'silver_cave_room_2', 'silver_cave_room_3'],
  ])('%s: warping from %s', async (flag, from, to) => {
    const manager = new MapManager();
    const source = maps.find((m) => m.id === from)!;
    manager.registerMap(source);
    manager.registerMap(maps.find((m) => m.id === to)!);
    manager.setCurrentMap(from);
    const warp = source.warps.find((w) => w.targetMapId === to)!;
    const storyFlags = new Set<string>();
    const missions = new MissionManager();
    let arrived: Promise<unknown> = Promise.resolve();
    const stub = () => {};
    await Warps.executeWarpTransition(
      {
        mapManager: manager, storyFlags, missionManager: missions, player: { x: warp.x, y: warp.y, direction: 'UP' },
        visitedMaps: new Set(), npcsByMap: {}, defeatedTrainers: new Set(), inventory: { badges: [], keyItems: [], tms: [] },
        setCutsceneLocked: stub, lookupMap: (id: string) => manager.getMap(id), setLastVisitedPokecenter: stub,
        activeNpcCache: { invalidate: stub, evictMapsNotIn: stub }, audioManager: { playMapBgm: stub },
        overworldItemManager: { getActiveItemBalls: () => [], getFruitTreeEntities: () => [] },
        overworldHUD: { openDialogue: stub, updateRouteName: stub, showToast: stub, hideRoamerAlert: stub },
        overworldRenderer: {
          playDoorwayFade: (cb: () => Promise<unknown>) => (arrived = cb()),
          renderMap: stub, evictDistantTileTextures: stub, ensureMapTilesLoaded: async () => {},
        },
      } as any,
      warp,
      { scripted: true }
    );
    await arrived;
    expect(storyFlags.has(flag)).toBe(true);
    expectMissionProgress(missions, flag);
  });

  it.each(['dark_cave_violet_entrance', 'dark_cave_blackthorn_entrance'])('dark_cave_cleared: FLASH from the party menu in %s', (mapId) => {
    const storyFlags = new Set<string>();
    const missions = new MissionManager();
    const party = [PokemonFactory.create('pikachu', 20, ['flash'])];
    let done: (() => void) | undefined;
    const ui = new PartyManagementUI('modal-container', party);
    ui.onUseFlash = (mon) =>
      useFlashFromParty(
        mon,
        {
          mapManager: { getCurrentMap: () => ({ id: mapId }) }, playerParty: party, storyFlags, missionManager: missions,
          inventory: { money: 0, badges: ['zephyr'], items: {}, balls: {}, tms: ['HM05'], keyItems: [] } as any,
          openDialogue: (_p, _s, cb) => (done = cb), playFlashEffect: () => {}, saveCurrentGame: () => {},
        },
        () => {}
      );
    ui.open();
    const modal = doc.getElementById('modal-container')!.querySelector('#party-management-modal')!;
    modal.querySelector('.party-slot-card')!.click();
    modal.querySelector('.party-action-flash-btn')!.click();
    done!();
    expect(storyFlags.has('dark_cave_cleared')).toBe(true);
    expectMissionProgress(missions, 'dark_cave_cleared');
  });
});

describe('older saves get the mission flags', () => {
  const rows = Object.entries(MISSION_FLAG_BACKFILL).flatMap(([flag, proofs]) => proofs.map((p) => [flag, p]));

  /** Loads a save whose missions were stored before the flags existed, as the game does at boot. */
  function load(savedFlags: string[], bugContestRecords?: unknown[]) {
    const storyFlags = new Set<string>();
    const missions = new MissionManager();
    SaveStateReconciler.hydrateGameState(
      {
        version: 1, timestamp: 0, playTimeSeconds: 0,
        player: { name: 'GOLD', gender: 'BOY', mapId: 'new_bark_town', x: 5, y: 5, direction: 'UP', badges: [], money: 0 },
        party: [], inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: [] },
        defeatedTrainers: [], seenSpecies: [], storyFlags: savedFlags, bugContestRecords,
        missions: new MissionManager().serialize(),
      } as any,
      {
        playTimeSeconds: { val: 0 }, playerName: { val: '' }, playerGender: { val: 'BOY' }, rivalName: { val: '' },
        playerParty: [], boxManager: new BoxManager(), gameOptions: SaveStateReconciler.createDefaultBootState().gameOptions,
        inventory: SaveStateReconciler.createEmptyBag(), defeatedTrainers: new Set(), storyFlags, seenSpecies: new Set(),
        overworldItemManager: new OverworldItemManager(), missionManager: missions,
        gameClock: { playerSpeed: 1, battleSpeed: 1 }, roamingManager: new RoamingManager(),
      }
    );
    return { storyFlags, missions };
  }

  it.each(rows)('loading a save with %s proven by %s updates the mission log', (flag, proof) => {
    const { storyFlags, missions } = load([proof]);
    expect(storyFlags.has(flag)).toBe(true);
    expectMissionProgress(missions, flag);
  });

  it('loading a save reads a first place from the contest records', () => {
    const record = { id: 'p', trainerName: 'GOLD', speciesId: 'scyther', level: 15, score: 300, grade: 'S', rank: 1, prizeName: 'SUN STONE', timestamp: 1, isPlayer: true };
    const { missions } = load([], [record]);
    expect(missions.getMission('S11')?.status).toBe('COMPLETED');
  });

  it('loading a save without proof sets none of them', () => {
    const { storyFlags } = load([], [{ isPlayer: false, rank: 1 }, { isPlayer: true, rank: 2 }]);
    for (const flag of Object.keys(MISSION_FLAG_BACKFILL)) expect(storyFlags.has(flag)).toBe(false);
  });
});

describe('events that must not set a flag', () => {
  it('a contest ended with no catch is not a win', () => {
    const manager = new BugContestManager();
    manager.startContest();
    expect(talk('park_gate_officer', { ctx: { bugContestManager: manager } }).storyFlags.has('won_bug_contest')).toBe(false);
  });

  it('fleeing the Route 24 grunt does not count', () => {
    const { storyFlags } = talk('route_24_rocket_grunt', {
      flags: ['EVENT_MET_ROCKET_GRUNT_AT_CERULEAN_GYM', 'EVENT_LEARNED_ABOUT_MACHINE_PART'],
      ctx: { triggerBattle: (_e: unknown, o: any) => o.onBattleEnd({ fled: true }) },
    });
    expect(storyFlags.has('cerulean_grunt_defeated')).toBe(false);
  });

  it('FLASH in another dark cave is not Dark Cave', () => {
    const storyFlags = new Set<string>();
    let done: (() => void) | undefined;
    const user = PokemonFactory.create('pikachu', 20, ['flash']);
    useFlashFromParty(
      user,
      {
        mapManager: { getCurrentMap: () => ({ id: 'whirl_island_b1f' }) }, playerParty: [user], storyFlags,
        inventory: { money: 0, badges: ['zephyr'], items: {}, balls: {}, tms: ['HM05'], keyItems: [] } as any,
        openDialogue: (_p, _s, cb) => (done = cb), playFlashEffect: () => {}, saveCurrentGame: () => {},
      },
      () => {}
    );
    done!();
    expect(storyFlags.has('dark_cave_cleared')).toBe(false);
  });
});
