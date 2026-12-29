import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { ActiveNpcCache, TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import {
  clearAllBrokenRocks,
  isRockBroken,
  resetBrokenRocksForMap,
} from '../../src/world/npcs/npcShared';
import { ModernHMHandler } from '../../src/world/ModernHMHandler';
import { OverworldWarpAndMapTransitionController } from '../../src/world/OverworldWarpAndMapTransitionController';
import {
  createDefaultNpcInteractionRouter,
  ROCK_SMASH_DIALOGUE,
  ROCK_SMASH_ENCOUNTER_CHANCE,
  findRockSmashUser,
  resolveRockSmashOutcome,
  handleRockSmashInteraction,
} from '../../src/world/interactions';
import { HEADBUTT_DATA, getRockSmashSetForMap } from '../../src/world/headbuttData';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const rawMapsDir = path.join(repoRoot, 'scripts/pokecrystal_raw');
const jsonMapsDir = path.join(repoRoot, 'public/assets/data/maps');

function pascalToSnake(name: string): string {
  return name
    .replace(/([A-Za-z])(B?\d+F)/g, '$1_$2')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([a-zA-Z])(\d+)$/g, '$1_$2')
    .toLowerCase();
}

interface AsmRockEntry {
  mapId: string;
  asmFile: string;
  x: number;
  y: number;
}

function parseAllAsmSmashableRocks(): AsmRockEntry[] {
  const entries: AsmRockEntry[] = [];
  const files = fs
    .readdirSync(rawMapsDir)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();

  for (const asmFile of files) {
    const content = fs.readFileSync(path.join(rawMapsDir, asmFile), 'utf8');
    if (!content.includes('SPRITEMOVEDATA_SMASHABLE_ROCK')) continue;
    const baseName = asmFile.slice('maps__'.length, -'.asm'.length);
    const mapId = pascalToSnake(baseName);
    for (const line of content.split('\n')) {
      const m = line.match(
        /^\s*object_event\s+(\d+)\s*,\s*(\d+)\s*,\s*SPRITE_ROCK\s*,\s*SPRITEMOVEDATA_SMASHABLE_ROCK\b/
      );
      if (m) {
        entries.push({
          mapId,
          asmFile,
          x: Number(m[1]),
          y: Number(m[2]),
        });
      }
    }
  }
  return entries;
}

function loadMapJson(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(jsonMapsDir, `${mapId}.json`), 'utf8')) as MapData;
}

