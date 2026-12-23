import { describe, it, expect, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { getMidToLateJohtoQuestInteractions } from '../../src/world/interactions/MidToLateJohtoQuestInteractions';
import {
  createGoldenrodTakeoverInteractions,
  handleLiberatedDirectorRewards,
} from '../../src/world/interactions/GoldenrodTakeoverInteractions';
import {
  bestowRainbowWing,
  handleEcruteakTinTowerEntranceSage,
  handleHoOhBoss,
  handleTinTowerSage,
  handleWiseTriosRoomSage,
  handleWiseTrioSage,
} from '../../src/world/interactions/TinTowerHoOhInteractions';
import { EARLY_JOHTO_MISSIONS } from '../../src/world/missions/earlyJohtoMissions';
import { MID_TO_LATE_JOHTO_MISSIONS } from '../../src/world/missions/midToLateJohtoMissions';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/worldContext';

function createHarness() {
  const dialogues: string[][] = [];
  const toasts: string[] = [];
  let battleCount = 0;
  let lastWildSpecies: string | null = null;

  const inventory = {
    money: 10000,
    badges: ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier'],
    items: {} as Record<string, number>,
    balls: {} as Record<string, number>,
    berries: {} as Record<string, number>,
    tms: [] as string[],
    keyItems: [] as string[],
  };
  const storyFlags = new Set<string>(['ariana_defeated']);
  const defeatedTrainers = new Set<string>();
  const caughtSpecies = new Set<string>();

  const ctx: Partial<NpcInteractionContext> = {
    playerName: 'Gold',
    player: { direction: 'UP' } as any,
    getOppositeDirection: () => 'DOWN',
    playerParty: [PokemonFactory.create('typhlosion', 40)],
    playerBox: [],
    inventory,
    storyFlags,
    defeatedTrainers,
    caughtSpecies,
    missionManager: {
      checkStoryFlags: vi.fn(),
      completeMission: vi.fn(),
    } as any,
    audioManager: { playSfx: vi.fn() } as any,
    mapManager: { getCurrentMap: () => null } as any,
    renderMap: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    saveCurrentGame: vi.fn(),
    openDialogue: (pages, _speaker, onComplete) => {
      dialogues.push(pages);
      if (onComplete) onComplete();
    },
    showToast: (msg) => {
      toasts.push(msg);
    },
    addOverworldItemToInventory: (item: string) => {
      if (item === 'clear-bell' || item === 'rainbow-wing') {
        if (!inventory.keyItems.includes(item)) inventory.keyItems.push(item);
      } else {
        inventory.items[item] = (inventory.items[item] || 0) + 1;
      }
    },
    buildTrainerTeamInstances: () => [PokemonFactory.create('houndoom', 35)],
    triggerBattle: (enemy, opts: any) => {
      battleCount += 1;
      lastWildSpecies = enemy?.speciesId ?? null;
      if (opts?.onVictory) opts.onVictory();
      if (opts?.onBattleEnd) opts.onBattleEnd({ winner: 'PLAYER', caught: true });
    },
  };

  return {
    ctx: ctx as NpcInteractionContext,
    inventory,
    storyFlags,
    defeatedTrainers,
    caughtSpecies,
    dialogues,
    toasts,
    getBattleCount: () => battleCount,
    getLastWildSpecies: () => lastWildSpecies,
  };
}

const DUMMY_MAP = { id: 'radio_tower_3f', width: 10, height: 10, warps: [], collisionGrid: [] } as unknown as MapData;

const ARCHER_NPC = {
  id: 'archer_radio_3f',
  action: 'ARCHER_EVENT',
  speaker: '⚡ EXECUTIVE ARCHER',
  trainerName: 'Executive Archer',
  challengePages: ['ARCHER: TEAM ROCKET will never perish!'],
  pages: [],
} as any;

const RADIO_HANDOUT_HANDLERS = [
  {
    name: 'MidToLateJohtoQuestInteractions (archer_radio_3f)',
    run: (ctx: NpcInteractionContext) => {
      const reg = getMidToLateJohtoQuestInteractions().find((r) => r.npcIds?.includes('archer_radio_3f'))!;
      return reg.handler(ARCHER_NPC, DUMMY_MAP, ctx);
    },
  },
  {
    name: 'GoldenrodTakeoverInteractions (archer_radio_3f)',
    run: (ctx: NpcInteractionContext) => {
      const reg = createGoldenrodTakeoverInteractions().find((r) => r.npcIds?.includes('archer_radio_3f'))!;
      return reg.handler(ARCHER_NPC, DUMMY_MAP, ctx);
    },
  },
  {
    name: 'createDefaultNpcInteractionRouter (archer_radio_3f)',
    run: (ctx: NpcInteractionContext) => createDefaultNpcInteractionRouter().dispatch(ARCHER_NPC, DUMMY_MAP, ctx),
  },
];

describe('Radio Tower Clear Bell only (no Rainbow Wing hand-out)', () => {
  it.each(RADIO_HANDOUT_HANDLERS)('$name gives only Clear Bell, never Rainbow Wing', ({ run }) => {
    const h = createHarness();
    run(h.ctx);

    expect(h.storyFlags.has('radio_tower_liberated')).toBe(true);
    expect(h.storyFlags.has('has_clear_bell')).toBe(true);
    expect(h.inventory.keyItems).toContain('clear-bell');

    expect(h.storyFlags.has('has_rainbow_wing')).toBe(false);
    expect(h.storyFlags.has('EVENT_GOT_RAINBOW_WING')).toBe(false);
    expect(h.inventory.items['rainbow-wing']).toBeUndefined();
    expect(h.inventory.keyItems.some((k) => k.toLowerCase().includes('rainbow'))).toBe(false);

    const allText = [...h.dialogues.flat(), ...h.toasts].join('\n');
    expect(allText).toMatch(/CLEAR BELL/i);
    expect(allText).not.toMatch(/RAINBOW WING/i);
  });

  it('keeps the Rainbow Wing in older saves that already have it', () => {
    const h = createHarness();
    h.inventory.keyItems.push('rainbow-wing');

    createDefaultNpcInteractionRouter().dispatch(ARCHER_NPC, DUMMY_MAP, h.ctx);
    expect(h.inventory.keyItems.filter((k) => k === 'rainbow-wing')).toHaveLength(1);

    bestowRainbowWing(h.ctx, '🏮 WISE TRIO');
    expect(h.inventory.keyItems.filter((k) => k.toLowerCase().replace(/[^a-z]/g, '') === 'rainbowwing')).toHaveLength(1);
  });

  it('Director post-liberation handlers do not mention or grant Rainbow Wing', () => {
    const h = createHarness();
    h.storyFlags.add('radio_tower_liberated');

    const reg = getMidToLateJohtoQuestInteractions().find((r) => r.npcIds?.includes('radio_director'))!;
    reg.handler({ id: 'radio_director', action: 'RADIO_DIRECTOR_AFTER_EVENT', speaker: 'DIRECTOR', pages: [] } as any, DUMMY_MAP, h.ctx);
    handleLiberatedDirectorRewards({ id: 'liberated_director_radio_5f', speaker: 'DIRECTOR', pages: [] } as any, DUMMY_MAP, h.ctx);

    expect(h.storyFlags.has('has_rainbow_wing')).toBe(false);
    expect(h.inventory.keyItems.some((k) => k.toLowerCase().includes('rainbow'))).toBe(false);
    expect([...h.dialogues.flat(), ...h.toasts].join('\n')).not.toMatch(/RAINBOW WING/i);
  });

  it('new game path works: Radio Tower -> Tin Tower Entrance -> Wise Trio -> Sages bestow Rainbow Wing -> Ho-Oh', () => {
    const h = createHarness();

    // 1. Liberate Radio Tower -> Clear Bell only, no Rainbow Wing
    createDefaultNpcInteractionRouter().dispatch(ARCHER_NPC, DUMMY_MAP, h.ctx);
    expect(h.storyFlags.has('has_clear_bell')).toBe(true);
    expect(h.storyFlags.has('has_rainbow_wing')).toBe(false);

    // 2. Tin Tower Entrance sage accepts Clear Bell without Rainbow Wing
    handleEcruteakTinTowerEntranceSage(
      { id: 'tin_tower_entrance_sage_1', speaker: '🏮 SAGE', pages: [] } as any,
      { id: 'ecruteak_tin_tower_entrance' } as MapData,
      h.ctx
    );
    expect(h.storyFlags.has('EVENT_RANG_CLEAR_BELL_1')).toBe(true);

    // 3. Wise Trio's Room sage Koji grants passage without Rainbow Wing
    handleWiseTriosRoomSage(
      { id: 'wise_trio_room_koji', trainerId: 'wise_trio_koji', speaker: '🏮 SAGE KOJI', pages: [] } as any,
      { id: 'wise_trios_room' } as MapData,
      h.ctx
    );
    expect(h.storyFlags.has('EVENT_KOJI_ALLOWS_YOU_PASSAGE_TO_TIN_TOWER')).toBe(true);

    // 4. Tin Tower 1F Wise Trio can be defeated without Rainbow Wing
    for (const id of ['wise_trio_gaku', 'wise_trio_masa', 'wise_trio_koji']) {
      handleWiseTrioSage(
        { id, trainerId: id, speaker: '🏮 SAGE', pages: [] } as any,
        { id: 'tin_tower_1f' } as MapData,
        h.ctx
      );
    }
    expect(h.storyFlags.has('wise_trio_cleared')).toBe(true);

    // 5. Ho-Oh does NOT awaken before the sages bestow the Rainbow Wing
    const battlesBeforeHoOh = h.getBattleCount();
    handleHoOhBoss({ id: 'ho_oh_boss', pages: [] } as any, { id: 'tin_tower_roof' } as MapData, h.ctx);
    expect(h.getBattleCount()).toBe(battlesBeforeHoOh);

    // 6. After mastering all three beasts, the Tower Sage bestows the Rainbow Wing
    h.caughtSpecies.add('suicune');
    h.caughtSpecies.add('raikou');
    h.caughtSpecies.add('entei');
    handleTinTowerSage({ id: 'tin_tower_sage', speaker: '🏮 TOWER SAGE', pages: [] } as any, { id: 'tin_tower_1f' } as MapData, h.ctx);
    expect(h.storyFlags.has('has_rainbow_wing')).toBe(true);
    expect(h.storyFlags.has('EVENT_GOT_RAINBOW_WING')).toBe(true);
    expect(h.inventory.keyItems).toContain('RAINBOW WING');

    // 7. Ho-Oh now awakens and battles the player
    handleHoOhBoss({ id: 'ho_oh_boss', pages: [] } as any, { id: 'tin_tower_roof' } as MapData, h.ctx);
    expect(h.getBattleCount()).toBe(battlesBeforeHoOh + 1);
    expect(h.getLastWildSpecies()).toBe('hooh');
  });

  it('mission metadata reflects Clear Bell at Radio Tower (M09) and does not gate M11 on Rainbow Wing', () => {
    const m09 = EARLY_JOHTO_MISSIONS.find((m) => m.id === 'M09')!;
    expect(m09.rewards.map((r) => r.value)).toEqual(['clear-bell']);

    const m11 = MID_TO_LATE_JOHTO_MISSIONS.find((m) => m.id === 'M11')!;
    expect(m11.unlockedAtStoryFlag).toBe('has_clear_bell');
  });
});
