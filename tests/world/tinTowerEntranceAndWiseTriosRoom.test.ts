import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { MapData } from '../../src/types/game';
import { createEcruteakToRoute39Npcs } from '../../src/world/npcs/ecruteakToRoute39Npcs';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcShared';
import { evaluateWarpProgressionGuards } from '../../src/world/OverworldWarpProgressionGuards';
import {
  handleEcruteakTinTowerEntranceSage,
  handleWiseTriosRoomSage,
} from '../../src/world/interactions/TinTowerHoOhInteractions';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const tilesDir = path.resolve(__dirname, '../../public/assets/tiles');

function loadMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8'));
}

function canWalkBetween(
  map: MapData,
  start: [number, number],
  goal: [number, number],
  blockedTiles: Set<string>
): boolean {
  const key = (x: number, y: number) => `${x},${y}`;
  if (blockedTiles.has(key(start[0], start[1]))) return false;
  const queue: Array<[number, number]> = [start];
  const visited = new Set<string>([key(start[0], start[1])]);
  const dirs = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    if (x === goal[0] && y === goal[1]) return true;
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      const k = key(nx, ny);
      if (visited.has(k) || blockedTiles.has(k)) continue;
      const col = map.collisionGrid[ny * map.width + nx];
      if (col !== 0 && col !== 2) continue;
      visited.add(k);
      queue.push([nx, ny]);
    }
  }
  return false;
}

function makeGuardContext(
  currentMap: MapData,
  warp: MapData['warps'][number],
  storyFlags: Set<string>,
  badges: string[] = [],
  keyItems: string[] = []
) {
  let dialogue: string[] = [];
  let speaker = '';
  const blocked = evaluateWarpProgressionGuards(
    {
      player: { isMoving: true, progress: 0.5 } as any,
      storyFlags,
      inventory: { badges, keyItems, items: {}, balls: {}, tms: [], money: 0 } as any,
      setCutsceneLocked: () => {},
      overworldHUD: {
        openDialogue: (pages: string[], spk?: string) => {
          dialogue = pages;
          speaker = spk || '';
        },
      } as any,
      triggerAzaleaRivalAmbush: () => {},
    } as any,
    currentMap,
    warp
  );
  return { blocked, dialogue, speaker };
}

function makeNpcCtx(
  storyFlags: Set<string>,
  badges: string[] = [],
  keyItems: string[] = [],
  defeatedTrainers: Set<string> = new Set()
) {
  let lastPages: string[] = [];
  let lastSpeaker = '';
  let lastBattleOptions: any = null;
  const ctx: Partial<NpcInteractionContext> = {
    playerName: 'Gold',
    storyFlags,
    defeatedTrainers,
    playerParty: [PokemonFactory.create('typhlosion', 50, ['flamethrower'])],
    inventory: { badges, keyItems, items: {}, balls: {}, tms: [], money: 0 },
    openDialogue: (pages: string[], speaker?: string, cb?: () => void) => {
      lastPages = pages;
      lastSpeaker = speaker || '';
      cb?.();
    },
    triggerBattle: (_enemy: any, opts: any) => {
      lastBattleOptions = opts;
      return Promise.resolve();
    },
    saveCurrentGame: () => {},
    renderMap: () => {},
  };
  return {
    ctx: ctx as NpcInteractionContext,
    getLastPages: () => lastPages,
    getLastSpeaker: () => lastSpeaker,
    getLastBattleOptions: () => lastBattleOptions,
  };
}

