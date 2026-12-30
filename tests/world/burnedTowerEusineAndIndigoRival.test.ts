import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import type { GridEntity } from '../../src/world/GridPhysics';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import {
  BURNED_TOWER_EUSINE_INTRO,
  BURNED_TOWER_EUSINE_MET_FLAG,
  BURNED_TOWER_EUSINE_PATH,
  BURNED_TOWER_EUSINE_TARGET,
  shouldTriggerBurnedTowerEusineIntro,
  triggerBurnedTowerEusineIntro,
} from '../../src/world/BurnedTowerEusineCutscene';
import {
  INDIGO_RIVAL_APPROACH_PATH,
  INDIGO_RIVAL_DEPART_PATH,
  INDIGO_RIVAL_NPC_ID,
  canTriggerIndigoPlateauRival,
  indigoRivalDailyFlag,
  isIndigoPlateauRivalDay,
  triggerIndigoPlateauRival,
} from '../../src/world/IndigoPlateauRivalCutscene';
import { MT_MOON_RIVAL_FLAG } from '../../src/world/MountMoonCutscenes';
import { getRivalTeamSpecs, type PlayerStarter } from '../../src/battle/RivalTeams';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const readRaw = (name: string) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', name), 'utf8');
const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps', `${id}.json`), 'utf8'));

function instantSchedule(cb: () => void): void {
  cb();
}

function clickDialogueUntilClosed(hud: OverworldHUD, doc: MockDocument, max = 20): number {
  const box = doc.getElementById('dialogue-box');
  expect(box).toBeTruthy();
  let clicks = 0;
  while (hud.isDialogueOpen() && clicks < max) {
    box!.click();
    clicks++;
  }
  expect(hud.isDialogueOpen()).toBe(false);
  return clicks;
}

function isWalkablePath(map: MapData, startX: number, startY: number, steps: readonly string[]): { x: number; y: number } {
  let x = startX;
  let y = startY;
  const delta: Record<string, [number, number]> = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
  for (const dir of steps) {
    x += delta[dir][0];
    y += delta[dir][1];
    expect(map.collisionGrid[y * map.width + x], `${map.id} tile (${x},${y}) must be walkable`).toBe(0);
  }
  return { x, y };
}

function makeEntity(id: string, x: number, y: number, direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' = 'DOWN'): GridEntity {
  return {
    id, x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y,
    direction, isMoving: false, progress: 0, spriteType: 'eusine',
  };
}

