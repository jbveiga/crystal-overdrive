/**
 * Proves:
 * 1. Radio Tower Lucky Number man walks to the PC and back (`maps__RadioTower1F.asm`:
 *    RadioTower1FLuckyNumberManGoToPCMovement / ReturnToPlayerMovement) via real KeyZ presses.
 * 2. Viridian Trainer House CAL (3) team, levels, DVs (`data__trainers__dvs.asm`), computed stats,
 *    and genders via real ArrowLeft/KeyZ/click events and a real BattleStateMachine turn.
 * 3. `trainerClassIvs` matches every row of `TrainerClassDVs` in `scripts/pokecrystal_raw/data__trainers__dvs.asm`.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { LUCKY_NUMBER_GO_TO_PC, LUCKY_NUMBER_RETURN_FROM_PC } from '../../src/world/interactions/LuckyNumberInteractions';
import { LUCKY_WON_FLAG } from '../../src/world/luckyNumber';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { BoxManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { applyTrainerClassGenders } from '../../src/battle/TrainerFixedGenders';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { GridPhysics } from '../../src/world/GridPhysics';
import { trainerClassIvs } from '../../src/core/fixedDvs';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const readMap = (id: string) => JSON.parse(fs.readFileSync(path.join(root, `public/assets/data/maps/${id}.json`), 'utf8'));
const asm = (file: string) => fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', file.replace(/\//g, '__')), 'utf8');
const RADIO = readMap('radio_tower_1f');
const HOUSE = readMap('trainer_house_b1f');

const LUCKY = 12345;
const THURSDAY = new Date(2026, 11, 24, 12);

function setupHud(onInteract?: () => void) {
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const listeners: Record<string, Array<(e: unknown) => void>> = {};
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
    removeEventListener: () => {},
  });
  const hud = new OverworldHUD('overworld-hud-container', { onInteract });
  hud.show();
  const key = (code: string, type: 'keydown' | 'keyup' = 'keydown') =>
    [...(listeners[type] ?? [])].forEach((fn) =>
      fn({ code, key: code === 'KeyZ' ? 'z' : code, repeat: false, preventDefault() {}, stopPropagation() {} }),
    );
  const shown = (id: string) => doc.getElementById(id)?.style.display === 'flex';
  return { doc, hud, key, shown };
}

function parseMovementSteps(source: string, label: string): Array<'UP' | 'DOWN' | 'LEFT' | 'RIGHT'> {
  const block = source.split(`${label}:`)[1]?.split('step_end')[0] ?? '';
  return [...block.matchAll(/\bstep\s+(UP|DOWN|LEFT|RIGHT)\b/g)].map((m) => m[1] as 'UP' | 'DOWN' | 'LEFT' | 'RIGHT');
}

function parseTrainerClassDvs(source: string): Array<{ classId: string; atk: number; def: number; spd: number; spc: number }> {
  return [...source.matchAll(/^\s*dn\s+(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*;\s*(\w+)/gm)].map((m) => ({
    atk: Number(m[1]),
    def: Number(m[2]),
    spd: Number(m[3]),
    spc: Number(m[4]),
    classId: m[5],
  }));
}

function expectedGen2Stat(base: number, dv: number, level: number, isHp: boolean): number {
  const scaled = Math.floor((((base + dv) * 2) * level) / 100);
  return scaled + (isHp ? level + 10 : 5);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Lucky Number man walk (maps__RadioTower1F.asm)', () => {
  it('movement arrays match the original asm and stay on walkable floor tiles', () => {
    const radioAsm = asm('maps/RadioTower1F.asm');
    expect(LUCKY_NUMBER_GO_TO_PC).toEqual(parseMovementSteps(radioAsm, 'RadioTower1FLuckyNumberManGoToPCMovement'));
    expect(LUCKY_NUMBER_RETURN_FROM_PC).toEqual(parseMovementSteps(radioAsm, 'RadioTower1FLuckyNumberManReturnToPlayerMovement'));

    let [x, y] = [8, 6];
    for (const dir of [...LUCKY_NUMBER_GO_TO_PC, ...LUCKY_NUMBER_RETURN_FROM_PC]) {
      const { dx, dy } = GridPhysics.getDirectionDelta(dir);
      [x, y] = [x + dx, y + dy];
      expect(RADIO.collisionGrid[y * RADIO.width + x], `${x},${y}`).toBe(0);
    }
    expect([x, y]).toEqual([8, 6]);
  });

  const CASES = [
    { label: '1st place (MASTER BALL)', id: 12345, prize: 'master-ball' as const, pocket: 'balls' as const, expectedText: 'MASTER BALL' },
    { label: '2nd place (EXP. SHARE)', id: 99345, prize: 'exp-share' as const, pocket: 'items' as const, expectedText: 'EXP. SHARE' },
    { label: '3rd place (PP UP)', id: 99945, prize: 'pp-up' as const, pocket: 'items' as const, expectedText: 'PP UP' },
    { label: 'no match', id: 12340, prize: null, pocket: null, expectedText: 'none of your ID numbers match' },
  ];

  it.each(CASES)('walks to PC and back on $label via real KeyZ presses', async ({ id, prize, pocket, expectedText }) => {
    vi.useFakeTimers();
    vi.setSystemTime(THURSDAY);
    vi.spyOn(Math, 'random').mockReturnValue((LUCKY + 0.5) / 65536);

    const baseMan = createNpcsByMap()['radio_tower_1f'].find((n) => n.id === 'origciv_radio_lucky_number_man')!;
    const man: any = { ...baseMan, x: 8, y: 6, gridX: 8, gridY: 6, targetX: 8, targetY: 6, renderX: 8, renderY: 6, direction: 'UP', isMoving: false, progress: 0 };
    const router = createDefaultNpcInteractionRouter();
    const { hud, key } = setupHud(() => {
      if (ctx.player.direction === 'DOWN' && man.talkAcrossCounter && man.x === ctx.player.x && man.y === ctx.player.y + 2) {
        router.dispatch(man, RADIO, ctx);
      }
    });

    const snapshots: Array<{ page: string; x: number; y: number; dir: string; locked: boolean }> = [];
    let locked = false;
    const lockHistory: boolean[] = [];
    const mon = PokemonFactory.create('rattata', 5);
    mon.otId = String(id);
    const ctx: any = {
      playerName: 'GOLD',
      playerTrainerId: 40000,
      playerParty: [mon],
      boxManager: new BoxManager(),
      player: { x: 8, y: 4, direction: 'DOWN', isMoving: false, progress: 0 },
      getOppositeDirection: () => 'UP',
      inventory: { money: 0, items: {}, balls: {}, keyItems: [], tms: [] },
      storyFlags: new Set<string>(),
      gameClock: { getDayOfWeek: () => THURSDAY.getDay(), playerSpeed: 1 },
      setCutsceneLocked: (v: boolean) => { locked = v; lockHistory.push(v); },
      openDialogue: (pages: string[], s?: string, cb?: () => void) => {
        for (const page of pages) snapshots.push({ page, x: man.x, y: man.y, dir: man.direction, locked });
        hud.openDialogue(pages, s, cb);
      },
      addOverworldItemToInventory: (itemId: string) =>
        OverworldTrainerSightAndTourController.addOverworldItemToInventory(itemId, ctx.inventory, ctx.storyFlags, { checkStoryFlags() {} } as any),
      showToast: () => {},
      saveCurrentGame: vi.fn(),
    };

    const advanceAll = async () => {
      for (let i = 0; i < 40; i++) {
        if (hud.isDialogueOpen()) {
          key('KeyZ');
        } else {
          await vi.advanceTimersByTimeAsync(500);
        }
      }
    };

    key('KeyZ');
    await advanceAll();

    expect(locked).toBe(false);
    expect(lockHistory).toEqual([true, false, true, false]);
    expect([man.x, man.y, man.direction]).toEqual([8, 6, 'UP']);

    const idSnap = snapshots.find((s) => s.page.includes("This week's ID number is 12345."))!;
    const checkSnap = snapshots.find((s) => s.page === "Let's see if you have a match.")!;
    const dotSnap = snapshots.find((s) => s.page.includes('……'))!;
    const resultSnap = snapshots.find((s) => s.page.includes(expectedText))!;

    expect([idSnap.x, idSnap.y, idSnap.dir]).toEqual([8, 6, 'UP']);
    expect([checkSnap.x, checkSnap.y, checkSnap.dir]).toEqual([9, 6, 'UP']);
    expect([dotSnap.x, dotSnap.y, dotSnap.dir]).toEqual([9, 6, 'UP']);
    expect([resultSnap.x, resultSnap.y, resultSnap.dir]).toEqual([8, 6, 'UP']);

    if (prize && pocket) {
      expect(ctx.inventory[pocket][prize]).toBe(1);
      expect(ctx.storyFlags.has(LUCKY_WON_FLAG)).toBe(true);
    } else {
      expect(ctx.storyFlags.has(LUCKY_WON_FLAG)).toBe(false);
    }
  });

  it('does not walk when the weekly prize was already won', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(THURSDAY);
    vi.spyOn(Math, 'random').mockReturnValue((LUCKY + 0.5) / 65536);

    const baseMan = createNpcsByMap()['radio_tower_1f'].find((n) => n.id === 'origciv_radio_lucky_number_man')!;
    const man: any = { ...baseMan, x: 8, y: 6, gridX: 8, gridY: 6, targetX: 8, targetY: 6, renderX: 8, renderY: 6, direction: 'UP', isMoving: false, progress: 0 };
    const router = createDefaultNpcInteractionRouter();
    const { hud, key } = setupHud(() => router.dispatch(man, RADIO, ctx));

    const lockFn = vi.fn();
    const ctx: any = {
      playerName: 'GOLD',
      playerTrainerId: 40000,
      playerParty: [],
      boxManager: new BoxManager(),
      player: { x: 8, y: 4, direction: 'DOWN', isMoving: false, progress: 0 },
      getOppositeDirection: () => 'UP',
      inventory: { money: 0, items: {}, balls: {}, keyItems: [], tms: [] },
      storyFlags: new Set<string>([LUCKY_WON_FLAG, 'LUCKY_NUMBER:12345', 'LUCKY_UNTIL:99999']),
      gameClock: { getDayOfWeek: () => THURSDAY.getDay(), playerSpeed: 1 },
      setCutsceneLocked: lockFn,
      openDialogue: (pages: string[], s?: string, cb?: () => void) => hud.openDialogue(pages, s, cb),
      addOverworldItemToInventory: () => {},
      showToast: () => {},
      saveCurrentGame: vi.fn(),
    };

    key('KeyZ');
    for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) key('KeyZ');
    await vi.advanceTimersByTimeAsync(1000);

    expect(lockFn).not.toHaveBeenCalled();
    expect([man.x, man.y, man.direction]).toEqual([8, 6, 'UP']);
  });
});

describe('TrainerClassDVs -> trainerClassIvs parity (data__trainers__dvs.asm)', () => {
  it('matches every trainer class DV row in scripts/pokecrystal_raw/data__trainers__dvs.asm', () => {
    const rows = parseTrainerClassDvs(asm('data/trainers/dvs.asm'));
    expect(rows.length).toBeGreaterThanOrEqual(60);
    for (const row of rows) {
      const hpDv = ((row.atk & 1) << 3) | ((row.def & 1) << 2) | ((row.spd & 1) << 1) | (row.spc & 1);
      expect(trainerClassIvs(row.classId), row.classId).toEqual({
        hp: hpDv * 2,
        attack: row.atk * 2,
        defense: row.def * 2,
        speed: row.spd * 2,
        spAttack: row.spc * 2,
        spDefense: row.spc * 2,
      });
    }
    expect(trainerClassIvs('NONEXISTENT_CLASS')).toBeUndefined();
  });
});

describe('Viridian Trainer House CAL (3) DVs, stats, and battle', () => {
  it('battles CAL (3) with exact original team, levels, DVs, stats, genders, and runs a real turn', async () => {
    vi.useFakeTimers();
    const dvRow = parseTrainerClassDvs(asm('data/trainers/dvs.asm')).find((r) => r.classId === 'CAL')!;
    const hpDv = ((dvRow.atk & 1) << 3) | ((dvRow.def & 1) << 2) | ((dvRow.spd & 1) << 1) | (dvRow.spc & 1);
    const cal3 = [...asm('data/trainers/parties.asm').split('; CAL (3)')[1].split('db -1')[0].matchAll(/db (\d+), (\w+)/g)]
      .map((m) => ({ level: Number(m[1]), speciesId: m[2].toLowerCase() }));

    const { doc, hud, key, shown } = setupHud();
    let locked = false;
    const battles: any[] = [];
    const player: any = { id: 'player', isPlayer: true, x: 8, y: 3, targetX: 8, targetY: 3, renderX: 8, renderY: 3, direction: 'LEFT', isMoving: false, progress: 0 };
    const ctx: any = {
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => locked,
      setCutsceneLocked: (v: boolean) => { locked = v; },
      isDialogueOpen: () => hud.isDialogueOpen(),
      isMenuOpen: () => false,
      isAnyModalOpen: () => false,
      player,
      npcsByMap: {},
      playerParty: [],
      seenSpecies: new Set(),
      defeatedTrainers: new Set(),
      storyFlags: new Set<string>(),
      mapManager: {
        getCurrentMap: () => HOUSE,
        isCurrentMapOutdoor: () => false,
        checkWarp: () => undefined,
        isWalkable: () => true,
        isWalkableInBounds: (x: number, y: number) => HOUSE.collisionGrid[y * HOUSE.width + x] === 0,
        getTileType: () => 0,
        decrementRepelStep: () => ({ expiredJustNow: false }),
      },
      gameClock: { playerSpeed: 1, tick: () => ({ dtWorld: 0.016, dtPlayer: 0.016 }), getTimeOfDay: () => 'DAY' },
      overworldHUD: hud,
      overworldItemManager: { isSolidObstacle: () => false },
      overworldRenderer: { updateAmbientLighting() {}, spawnGrassRustle() {} },
      itemfinderHUD: { isActive: () => false },
      dayCareManager: { onStepTaken: () => 0 },
      addPlayTimeDelta() {},
      saveCurrentGame: vi.fn(),
      handleMapTransition() {},
      executeWarpTransition: async () => {},
      getActiveMapNpcs: () => [],
      populateWorldNpcs: () => [],
      triggerBattle: async (mon: any, options: any) => {
        battles.push({ mon, options });
      },
    };

    key('ArrowLeft');
    for (let i = 0; i < 200 && player.x !== 7; i++) OverworldTickerCoordinator.updateOverworldTick(0.016, ctx);
    key('ArrowLeft', 'keyup');

    for (let i = 0; i < 20 && !shown('dialogue-choice-box'); i++) key('KeyZ');
    doc.getElementById('dialogue-choice-yes')!.click();
    for (let i = 0; i < 80; i++) {
      if (hud.isDialogueOpen()) key('KeyZ');
      await vi.advanceTimersByTimeAsync(500);
    }

    expect(battles).toHaveLength(1);
    const { options } = battles[0];
    expect(options.trainerClass).toBe('CAL');
    expect(options.trainerName).toBe('CAL');

    const team = options.trainerTeam;
    applyTrainerClassGenders(team, { trainerClass: options.trainerClass, trainerName: options.trainerName });
    expect(team.map((m: any) => ({ speciesId: m.speciesId, level: m.level }))).toEqual(cal3);

    for (const mon of team) {
      const base = Dex.species.get(mon.speciesId).baseStats;
      const expectedStats = {
        hp: expectedGen2Stat(base.hp, hpDv, mon.level, true),
        attack: expectedGen2Stat(base.atk, dvRow.atk, mon.level, false),
        defense: expectedGen2Stat(base.def, dvRow.def, mon.level, false),
        spAttack: expectedGen2Stat(base.spa, dvRow.spc, mon.level, false),
        spDefense: expectedGen2Stat(base.spd, dvRow.spc, mon.level, false),
        speed: expectedGen2Stat(base.spe, dvRow.spd, mon.level, false),
      };
      expect(mon.ivs).toEqual({
        hp: hpDv * 2,
        attack: dvRow.atk * 2,
        defense: dvRow.def * 2,
        speed: dvRow.spd * 2,
        spAttack: dvRow.spc * 2,
        spDefense: dvRow.spc * 2,
      });
      expect(mon.stats).toEqual(expectedStats);
      expect(mon.currentHp).toBe(expectedStats.hp);
      expect(mon.gender).toBe('M');
    }

    // Run a real battle turn with CAL's Meganium on the field.
    const hero = PokemonFactory.create('typhlosion', 50);
    const sm = new BattleStateMachine(hero, team[0], false);
    sm.trainerClass = options.trainerClass;
    sm.trainerName = options.trainerName;
    sm.enemyParty = team;
    expect(sm.enemyPokemon.stats).toEqual(team[0].stats);
    expect(sm.enemyPokemon.ivs).toEqual(team[0].ivs);
    const round = sm.executeRound({ type: 'MOVE', moveIndex: 0 });
    expect(round.events.length).toBeGreaterThan(0);
    expect(sm.enemyPokemon.currentHp).toBeLessThanOrEqual(team[0].stats.hp);
  });
});
