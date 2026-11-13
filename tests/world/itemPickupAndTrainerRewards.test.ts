import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { OverworldTrainerSightAndTourController as C, TM_MOVE_CODE_MAP } from '../../src/world/OverworldTrainerSightAndTourController';

vi.mock('../../src/audio/BattleAudio', () => ({
  BattleAudio: new Proxy({}, { get: () => () => {} }),
}));

const inv = (): any => ({ balls: {}, tms: [], items: {}, berries: {}, keyItems: [], badges: [] });
const mm = () => ({ checkStoryFlags: vi.fn(), completeMission: vi.fn() }) as any;
const add = (id: string, i = inv(), flags = new Set<string>()) => {
  C.addOverworldItemToInventory(id, i, flags, mm());
  return { i, flags };
};

function ctx(over: Record<string, any> = {}): any {
  return {
    defeatedTrainers: new Set<string>(),
    storyFlags: new Set<string>(),
    inventory: inv(),
    missionManager: mm(),
    audioManager: { playSfx: vi.fn() },
    overworldHUD: { showToast: vi.fn(), openDialogue: vi.fn((_p: string[], _s: string, done?: () => void) => done?.()) },
    playerName: 'GOLD',
    saveCurrentGame: vi.fn(),
    ...over,
  };
}

describe('Picking up items', () => {
  it('routes each kind of item to its pocket and stacks repeats', () => {
    const { i } = add('ultra_ball');
    add('ultra_ball', i);
    add('potion', i);
    add('potion', i);
    add('oran_berry', i);
    add('machine_part', i);
    add('machine_part', i);
    expect(i.balls['ultra-ball']).toBe(2);
    expect(i.items.potion).toBe(2);
    expect(i.berries.oran_berry).toBe(1);
    expect(i.keyItems).toEqual(['machine_part']);
  });

  it('TMs and HMs are stored once under their machine code, whatever the id style', () => {
    const { i } = add('tm_dig');
    add('tm_dig', i);
    add('TM34', i);
    add('tm_shadowball', i);
    add('tm_shadow_ball', i);
    add('hm_surf', i);
    expect(i.tms).toEqual(['TM28', 'TM34', 'TM30', 'HM03']);
  });

  it('the TM code table is well-formed: codes look like TMnn/HMnn and HMs are 01-07', () => {
    for (const [id, code] of Object.entries(TM_MOVE_CODE_MAP)) {
      expect(code, id).toMatch(/^(TM|HM)\d{2}$/);
      expect(id.startsWith(code.slice(0, 2).toLowerCase() + '_'), id).toBe(true);
    }
    const hms = [...new Set(Object.values(TM_MOVE_CODE_MAP).filter((c) => c.startsWith('HM')))].sort();
    expect(hms).toEqual(['HM01', 'HM02', 'HM03', 'HM04', 'HM05', 'HM06', 'HM07']);
  });

  it('progression items set their story flags and notify missions', () => {
    const m = mm();
    const flags = new Set<string>();
    const i = inv();
    C.addOverworldItemToInventory('hm_waterfall', i, flags, m);
    expect(i.tms).toEqual(['HM07']);
    expect([...flags]).toEqual(expect.arrayContaining(['has_hm07_waterfall', 'EVENT_GOT_HM07_WATERFALL']));
    C.addOverworldItemToInventory('basement_key', i, flags, m);
    expect([...flags]).toEqual(expect.arrayContaining(['has_basement_key', 'warehouse_unlocked']));
    C.addOverworldItemToInventory('card_key', i, flags, m);
    expect([...flags]).toEqual(expect.arrayContaining(['has_card_key', 'card_key_obtained']));
    C.addOverworldItemToInventory('clear_bell', i, flags, m);
    expect(flags.has('has_clear_bell')).toBe(true);
    expect(i.keyItems).toContain('clear_bell');
    expect(m.checkStoryFlags).toHaveBeenCalledTimes(4);
    // an ordinary item touches no flags
    expect(add('potion').flags.size).toBe(0);
  });

  it('accepts the context form as well as the positional form', () => {
    const c = ctx();
    C.addOverworldItemToInventory(c, 'great_ball');
    expect(c.inventory.balls['great-ball']).toBe(1);
  });

  it('every item ball and hidden item in the game lands in the bag (all maps)', () => {
    const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/overworld_items.json'), 'utf8'));
    const all = [...data.itemBalls, ...data.hiddenItems];
    expect(all.length).toBeGreaterThan(200);
    const count = (i: any) =>
      i.tms.length + i.keyItems.length +
      [i.balls, i.items, i.berries].reduce((a, b) => a + Object.values(b as Record<string, number>).reduce((x, y) => x + y, 0), 0);
    const bad: string[] = [];
    for (const it of all) {
      const { i } = add(it.itemId);
      if (count(i) !== 1) bad.push(`${it.itemId}: stored ${count(i)} times`);
      if (/^(tm|hm)/i.test(it.itemId) && !/^(TM|HM)\d{2}$/.test(i.tms[0] ?? '')) bad.push(`${it.itemId}: bad machine code ${i.tms[0]}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('Apricorn counting and spending', () => {
  it('counts across every pocket and both id spellings', () => {
    const i = inv();
    i.berries = { red_apricorn: 2, 'red-apricorn': 1 };
    i.items = { 'red-apricorn': 3 };
    i.apricorns = { red_apricorn: 4 };
    expect(C.getApricornCount('RED_APRICORN', i)).toBe(10);
    expect(C.getApricornCount('blu-apricorn', i)).toBe(0);
    expect(C.getApricornCount(ctx({ inventory: i }), 'red-apricorn')).toBe(10);
    expect(C.getApricornCount('red_apricorn', { balls: {}, tms: [] } as any)).toBe(0);
  });

  it('spends exactly the requested amount, removes emptied entries, and never goes negative', () => {
    const i = inv();
    i.berries = { red_apricorn: 2, 'red-apricorn': 1 };
    i.items = { 'red-apricorn': 3 };
    C.deductApricorn('red_apricorn', 4, i);
    expect(C.getApricornCount('red_apricorn', i)).toBe(2);
    expect(i.berries).toEqual({});
    C.deductApricorn('red_apricorn', 99, i);
    expect(C.getApricornCount('red_apricorn', i)).toBe(0);
    expect(i.items).toEqual({});
    C.deductApricorn(ctx({ inventory: i }), 'red_apricorn', 1);
    expect(C.getApricornCount('red_apricorn', i)).toBe(0);
  });
});

describe('Trainer defeat rewards', () => {
  it.each([
    ['schoolboy_alan', 'ALAN', 'fire-stone', 'FIRE_STONE'],
    ['picnicker_gina', 'GINA', 'leaf-stone', 'LEAF_STONE'],
    ['lass_dana', 'DANA', 'thunder-stone', 'THUNDERSTONE'],
    ['fisher_tully', 'TULLY', 'water-stone', 'WATER_STONE'],
  ])('%s registers their number and gives the stone only the first time', (trainerId, name, stone, flagPart) => {
    const c = ctx();
    C.handleTrainerDefeatRewards({ id: trainerId, trainerId } as any, c);
    expect(c.storyFlags.has(`${name}_REGISTERED`)).toBe(true);
    expect(c.storyFlags.has(`${name}_GAVE_${flagPart}`)).toBe(true);
    expect(c.inventory.items[stone]).toBe(1);
    expect(c.saveCurrentGame).toHaveBeenCalledTimes(1);

    C.handleTrainerDefeatRewards({ id: trainerId, trainerId } as any, c);
    expect(c.inventory.items[stone]).toBe(1);
    expect(c.overworldHUD.showToast.mock.calls.at(-1)[0]).toContain('Registered');
  });

  it('Todd registers, Kate gives Soft Sand once, and an ordinary trainer gives nothing', () => {
    const c = ctx();
    C.handleTrainerDefeatRewards({ id: 't', trainerId: 'camper_todd' } as any, c);
    expect(c.storyFlags.has('TODD_REGISTERED')).toBe(true);
    C.handleTrainerDefeatRewards({ id: 'k', trainerId: 'cooltrainer_kate' } as any, c);
    C.handleTrainerDefeatRewards({ id: 'k', trainerId: 'cooltrainer_kate' } as any, c);
    expect(c.inventory.items.soft_sand).toBe(1);

    const plain = ctx();
    C.handleTrainerDefeatRewards({ id: 'y', trainerId: 'youngster_joey' } as any, plain);
    expect(plain.storyFlags.size).toBe(0);
    expect(plain.inventory).toEqual(inv());
    expect(plain.saveCurrentGame).not.toHaveBeenCalled();
    expect(plain.overworldHUD.showToast).not.toHaveBeenCalled();
  });

  it('Bugsy awards the Hive Badge and TM49 exactly once, sets Cut, completes the mission and saves', () => {
    const c = ctx();
    for (const t of [{ id: 'bugsy' }, { id: 'x', trainerId: 'bugsy' }, { id: 'x', action: 'BUGSY_EVENT' }]) {
      C.handleTrainerDefeatRewards(t as any, c);
    }
    expect(c.inventory.badges).toEqual(['hive']);
    expect(c.inventory.tms).toEqual(['TM49']);
    expect(c.defeatedTrainers.has('bugsy')).toBe(true);
    expect([...c.storyFlags]).toEqual(expect.arrayContaining(['bugsy_defeated', 'CAN_USE_CUT']));
    expect(c.missionManager.completeMission).toHaveBeenCalledWith('M03');
    expect(c.saveCurrentGame).toHaveBeenCalledTimes(3);
    expect(c.overworldHUD.openDialogue.mock.calls[0][0].join(' ')).toContain('GOLD received the HIVEBADGE');
  });

  it('a trainer who walked up to the player returns to their post, facing the original way', () => {
    const t: any = {
      id: 'y', trainerId: 'youngster_joey', x: 5, y: 9, gridX: 5, gridY: 9, targetX: 5, targetY: 9, renderX: 5, renderY: 9,
      originX: 5, originY: 4, originDirection: 'DOWN', direction: 'UP', isMoving: true, progress: 0.4,
    };
    C.handleTrainerDefeatRewards(t, ctx());
    expect([t.x, t.y, t.gridX, t.gridY, t.targetX, t.targetY, t.renderX, t.renderY]).toEqual([5, 4, 5, 4, 5, 4, 5, 4]);
    expect(t.direction).toBe('DOWN');
    expect(t.isMoving).toBe(false);
    expect(t.progress).toBe(0);

    // already at the post: untouched
    const still: any = { id: 's', x: 2, y: 2, originX: 2, originY: 2, direction: 'LEFT', originDirection: 'DOWN', isMoving: true };
    C.handleTrainerDefeatRewards(still, ctx());
    expect(still.direction).toBe('LEFT');
    expect(still.isMoving).toBe(true);
  });
});
