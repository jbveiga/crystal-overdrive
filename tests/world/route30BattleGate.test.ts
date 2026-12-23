import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { Direction, MapData } from '../../src/types/game';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { applyMapNpcStoryMutations, npcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import { getEarlyJohtoQuestInteractions } from '../../src/world/interactions/EarlyJohtoQuestInteractions';

const ROUTE30_MAP_PATH = path.resolve(__dirname, '../../public/assets/data/maps/route_30.json');
const ROUTE30_ASM_PATH = path.resolve(__dirname, '../../scripts/pokecrystal_raw/maps__Route30.asm');

function loadRoute30(): MapData {
  return JSON.parse(fs.readFileSync(ROUTE30_MAP_PATH, 'utf8')) as MapData;
}

function getActiveRoute30Npcs(storyFlags: Set<string>): GridEntity[] {
  const raw = npcsByMap.route_30.map((n) => ({ ...n }));
  return applyMapNpcStoryMutations('route_30', raw, storyFlags);
}

function makePlayer(x: number, y: number, direction: Direction = 'UP'): GridEntity {
  return {
    id: 'player',
    x,
    y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction,
    isMoving: false,
    isJumping: false,
    progress: 0,
    isPlayer: true,
  };
}

function makeWalkability(map: MapData, activeNpcs: GridEntity[]) {
  const npcSet = new Set(activeNpcs.map((n) => `${n.x},${n.y}`));
  const tileLookup = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 1;
    return map.groundLayer[y * map.width + x];
  };
  const isWalkable = (x: number, y: number): boolean => {
    const t = tileLookup(x, y);
    if (t !== 0 && t !== 2) return false;
    if (npcSet.has(`${x},${y}`)) return false;
    return true;
  };
  return { tileLookup, isWalkable };
}

function stepEntity(
  player: GridEntity,
  direction: Direction,
  isWalkable: (x: number, y: number) => boolean,
  tileLookup: (x: number, y: number) => number
): void {
  GridPhysics.updateEntity(player, 0.12, direction, isWalkable, tileLookup);
  if (player.isMoving) {
    GridPhysics.updateEntity(player, 0.12, null, isWalkable, tileLookup);
  }
}

