import { readFileSync } from 'fs';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { BattleSpecialType } from '../../src/battle/state/ForceSwitchAndTeleportMoves';
import { getVolatile } from '../../src/battle/state/VolatileStatus';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import type { BattleSessionContext, TriggerBattleOptions } from '../../src/types/battleContext';
import type { MapData, NpcData, PokemonInstance } from '../../src/types/game';
import { handleRedGyarados } from '../../src/world/interactions/MahoganyTownAndLakeInteractions';
import { getOlivineAndVictoryRoadQuestInteractions } from '../../src/world/interactions/OlivineAndVictoryRoadQuestInteractions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldItemfinderAndNpcStepper } from '../../src/world/OverworldItemfinderAndNpcStepper';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

function makeMon(
  speciesId: string,
  level: number,
  moves: string[],
  overrides?: Partial<PokemonInstance> & { uid?: string }
): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level, moves);
  if (overrides) Object.assign(mon, overrides);
  return mon;
}

function makeControllerContext(playerMon: PokemonInstance) {
  let capturedCallbacks: any = null;
  const shownMessages: string[] = [];
  const hud = {
    hide: vi.fn(),
    show: vi.fn(),
    showMessage: vi.fn(async (msg: string) => {
      shownMessages.push(msg);
    }),
    showActionMenu: vi.fn(),
    initBattle: vi.fn((_p: any, _e: any, callbacks: any) => {
      capturedCallbacks = callbacks;
    }),
    setDoubleBattlePeers: vi.fn(),
    updateSpeedDisplay: vi.fn(),
    updateEnemyHp: vi.fn(),
    updatePlayerHp: vi.fn(),
    updateHpByUid: vi.fn(),
    updateEnemyStatus: vi.fn(),
    updatePlayerStatus: vi.fn(),
    updatePlayerExp: vi.fn(),
    updateParty: vi.fn(),
    showFaint: vi.fn(),
    playMoveEffect: vi.fn(async () => {}),
    showEffectivenessPill: vi.fn(),
  };

  const ctx = {
    setGameState: vi.fn(),
    overworldHUD: {
      hide: vi.fn(),
      show: vi.fn(),
      showToast: vi.fn(),
      hideRoamerAlert: vi.fn(),
    },
    itemfinderHUD: { suspend: vi.fn(), resume: vi.fn() },
    player: { isMoving: false, progress: 0, x: 5, y: 5, direction: 'DOWN' as const },
    audioManager: {
      playBattleBgm: vi.fn(),
      restoreOverworldBgm: vi.fn(),
    },
    seenSpecies: new Set<string>(),
    caughtSpecies: new Set<string>(),
    playerParty: [playerMon],
    playerBox: [],
    setPlayerBox: vi.fn(),
    healPlayerParty: vi.fn(),
    battleHUD: hud,
    battleRenderer: {
      setSpeedMultiplier: vi.fn(),
      startBattle: vi.fn(async () => {}),
      endBattle: vi.fn(),
      animateAttack: vi.fn(async () => {}),
      animateDamage: vi.fn(async () => {}),
      animateFaint: vi.fn(async () => {}),
      animateSendOutNextPokemon: vi.fn(async () => {}),
      animateShake: vi.fn(async () => {}),
      animateStatChange: vi.fn(async () => {}),
      animateSwitchPlayerPokemon: vi.fn(async () => {}),
      animateThrowBall: vi.fn(async () => {}),
    },
    inventory: { balls: { 'poke-ball': 5 }, items: {}, keyItems: [], tms: [], berries: {} },
    gameClock: { battleSpeed: 1, getTimeOfDay: () => 'DAY' },
    gameOptions: { expShare: 'OFF' as const },
    eventBus: { emit: vi.fn() },
    mapManager: {
      getCurrentMap: () => ({ id: 'route_29', width: 20, height: 20 }),
      activateEncounterGracePeriod: vi.fn(),
    },
    boxManager: { flatten: () => [] },
    storyFlags: new Set<string>(),
    bugContestManager: { state: { isActive: false } },
    roamingManager: { getAllRoamers: () => [], markFled: vi.fn(), recordCaptureOrDefeat: vi.fn() },
    missionManager: { checkStoryFlags: vi.fn(), completeMission: vi.fn() },
    playerName: 'GOLD',
    cycleBattleSpeed: vi.fn(() => 1 as const),
    saveCurrentGame: vi.fn(),
    respawnAtLastPokecenter: vi.fn(async () => {}),
    promptBugContestSpecimenSwap: vi.fn(async () => {}),
    playEvolutionScene: vi.fn(async () => ({ evolved: false })),
    openMoveReplacementModal: vi.fn(async () => null),
  } as unknown as BattleSessionContext;

  return {
    ctx,
    hud,
    shownMessages,
    getCallbacks: () => capturedCallbacks,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Special Battle Types & Original Run Escape Odds', () => {
  it('matches vendored pokecrystal_raw source definitions for all 4 special battle types', () => {
    expect(readFileSync(path.join(RAW_DIR, 'maps__TinTower1F.asm'), 'utf8')).toContain(
      'loadvar VAR_BATTLETYPE, BATTLETYPE_SUICUNE'
    );
    expect(readFileSync(path.join(RAW_DIR, 'maps__LakeOfRage.asm'), 'utf8')).toContain(
      'loadvar VAR_BATTLETYPE, BATTLETYPE_FORCESHINY'
    );
    expect(readFileSync(path.join(RAW_DIR, 'engine__events__celebi.asm'), 'utf8')).toContain(
      'ld a, BATTLETYPE_CELEBI'
    );
    expect(readFileSync(path.join(RAW_DIR, 'maps__TeamRocketBaseB1F.asm'), 'utf8')).toContain(
      'loadvar VAR_BATTLETYPE, BATTLETYPE_TRAP'
    );
    const coreAsm = readFileSync(path.join(RAW_DIR, 'engine__battle__core.asm'), 'utf8');
    expect(coreAsm).toContain('TryToRunAwayFromBattle:');
    for (const bt of ['BATTLETYPE_TRAP', 'BATTLETYPE_CELEBI', 'BATTLETYPE_FORCESHINY', 'BATTLETYPE_SUICUNE']) {
      expect(coreAsm).toContain(bt);
    }
  });

  it('world encounter triggers pass the canonical battleType for all 4 special encounters', () => {
    const captured: Array<{ label: string; opts: TriggerBattleOptions }> = [];
    const baseCtx: any = {
      storyFlags: new Set<string>(['wise_trio_cleared', 'KURT_CHECKED_GS_BALL']),
      playerName: 'GOLD',
      inventory: { keyItems: ['GS_BALL'], items: {}, balls: {}, tms: [], berries: {} },
      playerParty: [makeMon('typhlosion', 50, ['tackle'])],
      mapManager: { getCurrentMap: () => ({ id: 'tin_tower_1f' }) },
      openDialogue: (_pages: string[], _speaker: string, cb?: () => void) => cb?.(),
      openChoiceDialogue: (_pages: string[], _speaker: string, cb?: (c: 'YES' | 'NO') => void) =>
        cb?.('YES'),
      showToast: vi.fn(),
      saveCurrentGame: vi.fn(),
      setCutsceneLocked: vi.fn(),
      player: { isMoving: false, progress: 0, x: 2, y: 7, direction: 'DOWN' },
      audioManager: { playSfx: vi.fn() },
      triggerBattle: (_pkmn: PokemonInstance, opts: TriggerBattleOptions = {}) => {
        captured.push({ label: _pkmn.speciesId, opts });
      },
    };

    // 1. Tin Tower Suicune
    const suicuneReg = getOlivineAndVictoryRoadQuestInteractions().find((r) =>
      r.npcIds?.includes('suicune_altar')
    )!;
    suicuneReg.handler({ id: 'suicune_altar' } as NpcData, {} as MapData, baseCtx);

    // 2. Lake of Rage Red Gyarados
    handleRedGyarados({ id: 'lake_of_rage_red_gyarados' } as NpcData, {} as MapData, baseCtx);

    // 3. Ilex Forest Celebi shrine
    FieldObstacleDispatcher.handleFieldAndBgInteraction(
      baseCtx,
      {
        id: 'ilex_forest',
        width: 30,
        height: 30,
        tiles: [],
        collisions: [],
        npcs: [],
        bgEvents: [{ x: 8, y: 22, pages: ['ILEX FOREST SHRINE'] }],
      } as any,
      8,
      22
    );

    // 4. Team Rocket Base B1F exploding trap (2, 7 = Koffing Lv. 21)
    OverworldItemfinderAndNpcStepper.handleRocketAndMahoganyStepEvents(
      { x: 2, y: 7 },
      { id: 'team_rocket_base_b1f' } as MapData,
      baseCtx
    );

    expect(captured.map((c) => [c.label, c.opts.battleType])).toEqual([
      ['suicune', 'SUICUNE'],
      ['gyarados', 'FORCESHINY'],
      ['celebi', 'CELEBI'],
      ['koffing', 'TRAP'],
    ]);
  });

  const blockedCases: Array<{ label: string; battleType: BattleSpecialType; species: string }> = [
    { label: 'Tin Tower Suicune', battleType: 'SUICUNE', species: 'suicune' },
    { label: 'Lake of Rage Red Gyarados', battleType: 'FORCESHINY', species: 'gyarados' },
    { label: 'Ilex Forest Celebi', battleType: 'CELEBI', species: 'celebi' },
    { label: 'Rocket Base B1F Trap', battleType: 'TRAP', species: 'koffing' },
  ];

  it.each(blockedCases)(
    'BattleSessionController blocks RUN on $label ($battleType) without ending battle or granting enemy turn',
    async ({ battleType, species }) => {
      const player = makeMon('jolteon', 50, ['tackle'], {
        currentHp: 200,
        stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 300 },
      });
      const foe = makeMon(species, 30, ['tackle'], {
        currentHp: 200,
        stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 50 },
      });
      const onBattleEnd = vi.fn();
      const { ctx, hud, shownMessages, getCallbacks } = makeControllerContext(player);

      await BattleSessionController.runBattleSession(ctx, foe, { battleType, onBattleEnd });
      shownMessages.length = 0;

      await getCallbacks().onRunSelected();

      expect(shownMessages).toEqual(["Can't escape!"]);
      expect(onBattleEnd).not.toHaveBeenCalled();
      expect(hud.hide).not.toHaveBeenCalled();
      expect(hud.showActionMenu).toHaveBeenCalled();
      expect(player.currentHp).toBe(200);
    }
  );

  it('BattleSessionController blocks RUN on trainer battle', async () => {
    const player = makeMon('jolteon', 50, ['tackle']);
    const foe = makeMon('pidgey', 10, ['tackle']);
    const onBattleEnd = vi.fn();
    const { ctx, hud, shownMessages, getCallbacks } = makeControllerContext(player);

    await BattleSessionController.runBattleSession(ctx, foe, {
      isTrainer: true,
      trainerName: 'Youngster Joey',
      trainerTeam: [foe],
      onBattleEnd,
    });
    shownMessages.length = 0;

    await getCallbacks().onRunSelected();

    expect(shownMessages).toEqual(["No! There's no running from a Trainer battle!"]);
    expect(onBattleEnd).not.toHaveBeenCalled();
    expect(hud.hide).not.toHaveBeenCalled();
    expect(hud.showActionMenu).toHaveBeenCalled();
  });

  it('BattleSessionController uses escape roll on NORMAL wild battle: fail gives enemy turn, succeed ends battle', async () => {
    const slow = makeMon('slowpoke', 5, ['tackle'], {
      currentHp: 200,
      stats: { hp: 200, attack: 20, defense: 20, spAttack: 20, spDefense: 20, speed: 5 },
    });
    const fast = makeMon('jolteon', 50, ['tackle'], {
      currentHp: 200,
      stats: { hp: 200, attack: 50, defense: 50, spAttack: 50, spDefense: 50, speed: 200 },
    });
    const onBattleEnd = vi.fn();
    const { ctx, hud, shownMessages, getCallbacks } = makeControllerContext(slow);

    // 1st attempt: fail roll (0.99)
    const rngSpy = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    await BattleSessionController.runBattleSession(ctx, fast, { battleType: 'NORMAL', onBattleEnd });
    shownMessages.length = 0;

    await getCallbacks().onRunSelected();

    expect(shownMessages[0]).toBe("Can't escape!");
    expect(onBattleEnd).not.toHaveBeenCalled();
    expect(hud.hide).not.toHaveBeenCalled();
    expect(slow.currentHp).toBeLessThan(200);

    // 2nd attempt: succeed roll (0)
    rngSpy.mockReturnValue(0);
    shownMessages.length = 0;

    await getCallbacks().onRunSelected();

    expect(shownMessages).toEqual(['Got away safely!']);
    expect(onBattleEnd).toHaveBeenCalledTimes(1);
    expect(hud.hide).toHaveBeenCalledTimes(1);
  });

  it('BattleSessionController lets Smoke Ball guarantee escape on slow NORMAL wild battle', async () => {
    const slow = makeMon('snorlax', 10, ['tackle'], {
      nickname: 'SNORLAX',
      heldItem: 'smoke-ball',
      stats: { hp: 200, attack: 20, defense: 20, spAttack: 20, spDefense: 20, speed: 5 },
    });
    const fast = makeMon('jolteon', 50, ['tackle'], {
      stats: { hp: 200, attack: 50, defense: 50, spAttack: 50, spDefense: 50, speed: 200 },
    });
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const onBattleEnd = vi.fn();
    const { ctx, hud, shownMessages, getCallbacks } = makeControllerContext(slow);

    await BattleSessionController.runBattleSession(ctx, fast, { battleType: 'NORMAL', onBattleEnd });
    shownMessages.length = 0;

    await getCallbacks().onRunSelected();

    expect(shownMessages).toEqual(['SNORLAX fled using a SMOKE BALL!']);
    expect(onBattleEnd).toHaveBeenCalledTimes(1);
    expect(hud.hide).toHaveBeenCalledTimes(1);
  });

  it('blocks RUN when trapped by Mean Look (isTrapped) or Wrap (wrapTurns)', () => {
    const player = makeMon('jolteon', 50, ['tackle']);
    const foe = makeMon('gastly', 10, ['tackle']);
    const bsm = new BattleStateMachine(player, foe);

    player.isTrapped = true;
    const trappedRes = bsm.executeRound({ type: 'RUN' });
    expect(trappedRes.isBattleOver).toBe(false);
    expect(trappedRes.events).toEqual([
      { type: 'FLEE', runnerId: player.uid, success: false },
      { type: 'MESSAGE', text: "Can't escape!" },
    ]);

    player.isTrapped = false;
    getVolatile(bsm.volatiles, player.uid).wrapTurns = 2;
    const wrappedRes = bsm.executeRound({ type: 'RUN' });
    expect(wrappedRes.isBattleOver).toBe(false);
    expect(wrappedRes.events).toEqual([
      { type: 'FLEE', runnerId: player.uid, success: false },
      { type: 'MESSAGE', text: "Can't escape!" },
    ]);
  });

  it.each(blockedCases)(
    'BattleSessionController blocks Roar, Whirlwind, and Teleport on $label ($battleType)',
    async ({ battleType, species }) => {
      for (const moveId of ['roar', 'whirlwind', 'teleport']) {
        const player = makeMon('jolteon', 50, [moveId], {
          stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 300 },
        });
        const foe = makeMon(species, 30, ['tackle'], {
          stats: { hp: 200, attack: 100, defense: 100, spAttack: 100, spDefense: 100, speed: 50 },
        });
        const onBattleEnd = vi.fn();
        const { ctx, shownMessages, getCallbacks } = makeControllerContext(player);

        await BattleSessionController.runBattleSession(ctx, foe, { battleType, onBattleEnd });
        shownMessages.length = 0;

        await getCallbacks().onMoveSelected(moveId);

        expect(shownMessages).toContain('But it failed!');
        expect(onBattleEnd).not.toHaveBeenCalled();
      }
    }
  );
});
