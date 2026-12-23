import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { createNpcsByMap, getNpcsForMap } from '../../src/world/npcData';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { MAP_BGM_TABLE } from '../../src/audio/mapBgmTable';
import type { Direction, MapData, WarpEvent } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8')) as MapData;
const MAP_IDS = ['lavender_town', 'fuchsia_city', 'mr_fujis_house', 'bills_older_sisters_house'];
const BUNDLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/world_maps.json'), 'utf8')) as MapData[];

/** Real HUD, key listeners, ticker, MapManager and interaction router, standing on (x, y) of a real map. */
function boot(mapId: string, x: number, y: number, direction: Direction) {
  const env = installMockDomGlobals();
  const keyUp: Array<(e: unknown) => void> = [];
  const add = (globalThis as any).window.addEventListener;
  (globalThis as any).window.addEventListener = (type: string, fn: (e: unknown) => void) => {
    if (type === 'keyup') keyUp.push(fn);
    add(type, fn);
  };
  resetDefaultContainers(env.doc);

  const manager = new MapManager();
  for (const id of MAP_IDS) manager.registerMap(readMap(id));
  manager.setCurrentMap(mapId);
  const npcsByMap = createNpcsByMap();
  const player = {
    id: 'player', x, y, targetX: x, targetY: y, gridX: x, gridY: y, renderX: x, renderY: y,
    direction, isMoving: false, progress: 0, isPlayer: true,
  } as GridEntity;
  // Late-game save: the roaming beasts, Slowpoke Well and Rocket Hideout stories are all done.
  const storyFlags = new Set(['beasts_awakened', 'slowpoke_well_cleared', 'rocket_base_generator_cleared', 'EVENT_CLEARED_ROCKET_HIDEOUT']);
  const warps: WarpEvent[] = [];
  const router = createDefaultNpcInteractionRouter();
  let locked = false;

  // Mirrors handleInteract in src/main.ts.
  const interact = () => {
    if (player.isMoving || hud.isDialogueOpen()) return;
    const map = manager.getCurrentMap()!;
    const { dx, dy } = GridPhysics.getDirectionDelta(player.direction);
    const facingX = player.x + dx, facingY = player.y + dy;
    const npc = getNpcsForMap(map.id, storyFlags, npcsByMap).find((n) => n.x === facingX && n.y === facingY);
    if (npc) {
      router.dispatch(npc, map, {
        storyFlags, player, npcsByMap, mapManager: manager, playerParty: [], inventory: {},
        openDialogue: (p: string[], s?: string, cb?: () => void) => hud.openDialogue(p, s, cb),
        getOppositeDirection: (d: Direction) => ({ UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' } as const)[d],
      } as any);
      return;
    }
    FieldObstacleDispatcher.handleFieldAndBgInteraction(
      { mapManager: manager, player, storyFlags, playerParty: [], openDialogue: (p: string[], s?: string) => hud.openDialogue(p, s) } as any,
      map, facingX, facingY
    );
  };
  const hud = new OverworldHUD('overworld-hud-container', { onMenuToggle: () => {}, onInteract: interact, isModalOpen: () => false });
  hud.setTextSpeed('INSTANT');
  hud.show();

  const event = (code: string) => ({
    key: code, code, repeat: false, shiftKey: false, defaultPrevented: false,
    preventDefault() {}, stopPropagation() {}, target: env.doc.body,
  });
  const press = (code: string) => {
    for (const listener of [...env.keyListeners]) listener(event(code));
  };
  const release = (code: string) => {
    for (const listener of keyUp) listener(event(code));
  };

  const tick = () =>
    OverworldTickerCoordinator.updateOverworldTick(0.05, {
      getGameState: () => 'OVERWORLD', isCutsceneLocked: () => locked, isDialogueOpen: () => hud.isDialogueOpen(),
      isMenuOpen: () => false, isAnyModalOpen: () => false, player, mapManager: manager, storyFlags,
      visitedMaps: new Set(MAP_IDS),
      overworldItemManager: { getCollectedFlags: () => new Set(), getActiveItemBallFlagAt: () => null, isSolidObstacle: () => false },
      gameClock: { playerSpeed: 1, getTimeOfDay: () => 'DAY', tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }) },
      roamingManager: { getAllRoamers: () => [] }, missionManager: {}, itemfinderHUD: { isActive: () => false },
      overworldHUD: hud, audioManager: { playSfx: vi.fn() },
      overworldRenderer: {
        updateAmbientLighting: vi.fn(), spawnGrassRustle: vi.fn(), updatePlayerPosition: vi.fn(),
        setPlayerDirection: vi.fn(), setPlayerMoving: vi.fn(), updateNpcs: vi.fn(),
      },
      getActiveMapNpcs: () => [], populateWorldNpcs: () => [], handleMapTransition: vi.fn(),
      executeWarpTransition: async (warp: WarpEvent) => {
        locked = true; // the real transition locks input before its first await
        warps.push(warp);
      },
      saveCurrentGame: vi.fn(), triggerWildEncounter: vi.fn(async () => {}), addPlayTimeDelta: vi.fn(),
      isSurfEnabled: () => false,
    } as any);

  /** Holds an arrow key until a warp fires (or 40 frames pass). */
  const walk = (code: string) => {
    press(code);
    for (let i = 0; i < 40 && warps.length === 0; i++) tick();
    release(code);
  };
  const text = () => (env.doc.body.querySelector('#dialogue-text') as any).innerText as string;
  const speaker = () => (env.doc.body.querySelector('#dialogue-speaker') as any).innerText as string;

  /** Presses Enter once to talk, then once per page, returning every page the dialogue box showed. */
  const talk = () => {
    const pages: string[] = [];
    press('Enter');
    const who = hud.isDialogueOpen() ? speaker() : '';
    for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) {
      pages.push(text());
      press('Enter');
      release('Enter');
    }
    return { who, pages };
  };

  return { warps, walk, talk, manager, npcsByMap };
}