function createNpcCtx(
  hud: OverworldHUD,
  map: MapData,
  party: PokemonInstance[],
  storyFlags: TrackedStoryFlagSet,
  overrides: Partial<{
    triggerBattle: ReturnType<typeof vi.fn>;
    setCutsceneLocked: ReturnType<typeof vi.fn>;
    shakeScreen: ReturnType<typeof vi.fn>;
  }> = {}
): NpcInteractionContext {
  const triggerBattle = overrides.triggerBattle ?? vi.fn().mockResolvedValue(undefined);
  const setCutsceneLocked = overrides.setCutsceneLocked ?? vi.fn();
  const shakeScreen = overrides.shakeScreen ?? vi.fn();
  return {
    playerName: 'GOLD',
    playerParty: party,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    player: { x: 0, y: 0, direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
    openChoiceDialogue: (pages, speaker, onSelect, options) =>
      hud.openChoiceDialogue(pages, speaker, onSelect, options),
    showToast: (msg) => hud.showToast(msg),
    shakeScreen,
    setCutsceneLocked,
    triggerBattle,
  } as unknown as NpcInteractionContext;
}

describe('Rock Smash field move and breakable rocks (canonical pokecrystal)', () => {
  let mockDoc: MockDocument;
  let hud: OverworldHUD;
  const router = createDefaultNpcInteractionRouter();

  beforeEach(() => {
    vi.useFakeTimers();
    clearAllBrokenRocks();
    const env = installMockDomGlobals();
    mockDoc = env.doc;
    resetDefaultContainers(mockDoc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
  });

  afterEach(() => {
    clearAllBrokenRocks();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('keeps RockSmashInteractions.ts pure (no PixiJS or DOM imports)', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/world/interactions/RockSmashInteractions.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/from ['"]pixi\.js['"]/);
    expect(src).not.toMatch(/from ['"]@pixi\//);
    expect(src).not.toMatch(/\b(document|window)\./);
  });

  it('places every SPRITE_ROCK / SPRITEMOVEDATA_SMASHABLE_ROCK from pokecrystal maps__*.asm at exact coordinates on walkable tiles', () => {
    const asmRocks = parseAllAsmSmashableRocks();
    expect(asmRocks.length).toBe(16);

    const existingAsmRocks = asmRocks.filter((r) =>
      fs.existsSync(path.join(jsonMapsDir, `${r.mapId}.json`))
    );
    expect(existingAsmRocks.length).toBe(16);

    const npcsByMap = createNpcsByMap();
    const byMap = new Map<string, AsmRockEntry[]>();
    for (const r of existingAsmRocks) {
      const list = byMap.get(r.mapId) ?? [];
      list.push(r);
      byMap.set(r.mapId, list);
    }

    for (const [mapId, expectedRocks] of byMap.entries()) {
      const map = loadMapJson(mapId);
      const actualRocks = (npcsByMap[mapId] || []).filter((n) => n.action === 'SMASHABLE_ROCK');
      const expectedCoords = expectedRocks.map((r) => `${r.x},${r.y}`).sort();
      const actualCoords = actualRocks.map((n) => `${n.x},${n.y}`).sort();
      expect(actualCoords, `${mapId} rock coordinates`).toEqual(expectedCoords);

      for (const rock of actualRocks) {
        expect(rock.spriteType, rock.id).toBe('boulder');
        const coll = map.collisionGrid[rock.y * map.width + rock.x];
        expect([0, 2], `${rock.id} at (${rock.x},${rock.y}) must be walkable`).toContain(coll);
      }
    }
  });

  it('checkRockSmash requires a non-egg party Pokémon that knows Rock Smash (no badge or HM required)', () => {
    const noMove = PokemonFactory.create('cyndaquil', 15, ['tackle']);
    expect(ModernHMHandler.checkRockSmash([noMove]).canUse).toBe(false);
    expect(findRockSmashUser([noMove])).toBeNull();

    const egg = PokemonFactory.create('geodude', 15, ['rocksmash']);
    egg.isEgg = true;
    expect(ModernHMHandler.checkRockSmash([egg]).canUse).toBe(false);

    for (const moveId of ['rocksmash', 'rock_smash', 'rock-smash']) {
      const user = PokemonFactory.create('geodude', 15, [moveId]);
      const res = ModernHMHandler.checkRockSmash([noMove, egg, user]);
      expect(res.canUse, moveId).toBe(true);
      expect(res.userPokemon, moveId).toBe(user);
    }
  });

  it('applies exact canonical 40% encounter chance and TreeMonSet_Rock table only on RockMonMaps', () => {
    expect(ROCK_SMASH_ENCOUNTER_CHANCE).toBe(0.4);

    for (const mapId of ['cianwood_city', 'route_40']) {
      expect(getRockSmashSetForMap(mapId)).toBe('rock');
      const table = HEADBUTT_DATA.sets.rock.common;
      // Hit at 0.39 -> Krabby at 0.0, Shuckle at 0.95
      let call = 0;
      expect(resolveRockSmashOutcome(mapId, { rng: () => [0.39, 0.0][call++] })).toEqual({
        speciesId: table[0].speciesId,
        level: table[0].level,
      });
      call = 0;
      expect(resolveRockSmashOutcome(mapId, { rng: () => [0.39, 0.95][call++] })).toEqual({
        speciesId: table[1].speciesId,
        level: table[1].level,
      });
      // Miss right at 0.40
      expect(resolveRockSmashOutcome(mapId, { rng: () => 0.4 })).toBeNull();
    }

    for (const mapId of ['burned_tower_1f', 'ice_path_b3f', 'mount_moon_square']) {
      expect(getRockSmashSetForMap(mapId)).toBeNull();
      expect(resolveRockSmashOutcome(mapId, { rng: () => 0.0 })).toBeNull();
    }
  });

  it('drives refusal, cancel (NO), break + lock + encounter (YES), and map re-entry restore through real DOM dialogue for every rock', () => {
    const asmRocks = parseAllAsmSmashableRocks();
    const npcsByMap = createNpcsByMap();

    for (const entry of asmRocks) {
      clearAllBrokenRocks();
      const map = loadMapJson(entry.mapId);
      const rock = (npcsByMap[entry.mapId] || []).find(
        (n) => n.action === 'SMASHABLE_ROCK' && n.x === entry.x && n.y === entry.y
      );
      expect(rock, `${entry.mapId} (${entry.x},${entry.y})`).toBeDefined();
      const targetRock = rock!;

      const storyFlags = new TrackedStoryFlagSet();
      const cache = new ActiveNpcCache();

      // 1) Without Rock Smash -> refusal dialogue, rock stays, input not locked, no battle
      const noMoveBattle = vi.fn().mockResolvedValue(undefined);
      const noMoveLock = vi.fn();
      const noMoveCtx = createNpcCtx(
        hud,
        map,
        [PokemonFactory.create('totodile', 12, ['scratch'])],
        storyFlags,
        { triggerBattle: noMoveBattle, setCutsceneLocked: noMoveLock }
      );
      expect(router.dispatch(targetRock, map, noMoveCtx)).toBe(true);
      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText, targetRock.id).toBe(
        ROCK_SMASH_DIALOGUE.NO_MOVE
      );
      mockDoc.getElementById('dialogue-box')!.click();
      expect(hud.isDialogueOpen()).toBe(false);
      expect(isRockBroken(targetRock.id)).toBe(false);
      expect(noMoveLock).not.toHaveBeenCalled();
      expect(noMoveBattle).not.toHaveBeenCalled();

      // 2) With Rock Smash + NO -> locks during prompt, unlocks on NO, rock stays, no battle
      const smasher = PokemonFactory.create('geodude', 18, ['rocksmash']);
      smasher.nickname = 'GEO';
      const noBattle = vi.fn().mockResolvedValue(undefined);
      const noLock = vi.fn();
      const noCtx = createNpcCtx(hud, map, [smasher], storyFlags, {
        triggerBattle: noBattle,
        setCutsceneLocked: noLock,
      });
      expect(router.dispatch(targetRock, map, noCtx)).toBe(true);
      expect(noLock).toHaveBeenCalledWith(true);
      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText, targetRock.id).toBe(
        ROCK_SMASH_DIALOGUE.ASK
      );
      expect(mockDoc.getElementById('dialogue-choice-box')!.style.display).toBe('flex');
      mockDoc.getElementById('dialogue-choice-no')!.click();
      expect(hud.isDialogueOpen()).toBe(false);
      expect(noLock).toHaveBeenLastCalledWith(false);
      expect(isRockBroken(targetRock.id)).toBe(false);
      expect(noBattle).not.toHaveBeenCalled();

      // 3) With Rock Smash + YES -> locks, shakes, breaks rock (gone from ActiveNpcCache), rolls 40% encounter
      const beforeActive = cache.getActiveNpcs(
        entry.mapId,
        npcsByMap[entry.mapId],
        storyFlags,
        isNpcActiveForStoryFlags
      );
      expect(beforeActive.some((n) => n.id === targetRock.id)).toBe(true);

      const yesBattle = vi.fn().mockResolvedValue(undefined);
      const yesLock = vi.fn();
      const yesShake = vi.fn();
      const yesCtx = createNpcCtx(hud, map, [smasher], storyFlags, {
        triggerBattle: yesBattle,
        setCutsceneLocked: yesLock,
        shakeScreen: yesShake,
      });
      vi.spyOn(Math, 'random').mockReturnValue(0.1);
      expect(router.dispatch(targetRock, map, yesCtx)).toBe(true);
      expect(yesLock).toHaveBeenCalledWith(true);
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-choice-yes')!.click();

      expect(yesShake).toHaveBeenCalledTimes(1);
      expect(isRockBroken(targetRock.id)).toBe(true);
      const afterBreakActive = cache.getActiveNpcs(
        entry.mapId,
        npcsByMap[entry.mapId],
        storyFlags,
        isNpcActiveForStoryFlags
      );
      expect(afterBreakActive.some((n) => n.id === targetRock.id)).toBe(false);
      // Save-state safety: storyFlags must stay completely empty
      expect(storyFlags.size).toBe(0);

      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe('GEO used ROCK SMASH!');
      // Still locked until the message finishes
      expect(yesLock).not.toHaveBeenCalledWith(false);
      mockDoc.getElementById('dialogue-box')!.click();
      expect(yesLock).toHaveBeenLastCalledWith(false);

      const hasRockSet = getRockSmashSetForMap(entry.mapId) !== null;
      if (hasRockSet) {
        expect(yesBattle, targetRock.id).toHaveBeenCalledTimes(1);
        const [wildMon, opts] = yesBattle.mock.calls[0];
        expect(opts).toEqual({ isRoamer: false });
        expect(['krabby', 'shuckle']).toContain(wildMon.speciesId);
        expect(wildMon.level).toBe(15);
      } else {
        expect(yesBattle, targetRock.id).not.toHaveBeenCalled();
      }

      // 4) Re-entering the map via warp/transition resets broken rocks for that map
      OverworldWarpAndMapTransitionController.resetMapNpcsToOrigin(
        {
          npcsByMap,
          storyFlags,
          defeatedTrainers: new Set<string>(),
          activeNpcCache: cache,
        } as any,
        entry.mapId
      );
      expect(isRockBroken(targetRock.id)).toBe(false);
      const afterReenterActive = cache.getActiveNpcs(
        entry.mapId,
        npcsByMap[entry.mapId],
        storyFlags,
        isNpcActiveForStoryFlags
      );
      expect(afterReenterActive.some((n) => n.id === targetRock.id)).toBe(true);
    }
  });

  it('unlocks input on error and scopes resetBrokenRocksForMap to the re-entered map only', () => {
    const npcsByMap = createNpcsByMap();
    const map = loadMapJson('cianwood_city');
    const rock = npcsByMap.cianwood_city.find((n) => n.id === 'cianwood_city_rock_1')!;
    const smasher = PokemonFactory.create('machop', 15, ['rocksmash']);
    const lock = vi.fn();

    const throwingCtx = {
      ...createNpcCtx(hud, map, [smasher], new TrackedStoryFlagSet(), { setCutsceneLocked: lock }),
      openChoiceDialogue: () => {
        throw new Error('boom');
      },
    } as unknown as NpcInteractionContext;

    expect(() => handleRockSmashInteraction(rock, map, throwingCtx)).toThrow('boom');
    expect(lock).toHaveBeenCalledWith(true);
    expect(lock).toHaveBeenLastCalledWith(false);

    // Map-scoped reset: breaking rocks on two maps and resetting one leaves the other broken
    const route40 = loadMapJson('route_40');
    const r40Rock = npcsByMap.route_40.find((n) => n.id === 'route_40_rock_1')!;
    const okCtx = createNpcCtx(hud, map, [smasher], new TrackedStoryFlagSet());
    delete (okCtx as any).openChoiceDialogue;
    handleRockSmashInteraction(rock, map, okCtx, { rng: () => 0.99 });
    handleRockSmashInteraction(r40Rock, route40, okCtx, { rng: () => 0.99 });
    expect(isRockBroken(rock.id)).toBe(true);
    expect(isRockBroken(r40Rock.id)).toBe(true);

    resetBrokenRocksForMap('cianwood_city');
    expect(isRockBroken(rock.id)).toBe(false);
    expect(isRockBroken(r40Rock.id)).toBe(true);
  });

  it('has zero extra SMASHABLE_ROCK objects on any other map and handles dark_cave_violet_entrance RockMonMaps + stale broken-rock IDs', () => {
    const asmRocks = parseAllAsmSmashableRocks();
    const asmMapIds = Array.from(new Set(asmRocks.map((r) => r.mapId))).sort();
    const npcsByMap = createNpcsByMap();

    const ourRockEntries: Array<{ mapId: string; x: number; y: number }> = [];
    const ourRockMapIds: string[] = [];
    for (const [mapId, npcs] of Object.entries(npcsByMap)) {
      const rocks = (npcs || []).filter((n) => n.action === 'SMASHABLE_ROCK');
      if (rocks.length > 0) {
        ourRockMapIds.push(mapId);
        for (const r of rocks) {
          ourRockEntries.push({ mapId, x: r.x, y: r.y });
        }
      }
    }

    expect(ourRockMapIds.sort()).toEqual(asmMapIds);
    expect(ourRockEntries.length).toBe(asmRocks.length);

    // Every map in RockMonMaps with smashable rocks (including dark_cave_violet_entrance) uses TreeMonSet_Rock at 40%
    for (const mapId of ['cianwood_city', 'route_40', 'dark_cave_violet_entrance']) {
      expect(getRockSmashSetForMap(mapId)).toBe('rock');
      let call = 0;
      expect(resolveRockSmashOutcome(mapId, { rng: () => [0.39, 0.0][call++] })).toEqual({
        speciesId: 'krabby',
        level: 15,
      });
      call = 0;
      expect(resolveRockSmashOutcome(mapId, { rng: () => [0.39, 0.95][call++] })).toEqual({
        speciesId: 'shuckle',
        level: 15,
      });
      expect(resolveRockSmashOutcome(mapId, { rng: () => 0.4 })).toBeNull();
    }

    // Stale/removed broken-rock IDs or story flags from old saves are harmless
    const staleFlags = new TrackedStoryFlagSet(['removed_map_rock_1_broken']);
    expect(isNpcActiveForStoryFlags('cianwood_city_rock_1', staleFlags)).toBe(true);
    expect(() => resetBrokenRocksForMap('removed_map')).not.toThrow();
  });
});
