import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Container } from 'pixi.js';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldParticleAndVfxPool } from '../../src/render/OverworldParticleAndVfxPool';
import { ActiveNpcCache } from '../../src/world/ActiveNpcCache';
import { GridPhysics, type Direction, type GridEntity } from '../../src/world/GridPhysics';
import { MapManager } from '../../src/world/MapManager';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcShared';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import {
  STRENGTH_ACTIVE_FLAG,
  STRENGTH_BOULDER_SLIDE_TIME,
  STRENGTH_BOULDER_STEP_FRAMES,
  STRENGTH_DUST_ANIM_INTERVAL_FRAMES,
  STRENGTH_DUST_FRAMES,
  STRENGTH_DUST_LIFETIME,
  STRENGTH_DUST_OFFSETS,
  isStrengthBoulder,
} from '../../src/world/strengthBoulders';
import type { MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';
import { DIRS, DELTA } from './playthroughNavigator';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));

const BOULDER_MAPS: Array<[string, string]> = [
  ['union_cave_b1f', 'maps__UnionCaveB1F.asm'],
  ['burned_tower_b1f', 'maps__BurnedTowerB1F.asm'],
  ['slowpoke_well_b1f', 'maps__SlowpokeWellB1F.asm'],
  ['mount_mortar_1f_inside', 'maps__MountMortar1FInside.asm'],
  ['mount_mortar_b1f', 'maps__MountMortarB1F.asm'],
  ['ice_path_b1f', 'maps__IcePathB1F.asm'],
  ['blackthorn_gym_2f', 'maps__BlackthornGym2F.asm'],
  ['cianwood_gym', 'maps__CianwoodGym.asm'],
];

