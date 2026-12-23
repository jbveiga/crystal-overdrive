import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/game';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { TEAM_ROCKET_BASE_B1F_TRAPS } from '../../src/world/OverworldItemfinderAndNpcStepper';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { PokemonInstance } from '../../src/types/pokemon';

const RAW_ASM_PATH = path.resolve(
  process.cwd(),
  'scripts/pokecrystal_raw/maps__TeamRocketBaseB1F.asm'
);
const MAP_JSON_PATH = path.resolve(
  process.cwd(),
  'public/assets/data/maps/team_rocket_base_b1f.json'
);

interface ParsedTrap {
  name: string;
  x: number;
  y: number;
  flag: string;
  speciesId: string;
  level: number;
}

function parseOriginalAsmTraps(): ParsedTrap[] {
  const raw = fs.readFileSync(RAW_ASM_PATH, 'utf8');

  const speciesMap = new Map<string, { speciesId: string; level: number }>();
  const funcPattern =
    /^(VoltorbExplodingTrap|GeodudeExplodingTrap|KoffingExplodingTrap):\s*[\s\S]*?loadwildmon\s+([A-Z]+),\s*(\d+)/gm;
  for (const m of raw.matchAll(funcPattern)) {
    speciesMap.set(m[1], {
      speciesId: m[2].toLowerCase(),
      level: Number(m[3]),
    });
  }

  const labelPattern =
    /^(ExplodingTrap\d+):\s*\r?\n\s*checkevent\s+(EVENT_EXPLODING_TRAP_\d+)\s*\r?\n\s*iftrue\s+NoExplodingTrap\s*\r?\n\s*scall\s+([A-Za-z]+ExplodingTrap)/gm;
  const labelInfo = new Map<string, { flag: string; trapFn: string }>();
  for (const m of raw.matchAll(labelPattern)) {
    labelInfo.set(m[1], { flag: m[2], trapFn: m[3] });
  }

  const coordPattern =
    /^\s*coord_event\s+(\d+),\s*(\d+),\s*SCENE_TEAMROCKETBASEB1F_TRAPS,\s*(ExplodingTrap\d+)/gm;
  const traps: ParsedTrap[] = [];
  for (const m of raw.matchAll(coordPattern)) {
    const name = m[3];
    const info = labelInfo.get(name);
    if (!info) throw new Error(`Missing label definition for ${name}`);
    const mon = speciesMap.get(info.trapFn);
    if (!mon) throw new Error(`Missing mon definition for ${info.trapFn}`);
    traps.push({
      name,
      x: Number(m[1]),
      y: Number(m[2]),
      flag: info.flag,
      speciesId: mon.speciesId,
      level: mon.level,
    });
  }
  return traps;
}

const originalTraps = parseOriginalAsmTraps();
const realB1fMap: MapData = JSON.parse(fs.readFileSync(MAP_JSON_PATH, 'utf8'));

function createStepContext(storyFlags: Set<string>, map: MapData) {
  const triggeredBattles: Array<{ mon: PokemonInstance; opts?: any }> = [];
  const lockCalls: boolean[] = [];
  const saveCurrentGame = vi.fn();
  const npcsByMap: Record<string, any[]> = { [map.id]: [] };

  const player = {
    id: 'player',
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    renderX: 0,
    renderY: 0,
    direction: 'DOWN' as const,
    isMoving: false,
    progress: 0,
    isPlayer: true,
  };

  const tickerCtx: any = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => false,
    isDialogueOpen: () => false,
    isMenuOpen: () => false,
    isAnyModalOpen: () => false,
    setCutsceneLocked: (locked: boolean) => {
      lockCalls.push(locked);
    },
    npcsByMap,
    player,
    mapManager: {
      getCurrentMap: () => map,
      isCurrentMapOutdoor: () => false,
      checkWarp: () => null,
      isWalkable: () => true,
      isWalkableInBounds: () => true,
      getTileType: () => 0,
      decrementRepelStep: () => ({ expiredJustNow: false }),
    },
    gameClock: {
      tick: () => ({ dtWorld: 0.016, dtPlayer: 0.016 }),
      getTimeOfDay: () => 'DAY',
    },
    overworldHUD: {
      isDialogueOpen: () => false,
      getHeldDirection: () => null,
      openDialogue: vi.fn(),
      showToast: vi.fn(),
    },
    audioManager: {
      playSfx: vi.fn(),
    },
    overworldRenderer: {
      updateAmbientLighting: () => {},
      spawnGrassRustle: () => {},
    },
    itemfinderHUD: {
      isActive: () => false,
    },
    dayCareManager: {
      onStepTaken: () => {},
    },
    storyFlags,
    playerParty: [PokemonFactory.create('feraligatr', 35)],
    seenSpecies: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    addPlayTimeDelta: () => {},
    saveCurrentGame,
    triggerBattle: (mon: PokemonInstance, opts?: any) => {
      triggeredBattles.push({ mon, opts });
      opts?.onBattleEnd?.({ winner: 'PLAYER', caught: false });
    },
    getActiveMapNpcs: () => npcsByMap[map.id],
    populateWorldNpcs: () => npcsByMap[map.id],
    handleMapTransition: () => {},
    executeWarpTransition: async () => {},
  };

  const stepOnto = (x: number, y: number) => {
    player.x = x;
    player.y = Math.max(0, y - 1);
    player.targetX = x;
    player.targetY = y;
    player.renderX = x;
    player.renderY = Math.max(0, y - 1);
    player.direction = 'DOWN';
    player.isMoving = true;
    player.progress = 0.99;
    OverworldTickerCoordinator.updateOverworldTick(0.016, tickerCtx);
  };

  return { tickerCtx, player, triggeredBattles, lockCalls, saveCurrentGame, stepOnto };
}

