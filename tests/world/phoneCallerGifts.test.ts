import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  PHONE_CALLER_GIFTS,
  getPhoneCallerGiftByNpcId,
  resolvePendingCallerGiftItem,
  rollCallerGiftItem,
  type PhoneCallerGiftDef,
} from '../../src/world/phoneCallerGifts';
import { pickPokegearCall } from '../../src/world/PokegearCalls';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { getNpcsForMap } from '../../src/world/npcData';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import type { GridEntity } from '../../src/world/GridPhysics';

const MAPS_DIR = path.resolve(process.cwd(), 'public/assets/data/maps');

function loadRealMap(mapId: string): MapData {
  const raw = fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8');
  return JSON.parse(raw) as MapData;
}

function makeMon(speciesId: string, isEgg = false): PokemonInstance {
  return {
    speciesId,
    name: speciesId.toUpperCase(),
    level: 20,
    currentHp: 50,
    stats: { hp: 50, attack: 30, defense: 30, spAttack: 30, spDefense: 30, speed: 30 },
    moves: [],
    status: 'NONE',
    exp: 0,
    isEgg,
  } as unknown as PokemonInstance;
}

function makeCtx(overrides: Partial<NpcInteractionContext> = {}): {
  ctx: NpcInteractionContext;
  dialogues: Array<{ pages: string[]; speaker?: string }>;
  saveSpy: ReturnType<typeof vi.fn>;
  battleSpy: ReturnType<typeof vi.fn>;
} {
  const dialogues: Array<{ pages: string[]; speaker?: string }> = [];
  const saveSpy = vi.fn();
  const battleSpy = vi.fn(async () => {});
  const ctx: NpcInteractionContext = {
    playerName: 'GOLD',
    playerParty: [makeMon('totodile')],
    inventory: {
      money: 3000,
      items: {},
      balls: {},
      keyItems: [],
      tms: [],
    } as NpcInteractionContext['inventory'],
    storyFlags: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    player: { id: 'player', x: 0, y: 0, direction: 'UP', isMoving: false } as unknown as GridEntity,
    npcsByMap: {},
    mapManager: {} as NpcInteractionContext['mapManager'],
    gameClock: {} as NpcInteractionContext['gameClock'],
    audioManager: {
      playBattleBgm: vi.fn(),
      restoreOverworldBgm: vi.fn(),
      playMapBgm: vi.fn(),
    },
    missionManager: {} as NpcInteractionContext['missionManager'],
    bugContestManager: {} as NpcInteractionContext['bugContestManager'],
    dayCareManager: {} as NpcInteractionContext['dayCareManager'],
    lastVisitedPokecenter: { mapId: 'new_bark_town', x: 3, y: 3 },
    setLastVisitedPokecenter: vi.fn(),
    openDialogue: (pages, speaker, onComplete) => {
      dialogues.push({ pages, speaker });
      onComplete?.();
    },
    showToast: vi.fn(),
    healPlayerParty: vi.fn(),
    playHealingAnimation: vi.fn(),
    playFieldRestAnimation: vi.fn(),
    saveCurrentGame: saveSpy,
    openMart: vi.fn(),
    openPcStorage: vi.fn(),
    openTownMap: vi.fn(),
    addOverworldItemToInventory: vi.fn(),
    openDayCareModal: vi.fn(),
    openNamingModal: vi.fn(),
    openDeptElevatorModal: vi.fn(),
    openRadioTowerQuizModal: vi.fn(),
    openKurtCraftingModal: vi.fn(),
    openKyleTradeModal: vi.fn(),
    shakeScreen: vi.fn(),
    triggerBattle: battleSpy,
    buildTrainerTeamInstances: (t) => [makeMon(t.trainerPokemon?.speciesId || 'rattata')],
    handleTrainerDefeatRewards: vi.fn(),
    getOppositeDirection: (dir) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    launchStadiumChallenge: vi.fn(),
    runGuideGentWalkingTour: vi.fn(async () => {}),
    triggerBeastsAwakeningCutscene: vi.fn(),
    ...overrides,
  };
  return { ctx, dialogues, saveSpy, battleSpy };
}

