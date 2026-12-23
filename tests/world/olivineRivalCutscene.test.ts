import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { StoryCutscenes, type CutsceneScheduler, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

function loadOlivineMap(): MapData {
  const fullPath = path.resolve(__dirname, '../../public/assets/data/maps/olivine_city.json');
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function makePlayer(x: number, y: number): GridEntity {
  return {
    id: 'player',
    x,
    y,
    gridX: x,
    gridY: y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction: 'RIGHT',
    isMoving: true,
    progress: 0.4,
    spriteType: 'gold',
  };
}

function createManualScheduler(): {
  schedule: CutsceneScheduler;
  flushNext: () => boolean;
  flushAll: () => void;
} {
  const queue: Array<() => void> = [];
  const schedule: CutsceneScheduler = (cb) => {
    queue.push(cb);
    return queue.length;
  };
  return {
    schedule,
    flushNext: () => {
      const next = queue.shift();
      if (!next) return false;
      next();
      return true;
    },
    flushAll: () => {
      let guard = 0;
      while (queue.length > 0 && guard++ < 100) {
        const next = queue.shift()!;
        next();
      }
    },
  };
}

function makeContext(
  triggerY: 12 | 13,
  npcsByMap: Record<string, GridEntity[]>,
  schedule: CutsceneScheduler,
  overworldHUD: OverworldHUD
) {
  const lockHistory: boolean[] = [];
  const storyFlags = new TrackedStoryFlagSet();
  const playedBgm: string[] = [];
  let restoredBgm = false;
  let saved = false;

  const ctx: StoryCutsceneContext = {
    player: makePlayer(13, triggerY),
    storyFlags,
    defeatedTrainers: new Set<string>(),
    playerParty: [],
    audioManager: {
      playBattleBgm: (type: string) => playedBgm.push(type),
      restoreOverworldBgm: () => {
        restoredBgm = true;
      },
    } as any,
    overworldRenderer: {
      showEmotionBubble: vi.fn().mockResolvedValue(undefined),
      showExclamationBubble: vi.fn().mockResolvedValue(undefined),
    } as any,
    overworldHUD,
    npcsByMap,
    gameClock: { playerSpeed: 1, battleSpeed: 1 },
    mapManager: {} as any,
    roamingManager: {} as any,
    triggerBattle: vi.fn(),
    buildTrainerTeamInstances: () => [],
    handleTrainerDefeatRewards: vi.fn(),
    saveCurrentGame: async () => {
      saved = true;
    },
    setCutsceneLocked: (locked: boolean) => {
      lockHistory.push(locked);
    },
    schedule,
  };

  return {
    ctx,
    lockHistory,
    storyFlags,
    playedBgm,
    getRestoredBgm: () => restoredBgm,
    getSaved: () => saved,
  };
}

function createTestHud(): { hud: OverworldHUD; doc: MockDocument } {
  const env = installMockDomGlobals();
  resetDefaultContainers(env.doc);
  const hud = new OverworldHUD('overworld-hud-container');
  hud.setTextSpeed('INSTANT');
  return { hud, doc: env.doc };
}

function advanceDialogue(hud: OverworldHUD, pagesCount: number) {
  for (let i = 0; i < pagesCount; i++) {
    hud.advanceDialogue();
  }
}

describe('Olivine City Rival Confrontation (OlivineCity.asm parity)', () => {
  const olivineMap = loadOlivineMap();
  const variants: Array<{
    name: string;
    triggerY: 12 | 13;
    expectedApproach: Array<[number, number]>;
    expectedPlayerStepAside: [number, number];
    expectedLeave: Array<[number, number]>;
  }> = [
    {
      name: 'Top trigger (13, 12) - OlivineCityRivalSceneTop',
      triggerY: 12,
      expectedApproach: [
        [10, 12],
        [11, 12],
        [12, 12],
      ],
      expectedPlayerStepAside: [13, 13],
      expectedLeave: [
        [13, 12],
        [14, 12],
        [15, 12],
        [16, 12],
        [17, 12],
        [18, 12],
        [18, 11],
        [18, 10],
        [18, 9],
        [18, 8],
        [18, 7],
        [18, 6],
      ],
    },
    {
      name: 'Bottom trigger (13, 13) - OlivineCityRivalSceneBottom',
      triggerY: 13,
      expectedApproach: [
        [10, 12],
        [10, 13],
        [11, 13],
        [12, 13],
      ],
      expectedPlayerStepAside: [13, 12],
      expectedLeave: [
        [13, 13],
        [14, 13],
        [15, 13],
        [16, 13],
        [17, 13],
        [18, 13],
        [18, 12],
        [18, 11],
        [18, 10],
        [18, 9],
        [18, 8],
      ],
    },
  ];

  it.each(variants)('$name: spawns Silver, walks exact walkable path, speaks, leaves, disappears, unlocks input', (v) => {
    const { hud } = createTestHud();
    const sched = createManualScheduler();
    const npcsByMap = createNpcsByMap();
    const { ctx, lockHistory, storyFlags, playedBgm, getRestoredBgm, getSaved } = makeContext(
      v.triggerY,
      npcsByMap,
      sched.schedule,
      hud
    );

    StoryCutscenes.triggerOlivineRivalConfrontation(ctx);

    // Input locked immediately; Silver spawned at Gym door (10, 11) and already taking first step
    expect(lockHistory).toEqual([true]);
    expect(ctx.player.direction).toBe('LEFT');
    const silver = npcsByMap.olivine_city.find((n) => n.id === 'olivine_rival_cutscene');
    expect(silver).toBeDefined();
    expect(silver!.spriteType).toBe('silver');

    // Track every approach tile
    const approachPath: Array<[number, number]> = [[silver!.x, silver!.y]];
    for (let i = 1; i < v.expectedApproach.length; i++) {
      expect(sched.flushNext()).toBe(true);
      approachPath.push([silver!.x, silver!.y]);
    }
    expect(approachPath).toEqual(v.expectedApproach);
    for (const [tx, ty] of approachPath) {
      expect(olivineMap.collisionGrid[ty * olivineMap.width + tx]).toBe(0);
    }

    // Complete final approach step to open dialogue
    sched.flushNext();
    expect(playedBgm).toEqual(['trainer']);
    expect(hud.isDialogueOpen()).toBe(true);
    expect(lockHistory[lockHistory.length - 1]).toBe(true);
    expect(npcsByMap.olivine_city.some((n) => n.id === 'olivine_rival_cutscene')).toBe(true);

    // Advance all 6 dialogue pages
    advanceDialogue(hud, 6);
    expect(hud.isDialogueOpen()).toBe(false);

    // Player stepped aside onto walkable tile
    expect([ctx.player.x, ctx.player.y]).toEqual(v.expectedPlayerStepAside);
    expect(olivineMap.collisionGrid[ctx.player.y * olivineMap.width + ctx.player.x]).toBe(0);

    // Track every leave tile
    const leavePath: Array<[number, number]> = [[silver!.x, silver!.y]];
    for (let i = 1; i < v.expectedLeave.length; i++) {
      expect(sched.flushNext()).toBe(true);
      leavePath.push([silver!.x, silver!.y]);
    }
    expect(leavePath).toEqual(v.expectedLeave);
    for (const [tx, ty] of leavePath) {
      expect(olivineMap.collisionGrid[ty * olivineMap.width + tx]).toBe(0);
    }

    // Complete final leave step
    sched.flushNext();
    expect(npcsByMap.olivine_city.some((n) => n.id === 'olivine_rival_cutscene')).toBe(false);
    expect(storyFlags.has('EVENT_RIVAL_OLIVINE_CITY')).toBe(true);
    expect(lockHistory[lockHistory.length - 1]).toBe(false);
    expect(getRestoredBgm()).toBe(true);
    expect(getSaved()).toBe(true);
  });

  it('removes temporary *_cutscene NPCs on map change/reload and unlocks input if interrupted', () => {
    const { hud } = createTestHud();
    const sched = createManualScheduler();
    const npcsByMap = createNpcsByMap();
    const activeNpcCache = new ActiveNpcCache();
    const { ctx, lockHistory, storyFlags, getRestoredBgm } = makeContext(12, npcsByMap, sched.schedule, hud);

    StoryCutscenes.triggerOlivineRivalConfrontation(ctx);
    expect(npcsByMap.olivine_city.some((n) => n.id === 'olivine_rival_cutscene')).toBe(true);

    // Simulate map change / reload cleanup
    OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin(
      {
        npcsByMap,
        storyFlags,
        defeatedTrainers: new Set(),
        activeNpcCache,
      } as any,
      'olivine_city'
    );
    expect(npcsByMap.olivine_city.some((n) => n.id === 'olivine_rival_cutscene')).toBe(false);

    // Next scheduled tick must abort cleanly and unlock input without setting completion flag
    sched.flushAll();
    expect(lockHistory[lockHistory.length - 1]).toBe(false);
    expect(storyFlags.has('EVENT_RIVAL_OLIVINE_CITY')).toBe(false);
    expect(getRestoredBgm()).toBe(true);
  });

  it('keeps speaker NPCs present across all major scripted scenes', () => {
    const npcsByMap = createNpcsByMap();
    const permanentSpeakers: Array<[string, string, string]> = [
      ['burned_tower_1f', 'silver_burned', 'silver'],
      ['burned_tower_b1f', 'beasts', 'suicune'],
      ['cianwood_city', 'cianwood_eusine', 'eusine'],
      ['slowpoke_well_b1f', 'rocket_grunt_1', 'rocket_grunt_m'],
      ['mahogany_mart', 'mahogany_mart_lance', 'lance'],
      ['team_rocket_base_b2f', 'team_rocket_base_b2f_lance', 'lance'],
      ['elms_lab', 'elm_npc', 'prof_elm'],
      ['oaks_lab', 'oaks_lab_oak', 'oak'],
      ['radio_tower_2f', 'rival_radio_2f', 'silver'],
      ['victory_road', 'victory_road_rival', 'silver'],
    ];

    for (const [mapId, npcId, spriteType] of permanentSpeakers) {
      const npc = npcsByMap[mapId]?.find((n) => n.id === npcId);
      expect(npc, `${mapId}:${npcId}`).toBeDefined();
      expect(npc!.spriteType).toBe(spriteType);
    }

    // Verify Cianwood Eusine moves right in front of the player during Suicune/Eusine cutscene
    const { hud } = createTestHud();
    const sched = createManualScheduler();
    const { ctx } = makeContext(12, npcsByMap, sched.schedule, hud);
    ctx.player.x = 11;
    ctx.player.y = 16;
    StoryCutscenes.triggerCianwoodSuicuneAndEusine(ctx);
    sched.flushAll();
    const eusine = npcsByMap.cianwood_city.find((n) => n.id === 'cianwood_eusine');
    expect(eusine).toBeDefined();
    expect(eusine!.x).toBe(11);
    expect(eusine!.y).toBe(17);
    expect(eusine!.direction).toBe('UP');
  });
});
