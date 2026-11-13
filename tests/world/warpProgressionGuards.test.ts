import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { evaluateWarpProgressionGuards } from '../../src/world/OverworldWarpProgressionGuards';

vi.mock('../../src/audio/BattleAudio', () => ({ BattleAudio: { playMenuSound: vi.fn() } }));

const COMPLETED = [
  'slowpoke_well_cleared', 'EVENT_KURT_LEFT_FOR_WELL', 'EVENT_MADE_UNOWN_APPEAR_IN_RUINS', 'beasts_awakened',
  'EVENT_BEAT_BURNED_TOWER_SILVER', 'azalea_rival_defeated', 'has_rising_badge', 'victory_road_rival_defeated',
  'champion_defeated', 'mt_silver_cleared', 'will_defeated', 'koga_defeated', 'bruno_defeated', 'karen_defeated',
  'has_clear_bell', 'radio_tower_liberated',
];

function run(currentId: string, targetMapId: string, flags: string[] = [], badges: string[] = []) {
  const dialogues: { pages: string[]; speaker?: string }[] = [];
  const player = { isMoving: true, progress: 0.5 };
  const ctx: any = {
    storyFlags: new Set(flags),
    player,
    setCutsceneLocked: vi.fn(),
    overworldHUD: { openDialogue: (pages: string[], speaker?: string) => dialogues.push({ pages, speaker }) },
    inventory: { badges, keyItems: [], items: {} },
    triggerAzaleaRivalAmbush: vi.fn(),
    getRivalName: () => 'Kamon',
  };
  const blocked = evaluateWarpProgressionGuards(ctx, { id: currentId } as any, { x: 0, y: 0, targetMapId, targetX: 1, targetY: 1 } as any);
  return { blocked, dialogues, player, ctx };
}

/** [label, current map, target map, flags that open the gate] */
const GATES: [string, string, string, string[]][] = [
  ['Azalea Gym until the well is cleared', 'azalea_town', 'azalea_gym', ['slowpoke_well_cleared']],
  ['Slowpoke Well until Kurt leaves', 'azalea_town', 'slowpoke_well_b1f', ['EVENT_KURT_LEFT_FOR_WELL']],
  ['Ecruteak Gym until the beasts awaken', 'ecruteak_city', 'ecruteak_gym', ['beasts_awakened']],
  ['Burned Tower B1F until the rival is beaten', 'burned_tower_1f', 'burned_tower_b1f', ['EVENT_BEAT_BURNED_TOWER_SILVER']],
  ['Victory Road without 8 badges', 'route_26', 'victory_road', ['has_rising_badge']],
  ['Route 23 until the Victory Road rival is beaten', 'victory_road', 'route_23', ['victory_road_rival_defeated']],
  ['Route 28 until Oak verifies 16 badges', 'victory_road_gate', 'route_28', ['champion_defeated', 'mt_silver_cleared']],
  ['Route 22 until the Champion is beaten', 'victory_road_gate', 'route_22', ['champion_defeated']],
  ["Will's room without badges and rival win", 'indigo_plateau_poke_center', 'wills_room', ['has_rising_badge', 'victory_road_rival_defeated']],
  ["Koga's room until Will is beaten", 'wills_room', 'kogas_room', ['will_defeated']],
  ["Bruno's room until Koga is beaten", 'kogas_room', 'brunos_room', ['koga_defeated']],
  ["Karen's room until Bruno is beaten", 'brunos_room', 'karens_room', ['bruno_defeated']],
  ["Lance's room until Karen is beaten", 'karens_room', 'lances_room', ['karen_defeated']],
  ['Hall of Fame until the Champion is beaten', 'lances_room', 'hall_of_fame', ['champion_defeated']],
  ['Tin Tower without the Clear Bell', 'ecruteak_city', 'tin_tower_1f', ['has_clear_bell']],
];

