import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { EvolutionManager } from '../../src/world/EvolutionManager';
import { executeMove } from '../../src/battle/state/BattleMoveAndItemExecutor';
import { isEcruteakGymSafeTile, ECRUTEAK_GYM_SAFE_SET } from '../../src/world/ecruteakGymMaze';
import { GridPhysics, GridEntity } from '../../src/world/GridPhysics';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';

describe('TICKET-GAMEPLAY-FIDELITY-01: Moves, Evolutions, Holes, Ecruteak Gym & Turn-in-Place', () => {
  const repoRoot = path.resolve(__dirname, '../..');
  const mapsDir = path.resolve(repoRoot, 'public/assets/data/maps');

  // =========================================================================
  // 1. Battle Move Execution Engine (Synthesis, Drains, Boosts, Status, Fixed)
  // =========================================================================
  describe('1. Move Execution Fidelity: Synthesis, Drains, Boosts & Fixed Damage', () => {
    it('executes Synthesis healing in clear weather (50% max HP) without dealing damage', () => {
      const chikorita = PokemonFactory.create('chikorita', 25, ['synthesis']);
      chikorita.stats.hp = 100;
      chikorita.currentHp = 30; // 30 / 100 HP

      const opponent = PokemonFactory.create('rattata', 20, ['tackle']);
      const synthesisMove = PokemonFactory.getMoveData('synthesis');
      expect(synthesisMove.healFraction).toBe(0.5);
      expect(synthesisMove.isWeatherHeal).toBe(true);

      const events: any[] = [];
      executeMove({
        attacker: chikorita,
        defender: opponent,
        move: synthesisMove,
        events,
        weather: 'NONE',
        furyCutterStreaks: new Map(),
      });

      // Assert chikorita healed 50 HP (from 30 to 80), opponent took 0 damage
      expect(chikorita.currentHp).toBe(80);
      expect(opponent.currentHp).toBe(opponent.stats.hp);
      expect(events.some((e) => e.type === 'HEAL' && e.healedAmount === 50)).toBe(true);
      expect(events.some((e) => e.type === 'DAMAGE')).toBe(false);
    });

    it('executes weather scaling on Synthesis (66% in SUN, 25% in RAIN)', () => {
      const chikorita = PokemonFactory.create('chikorita', 25, ['synthesis']);
      chikorita.stats.hp = 120;
      chikorita.currentHp = 10;
      const opponent = PokemonFactory.create('rattata', 20);
      const synthesisMove = PokemonFactory.getMoveData('synthesis');

      // 1. SUN weather: 2/3 of 120 = 80 HP
      const sunEvents: any[] = [];
      executeMove({
        attacker: chikorita,
        defender: opponent,
        move: synthesisMove,
        events: sunEvents,
        weather: 'SUN',
        furyCutterStreaks: new Map(),
      });
      expect(chikorita.currentHp).toBe(90); // 10 + 80 = 90

      // 2. RAIN weather: 1/4 of 120 = 30 HP
      chikorita.currentHp = 10;
      const rainEvents: any[] = [];
      executeMove({
        attacker: chikorita,
        defender: opponent,
        move: synthesisMove,
        events: rainEvents,
        weather: 'RAIN',
        furyCutterStreaks: new Map(),
      });
      expect(chikorita.currentHp).toBe(40); // 10 + 30 = 40
    });

    it('executes Rest to 100% full heal and grants 2-turn SLP condition', () => {
      const snorlax = PokemonFactory.create('snorlax', 30, ['rest']);
      snorlax.stats.hp = 200;
      snorlax.currentHp = 20;
      snorlax.status = 'PSN';

      const opponent = PokemonFactory.create('rattata', 20);
      const restMove = PokemonFactory.getMoveData('rest');

      const events: any[] = [];
      executeMove({
        attacker: snorlax,
        defender: opponent,
        move: restMove,
        events,
        furyCutterStreaks: new Map(),
      });

      expect(snorlax.currentHp).toBe(200);
      expect(snorlax.status).toBe('SLP');
      expect(snorlax.sleepTurns).toBe(2);
      expect(events.some((e) => e.type === 'STATUS' && e.status === 'SLP')).toBe(true);
    });

    it('executes Giga Drain and heals the attacker for 50% of direct damage dealt', () => {
      const bellsprout = PokemonFactory.create('bellsprout', 25, ['gigadrain']);
      bellsprout.stats.hp = 100;
      bellsprout.currentHp = 20; // Needs healing

      const geodude = PokemonFactory.create('geodude', 20, ['tackle']);
      const gigaDrainMove = PokemonFactory.getMoveData('gigadrain');
      expect(gigaDrainMove.drainFraction).toBe(0.5);

      const events: any[] = [];
      executeMove({
        attacker: bellsprout,
        defender: geodude,
        move: gigaDrainMove,
        events,
        furyCutterStreaks: new Map(),
      });

      const dmgEvent = events.find((e) => e.type === 'DAMAGE' && e.targetId === geodude.uid);
      expect(dmgEvent).toBeDefined();
      expect(dmgEvent.damage).toBeGreaterThan(0);

      const expectedHeal = Math.min(bellsprout.stats.hp - 20, Math.floor(dmgEvent.damage * 0.5));
      expect(bellsprout.currentHp).toBe(20 + expectedHeal);
      expect(events.some((e) => e.type === 'HEAL' && e.targetId === bellsprout.uid)).toBe(true);
    });

    it('executes fixed-damage moves (Night Shade matches attacker level, Dragon Rage does 40 HP)', () => {
      const gastly = PokemonFactory.create('gastly', 33, ['nightshade']);
      const opponent = PokemonFactory.create('rattata', 20);
      opponent.currentHp = 100;
      opponent.stats.hp = 100;

      const nightShade = PokemonFactory.getMoveData('nightshade');
      const events: any[] = [];
      executeMove({
        attacker: gastly,
        defender: opponent,
        move: nightShade,
        events,
        furyCutterStreaks: new Map(),
      });

      const dmgEvent = events.find((e) => e.type === 'DAMAGE');
      expect(dmgEvent.damage).toBe(33); // Level 33

      // Dragon Rage (flat 40 damage)
      const dragonRage = PokemonFactory.getMoveData('dragonrage');
      const events2: any[] = [];
      executeMove({
        attacker: gastly,
        defender: opponent,
        move: dragonRage,
        events: events2,
        furyCutterStreaks: new Map(),
      });
      const dmgEvent2 = events2.find((e) => e.type === 'DAMAGE');
      expect(dmgEvent2.damage).toBe(40);
    });
  });

  // =========================================================================
  // 2. Strict Evolution History for Pokédex Caught Registration
  // =========================================================================
  describe('2. Strict Evolution History for Pokédex Caught Registration', () => {
    it('registers pre-evolutions as caught ONLY when actually evolved through EvolutionManager', () => {
      // 1. Player catches a Geodude
      const geodude = PokemonFactory.create('geodude', 10);
      expect(PokemonFactory.getOwnedAndEvolvedSpeciesIds(geodude)).toEqual(['geodude']);

      // 2. Player evolves Geodude into Graveler
      EvolutionManager.executeEvolution(geodude, 'graveler');
      expect(geodude.speciesId).toBe('graveler');
      expect(geodude.previousSpeciesIds).toEqual(['geodude']);
      expect(new Set(PokemonFactory.getOwnedAndEvolvedSpeciesIds(geodude))).toEqual(new Set(['geodude', 'graveler']));

      // 3. Player evolves Graveler into Golem
      EvolutionManager.executeEvolution(geodude, 'golem');
      expect(geodude.speciesId).toBe('golem');
      expect(geodude.previousSpeciesIds).toEqual(['geodude', 'graveler']);
      const allOwned = new Set(PokemonFactory.getOwnedAndEvolvedSpeciesIds(geodude));
      expect(allOwned.has('geodude')).toBe(true);
      expect(allOwned.has('graveler')).toBe(true);
      expect(allOwned.has('golem')).toBe(true);
    });

    it('does NOT register pre-evolution chain if player directly catches an evolved Pokémon (e.g. wild Golem)', () => {
      // Player catches an already-evolved Golem in the wild
      const wildGolem = PokemonFactory.create('golem', 45);

      // Verify wild Golem has no prior evolution history under the player
      expect(wildGolem.previousSpeciesIds).toBeUndefined();

      const registeredCaught = PokemonFactory.getOwnedAndEvolvedSpeciesIds(wildGolem);
      expect(registeredCaught).toEqual(['golem']);

      // Explicitly assert that Geodude and Graveler are NOT marked as caught
      const caughtSet = new Set(registeredCaught);
      expect(caughtSet.has('golem')).toBe(true);
      expect(caughtSet.has('geodude')).toBe(false);
      expect(caughtSet.has('graveler')).toBe(false);
    });
  });

  // =========================================================================
  // 3. One-Way Pitfalls & Burned Tower Stairs (7, 15)
  // =========================================================================
  describe('3. One-Way Pitfalls & Burned Tower Stairs Integration', () => {
    it('verifies Burned Tower (7, 15) stairs connect 1F and B1F bidirectionally', () => {
      const bt1f = JSON.parse(fs.readFileSync(path.join(mapsDir, 'burned_tower_1f.json'), 'utf8'));
      const btb1f = JSON.parse(fs.readFileSync(path.join(mapsDir, 'burned_tower_b1f.json'), 'utf8'));

      const stair1f = bt1f.warps.find((w: any) => w.x === 7 && w.y === 15);
      expect(stair1f).toBeDefined();
      expect(stair1f.targetMapId).toBe('burned_tower_b1f');
      expect(stair1f.targetX).toBe(7);
      expect(stair1f.targetY).toBe(15);

      const stairB1f = btb1f.warps.find((w: any) => w.x === 7 && w.y === 15);
      expect(stairB1f).toBeDefined();
      expect(stairB1f.targetMapId).toBe('burned_tower_1f');
      expect(stairB1f.targetX).toBe(7);
      expect(stairB1f.targetY).toBe(15);

      // Verify no upward warp exists on bare floor (10, 9) in B1F
      const bogusWarpB1f = btb1f.warps.find((w: any) => w.x === 10 && w.y === 9);
      expect(bogusWarpB1f).toBeUndefined();

      // Verify only the canonical (10, 9) hole on 1F is walkable (col=0) and warps to B1F;
      // the 21 extra left-over G/S tiles match maps/BurnedTower1F.blk (WALL=1) with no warp.
      const canonicalHole = bt1f.warps.find((w: any) => w.x === 10 && w.y === 9);
      expect(canonicalHole).toBeDefined();
      expect(canonicalHole.targetMapId).toBe('burned_tower_b1f');
      expect(bt1f.collisionGrid[9 * bt1f.width + 10]).toBe(0);

      const b1fHoleWarps = bt1f.warps.filter((w: any) => w.targetMapId === 'burned_tower_b1f' && !(w.x === 7 && w.y === 15));
      expect(b1fHoleWarps).toHaveLength(1);
      expect(b1fHoleWarps[0]).toMatchObject({ x: 10, y: 9, targetMapId: 'burned_tower_b1f' });

      const removedWallCoords: Array<[number, number]> = [
        [6, 4], [7, 4], [12, 4], [13, 4],
        [6, 5], [13, 5], [6, 6], [13, 6],
        [6, 7], [13, 7], [6, 8], [13, 8],
        [6, 9], [13, 9], [6, 10],
        [6, 11], [7, 11], [8, 11], [9, 11], [10, 11], [11, 11],
      ];
      for (const [x, y] of removedWallCoords) {
        expect(bt1f.collisionGrid[y * bt1f.width + x], `Wall at (${x},${y}) must be solid`).toBe(1);
        expect(bt1f.warps.find((w: any) => w.x === x && w.y === y), `No warp at (${x},${y})`).toBeUndefined();
      }
    });

    it('verifies one-way pitfall rule: bare floor landing pads have zero upward reverse warps', () => {
      // 1. Ice Path B2F Mahogany Side
      const ip = JSON.parse(fs.readFileSync(path.join(mapsDir, 'ice_path_b2f_mahogany_side.json'), 'utf8'));
      expect(ip.warps.some((w: any) => w.x === 11 && w.y === 4)).toBe(false);
      expect(ip.warps.some((w: any) => w.x === 4 && w.y === 6)).toBe(false);
      expect(ip.warps.some((w: any) => w.x === 4 && w.y === 12)).toBe(false);
      expect(ip.warps.some((w: any) => w.x === 12 && w.y === 12)).toBe(false);

      // 2. Victory Road hole landing (0, 27)
      const vr = JSON.parse(fs.readFileSync(path.join(mapsDir, 'victory_road.json'), 'utf8'));
      expect(vr.warps.some((w: any) => w.x === 0 && w.y === 27)).toBe(false);

      // 3. Slowpoke Well B2F bare landing (3, 3)
      const sw = JSON.parse(fs.readFileSync(path.join(mapsDir, 'slowpoke_well_b2f.json'), 'utf8'));
      expect(sw.warps.some((w: any) => w.x === 3 && w.y === 3)).toBe(false);
      // Real ladder at (9, 11) is present
      expect(sw.warps.some((w: any) => w.x === 9 && w.y === 11)).toBe(true);

      // 4. Ruins of Alph Inner Chamber landing (4, 3)
      const ra = JSON.parse(fs.readFileSync(path.join(mapsDir, 'ruins_of_alph_inner_chamber.json'), 'utf8'));
      expect(ra.warps.some((w: any) => w.x === 4 && w.y === 3)).toBe(false);
      // Real exit ladder at (10, 13) is present
      expect(ra.warps.some((w: any) => w.x === 10 && w.y === 13)).toBe(true);
    });
  });

  // =========================================================================
  // 4. Ecruteak Gym Collision & Unobstructed Safe-Path Traversal
  // =========================================================================
  describe('4. Ecruteak Gym Unobstructed Safe Path to Morty', () => {
    it('verifies 100% of abyss tiles (x: 2..7, y: 4..13) are collisionGrid=0 in both ecruteak_gym.json and world_maps.json', () => {
      const eg = JSON.parse(fs.readFileSync(path.join(mapsDir, 'ecruteak_gym.json'), 'utf8'));
      const bundle = JSON.parse(fs.readFileSync(path.join(mapsDir, '../world_maps.json'), 'utf8'));
      const bundledEg = Array.isArray(bundle) ? bundle.find((m: any) => m.id === 'ecruteak_gym') : null;
      expect(bundledEg).toBeDefined();
      const w = eg.width;
      for (let y = 4; y <= 13; y++) {
        for (let x = 2; x <= 7; x++) {
          const col = eg.collisionGrid[y * w + x];
          expect(col, `Tile (${x}, ${y}) in Ecruteak Gym must be walkable (0)`).toBe(0);
          expect(bundledEg.collisionGrid[y * w + x], `Bundled tile (${x}, ${y}) in world_maps.json must be walkable (0)`).toBe(0);
        }
      }
      for (let y = 14; y <= 17; y++) {
        expect(eg.collisionGrid[y * w + 4]).toBe(0);
        expect(eg.collisionGrid[y * w + 5]).toBe(0);
        expect(bundledEg.collisionGrid[y * w + 4]).toBe(0);
        expect(bundledEg.collisionGrid[y * w + 5]).toBe(0);
      }
    });

    it('verifies safe path connects entrance (4, 16) to Leader Morty (4, 3) continuously with collisionGrid=0', () => {
      const eg = JSON.parse(fs.readFileSync(path.join(mapsDir, 'ecruteak_gym.json'), 'utf8'));
      // BFS from entrance landing through ECRUTEAK_GYM_SAFE_SET and walkable collisionGrid
      const startCoord = '4,16';

      const visited = new Set<string>([startCoord]);
      const queue = [[4, 16]];
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];

      let reachedMorty = false;
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        expect(eg.collisionGrid[cy * eg.width + cx], `Safe tile (${cx}, ${cy}) must have collisionGrid=0`).toBe(0);
        if (cx === 4 && cy === 3) {
          reachedMorty = true;
          break;
        }

        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          const key = `${nx},${ny}`;
          if (
            !visited.has(key) &&
            isEcruteakGymSafeTile(nx, ny) &&
            eg.collisionGrid[ny * eg.width + nx] === 0
          ) {
            visited.add(key);
            queue.push([nx, ny]);
          }
        }
      }

      expect(reachedMorty, 'Safe path must allow reaching Leader Morty at (4, 3)').toBe(true);
    });
  });

  // =========================================================================
  // 5. Turn-in-Place Controls
  // =========================================================================
  describe('5. Turn-in-Place Controls (Tap-to-Turn & Pivot)', () => {
    it('rotates player direction immediately on initial direction tap without moving', () => {
      const player: GridEntity = {
        id: 'player',
        x: 10,
        y: 10,
        targetX: 10,
        targetY: 10,
        renderX: 10,
        renderY: 10,
        direction: 'DOWN',
        isMoving: false,
        progress: 0,
        isPlayer: true,
      };

      // Tapping RIGHT for 1 frame (16ms)
      GridPhysics.updateEntity(
        player,
        0.016,
        'RIGHT',
        () => true,
        () => 0
      );

      // Player pivoted to RIGHT, but did NOT start moving across the tile
      expect(player.direction).toBe('RIGHT');
      expect(player.isMoving).toBe(false);
      expect(player.x).toBe(10);
      expect(player.y).toBe(10);
      expect(player.turnDelayTimer).toBeCloseTo(0.055 - 0.016, 4);
    });

    it('starts stepping forward when direction is held beyond shortened tap threshold (55ms)', () => {
      const player: GridEntity = {
        id: 'player',
        x: 10,
        y: 10,
        targetX: 10,
        targetY: 10,
        renderX: 10,
        renderY: 10,
        direction: 'RIGHT', // Already facing RIGHT
        isMoving: false,
        progress: 0,
        isPlayer: true,
      };

      // Pressing already-facing direction starts walking immediately
      GridPhysics.updateEntity(
        player,
        0.016,
        'RIGHT',
        () => true,
        () => 0
      );

      expect(player.isMoving).toBe(true);
      expect(player.targetX).toBe(11);
      expect(player.targetY).toBe(10);
    });

    it('only triggers touch turn delay when clicking a direction different from current facing direction, and immediately steps on current direction click', () => {
      expect(OverworldTouchAndKeyController.TOUCH_TURN_HOLD_DELAY_MS).toBe(90);

      let playerDir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' = 'DOWN';
      const fakeRoot = {
        querySelector: (sel: string) => {
          if (sel === '#virtual-dpad-base') {
            const listeners: Record<string, ((e: any) => void)[]> = {};
            return {
              getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
              addEventListener: (type: string, cb: (e: any) => void) => {
                (listeners[type] ||= []).push(cb);
              },
              dispatch: (type: string, e: any) => {
                (listeners[type] || []).forEach((cb) => cb(e));
              },
            };
          }
          if (sel === '#virtual-btn-a' || sel === '#virtual-btn-b') {
            return { addEventListener: () => {} };
          }
          return { style: {} };
        },
      } as unknown as HTMLElement;

      const dpadMap = new Map<string, ((e: any) => void)[]>();
      const dpadBaseMock = {
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        addEventListener: (type: string, cb: (e: any) => void) => {
          const arr = dpadMap.get(type) || [];
          arr.push(cb);
          dpadMap.set(type, arr);
        },
      };

      const rootWithDpad = {
        querySelector: (sel: string) => {
          if (sel === '#virtual-dpad-base') return dpadBaseMock;
          if (sel === '#virtual-btn-a' || sel === '#virtual-btn-b') {
            return { addEventListener: () => {} };
          }
          return { style: {} };
        },
      } as unknown as HTMLElement;

      const origWindow = (globalThis as any).window;
      (globalThis as any).window = {
        addEventListener: () => {},
      };

      try {
        const controller = new OverworldTouchAndKeyController({
          rootElement: rootWithDpad,
          isDialogueOpen: () => false,
          isVisible: () => true,
          getPlayerDirection: () => playerDir,
        });
        controller.initDOM();

        const triggerTouchStart = (clientX: number, clientY: number) => {
          (dpadMap.get('touchstart') || []).forEach((cb) =>
            cb({ preventDefault: () => {}, touches: [{ clientX, clientY }] })
          );
        };
        const triggerTouchEnd = () => {
          (dpadMap.get('touchend') || []).forEach((cb) => cb({ preventDefault: () => {} }));
        };

        // 1. Player is already facing DOWN (center is 50,50; DOWN is 50,90).
        // Clicking DOWN must NOT queue a turn-in-place or wait for turn delay — it returns 'DOWN' immediately!
        triggerTouchStart(50, 90);
        expect(controller.consumePendingTouchTurnDirection()).toBeNull();
        expect(controller.getHeldDirection()).toBe('DOWN');
        triggerTouchEnd();

        // 2. Even a rapid single click + release on the already-faced direction (DOWN) before the next tick steps once!
        triggerTouchStart(50, 90);
        triggerTouchEnd();
        expect(controller.consumePendingTouchTurnDirection()).toBeNull();
        expect(controller.getHeldDirection()).toBe('DOWN');
        expect(controller.getHeldDirection()).toBeNull();

        // 3. Clicking RIGHT (90,50) when facing DOWN changes direction first and applies the 90ms turn delay.
        triggerTouchStart(90, 50);
        expect(controller.consumePendingTouchTurnDirection()).toBe('RIGHT');
        expect(controller.getHeldDirection()).toBeNull();
        playerDir = 'RIGHT';
        triggerTouchEnd();

        // 4. Now that player is facing RIGHT, clicking RIGHT again immediately moves RIGHT without delay!
        triggerTouchStart(90, 50);
        expect(controller.consumePendingTouchTurnDirection()).toBeNull();
        expect(controller.getHeldDirection()).toBe('RIGHT');
        triggerTouchEnd();
      } finally {
        (globalThis as any).window = origWindow;
      }
      void fakeRoot;
    });
  });
});