describe('Ecruteak Tin Tower Entrance & Wise Trio Room', () => {
  const ecruteak = loadMap('ecruteak_city');
  const entrance = loadMap('ecruteak_tin_tower_entrance');
  const wiseRoom = loadMap('wise_trios_room');
  const tinTower1F = loadMap('tin_tower_1f');
  const npcsByMap = createEcruteakToRoute39Npcs();

  it('builds both map JSONs with exact dimensions, existing tile PNGs, and reciprocal warps', () => {
    expect(entrance.width).toBe(20);
    expect(entrance.height).toBe(18);
    expect(entrance.collisionGrid.length).toBe(360);
    expect(entrance.tileMap?.length).toBe(360);

    expect(wiseRoom.width).toBe(8);
    expect(wiseRoom.height).toBe(8);
    expect(wiseRoom.collisionGrid.length).toBe(64);
    expect(wiseRoom.tileMap?.length).toBe(64);

    for (const m of [entrance, wiseRoom]) {
      for (const tile of new Set(m.tileMap || [])) {
        expect(fs.existsSync(path.join(tilesDir, `${tile}.png`)), `Missing tile ${tile}`).toBe(true);
      }
      for (const w of m.warps) {
        expect(m.collisionGrid[w.y * m.width + w.x], `Warp (${w.x},${w.y}) in ${m.id} must be walkable`).toBe(0);
      }
    }

    // Ecruteak <-> Entrance
    expect(ecruteak.warps).toEqual(
      expect.arrayContaining([
        { x: 18, y: 11, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 4, targetY: 17 },
        { x: 20, y: 2, targetMapId: 'wise_trios_room', targetX: 7, targetY: 4 },
        { x: 20, y: 3, targetMapId: 'wise_trios_room', targetX: 7, targetY: 5 },
      ])
    );
    expect(entrance.warps).toEqual([
      { x: 4, y: 17, targetMapId: 'ecruteak_city', targetX: 18, targetY: 11 },
      { x: 5, y: 17, targetMapId: 'ecruteak_city', targetX: 18, targetY: 11 },
      { x: 5, y: 3, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 17, targetY: 15 },
      { x: 17, y: 15, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 5, targetY: 3 },
      { x: 17, y: 3, targetMapId: 'wise_trios_room', targetX: 1, targetY: 4 },
    ]);
    expect(wiseRoom.warps).toEqual([
      { x: 7, y: 4, targetMapId: 'ecruteak_city', targetX: 20, targetY: 2 },
      { x: 7, y: 5, targetMapId: 'ecruteak_city', targetX: 20, targetY: 3 },
      { x: 1, y: 4, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 17, targetY: 3 },
    ]);
    expect(tinTower1F.warps).toEqual(
      expect.arrayContaining([{ x: 9, y: 15, targetMapId: 'ecruteak_city', targetX: 37, targetY: 7 }])
    );
  });

  it('places all NPCs on walkable tiles with canonical teams', () => {
    const entranceNpcs = npcsByMap.ecruteak_tin_tower_entrance || [];
    const wiseNpcs = npcsByMap.wise_trios_room || [];
    expect(entranceNpcs.length).toBe(4);
    expect(wiseNpcs.length).toBe(6);

    for (const npc of entranceNpcs) {
      expect(entrance.collisionGrid[npc.y * entrance.width + npc.x], npc.id).toBe(0);
    }
    for (const npc of wiseNpcs) {
      expect(wiseRoom.collisionGrid[npc.y * wiseRoom.width + npc.x], npc.id).toBe(0);
    }

    const expectedTeams = [
      ['wise_trio_room_gaku', ['noctowl', 'flareon']],
      ['wise_trio_room_masa', ['noctowl', 'jolteon']],
      ['wise_trio_room_koji', ['noctowl', 'vaporeon']],
    ] as const;
    for (const [id, species] of expectedTeams) {
      const npc = wiseNpcs.find((n) => n.id === id)!;
      expect(npc.trainerTeam?.map((p) => p.speciesId)).toEqual(species);
      expect(npc.trainerTeam?.every((p) => p.level === 32)).toBe(true);
    }
  });

  it.each([
    {
      label: 'Before Radio Tower, no Fog Badge',
      flags: [] as string[],
      badges: [] as string[],
      keyItems: [] as string[],
      npcId: 'tin_tower_entrance_sage_1',
      expectedText: 'off limits to anyone without ECRUTEAK',
      opensLane: false,
    },
    {
      label: 'Before Radio Tower, with Fog Badge',
      flags: [] as string[],
      badges: ['fog'],
      keyItems: [] as string[],
      npcId: 'tin_tower_entrance_sage_1',
      expectedText: 'Please, go right through',
      opensLane: true,
    },
    {
      label: 'After Radio Tower, no Clear Bell',
      flags: ['EVENT_CLEARED_RADIO_TOWER'],
      badges: ['fog'],
      keyItems: [] as string[],
      npcId: 'tin_tower_entrance_sage_1',
      expectedText: 'A momentous event has occurred',
      opensLane: false,
    },
    {
      label: 'After Radio Tower, with Clear Bell',
      flags: ['EVENT_CLEARED_RADIO_TOWER', 'has_clear_bell'],
      badges: ['fog'],
      keyItems: ['CLEAR BELL'],
      npcId: 'tin_tower_entrance_sage_1',
      expectedText: 'CLEAR BELL',
      opensLane: true,
    },
    {
      label: 'After Radio Tower, Koji already allows passage',
      flags: ['EVENT_CLEARED_RADIO_TOWER', 'EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER'],
      badges: ['fog'],
      keyItems: ['CLEAR BELL'],
      npcId: 'tin_tower_entrance_sage_1',
      expectedText: 'Please, do go on',
      opensLane: false,
    },
    {
      label: 'Wandering sage before Clear Bell',
      flags: [] as string[],
      badges: ['fog'],
      keyItems: [],
      npcId: 'tin_tower_entrance_wandering_sage',
      expectedText: 'nine-tier tower',
      opensLane: false,
    },
    {
      label: 'Wandering sage after Clear Bell',
      flags: ['has_clear_bell'],
      badges: ['fog'],
      keyItems: ['CLEAR BELL'],
      npcId: 'tin_tower_entrance_wandering_sage',
      expectedText: 'TIN TOWER shook',
      opensLane: false,
    },
  ])('handles entrance sage variant: $label', ({ flags, badges, keyItems, npcId, expectedText, opensLane }) => {
    const storyFlags = new Set(flags);
    const { ctx, getLastPages } = makeNpcCtx(storyFlags, badges, keyItems);
    const npc = (npcsByMap.ecruteak_tin_tower_entrance || []).find((n) => n.id === npcId)!;
    expect(handleEcruteakTinTowerEntranceSage(npc, entrance, ctx)).toBe(true);
    expect(getLastPages().join(' ')).toContain(expectedText);
    if (opensLane) {
      expect(storyFlags.has('EVENT_RANG_CLEAR_BELL_1')).toBe(true);
    }
  });

  it('gating flags swap Wise Trio NPC groups in wise_trios_room and defeating Koji allows passage', () => {
    // Before Clear Bell: trio 1 visible, trio 2 hidden
    const preFlags = new Set<string>();
    expect(isNpcActiveForStoryFlags('wise_trio_room_sage_1', preFlags)).toBe(true);
    expect(isNpcActiveForStoryFlags('wise_trio_room_sage_3', preFlags)).toBe(true);
    expect(isNpcActiveForStoryFlags('wise_trio_room_koji', preFlags)).toBe(false);

    // With Clear Bell: trio 1 hidden, trio 2 visible
    const bellFlags = new Set<string>(['has_clear_bell']);
    expect(isNpcActiveForStoryFlags('wise_trio_room_sage_1', bellFlags)).toBe(false);
    expect(isNpcActiveForStoryFlags('wise_trio_room_koji', bellFlags)).toBe(true);

    // Defeating Koji grants passage
    const { ctx, getLastBattleOptions, getLastPages } = makeNpcCtx(bellFlags, ['fog'], ['CLEAR BELL']);
    const koji = (npcsByMap.wise_trios_room || []).find((n) => n.id === 'wise_trio_room_koji')!;
    handleWiseTriosRoomSage(koji, wiseRoom, ctx);
    getLastBattleOptions().onVictory();
    expect(bellFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER')).toBe(true);
    expect(getLastPages().join(' ')).toContain('Please, do go on and enter the TIN TOWER ahead');

    // After Suicune resolved: both groups hidden
    const postFlags = new Set<string>(['EVENT_FOUGHT_SUICUNE']);
    expect(isNpcActiveForStoryFlags('wise_trio_room_sage_1', postFlags)).toBe(false);
    expect(isNpcActiveForStoryFlags('wise_trio_room_koji', postFlags)).toBe(false);
  });

  it('blocks the walking path into Tin Tower before the gate flags and opens the full path after', () => {
    const entranceSelfWarp = entrance.warps.find((w) => w.x === 5 && w.y === 3)!;
    const entranceToWiseWarp = entrance.warps.find((w) => w.targetMapId === 'wise_trios_room')!;
    const wiseToEcruteakWarp = wiseRoom.warps.find((w) => w.x === 7 && w.y === 4)!;
    const ecruteakToTinWarp = ecruteak.warps.find((w) => w.targetMapId === 'tin_tower_1f')!;

    // 1. BEFORE gate flags (no fog badge)
    const noBadgeFlags = new Set<string>();
    const noBadgeNpcBlocks = new Set(
      (npcsByMap.ecruteak_tin_tower_entrance || [])
        .filter((n) => isNpcActiveForStoryFlags(n.id, noBadgeFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    expect(canWalkBetween(entrance, [4, 17], [5, 3], noBadgeNpcBlocks)).toBe(false);
    expect(makeGuardContext(entrance, entranceSelfWarp, noBadgeFlags).blocked).toBe(true);

    // 2. AFTER Radio Tower cleared, WITHOUT Clear Bell
    const radioFlags = new Set<string>(['EVENT_CLEARED_RADIO_TOWER']);
    const radioNpcBlocks = new Set(
      (npcsByMap.ecruteak_tin_tower_entrance || [])
        .filter((n) => isNpcActiveForStoryFlags(n.id, radioFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    expect(canWalkBetween(entrance, [4, 17], [5, 3], radioNpcBlocks)).toBe(false);
    expect(makeGuardContext(entrance, entranceSelfWarp, radioFlags, ['fog']).blocked).toBe(true);
    expect(makeGuardContext(wiseRoom, wiseToEcruteakWarp, radioFlags, ['fog']).blocked).toBe(true);

    // 3. WITH Clear Bell, BEFORE Koji allows passage (Sage Koji is active at (6, 4) in Wise Trio's Room)
    const bellOnlyFlags = new Set<string>(['EVENT_CLEARED_RADIO_TOWER', 'has_clear_bell']);
    expect(isNpcActiveForStoryFlags('wise_trio_room_koji', bellOnlyFlags)).toBe(true);

    // 4. AFTER gate flags (Clear Bell + Koji allows passage): full walking path is open!
    const openFlags = new Set<string>([
      'EVENT_CLEARED_RADIO_TOWER',
      'has_clear_bell',
      'EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER',
    ]);
    const entranceOpenBlocks = new Set(
      (npcsByMap.ecruteak_tin_tower_entrance || [])
        .filter((n) => isNpcActiveForStoryFlags(n.id, openFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    const wiseOpenBlocks = new Set(
      (npcsByMap.wise_trios_room || [])
        .filter((n) => isNpcActiveForStoryFlags(n.id, openFlags))
        .map((n) => `${n.x},${n.y}`)
    );

    expect(canWalkBetween(entrance, [4, 17], [5, 3], entranceOpenBlocks)).toBe(true);
    expect(makeGuardContext(entrance, entranceSelfWarp, openFlags, ['fog'], ['CLEAR BELL']).blocked).toBe(false);
    expect(canWalkBetween(entrance, [17, 15], [17, 3], entranceOpenBlocks)).toBe(true);
    expect(makeGuardContext(entrance, entranceToWiseWarp, openFlags, ['fog'], ['CLEAR BELL']).blocked).toBe(false);
    expect(canWalkBetween(wiseRoom, [1, 4], [7, 4], wiseOpenBlocks)).toBe(true);
    expect(makeGuardContext(wiseRoom, wiseToEcruteakWarp, openFlags, ['fog'], ['CLEAR BELL']).blocked).toBe(false);
    expect(canWalkBetween(ecruteak, [20, 2], [37, 7], new Set())).toBe(true);
    expect(makeGuardContext(ecruteak, ecruteakToTinWarp, openFlags, ['fog'], ['CLEAR BELL']).blocked).toBe(false);
  });
});