describe('Warp progression guards', () => {
  it.each(GATES)('%s: blocks with a dialogue, stops the player, and opens with the right flags', (_l, cur, target, open) => {
    const closed = run(cur, target);
    expect(closed.blocked).toBe(true);
    expect(closed.dialogues).toHaveLength(1);
    expect(closed.dialogues[0].pages.length).toBeGreaterThan(0);
    expect(closed.dialogues[0].pages.every((p) => p.trim().length > 0)).toBe(true);
    expect(closed.dialogues[0].speaker).toBeTruthy();
    expect(closed.player.isMoving).toBe(false);
    expect(closed.player.progress).toBe(0);
    expect(closed.ctx.setCutsceneLocked).toHaveBeenCalledWith(false);

    const opened = run(cur, target, open);
    expect(opened.blocked).toBe(false);
    expect(opened.dialogues).toHaveLength(0);
    expect(opened.player.isMoving).toBe(true);
  });

  it('each gate needs every one of its flags (a partial set stays closed)', () => {
    for (const [label, cur, target, open] of GATES) {
      if (open.length < 2) continue;
      for (const f of open) expect(run(cur, target, [f]).blocked, `${label} with only ${f}`).toBe(true);
    }
  });

  it('Victory Road accepts the 8 real badges, in either naming style', () => {
    const names = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
    expect(run('route_26', 'victory_road', [], names).blocked).toBe(false);
    expect(run('route_26', 'victory_road', [], names.map((n) => `${n.toUpperCase()}_BADGE`)).blocked).toBe(false);
    expect(run('route_26', 'victory_road', [], names.slice(0, 7)).blocked).toBe(true);
  });

  it('the Burned Tower rival line uses the name the player chose', () => {
    const r = run('burned_tower_1f', 'burned_tower_b1f');
    expect(r.dialogues[0].pages[0]).toContain('KAMON');
    expect(r.dialogues[0].speaker).toContain('KAMON');
  });

  it('Mt. Silver guard explains which requirement is missing', () => {
    expect(run('victory_road_gate', 'route_28').dialogues[0].pages.join(' ')).toContain('CHAMPION');
    expect(run('victory_road_gate', 'route_28', ['champion_defeated']).dialogues[0].pages.join(' ')).toContain('OAK');
  });

  it('Ilex Forest gate: warns before the well is cleared, then triggers the rival ambush, then opens', () => {
    const early = run('azalea_town', 'ilex_forest');
    expect(early.blocked).toBe(true);
    expect(early.dialogues).toHaveLength(1);
    expect(early.ctx.triggerAzaleaRivalAmbush).not.toHaveBeenCalled();

    const ambush = run('azalea_town', 'ilex_forest', ['slowpoke_well_cleared']);
    expect(ambush.blocked).toBe(true);
    expect(ambush.dialogues).toHaveLength(0);
    expect(ambush.ctx.triggerAzaleaRivalAmbush).toHaveBeenCalledTimes(1);

    expect(run('azalea_town', 'ilex_forest', ['azalea_rival_defeated']).blocked).toBe(false);
    // the gate only applies when leaving Azalea
    expect(run('route_34', 'ilex_forest').blocked).toBe(false);
  });

  it('Ruins of Alph chamber floors only open after a puzzle is solved', () => {
    const closed = run('ruins_of_alph_kabuto_chamber', 'ruins_of_alph_inner_chamber');
    expect(closed.blocked).toBe(true);
    expect(closed.dialogues).toHaveLength(0);
    for (const f of ['unown_awakened_kabuto', 'unown_awakened_omanyte', 'unown_awakened_aerodactyl', 'unown_awakened_ho_oh', 'EVENT_MADE_UNOWN_APPEAR_IN_RUINS']) {
      expect(run('ruins_of_alph_kabuto_chamber', 'ruins_of_alph_inner_chamber', [f]).blocked, f).toBe(false);
    }
    expect(run('ruins_of_alph_outside', 'ruins_of_alph_inner_chamber').blocked).toBe(false);
  });

  it('Elite Four rooms are one-way: no going back, even after the Champion falls', () => {
    const rooms = ['wills_room', 'kogas_room', 'brunos_room', 'karens_room', 'lances_room'];
    for (let i = 0; i < rooms.length; i++) {
      expect(run(rooms[i], 'indigo_plateau_poke_center', COMPLETED).blocked, `${rooms[i]} -> lobby`).toBe(true);
      for (let j = 0; j < i; j++) expect(run(rooms[i], rooms[j], COMPLETED).blocked, `${rooms[i]} -> ${rooms[j]}`).toBe(true);
      if (i + 1 < rooms.length) expect(run(rooms[i], rooms[i + 1], COMPLETED).blocked, `${rooms[i]} -> ${rooms[i + 1]}`).toBe(false);
    }
  });

  it('an ordinary door is never blocked', () => {
    expect(run('new_bark_town', 'elms_lab').blocked).toBe(false);
    expect(run('goldenrod_city', 'goldenrod_gym').blocked).toBe(false);
  });
});

describe('Warp progression guards across every map', () => {
  const dir = path.resolve(__dirname, '../../public/assets/data/maps');
  const maps = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  const E4 = new Set(['wills_room', 'kogas_room', 'brunos_room', 'karens_room', 'lances_room']);

  it('a finished save is never locked out of a door (ship gangways and one-way League rooms aside)', () => {
    const stuck: string[] = [];
    for (const m of maps) {
      for (const w of m.warps ?? []) {
        if (E4.has(m.id) || m.id.startsWith('fast_ship') || /_port$/.test(m.id) || /fast_ship|_port$/.test(w.targetMapId)) continue;
        const dialogues: unknown[] = [];
        const ctx: any = {
          storyFlags: new Set(COMPLETED), player: { isMoving: true, progress: 0 }, setCutsceneLocked() {},
          overworldHUD: { openDialogue: (p: unknown) => dialogues.push(p) }, inventory: { badges: [], keyItems: [], items: {} },
          triggerAzaleaRivalAmbush() {},
        };
        if (evaluateWarpProgressionGuards(ctx, m, { ...w })) stuck.push(`${m.id} (${w.x},${w.y}) -> ${w.targetMapId}`);
      }
    }
    expect(stuck).toEqual([]);
  });

  it('on a fresh save, every blocked door explains itself (only the Ruins trapdoors are silent)', () => {
    const silent: string[] = [];
    let blockedCount = 0;
    for (const m of maps) {
      for (const w of m.warps ?? []) {
        const r = { dialogues: [] as string[][], ambush: 0 };
        const ctx: any = {
          storyFlags: new Set<string>(), player: { isMoving: true, progress: 0 }, setCutsceneLocked() {},
          overworldHUD: { openDialogue: (p: string[]) => r.dialogues.push(p) }, inventory: { badges: [], keyItems: [], items: {} },
          triggerAzaleaRivalAmbush: () => r.ambush++,
        };
        if (!evaluateWarpProgressionGuards(ctx, m, { ...w })) continue;
        blockedCount++;
        const isTrapdoor = m.id.endsWith('_chamber') && w.targetMapId === 'ruins_of_alph_inner_chamber';
        const explained = r.dialogues.length === 1 && r.dialogues[0].length > 0 && r.dialogues[0].every((p) => p.trim());
        if (!explained && !isTrapdoor) silent.push(`${m.id} (${w.x},${w.y}) -> ${w.targetMapId}`);
      }
    }
    expect(silent).toEqual([]);
    // sanity: the gates really exist in the shipped maps
    expect(blockedCount).toBeGreaterThan(10);
  });
});