describe('Team Rocket Base B1F Exploding Traps (maps__TeamRocketBaseB1F.asm)', () => {
  it('matches all 22 coord_event traps, flags, species, levels, and walkable tiles', () => {
    expect(originalTraps).toHaveLength(22);
    expect(TEAM_ROCKET_BASE_B1F_TRAPS).toHaveLength(originalTraps.length);

    for (const orig of originalTraps) {
      const impl = TEAM_ROCKET_BASE_B1F_TRAPS.find((t) => t.x === orig.x && t.y === orig.y);
      expect(impl, `missing trap ${orig.name} at (${orig.x}, ${orig.y})`).toBeDefined();
      expect(impl!.flag).toBe(orig.flag);
      expect(impl!.speciesId).toBe(orig.speciesId);
      expect(impl!.level).toBe(orig.level);
      expect(impl!.moves).toContain('selfdestruct');

      const tileCollision = realB1fMap.collisionGrid[orig.y * realB1fMap.width + orig.x];
      expect(tileCollision, `trap ${orig.name} at (${orig.x}, ${orig.y}) is non-walkable`).toBe(0);
    }
  });

  it.each(originalTraps)(
    'triggers $name ($speciesId Lv.$level, $flag) once at ($x, $y) through real step logic',
    (trap) => {
      const crySpy = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
      try {
        const storyFlags = new Set<string>();
        const { triggeredBattles, lockCalls, saveCurrentGame, stepOnto } = createStepContext(
          storyFlags,
          realB1fMap
        );

        stepOnto(trap.x, trap.y);

        expect(triggeredBattles).toHaveLength(1);
        expect(triggeredBattles[0].mon.speciesId).toBe(trap.speciesId);
        expect(triggeredBattles[0].mon.level).toBe(trap.level);
        expect(triggeredBattles[0].mon.moves.map((m) => m.moveId)).toContain('selfdestruct');
        expect(storyFlags.has(trap.flag)).toBe(true);
        expect(crySpy).toHaveBeenCalledWith(trap.speciesId);
        expect(lockCalls).toEqual([true, false]);
        expect(saveCurrentGame).toHaveBeenCalledTimes(1);

        // Walking onto the same tile again must NOT fire the trap a second time
        stepOnto(trap.x, trap.y);
        expect(triggeredBattles).toHaveLength(1);
        expect(saveCurrentGame).toHaveBeenCalledTimes(1);
      } finally {
        crySpy.mockRestore();
      }
    }
  );

  it('still fires traps when security cameras are disabled (matches SCENE_TEAMROCKETBASEB1F_TRAPS)', () => {
    const crySpy = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    try {
      const storyFlags = new Set<string>(['EVENT_SECURITY_CAMERA_DISABLED']);
      const { triggeredBattles, stepOnto } = createStepContext(storyFlags, realB1fMap);

      stepOnto(2, 7);

      expect(triggeredBattles).toHaveLength(1);
      expect(triggeredBattles[0].mon.speciesId).toBe('koffing');
      expect(triggeredBattles[0].mon.level).toBe(21);
      expect(storyFlags.has('EVENT_EXPLODING_TRAP_1')).toBe(true);
    } finally {
      crySpy.mockRestore();
    }
  });

  it('does not trigger traps on safe non-trap tiles inside the trap room', () => {
    const trapCoords = new Set(originalTraps.map((t) => `${t.x},${t.y}`));
    const safeTiles: Array<[number, number]> = [];
    for (let y = 7; y <= 13; y++) {
      for (let x = 1; x <= 5; x++) {
        if (!trapCoords.has(`${x},${y}`)) {
          safeTiles.push([x, y]);
        }
      }
    }
    expect(safeTiles.length).toBeGreaterThan(0);

    const storyFlags = new Set<string>();
    const { triggeredBattles, stepOnto } = createStepContext(storyFlags, realB1fMap);
    for (const [x, y] of safeTiles) {
      stepOnto(x, y);
    }

    expect(triggeredBattles).toHaveLength(0);
    expect(storyFlags.size).toBe(0);
  });

  it('keeps OverworldItemfinderAndNpcStepper free of PixiJS and DOM imports', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/world/OverworldItemfinderAndNpcStepper.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
  });
});