describe('Burned Tower 1F Eusine intro & Indigo Plateau Mon/Wed Rival (pokecrystal_raw parity)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD();
    hud.show();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('matches BurnedTower1F.asm movement, target coordinate, and intro text', () => {
    const asm = readRaw('maps__BurnedTower1F.asm');
    expect(asm).toContain('BurnedTower1FEusineMovement:\n\tstep DOWN\n\tstep LEFT\n\tstep LEFT\n\tstep LEFT\n\tstep DOWN');
    expect(asm).toContain('moveobject BURNEDTOWER1F_EUSINE, 9, 14');
    expect(BURNED_TOWER_EUSINE_PATH).toEqual(['DOWN', 'LEFT', 'LEFT', 'LEFT', 'DOWN']);
    expect(BURNED_TOWER_EUSINE_TARGET).toEqual({ x: 9, y: 14 });
    expect(BURNED_TOWER_EUSINE_INTRO('GOLD').join(' ')).toContain("My name's EUSINE.");
    expect(BURNED_TOWER_EUSINE_INTRO('GOLD').join(' ')).toContain('GOLD? Glad to meet you!');

    const map = loadMap('burned_tower_1f');
    expect(isWalkablePath(map, 12, 12, BURNED_TOWER_EUSINE_PATH)).toEqual(BURNED_TOWER_EUSINE_TARGET);
  });

  it('runs Burned Tower 1F Eusine intro via runMapEntryScripts and DOM dialogue clicks', async () => {
    const storyFlags = new Set<string>();
    const eusine = makeEntity('eusine', 12, 12, 'LEFT');
    const player = makeEntity('player', 9, 15, 'UP');
    let locked = false;
    let saved = 0;

    const ctx: any = {
      player,
      playerName: 'GOLD',
      rivalName: 'SILVER',
      storyFlags,
      defeatedTrainers: new Set<string>(),
      playerParty: [],
      npcsByMap: { burned_tower_1f: [eusine] },
      gameClock: { playerSpeed: 1 },
      overworldHUD: hud,
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn() },
      schedule: instantSchedule,
      setCutsceneLocked: (v: boolean) => { locked = v; },
      saveCurrentGame: () => { saved++; },
      triggerBurnedTowerEusineIntro: () => { void triggerBurnedTowerEusineIntro(ctx); },
    };

    expect(OverworldWarpAndMapTransitionController.runMapEntryScripts(ctx, 'burned_tower_1f')).toBe(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(locked).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);
    expect([eusine.x, eusine.y]).toEqual([9, 14]);
    expect(eusine.direction).toBe('DOWN');

    clickDialogueUntilClosed(hud, doc);

    expect(storyFlags.has(BURNED_TOWER_EUSINE_MET_FLAG)).toBe(true);
    expect(locked).toBe(false);
    expect(saved).toBe(1);
    expect(OverworldWarpAndMapTransitionController.runMapEntryScripts(ctx, 'burned_tower_1f')).toBe(false);
  });

  it.each([
    [BURNED_TOWER_EUSINE_MET_FLAG],
    ['EVENT_RELEASED_THE_BEASTS'],
    ['beasts_awakened'],
    ['EVENT_RIVAL_BURNED_TOWER'],
    ['EVENT_BEAT_BURNED_TOWER_SILVER'],
  ])('skips Burned Tower 1F Eusine intro when %s is set', (flag) => {
    expect(shouldTriggerBurnedTowerEusineIntro(new Set([flag]))).toBe(false);
  });

  it('matches IndigoPlateauPokecenter1F.asm coord events, movements, and weekday filter', () => {
    const asm = readRaw('maps__IndigoPlateauPokecenter1F.asm');
    expect(asm).toContain('coord_event 16,  4, SCENE_INDIGOPLATEAUPOKECENTER1F_RIVAL_BATTLE, PlateauRivalBattle1');
    expect(asm).toContain('coord_event 17,  4, SCENE_INDIGOPLATEAUPOKECENTER1F_RIVAL_BATTLE, PlateauRivalBattle2');
    expect(asm).toContain('moveobject INDIGOPLATEAUPOKECENTER1F_RIVAL, 17, 9');
    expect(asm).toContain('object_event 16,  9, SPRITE_RIVAL');
    expect(INDIGO_RIVAL_APPROACH_PATH).toEqual(['UP', 'UP', 'UP', 'UP', 'UP']);
    expect(INDIGO_RIVAL_DEPART_PATH).toEqual(['DOWN', 'DOWN', 'DOWN', 'DOWN', 'DOWN']);

    const map = loadMap('indigo_plateau_poke_center');
    expect(isWalkablePath(map, 17, 9, INDIGO_RIVAL_APPROACH_PATH)).toEqual({ x: 17, y: 4 });
    expect(isWalkablePath(map, 16, 9, INDIGO_RIVAL_APPROACH_PATH)).toEqual({ x: 16, y: 4 });
    expect(isWalkablePath(map, 17, 4, INDIGO_RIVAL_DEPART_PATH)).toEqual({ x: 17, y: 9 });
    expect(isWalkablePath(map, 16, 4, INDIGO_RIVAL_DEPART_PATH)).toEqual({ x: 16, y: 9 });

    // All 7 days of week: only Monday (1) and Wednesday (3) trigger
    const table = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ day: d, allowed: isIndigoPlateauRivalDay(d) }));
    expect(table).toEqual([
      { day: 0, allowed: false },
      { day: 1, allowed: true },
      { day: 2, allowed: false },
      { day: 3, allowed: true },
      { day: 4, allowed: false },
      { day: 5, allowed: false },
      { day: 6, allowed: false },
    ]);
  });

  it('matches all 3 RIVAL2 (4/5/6) Indigo Plateau teams from data__trainers__parties.asm', () => {
    const parties = readRaw('data__trainers__parties.asm');
    const starters: Array<[PlayerStarter, string, string]> = [
      ['totodile', 'RIVAL2 (4)', 'MEGANIUM'],
      ['chikorita', 'RIVAL2 (5)', 'TYPHLOSION'],
      ['cyndaquil', 'RIVAL2 (6)', 'FERALIGATR'],
    ];
    for (const [starter, label, ace] of starters) {
      expect(parties).toContain(`; ${label}`);
      const specs = getRivalTeamSpecs('indigo_plateau', starter);
      expect(specs).toHaveLength(6);
      expect(specs.map((s) => s.speciesId)).toEqual([
        'sneasel', 'crobat', 'magneton', 'gengar', 'alakazam', ace.toLowerCase(),
      ]);
      expect(specs[5].level).toBe(50);
    }
  });

  it.each([
    { coordX: 16, spawnX: 17, rivalFace: 'LEFT', playerFace: 'RIGHT' },
    { coordX: 17, spawnX: 16, rivalFace: 'RIGHT', playerFace: 'LEFT' },
  ])('triggers Indigo Plateau rival from ($coordX, 4), runs battle, walks out, and sets daily flag', async ({ coordX, spawnX, rivalFace, playerFace }) => {
    const monday = new Date('2026-12-28T12:00:00');
    expect(monday.getDay()).toBe(1);
    const storyFlags = new Set<string>([MT_MOON_RIVAL_FLAG, 'starter_cyndaquil']);
    const defeatedTrainers = new Set<string>();
    const map = loadMap('indigo_plateau_poke_center');
    const player = makeEntity('player', coordX, 4, 'UP');
    let locked = false;
    let battleOpts: any = null;
    const restoreBgm = vi.fn();
    let saved = 0;

    const ctx: any = {
      player,
      playerName: 'GOLD',
      rivalName: 'SILVER',
      storyFlags,
      defeatedTrainers,
      playerParty: [{ speciesId: 'typhlosion' }],
      npcsByMap: { indigo_plateau_poke_center: [] },
      gameClock: { playerSpeed: 1 },
      overworldHUD: hud,
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: restoreBgm },
      schedule: instantSchedule,
      setCutsceneLocked: (v: boolean) => { locked = v; },
      saveCurrentGame: () => { saved++; },
      triggerBattle: async (_mon: any, opts: any) => { battleOpts = opts; },
    };

    expect(canTriggerIndigoPlateauRival(storyFlags, monday)).toBe(true);
    await triggerIndigoPlateauRival(ctx, coordX, monday);

    const rival = ctx.npcsByMap.indigo_plateau_poke_center.find((n: GridEntity) => n.id === INDIGO_RIVAL_NPC_ID);
    expect(rival).toBeTruthy();
    expect([rival.x, rival.y]).toEqual([spawnX, 4]);
    expect(rival.direction).toBe(rivalFace);
    expect(player.direction).toBe(playerFace);
    expect(locked).toBe(true);
    expect(map.collisionGrid[4 * map.width + spawnX]).toBe(0);

    clickDialogueUntilClosed(hud, doc);
    expect(battleOpts).toBeTruthy();
    expect(battleOpts.trainerTeam).toHaveLength(6);
    expect(battleOpts.trainerTeam[5].speciesId).toBe('feraligatr');

    battleOpts.onVictory();
    clickDialogueUntilClosed(hud, doc);
    await Promise.resolve();
    await Promise.resolve();

    expect(defeatedTrainers.has('rival_indigo_plateau')).toBe(true);
    expect(storyFlags.has(indigoRivalDailyFlag(monday))).toBe(true);
    expect(ctx.npcsByMap.indigo_plateau_poke_center).toHaveLength(0);
    expect(restoreBgm).toHaveBeenCalledTimes(1);
    expect(locked).toBe(false);
    expect(saved).toBe(1);
    expect(canTriggerIndigoPlateauRival(storyFlags, monday)).toBe(false);
  });

  it('wires OverworldTickerCoordinator coord_events at (16,4)/(17,4) on indigo_plateau_poke_center', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T12:00:00')); // Wednesday
    const map = loadMap('indigo_plateau_poke_center');
    const triggerIndigoPlateauRivalSpy = vi.fn();
    const player = makeEntity('player', 16, 5, 'UP');
    player.isMoving = true;
    player.targetX = 16;
    player.targetY = 4;
    player.progress = 0.95;
    const tickerCtx: any = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      isDialogueOpen: () => false,
      isMenuOpen: () => false,
      isAnyModalOpen: () => false,
      player,
      mapManager: {
        getCurrentMap: () => map,
        getMap: () => null,
        isCurrentMapOutdoor: () => false,
        getTileType: () => 0,
        isWalkable: () => true,
        checkWarp: () => null,
        isSurfEnabled: () => false,
      },
      overworldItemManager: { isSolidObstacle: () => false },
      gameClock: { tick: () => ({ dtWorld: 0.1, dtPlayer: 0.1 }), getTimeOfDay: () => 'DAY', playerSpeed: 1 },
      storyFlags: new Set<string>([MT_MOON_RIVAL_FLAG]),
      visitedMaps: new Set<string>(),
      roamingManager: { tick: () => {} },
      missionManager: { checkStoryFlags: () => {} },
      itemfinderHUD: { isVisible: () => false },
      overworldHUD: {
        ...hud,
        getHeldDirection: () => 'UP',
        setPlayerDirection: () => {},
        isDialogueOpen: () => false,
      },
      audioManager: {},
      overworldRenderer: { updateAmbientLighting: () => {}, update: () => {} },
      getActiveMapNpcs: () => [],
      populateWorldNpcs: () => [],
      handleMapTransition: () => {},
      executeWarpTransition: async () => {},
      runTrainerSightSequence: async () => {},
      triggerSlowpokeWellGruntIntercept: async () => {},
      triggerBeastsAwakeningCutscene: () => {},
      triggerBurnedTowerRivalBattle: () => {},
      triggerCherrygroveRivalAmbush: () => {},
      triggerAzaleaRivalAmbush: () => {},
      triggerIndigoPlateauRival: triggerIndigoPlateauRivalSpy,
      saveCurrentGame: () => {},
      triggerWildEncounter: async () => {},
      addPlayTimeDelta: () => {},
      dayCareManager: {},
      playerParty: [],
      seenSpecies: new Set<string>(),
      defeatedTrainers: new Set<string>(),
    };

    // Complete one full grid step from (16,5) UP into (16,4)
    OverworldTickerCoordinator.updateOverworldTick(0.1, tickerCtx);
    OverworldTickerCoordinator.updateOverworldTick(0.3, tickerCtx);
    expect(triggerIndigoPlateauRivalSpy).toHaveBeenCalledWith(16);
  });
});