function reachableFrom(
  map: MapData,
  activeNpcs: GridEntity[],
  startX: number,
  startY: number,
  ignoreNpcs: ReadonlySet<string> = new Set()
): Set<string> {
  const filteredNpcs = activeNpcs.filter((n) => !ignoreNpcs.has(n.id));
  const { isWalkable, tileLookup } = makeWalkability(map, filteredNpcs);
  const visited = new Set<string>([`${startX},${startY}`]);
  const queue: Array<[number, number]> = [[startX, startY]];
  const dirs: Array<[number, number]> = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue;
      const t = tileLookup(nx, ny);
      // South-only ledge can only be crossed heading DOWN
      if (t === 4 && dy === 1) {
        const lx = nx;
        const ly = ny + 1;
        const lkey = `${lx},${ly}`;
        if (ly < map.height && isWalkable(lx, ly) && !visited.has(lkey)) {
          visited.add(lkey);
          queue.push([lx, ly]);
        }
        continue;
      }
      const key = `${nx},${ny}`;
      if (!visited.has(key) && isWalkable(nx, ny)) {
        visited.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return visited;
}

describe('Route 30 battling youngster gate (YoungsterJoey_ImportantBattleScript)', () => {
  const map = loadRoute30();

  it('matches canonical maps__Route30.asm coordinates and dialogue', () => {
    const asm = fs.readFileSync(ROUTE30_ASM_PATH, 'utf8');
    expect(asm).toContain('object_event  5, 26, SPRITE_YOUNGSTER, SPRITEMOVEDATA_STANDING_UP');
    expect(asm).toContain('YoungsterJoey_ImportantBattleScript, EVENT_ROUTE_30_BATTLE');
    expect(asm).toContain('Go, RATTATA!');
    expect(asm).toContain('TACKLE!');
    expect(asm).toContain('What? This is a');
    expect(asm).toContain('Leave me alone!');
  });

  it.each([
    ['new game (empty flags)', []],
    ['has Mystery Egg (not yet delivered to Elm)', ['HAS_MYSTERY_EGG']],
  ])('blocks the west fork before clearing (%s)', (_label, flags) => {
    const storyFlags = new Set<string>(flags);
    const activeNpcs = getActiveRoute30Npcs(storyFlags);
    const gate = activeNpcs.find((n) => n.id === 'r30_battle_youngster');

    expect(gate).toBeDefined();
    expect(gate!.x).toBe(5);
    expect(gate!.y).toBe(26);
    expect(gate!.direction).toBe('UP');
    expect(gate!.wanders).toBe(false);
    expect(gate!.movementType).toBe('STILL');
    expect(gate!.pages).toEqual([
      'Go, RATTATA! TACKLE!',
      'What? This is a big battle! Leave me alone!',
    ]);

    const { isWalkable, tileLookup } = makeWalkability(map, activeNpcs);

    // Real movement: player at (5, 27) tries to walk UP into (5, 26)
    const player = makePlayer(5, 27, 'UP');
    stepEntity(player, 'UP', isWalkable, tileLookup);
    expect(player.x).toBe(5);
    expect(player.y).toBe(27);
    expect(player.isMoving).toBe(false);

    // South-only ledges at (2..4, 25) also cannot be walked UP from row 26
    for (const lx of [2, 3, 4]) {
      const ledgePlayer = makePlayer(lx, 26, 'UP');
      stepEntity(ledgePlayer, 'UP', isWalkable, tileLookup);
      expect(ledgePlayer.x).toBe(lx);
      expect(ledgePlayer.y).toBe(26);
    }

    // West fork to Route 31 is sealed, east fork to Mr. Pokémon's House remains open
    const reach = reachableFrom(map, activeNpcs, 5, 27, new Set(['youngster_mikey', 'bug_catcher_don']));
    expect(reach.has('5,0')).toBe(false);
    expect(reach.has('17,5')).toBe(true);
  });

  const CLEAR_AND_SAVE_SAFETY_FLAGS = [
    ['EVENT_GAVE_MYSTERY_EGG_TO_ELM', 'original clear condition (ElmsLab.asm:341)'],
    ['EVENT_ROUTE_30_BATTLE', 'original battle scene flag (ElmsLab.asm:345)'],
    ['route_31_entered', 'save safety: already entered Route 31'],
    ['route_32_entered', 'save safety: already entered Route 32'],
    ['route32_attendant_cleared', 'save safety: already cleared Route 32 checkpoint'],
    ['falkner_defeated', 'save safety: already defeated Falkner'],
    ['bugsy_defeated', 'save safety: already defeated Bugsy'],
    ['slowpoke_well_cleared', 'save safety: already cleared Slowpoke Well'],
    ['EVENT_CLEARED_SLOWPOKE_WELL', 'save safety: canonical Slowpoke Well flag'],
  ] as const;

  it.each(CLEAR_AND_SAVE_SAFETY_FLAGS)(
    'clears gate and allows north movement with flag %s (%s)',
    (flag) => {
      const storyFlags = new Set<string>([flag]);
      expect(isNpcActiveForStoryFlags('r30_battle_youngster', storyFlags)).toBe(false);

      const activeNpcs = getActiveRoute30Npcs(storyFlags);
      expect(activeNpcs.find((n) => n.id === 'r30_battle_youngster')).toBeUndefined();

      const { isWalkable, tileLookup } = makeWalkability(map, activeNpcs);

      // Real movement: player walks UP from (5, 27) straight through (5, 26), (5, 25), (5, 24)
      const player = makePlayer(5, 27, 'UP');
      stepEntity(player, 'UP', isWalkable, tileLookup);
      expect(player.x).toBe(5);
      expect(player.y).toBe(26);

      stepEntity(player, 'UP', isWalkable, tileLookup);
      expect(player.x).toBe(5);
      expect(player.y).toBe(25);

      stepEntity(player, 'UP', isWalkable, tileLookup);
      expect(player.x).toBe(5);
      expect(player.y).toBe(24);

      const reach = reachableFrom(map, activeNpcs, 5, 27, new Set(['youngster_mikey', 'bug_catcher_don']));
      expect(reach.has('5,0')).toBe(true);
    }
  );

  it('sets route_31_entered when transitioning onto route_31', () => {
    const storyFlags = new Set<string>();
    OverworldWarpAndMapTransitionController.applyMapStoryMutations(
      { storyFlags } as any,
      { id: 'route_31', width: 20, height: 10, collisionGrid: [] } as unknown as MapData
    );
    expect(storyFlags.has('route_31_entered')).toBe(true);
  });

  it('sets both EVENT_GAVE_MYSTERY_EGG_TO_ELM and EVENT_ROUTE_30_BATTLE when delivering the Mystery Egg to Elm', () => {
    const interactions = getEarlyJohtoQuestInteractions();
    const elmHandler = interactions.find((i) => i.npcIds?.includes('elm_npc'));
    expect(elmHandler).toBeDefined();

    const storyFlags = new Set<string>(['HAS_MYSTERY_EGG', 'EVENT_RIVAL_NAMED']);
    const ctx = {
      playerName: 'GOLD',
      storyFlags,
      playerParty: [{ speciesId: 'cyndaquil', level: 5 }],
      inventory: { keyItems: ['MYSTERY EGG'], balls: {} as Record<string, number> },
      missionManager: {
        reconcileStarterState: vi.fn(),
        checkStoryFlags: vi.fn(),
      },
      openDialogue: vi.fn((_pages, _speaker, cb) => {
        if (cb) cb();
      }),
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    };

    const handled = elmHandler!.handler(
      { id: 'elm_npc', speaker: '🔬 PROF. ELM' } as GridEntity,
      map,
      ctx as any
    );
    expect(handled).toBe(true);
    expect(storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')).toBe(true);
    expect(storyFlags.has('EVENT_ROUTE_30_BATTLE')).toBe(true);
    expect(isNpcActiveForStoryFlags('r30_battle_youngster', storyFlags)).toBe(false);
  });
});
