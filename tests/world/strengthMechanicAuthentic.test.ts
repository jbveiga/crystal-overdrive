import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type Direction, type GridEntity } from '../../src/world/GridPhysics';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { ActiveNpcCache } from '../../src/world/ActiveNpcCache';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcShared';
import {
  STRENGTH_ACTIVE_FLAG,
  STONE_TABLE,
  ASK_STRENGTH_TEXT,
  BOULDERS_MOVE_TEXT,
  BOULDERS_MAY_MOVE_TEXT,
  isStrengthActive,
  isStrengthBoulder,
  resetStrengthActive,
  useStrengthFromParty,
  usedStrengthText,
} from '../../src/world/strengthBoulders';
import type { MapData } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';
import { DIRS, DELTA, opposite } from './playthroughNavigator';

const ROOT = process.cwd();
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));

/** Every map in our data with a SPRITEMOVEDATA_STRENGTH_BOULDER in scripts/pokecrystal_raw/. */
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

function makeTickerCtx(
  map: MapData,
  player: GridEntity,
  npcs: GridEntity[],
  storyFlags: Set<string>,
  heldDirRef: { dir: Direction | null },
  hud: OverworldHUD,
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
    overworldItemManager: { getActiveItemBalls: () => [], hasBlockingItemBall: () => false, isSolidObstacle: () => false },
    storyFlags,
    itemfinderHUD: { isActive: () => false },
    dayCareManager: { onStepTaken: () => 0 },
    playerParty: [PokemonFactory.create('machoke', 30, ['strength'])],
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

describe('Authentic Pokémon Crystal Strength mechanic', () => {
  let doc: MockDocument;
  let keys: Function[];
  let hud: OverworldHUD;
  let onA: () => void = () => {};

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    keys = env.keyListeners;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onSpeedCycle: () => 1,
      onMenuToggle: () => {},
      onPartyOpen: () => {},
      onBagOpen: () => {},
      onMartOpen: () => {},
      onSaveGame: () => {},
      onInteract: () => onA(),
      isModalOpen: () => false,
    });
    hud.show();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const pressKey = (key: string) => {
    const ev = { type: 'keydown', key, code: key, repeat: false, preventDefault() {}, stopPropagation() {} };
    for (const fn of [...keys]) fn(ev);
  };

  it('matches canonical Strength texts and reset logic in scripts/pokecrystal_raw/', () => {
    const textAsm = fs.readFileSync(path.join(RAW_DIR, 'data__text__common_2.asm'), 'utf8');
    expect(textAsm).toContain('_AskStrengthText::');
    expect(textAsm).toContain('Want to use');
    expect(textAsm).toContain('_BouldersMoveText::');
    expect(textAsm).toContain('Boulders may now');
    expect(textAsm).toContain('_BouldersMayMoveText::');
    expect(textAsm).toContain('A #MON may be');
    expect(textAsm).toContain('_UseStrengthText::');
    expect(textAsm).toContain('_MoveBoulderText::');
    expect(textAsm).toContain('move boulders.');

    const warpAsm = fs.readFileSync(path.join(RAW_DIR, 'engine__overworld__warp_connection.asm'), 'utf8');
    expect(warpAsm).toContain('call ResetBikeFlags');

    const flagAsm = fs.readFileSync(path.join(RAW_DIR, 'home__flag.asm'), 'utf8');
    expect(flagAsm).toContain('ResetBikeFlags::');

    // Maps mentioned in the prompt with NO Strength boulders in original Crystal asm:
    for (const asm of [
      'maps__VictoryRoad.asm',
      'maps__DragonsDenB1F.asm',
      'maps__TeamRocketBaseB1F.asm',
      'maps__TeamRocketBaseB2F.asm',
      'maps__TeamRocketBaseB3F.asm',
    ]) {
      expect(parseAsmBoulders(asm), asm).toEqual([]);
    }
  });

  it('pressing A facing a boulder shows all three canonical prompts via Enter + choice dialogue', () => {
    const map = loadMap('union_cave_b1f');
    const npcs = createNpcsByMap().union_cave_b1f;
    const boulder = npcs.find((n) => n.id === 'union_cave_b1f_boulder')!;
    const router = createDefaultNpcInteractionRouter();
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);

    const makeCtx = (withStrength: boolean, flags: Set<string>) => ({
      playerName: 'GOLD',
      playerParty: [PokemonFactory.create('machoke', 30, withStrength ? ['strength'] : ['karate_chop'])],
      inventory: { balls: {}, items: {}, tms: withStrength ? ['HM04'] : [], badges: withStrength ? ['plain'] : [] },
      player: makePlayer(boulder.x, boulder.y + 1, 'UP'),
      storyFlags: flags,
      mapManager,
      getOppositeDirection: opposite,
      npcsByMap: { [map.id]: npcs },
      openDialogue: (p: string[], s?: string, done?: () => void) => hud.openDialogue(p, s, done),
      openChoiceDialogue: (p: string[], s: string, cb: (c: 'YES' | 'NO') => void) =>
        hud.openChoiceDialogue(p, s, cb),
      showToast: () => {},
      renderMap: () => {},
      saveCurrentGame: () => {},
    });

    // 1. Missing move/badge -> BouldersMayMoveText
    const flagsNoBadge = new Set<string>();
    onA = () => { router.dispatch(boulder, map, makeCtx(false, flagsNoBadge) as any); };
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(BOULDERS_MAY_MOVE_TEXT[0]);
    expect(isStrengthActive(flagsNoBadge)).toBe(false);
    pressKey('Enter');
    expect(hud.isDialogueOpen()).toBe(false);

    // 2. Ready -> AskStrengthText; choose NO -> flag stays off
    const flagsAsk = new Set<string>();
    onA = () => { router.dispatch(boulder, map, makeCtx(true, flagsAsk) as any); };
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(ASK_STRENGTH_TEXT[0]);
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    pressKey('ArrowDown'); // move choice cursor to NO
    pressKey('Enter');
    expect(isStrengthActive(flagsAsk)).toBe(false);
    expect(hud.isDialogueOpen()).toBe(false);

    // 3. Ready -> AskStrengthText; choose YES -> sets flag & shows usedStrengthText
    onA = () => { router.dispatch(boulder, map, makeCtx(true, flagsAsk) as any); };
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    pressKey('Enter'); // confirm YES
    vi.advanceTimersByTime(5000);
    expect(isStrengthActive(flagsAsk)).toBe(true);
    const monName = 'Machoke';
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(usedStrengthText(monName)[0]);
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(usedStrengthText(monName)[1]);
    pressKey('Enter');
    expect(hud.isDialogueOpen()).toBe(false);

    // 4. Already active -> BouldersMoveText
    onA = () => { router.dispatch(boulder, map, makeCtx(true, flagsAsk) as any); };
    pressKey('Enter');
    vi.advanceTimersByTime(5000);
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(BOULDERS_MOVE_TEXT[0]);
    pressKey('Enter');
    expect(hud.isDialogueOpen()).toBe(false);
  });

  it('activates Strength from the party menu and refuses without the Plain Badge', () => {
    const mon = PokemonFactory.create('machoke', 30, ['strength']);
    const flags = new Set<string>();
    let closed = false;
    const pages: string[] = [];

    const refusal = useStrengthFromParty(
      mon,
      {
        playerParty: [mon],
        inventory: { balls: {}, items: {}, tms: ['HM04'], badges: [] } as any,
        storyFlags: flags,
        openDialogue: (p) => pages.push(...p),
      },
      () => { closed = true; }
    );
    expect(refusal).toBe('Sorry! A new BADGE is required.');
    expect(closed).toBe(false);
    expect(isStrengthActive(flags)).toBe(false);

    const ok = useStrengthFromParty(
      mon,
      {
        playerParty: [mon],
        inventory: { balls: {}, items: {}, tms: ['HM04'], badges: ['plain'] } as any,
        storyFlags: flags,
        openDialogue: (p) => pages.push(...p),
      },
      () => { closed = true; }
    );
    expect(ok).toBeNull();
    expect(closed).toBe(true);
    expect(isStrengthActive(flags)).toBe(true);
    expect(pages).toEqual(usedStrengthText(mon.nickname || 'MACHOKE'));
  });

  it.each(ALL_BOULDERS)('$mapId ($x, $y): walking pushes smoothly with no dialogue when active, bumps when inactive', ({ mapId, x, y }) => {
    const map = loadMap(mapId);
    const cache = new ActiveNpcCache();

    for (const dir of DIRS) {
      const npcs = createNpcsByMap()[mapId];
      const boulder = npcs.find((n) => n.x === x && n.y === y && isStrengthBoulder(n))!;
      expect(boulder, `${mapId} ${x},${y}`).toBeTruthy();
      const [dx, dy] = DELTA[dir];
      const tx = x + dx;
      const ty = y + dy;
      const standX = x - dx;
      const standY = y - dy;
      const flags = new Set<string>();
      const player = makePlayer(standX, standY, dir);
      const heldDirRef: { dir: Direction | null } = { dir };
      const { ctx, mapManager } = makeTickerCtx(map, player, npcs, flags, heldDirRef, hud, cache);

      // Inactive: walking does NOT push the boulder
      OverworldTickerCoordinator.updateOverworldTick(0.12, ctx as any);
      expect([boulder.x, boulder.y]).toEqual([x, y]);
      expect(boulder.isMoving).toBe(false);

      // Active: walking pushes smoothly if destination is open, stays put if blocked
      flags.add(STRENGTH_ACTIVE_FLAG);
      const blockedByNpc = npcs.some((n) => n !== boulder && n.x === tx && n.y === ty);
      const open =
        tx >= 0 &&
        ty >= 0 &&
        tx < map.width &&
        ty < map.height &&
        map.collisionGrid[ty * map.width + tx] === 0 &&
        !blockedByNpc &&
        !GridPhysics.isStepWalled(x, y, dx, dy, mapManager.getTileType);

      OverworldTickerCoordinator.updateOverworldTick(0.12, ctx as any);
      if (open) {
        expect(boulder.isMoving, `${mapId} ${dir} mid-step`).toBe(true);
        expect(boulder.renderX !== x || boulder.renderY !== y, `${mapId} ${dir} interpolated`).toBe(true);
        // Finish the boulder's slow slide (original: 16 frames; the player holds still, .no_bump)
        heldDirRef.dir = null;
        OverworldTickerCoordinator.updateOverworldTick(0.5, ctx as any);
        expect([boulder.x, boulder.y], `${mapId} ${dir}`).toEqual([tx, ty]);
        expect([player.x, player.y], `${mapId} ${dir}`).toEqual([standX, standY]);
        // Only StoneTable hole fall opens a dialogue
        const hole = STONE_TABLE[mapId]?.[boulder.id];
        const fell = !!hole && hole.x === tx && hole.y === ty;
        expect(ctx.getDialogueCount(), `${mapId} ${dir}`).toBe(fell ? 1 : 0);
      } else {
        expect([boulder.x, boulder.y], `${mapId} ${dir}`).toEqual([x, y]);
        expect(ctx.getDialogueCount(), `${mapId} ${dir}`).toBe(0);
      }
    }
  });

  it('pushes continuously tile after tile with zero dialogue per push and resets flag on map leave', () => {
    const map = loadMap('union_cave_b1f');
    const npcs = createNpcsByMap().union_cave_b1f;
    const boulder = npcs.find((n) => n.id === 'union_cave_b1f_boulder')!;
    const flags = new Set<string>([STRENGTH_ACTIVE_FLAG]);
    const player = makePlayer(boulder.x + 1, boulder.y, 'LEFT');
    const heldDirRef: { dir: Direction | null } = { dir: 'LEFT' };
    const cache = new ActiveNpcCache();
    const { ctx } = makeTickerCtx(map, player, npcs, flags, heldDirRef, hud, cache);

    // Push 2 consecutive tiles left (7,10 -> 6,10 -> 5,10): the boulder slides first, the player then
    // walks into the vacated tile, and the next push starts from there (original player_movement.asm).
    OverworldTickerCoordinator.updateOverworldTick(0.5, ctx as any);
    expect([boulder.x, boulder.y]).toEqual([6, 10]);
    OverworldTickerCoordinator.updateOverworldTick(0.25, ctx as any);
    OverworldTickerCoordinator.updateOverworldTick(0.5, ctx as any);
    expect([boulder.x, boulder.y]).toEqual([5, 10]);
    expect(ctx.getDialogueCount()).toBe(0);

    // Leaving map resets Strength-active flag (ResetBikeFlags)
    resetStrengthActive(flags);
    expect(isStrengthActive(flags)).toBe(false);
  });

  it.each(
    Object.entries(STONE_TABLE).flatMap(([mapId, table]) =>
      Object.entries(table).map(([boulderId, hole]) => ({ mapId, boulderId, ...hole }))
    )
  )('$mapId $boulderId falls into its StoneTable hole ($x, $y) with original text', ({ mapId, boulderId, x, y, flag, text }) => {
    const map = loadMap(mapId);
    const npcs = createNpcsByMap()[mapId];
    const boulder = npcs.find((n) => n.id === boulderId)!;
    const dir = DIRS.find(
      (d) =>
        map.collisionGrid[(y - DELTA[d][1]) * map.width + (x - DELTA[d][0])] === 0 &&
        map.collisionGrid[(y - DELTA[d][1] * 2) * map.width + (x - DELTA[d][0] * 2)] === 0
    )!;
    const [dx, dy] = DELTA[dir];
    Object.assign(boulder, { x: x - dx, y: y - dy, gridX: x - dx, gridY: y - dy, targetX: x - dx, targetY: y - dy, renderX: x - dx, renderY: y - dy });
    const flags = new Set<string>([STRENGTH_ACTIVE_FLAG]);
    const player = makePlayer(x - dx * 2, y - dy * 2, dir);
    const heldDirRef: { dir: Direction | null } = { dir };
    const cache = new ActiveNpcCache();
    const { ctx } = makeTickerCtx(map, player, npcs, flags, heldDirRef, hud, cache);

    OverworldTickerCoordinator.updateOverworldTick(0.5, ctx as any);
    expect([boulder.x, boulder.y]).toEqual([x, y]);
    expect(flags.has(flag)).toBe(true);
    expect(ctx.getDialogueCount()).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(String((doc.getElementById('dialogue-text') as any)?.innerText)).toContain(text);
  });
});