const parseAsmBoulders = (asm: string): Array<[number, number]> =>
  [
    ...fs
      .readFileSync(path.join(RAW_DIR, asm), 'utf8')
      .matchAll(/object_event\s+(\d+),\s*(\d+),\s*SPRITE_BOULDER,\s*SPRITEMOVEDATA_STRENGTH_BOULDER/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);

const ALL_BOULDERS = BOULDER_MAPS.flatMap(([mapId, asm]) =>
  parseAsmBoulders(asm).map(([x, y]) => ({ mapId, x, y }))
);

function makePlayer(x: number, y: number, direction: Direction): GridEntity {
  return {
    id: 'player',
    isPlayer: true,
    x,
    y,
    gridX: x,
    gridY: y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction,
    isMoving: false,
    isJumping: false,
    progress: 0,
  };
}

describe('Strength push animation, sound, dust & timing (pokecrystal source match)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let sfxCalls: string[];
  let dustCalls: Array<{ boulderId: string; dir: Direction }>;

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onSpeedCycle: () => 1,
      onMenuToggle: () => {},
      onPartyOpen: () => {},
      onBagOpen: () => {},
      onMartOpen: () => {},
      onSaveGame: () => {},
      onInteract: () => {},
      isModalOpen: () => false,
    });
    hud.show();
    sfxCalls = [];
    dustCalls = [];
    vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation((cue) => {
      sfxCalls.push(cue);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function makeTickerCtx(
    map: MapData,
    player: GridEntity,
    npcs: GridEntity[],
    storyFlags: Set<string>,
    heldDirRef: { dir: Direction | null },
    cache: ActiveNpcCache
  ) {
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    let dialogueCount = 0;
    const origOpenDialogue = hud.openDialogue.bind(hud);
    hud.openDialogue = ((pages: string[], speaker?: string, onComplete?: () => void) => {
      dialogueCount++;
      return origOpenDialogue(pages, speaker, onComplete);
    }) as any;

    const ctx = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      player,
      mapManager,
      gameClock: {
        tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        getTimeOfDay: () => 'DAY',
        getDayOfWeek: () => 1,
      },
      overworldRenderer: {
        updateAmbientLighting: () => {},
        setCaveLighting: () => {},
        renderMap: () => {},
        update: () => {},
        spawnBoulderDust: (boulder: GridEntity, dir: Direction) => {
          dustCalls.push({ boulderId: boulder.id, dir });
        },
      },
      overworldHUD: Object.assign(hud, {
        getHeldDirection: () => heldDirRef.dir,
        setPlayerDirection: () => {},
      }),
      getActiveMapNpcs: () => cache.getActiveNpcs(map.id, npcs, storyFlags, isNpcActiveForStoryFlags),
      populateWorldNpcs: () => npcs,
      handleMapTransition: () => {},
      executeWarpTransition: () => Promise.resolve(),
      runTrainerSightSequence: () => Promise.resolve(),
      saveCurrentGame: () => {},
      triggerWildEncounter: () => Promise.resolve(),
      addPlayTimeDelta: () => {},
      overworldItemManager: {
        getActiveItemBalls: () => [],
        hasBlockingItemBall: () => false,
        isSolidObstacle: () => false,
      },
      storyFlags,
      itemfinderHUD: { isActive: () => false },
      dayCareManager: { onStepTaken: () => 0 },
      playerParty: [],
      seenSpecies: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      roamingManager: { getActiveRoamerOnRoute: () => undefined },
      inventory: { balls: {}, items: {}, tms: ['HM04'], badges: ['plain'] },
      bugContestManager: { state: { isActive: false } },
      invalidateNpcCache: (id: string) => cache.invalidate(id),
      getDialogueCount: () => dialogueCount,
    };
    return { ctx, mapManager };
  }

  it('matches exact original pokecrystal source sequence, step duration, dust lifetime/offsets, animation, and SFX', () => {
    const playerMoveAsm = fs.readFileSync(
      path.join(RAW_DIR, 'engine__overworld__player_movement.asm'),
      'utf8'
    );
    expect(playerMoveAsm).toContain('.CheckStrengthBoulder:');
    expect(playerMoveAsm).toContain('set BOULDER_MOVING_F, [hl]');
    expect(playerMoveAsm).toContain('STRENGTH_BOULDER_F');

    const mapObjAsm = fs.readFileSync(
      path.join(RAW_DIR, 'engine__overworld__map_objects.asm'),
      'utf8'
    );
    expect(mapObjAsm).toContain('MovementFunction_Strength:');
    expect(mapObjAsm).toContain('ld de, SFX_STRENGTH');
    expect(mapObjAsm).toContain('call SpawnStrengthBoulderDust');
    expect(mapObjAsm).toContain('STEP_TYPE_STRENGTH_BOULDER');
    expect(mapObjAsm).toContain('StepFunction_StrengthBoulder:');
    expect(mapObjAsm).toContain('MovementFunction_BoulderDust:');
    expect(mapObjAsm).toContain('OBJECT_ACTION_BOULDER_DUST');
    // Slow step = 16 frames (1 px/frame), normal walk = 8 frames (2 px/frame)
    expect(mapObjAsm).toMatch(/; slow\s+db\s+0,\s+1,\s+16,\s+1/);
    expect(mapObjAsm).toMatch(/; normal\s+db\s+0,\s+2,\s+8,\s+2/);
    // Dust coords match DOWN(0,-4), UP(0,8), LEFT(6,2), RIGHT(-6,2)
    expect(mapObjAsm).toContain('db  0, -4');
    expect(mapObjAsm).toContain('db  0,  8');
    expect(mapObjAsm).toContain('db  6,  2');
    expect(mapObjAsm).toContain('db -6,  2');

    const actionAsm = fs.readFileSync(
      path.join(RAW_DIR, 'engine__overworld__map_object_action.asm'),
      'utf8'
    );
    expect(actionAsm).toContain('SetFacingBoulderDust:');
    expect(actionAsm).toContain('and 2');
    expect(actionAsm).toContain('FACING_BOULDER_DUST_1');

    const facingsAsm = fs.readFileSync(path.join(RAW_DIR, 'data__sprites__facings.asm'), 'utf8');
    expect(facingsAsm).toContain('FacingBoulderDust1:');
    expect(facingsAsm).toContain('FacingBoulderDust2:');

    const sfxAsm = fs.readFileSync(path.join(RAW_DIR, 'audio__sfx.asm'), 'utf8');
    expect(sfxAsm).toContain('Sfx_Strength_Ch8:');
    expect(sfxAsm).toContain('noise_note 4, 10, 2, 35');
    expect(sfxAsm).toContain('noise_note 8, 15, 1, 52');

    // Verify our constants match the extracted ratios
    expect(STRENGTH_BOULDER_STEP_FRAMES).toBe(16);
    expect(STRENGTH_DUST_FRAMES).toBe(34);
    expect(STRENGTH_DUST_ANIM_INTERVAL_FRAMES).toBe(2);
    expect(STRENGTH_BOULDER_SLIDE_TIME).toBeCloseTo(GridPhysics.BASE_TRAVERSAL_TIME * 2, 6);
    expect(STRENGTH_DUST_LIFETIME).toBeCloseTo(
      STRENGTH_BOULDER_SLIDE_TIME * (34 / 16),
      6
    );
    expect(STRENGTH_DUST_OFFSETS).toEqual({
      DOWN: { x: 0, y: -4 },
      UP: { x: 0, y: 8 },
      LEFT: { x: 6, y: 2 },
      RIGHT: { x: -6, y: 2 },
    });
  });

  it.each(ALL_BOULDERS)(
    '$mapId ($x, $y): plays STRENGTH + spawns dust with no bump; player waits until boulder stops; silent when blocked',
    ({ mapId, x, y }) => {
      const map = loadMap(mapId);
      const cache = new ActiveNpcCache();

      for (const dir of DIRS) {
        const npcs = createNpcsByMap()[mapId];
        const boulder = npcs.find((n) => n.x === x && n.y === y && isStrengthBoulder(n))!;
        const [dx, dy] = DELTA[dir];
        const tx = x + dx;
        const ty = y + dy;
        const standX = x - dx;
        const standY = y - dy;
        const flags = new Set<string>([STRENGTH_ACTIVE_FLAG]);
        const player = makePlayer(standX, standY, dir);
        const heldDirRef: { dir: Direction | null } = { dir };
        const { ctx, mapManager } = makeTickerCtx(map, player, npcs, flags, heldDirRef, cache);

        const blockedByNpc = npcs.some((n) => n !== boulder && n.x === tx && n.y === ty);
        const open =
          tx >= 0 &&
          ty >= 0 &&
          tx < map.width &&
          ty < map.height &&
          map.collisionGrid[ty * map.width + tx] === 0 &&
          !blockedByNpc &&
          !GridPhysics.isStepWalled(x, y, dx, dy, mapManager.getTileType);

        sfxCalls = [];
        dustCalls = [];

        // Tick 1: start push
        OverworldTickerCoordinator.updateOverworldTick(0.12, ctx as any);
        if (open) {
          expect(boulder.isMoving, `${mapId} ${dir}`).toBe(true);
          expect(boulder.direction, `${mapId} ${dir}`).toBe(dir);
          expect(sfxCalls, `${mapId} ${dir} sfx`).toEqual(['STRENGTH']);
          expect(dustCalls, `${mapId} ${dir} dust`).toEqual([{ boulderId: boulder.id, dir }]);
          // Player MUST wait while boulder is still sliding
          expect([player.x, player.y], `${mapId} ${dir} player waits`).toEqual([standX, standY]);
          expect(player.isMoving, `${mapId} ${dir} player not moving yet`).toBe(false);

          // Tick 2: still mid-slide (0.24s < 0.48s), player still waits, no extra SFX/dust/bump
          OverworldTickerCoordinator.updateOverworldTick(0.12, ctx as any);
          expect(boulder.isMoving, `${mapId} ${dir} still sliding`).toBe(true);
          expect(player.isMoving, `${mapId} ${dir} still waiting`).toBe(false);
          expect(sfxCalls, `${mapId} ${dir} no repeat sfx`).toEqual(['STRENGTH']);
          expect(dustCalls, `${mapId} ${dir} no repeat dust`).toHaveLength(1);

          // Tick 3: finish boulder slide (total 0.50s >= 0.48s)
          OverworldTickerCoordinator.updateOverworldTick(0.26, ctx as any);
          expect(boulder.isMoving, `${mapId} ${dir} stopped`).toBe(false);
          expect([boulder.x, boulder.y], `${mapId} ${dir} landed`).toEqual([tx, ty]);
          // Player still has not stepped in on the tick the boulder stops
          expect([player.x, player.y], `${mapId} ${dir} player ready`).toEqual([standX, standY]);

          // Tick 4: player now walks into vacated tile
          OverworldTickerCoordinator.updateOverworldTick(0.12, ctx as any);
          expect(player.isMoving, `${mapId} ${dir} player follows`).toBe(true);
          expect([player.targetX, player.targetY], `${mapId} ${dir} follow target`).toEqual([x, y]);
          expect(sfxCalls, `${mapId} ${dir} never bumped`).toEqual(['STRENGTH']);
        } else {
          // Blocked: no sound, no dust, no bump
          expect(boulder.isMoving, `${mapId} ${dir} blocked`).toBe(false);
          expect([boulder.x, boulder.y], `${mapId} ${dir} stayed`).toEqual([x, y]);
          expect(sfxCalls, `${mapId} ${dir} blocked silent`).toEqual([]);
          expect(dustCalls, `${mapId} ${dir} blocked no dust`).toEqual([]);
        }
      }
    }
  );

  it('spawns, tracks, animates, and cleans up boulder dust puff in OverworldParticleAndVfxPool', () => {
    const pool = new OverworldParticleAndVfxPool(64);
    const fg = new Container();
    const stage = new Container();
    pool.init({ screen: { width: 800, height: 600 } } as any, fg, stage);

    const boulder: GridEntity = {
      id: 'boulder_test',
      x: 5,
      y: 5,
      gridX: 5,
      gridY: 5,
      targetX: 6,
      targetY: 5,
      renderX: 5,
      renderY: 5,
      direction: 'RIGHT',
      isMoving: true,
      isJumping: false,
      progress: 0,
      spriteType: 'boulder',
    };

    pool.spawnBoulderDust(boulder, 'RIGHT');
    expect(pool.getActiveBoulderDustCount()).toBe(1);
    expect(fg.children.length).toBe(1);

    const dustNode = fg.children[0];
    // Offset for RIGHT is (-6, 2) GB px * 4 = (-24, +8) world px from tile center (5.5*64, 5.5*64)
    expect(dustNode.x).toBe(5.5 * 64 - 24);
    expect(dustNode.y).toBe(5.5 * 64 + 8);

    // Move boulder half a tile; dust tracks it
    boulder.renderX = 5.5;
    pool.updateParticles(STRENGTH_DUST_LIFETIME * 0.25);
    expect(dustNode.x).toBe(6.0 * 64 - 24);
    expect(pool.getActiveBoulderDustCount()).toBe(1);

    // Advance past lifetime; dust cleans up cleanly
    pool.updateParticles(STRENGTH_DUST_LIFETIME * 0.8);
    expect(pool.getActiveBoulderDustCount()).toBe(0);
    expect(fg.children.length).toBe(0);
  });
});