const DOORS: Array<[string, number, number, string, string, number, number]> = [
  // from map, start x, start y, key, target map, landing x, landing y
  ['lavender_town', 5, 10, 'ArrowUp', 'mr_fujis_house', 2, 7],
  ['mr_fujis_house', 2, 6, 'ArrowDown', 'lavender_town', 5, 10],
  ['mr_fujis_house', 3, 6, 'ArrowDown', 'lavender_town', 5, 10],
  ['fuchsia_city', 11, 28, 'ArrowUp', 'bills_older_sisters_house', 2, 7],
  ['bills_older_sisters_house', 2, 6, 'ArrowDown', 'fuchsia_city', 11, 28],
  ['bills_older_sisters_house', 3, 6, 'ArrowDown', 'fuchsia_city', 11, 28],
];

// Text from maps__MrFujisHouse.asm / maps__BillsOlderSistersHouse.asm (#MON -> POKéMON, one page per `para`).
const NPCS: Array<[string, number, number, string, string[]]> = [
  ['mr_fujis_house', 4, 1, 'SUPER NERD', ["MR.FUJI does live here, but he's not", 'home now.', 'He should be at the SOUL HOUSE.']],
  ['mr_fujis_house', 3, 4, 'LASS', ['Some cold-hearted people stop caring for their POKéMON.', 'Grandpa takes in the poor homeless', 'POKéMON and takes care of them.']],
  ['mr_fujis_house', 7, 4, 'PSYDUCK', ['PSYDUCK: Gu-guwa?']],
  ['mr_fujis_house', 5, 5, 'NIDORINO', ['NIDORINO: Gyun!']],
  ['mr_fujis_house', 1, 3, 'PIDGEY', ['PIDGEY: Pijji!']],
  ['bills_older_sisters_house', 2, 3, 'POKEFAN F', ["My grandpa is at my brother BILL's on CERULEAN CAPE."]],
  ['bills_older_sisters_house', 6, 4, 'YOUNGSTER', ['I saw these weird, slow POKéMON on CYCLING ROAD.']],
];

describe('Missing Kanto houses (Mr. Fuji and Bill’s older sister)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(DOORS)('walks %s (%i,%i) %s into %s', (from, x, y, key, to, tx, ty) => {
    const game = boot(from, x, y, key === 'ArrowUp' ? 'UP' : 'DOWN');
    game.walk(key);
    expect(game.warps).toHaveLength(1);
    expect(game.warps[0]).toMatchObject({ targetMapId: to, targetX: tx, targetY: ty });
    const target = readMap(to);
    expect(target.collisionGrid[ty * target.width + tx]).toBe(0);
  });

  it.each(NPCS)('talks in %s to the entity at (%i,%i) with Enter: %s', (mapId, x, y, who, pages) => {
    const cry = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    // Stand below the NPC, facing up.
    const game = boot(mapId, x, y + 1, 'UP');
    expect(game.manager.getCurrentMap()!.collisionGrid[(y + 1) * game.manager.getCurrentMap()!.width + x]).toBe(0);
    expect(game.talk()).toEqual({ who, pages });
    const species = ['PSYDUCK', 'NIDORINO', 'PIDGEY'].includes(who) ? [[who.toLowerCase()]] : [];
    expect(cry.mock.calls).toEqual(species);
  });

  it.each([0, 1])('reads Mr. Fuji’s bookshelf at (%i,1) with Enter', (x) => {
    const game = boot('mr_fujis_house', x, 2, 'UP');
    expect(game.talk()).toEqual({ who: '📚 BOOKSHELF', pages: ["It's crammed full of difficult POKéMON books."] });
  });

  it('places every original object on a walkable tile, with tiles, music and bundle entries', () => {
    const npcsByMap = createNpcsByMap();
    for (const [id, width, count] of [['mr_fujis_house', 10, 5], ['bills_older_sisters_house', 8, 2]] as const) {
      const map = readMap(id);
      expect([map.width, map.height]).toEqual([width, 8]);
      expect(npcsByMap[id]).toHaveLength(count);
      for (const npc of npcsByMap[id]) expect(map.collisionGrid[npc.y * width + npc.x]).toBe(0);
      for (const tile of map.tileMap ?? []) {
        expect(fs.existsSync(path.join(ROOT, `public/assets/tiles/${tile}.png`)), tile).toBe(true);
      }
      expect(BUNDLE.find((m) => m.id === id)).toEqual(map);
    }
    // MUSIC_LAVENDER_TOWN and MUSIC_CELADON_CITY (data/maps/maps.asm) use the same tracks as those towns here.
    expect(MAP_BGM_TABLE.mr_fujis_house).toBe(MAP_BGM_TABLE.lavender_town);
    expect(MAP_BGM_TABLE.bills_older_sisters_house).toBe(MAP_BGM_TABLE.celadon_city);
  });
});