function getRealNpc(caller: PhoneCallerGiftDef): { map: MapData; npc: GridEntity } {
  const map = loadRealMap(caller.mapId);
  const npcs = getNpcsForMap(caller.mapId);
  const npc = npcs.find((n) => n.id === caller.npcId);
  if (!npc) {
    throw new Error(`Missing real NPC ${caller.npcId} on map ${caller.mapId}`);
  }
  return { map, npc: { ...npc } };
}

describe('Original Pokégear phone caller gifts (all 10 callers)', () => {
  const router = createDefaultNpcInteractionRouter();

  it('registers all 10 original gift callers matching real map data and NPCs', () => {
    expect(PHONE_CALLER_GIFTS).toHaveLength(10);
    for (const caller of PHONE_CALLER_GIFTS) {
      const { map, npc } = getRealNpc(caller);
      expect(map.id).toBe(caller.mapId);
      expect(npc.trainerId).toBe(caller.trainerId);
      expect(getPhoneCallerGiftByNpcId(caller.npcId)).toBe(caller);
    }
  });

  it.each(PHONE_CALLER_GIFTS.map((c) => [c.id, c] as const))(
    '%s: full player flow — battle -> register -> phone ring -> pickup -> repeat-eligible',
    (_id, caller) => {
      const { map, npc } = getRealNpc(caller);

      // 1. Before defeat: talking triggers trainer battle, NOT registration or gift
      const before = makeCtx();
      expect(router.dispatch(npc, map, before.ctx)).toBe(true);
      expect(before.battleSpy).toHaveBeenCalledTimes(1);
      expect(before.ctx.storyFlags.has(caller.phoneFlag)).toBe(false);

      // 2. After defeat: check species gate for Beverly (Marill) and Derek (Pikachu)
      if (caller.requiresSpecies) {
        const missing = makeCtx({ defeatedTrainers: new Set([caller.trainerId]) });
        expect(router.dispatch(npc, map, missing.ctx)).toBe(true);
        expect(missing.ctx.storyFlags.has(caller.phoneFlag)).toBe(false);
        expect(missing.dialogues[0]?.pages.join(' ').toUpperCase()).toContain(
          caller.requiresSpecies.toUpperCase()
        );
      }

      // 3. Register phone number
      const party = caller.requiresSpecies ? [makeMon(caller.requiresSpecies)] : [makeMon('totodile')];
      const reg = makeCtx({
        playerParty: party,
        defeatedTrainers: new Set([caller.trainerId]),
      });
      expect(router.dispatch(npc, map, reg.ctx)).toBe(true);
      expect(reg.ctx.storyFlags.has(caller.phoneFlag)).toBe(true);
      expect(reg.saveSpy).toHaveBeenCalledTimes(1);

      // 4. Phone rings via pickPokegearCall and sets ENGINE_*_HAS_* (+ variant flag if any)
      const call = pickPokegearCall({
        storyFlags: reg.ctx.storyFlags,
        rng: () => 0,
        callerChance: 1,
      });
      expect(call).not.toBeNull();
      expect(call?.flag).toBe(caller.hasItemFlag);
      expect(call?.speaker).toBe(caller.phoneSpeaker);
      reg.ctx.storyFlags.add(call!.flag);
      for (const f of call!.extraFlags ?? []) reg.ctx.storyFlags.add(f);

      const expectedGift = resolvePendingCallerGiftItem(caller, reg.ctx.storyFlags);

      // 5. While gift is waiting, same caller does NOT ring again
      expect(
        pickPokegearCall({
          storyFlags: reg.ctx.storyFlags,
          rng: () => 0,
          callerChance: 1,
        })
      ).toBeNull();

      // 6. Bag full: trainer refuses pickup and preserves hasItemFlag
      const pocket =
        expectedGift.pocket === 'balls' ? reg.ctx.inventory.balls : reg.ctx.inventory.items;
      pocket[expectedGift.itemId] = 99;
      expect(router.dispatch(npc, map, reg.ctx)).toBe(true);
      expect(reg.ctx.storyFlags.has(caller.hasItemFlag)).toBe(true);
      expect(reg.dialogues[reg.dialogues.length - 1]?.pages[0]).toContain('Pack is full');

      // 7. With space in bag: trainer hands over the item and clears flags
      pocket[expectedGift.itemId] = 0;
      const prevSaves = reg.saveSpy.mock.calls.length;
      expect(router.dispatch(npc, map, reg.ctx)).toBe(true);
      expect(pocket[expectedGift.itemId]).toBe(1);
      expect(reg.ctx.storyFlags.has(caller.hasItemFlag)).toBe(false);
      for (const item of caller.items) {
        if (item.eventFlag) {
          expect(reg.ctx.storyFlags.has(item.eventFlag)).toBe(false);
        }
      }
      if (caller.gaveOnceFlag) {
        expect(reg.ctx.storyFlags.has(caller.gaveOnceFlag)).toBe(true);
      }
      expect(reg.saveSpy).toHaveBeenCalledTimes(prevSaves + 1);
      expect(reg.dialogues[reg.dialogues.length - 1]?.pages.join(' ')).toContain(expectedGift.label);

      // 8. Normal post-battle dialogue resumes after pickup
      const post = makeCtx({
        playerParty: party,
        defeatedTrainers: new Set([caller.trainerId]),
        storyFlags: new Set(reg.ctx.storyFlags),
      });
      expect(router.dispatch(npc, map, post.ctx)).toBe(true);
      expect(post.battleSpy).not.toHaveBeenCalled();
      expect(post.dialogues.length).toBeGreaterThan(0);
    }
  );

  it('keeps story calls (Elm / Bill) higher priority than gift caller rings', () => {
    const flags = new Set(['falkner_defeated', 'PHONE_POKEFAN_BEVERLY']);
    const call = pickPokegearCall({ storyFlags: flags, rng: () => 0, callerChance: 1 });
    expect(call?.flag).toBe('ELM_CALLED_EGG_AIDE');
  });

  it('rolls all 4 Wade berries and all 3 Wilton balls with exact original flags', () => {
    const wade = PHONE_CALLER_GIFTS.find((c) => c.id === 'wade')!;
    const wadeRolled = [0, 0.25, 0.5, 0.75].map((r) => rollCallerGiftItem(wade, () => r).itemId);
    expect(wadeRolled).toEqual(['berry', 'psncureberry', 'przcureberry', 'bitter-berry']);

    const wilton = PHONE_CALLER_GIFTS.find((c) => c.id === 'wilton')!;
    const wiltonRolled = new Set(
      [0, 0.25, 0.6].map((r) => rollCallerGiftItem(wilton, () => r).itemId)
    );
    expect(wiltonRolled).toEqual(new Set(['ultra-ball', 'great-ball', 'poke-ball']));
  });

  it('lowers repeat gift chance from 1/2 to 1/11 for Gina, Alan, Dana, Tully, and Tiffany', () => {
    const repeatCallers = PHONE_CALLER_GIFTS.filter((c) => c.gaveOnceFlag);
    expect(repeatCallers.map((c) => c.id)).toEqual(['gina', 'alan', 'dana', 'tully', 'tiffany']);
    for (const caller of repeatCallers) {
      // rng = 0.2 is < 1/2 (first gift rings) but >= 1/11 (repeat gift does not ring)
      const seqFirst = [0, 0, 0.2, 0];
      let i = 0;
      const firstCall = pickPokegearCall({
        storyFlags: new Set([caller.phoneFlag]),
        rng: () => seqFirst[i++] ?? 0,
        callerChance: 1,
      });
      expect(firstCall?.flag).toBe(caller.hasItemFlag);

      const seqRepeat = [0, 0, 0.2, 0];
      let j = 0;
      const repeatCall = pickPokegearCall({
        storyFlags: new Set([caller.phoneFlag, caller.gaveOnceFlag!]),
        rng: () => seqRepeat[j++] ?? 0,
        callerChance: 1,
      });
      expect(repeatCall).toBeNull();
    }
  });
});
