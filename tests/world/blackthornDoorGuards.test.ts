/**
 * Blackthorn City door guards (maps__BlackthornCity.asm:338-341), driven by real held-direction movement.
 * Gym swap: RadioTower5F.asm:112-113. Dragon's Den swap: BlackthornGym1F.asm:54-55.
 */
import { describe, it, expect, vi } from 'vitest';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { createHarness } from './playthroughHarness';

vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playWarpSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});

type Harness = ReturnType<typeof createHarness>;

function placeInBlackthorn(h: Harness, x: number, y: number) {
  h.mapManager.getMap('blackthorn_city');
  h.mapManager.setCurrentMap('blackthorn_city');
  Object.assign(h.player, { x, y, gridX: x, gridY: y, targetX: x, targetY: y, renderX: x, renderY: y, isMoving: false });
}

/** Holds UP into a doorway; returns the map the player ends on. */
async function pushUp(h: Harness, x: number, y: number, steps: number): Promise<string> {
  placeInBlackthorn(h, x, y);
  for (let i = 0; i < steps && h.mapManager.getCurrentMap()!.id === 'blackthorn_city'; i++) {
    await h.stepDir('UP');
  }
  return h.mapManager.getCurrentMap()!.id;
}

const guards = (h: Harness) =>
  h.getActiveMapNpcs('blackthorn_city')
    .map((n) => n.id)
    .filter((id) => /super_nerd|gramps/.test(id))
    .sort();

const VARIANTS: Array<[flag: string | null, gymOpen: boolean, denOpen: boolean]> = [
  [null, false, false],
  ['fake_director_defeated', false, false], // Petrel: earlier than the 5F swap
  ['radio_tower_liberated', true, false],
  ['radio_tower_cleared', true, false],
  ['EVENT_CLEARED_RADIO_TOWER', true, false],
  ['TEAM_ROCKET_DISBANDED', true, false],
  ['clair_defeated', true, true],
  ['clair_conceded', true, true],
  ['has_rising_badge', true, true],
  ['dragon_elder_quiz_passed', true, true],
];

describe('Blackthorn City door guards', () => {
  it.each(VARIANTS)('story flag %s: gym open=%s, den open=%s', async (flag, gymOpen, denOpen) => {
    const h = createHarness();
    if (flag) h.storyFlags.add(flag);

    placeInBlackthorn(h, 36, 10);
    expect(guards(h)).toEqual([
      denOpen ? 'blackthorn_city_gramps_3' : 'blackthorn_city_gramps_2',
      gymOpen ? 'blackthorn_city_super_nerd_1' : 'blackthorn_city_super_nerd_0',
    ]);
    expect(await pushUp(h, 18, 13, 2)).toBe(gymOpen ? 'blackthorn_gym_1f' : 'blackthorn_city');
    expect(await pushUp(h, 20, 3, 2)).toBe(denOpen ? 'dragons_den_1f' : 'blackthorn_city');
  });

  it.each([
    ['route_5', null, 17, 17, 'UP', false],
    ['route_5', 'EVENT_RESTORED_POWER_TO_KANTO', 17, 17, 'UP', true],
    ['route_5', 'power_plant_restored', 17, 17, 'UP', true],
    ['route_6', null, 17, 5, 'UP', false],
    ['route_6', 'EVENT_RESTORED_POWER_TO_KANTO', 17, 5, 'UP', true],
    ['route_6', 'power_plant_restored', 17, 5, 'UP', true],
  ] as const)('%s Underground Path with flag %s from (%i,%i)', async (mapId, flag, x, y, dir, open) => {
    const h = createHarness();
    if (flag) h.storyFlags.add(flag);
    placeInBlackthorn(h, x, y);
    h.mapManager.getMap(mapId);
    h.mapManager.setCurrentMap(mapId);
    for (let i = 0; i < 2 && h.mapManager.getCurrentMap()!.id === mapId; i++) await h.stepDir(dir);
    expect(h.mapManager.getCurrentMap()!.id).toBe(open ? `${mapId}_underground_entrance` : mapId);
  });

  it('keeps every door guard standing still, as in the original', () => {
    const h = createHarness();
    const all = ['blackthorn_city', 'route_5', 'route_6'].flatMap((id) => h.npcsByMap[id]);
    const ids = [
      'blackthorn_city_super_nerd_0', 'blackthorn_city_super_nerd_1',
      'blackthorn_city_gramps_2', 'blackthorn_city_gramps_3',
      'route_5_pokefan_m', 'route_6_pokefan_m_0',
    ];
    expect(ids.map((id) => all.find((n) => n.id === id)?.movementType)).toEqual(ids.map(() => 'STILL'));
  });

  it('walks from the Ice Path exit into the gym once the tower is cleared', async () => {
    const h = createHarness();
    h.storyFlags.add('radio_tower_liberated');
    placeInBlackthorn(h, 36, 10);
    expect(await h.warpTo('blackthorn_gym_1f')).toBe(true);
  });

  it('beating Clair opens the den mid-game and gramps_3 gives the pass message', async () => {
    const h = createHarness();
    h.storyFlags.add('radio_tower_liberated');
    h.playerParty.push({ speciesId: 'totodile', moves: [] } as any);
    expect(await pushUp(h, 20, 3, 2)).toBe('blackthorn_city');

    const clair = h.npcsByMap['blackthorn_gym_1f'].find((n) => n.id === 'blackthorn_gym_1f_clair_0')!;
    h.router.dispatch(clair, h.mapManager.getMap('blackthorn_gym_1f')!, h.makeNpcCtx());
    expect(h.storyFlags.has('clair_defeated')).toBe(true);

    placeInBlackthorn(h, 21, 3);
    h.dialogues.length = 0;
    const gramps = h.getActiveMapNpcs('blackthorn_city').find((n) => n.id === 'blackthorn_city_gramps_3')!;
    expect(h.router.dispatch(gramps, h.mapManager.getCurrentMap()!, h.makeNpcCtx())).toBe(true);
    expect(h.dialogues[0].pages[0]).toContain('let you pass');
    expect(await pushUp(h, 20, 3, 2)).toBe('dragons_den_1f');
  });
});
