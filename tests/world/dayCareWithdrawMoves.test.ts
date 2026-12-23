/**
 * Day-Care withdrawal move learning (RetrieveBreedmon + FillMoves):
 * Verified against scripts/pokecrystal_raw/engine__pokemon__move_mon.asm:872-881
 * and scripts/pokecrystal_raw/engine__pokemon__evolve.asm:477-594.
 *
 * Every test drives the real Day-Care Lady NPC (createDefaultNpcInteractionRouter)
 * -> OverworldModalRegistry.openDayCareModal() -> DayCareModalUI DOM clicks.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DayCareManager } from '../../src/world/DayCareManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { LEVEL_UP_MOVES } from '../../src/battle/levelUpMoves.generated';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import type { PokemonInstance } from '../../src/types/game';
import type { MapData } from '../../src/types/map';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

let doc: MockDocument;

beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  (window as unknown as { innerWidth: number }).innerWidth = 1024;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const moveIds = (p: PokemonInstance) => p.moves.map((m) => m.moveId);

function click(id: string): void {
  const button = doc.getElementById(id);
  expect(button, id).not.toBeNull();
  button!.click();
}

function makeDayCareMap(): MapData {
  return {
    id: 'day_care',
    name: 'DAY-CARE',
    width: 8,
    height: 8,
    tilesetId: 'house',
    tiles: new Array(64).fill(0),
    collisionGrid: new Array(64).fill(0),
    warps: [],
    connections: [],
    bgEvents: [],
  };
}

function makeDayCareLady(): GridEntity {
  return {
    id: 'day_care_lady',
    x: 5,
    y: 3,
    gridX: 5,
    gridY: 3,
    renderX: 5,
    renderY: 3,
    targetX: 5,
    targetY: 3,
    direction: 'LEFT',
    isMoving: false,
    progress: 0,
    speed: 4,
    spriteType: 'granny',
    speaker: 'DAY-CARE LADY',
  } as GridEntity;
}

function createDayCareRig(party: PokemonInstance[], money = 100000, initialManager?: DayCareManager) {
  const manager = initialManager ?? new DayCareManager();
  const inventory = { money };
  const saveCurrentGame = vi.fn();
  const router = createDefaultNpcInteractionRouter();
  const map = makeDayCareMap();
  const lady = makeDayCareLady();

  const registry = Object.create(OverworldModalRegistry.prototype) as OverworldModalRegistry;
  Object.assign(registry, {
    params: {
      dayCareManager: manager,
      inventory,
      playerParty: party,
      saveCurrentGame,
      getOverworldHUD: () => ({ showToast: vi.fn() }),
    },
    _dayCareModalUI: null,
    dayCareModalUI: {
      open: (callbacks: unknown) => registry.getDayCareModalUI().open(callbacks as never),
    },
  });

  const ctx = {
    player: { direction: 'UP' as const },
    getOppositeDirection: (dir: string) =>
      ({ UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' }[dir] ?? 'DOWN'),
    openDayCareModal: () => registry.openDayCareModal(),
  };

  const talkToLady = () => {
    const handled = router.dispatch(lady, map, ctx as never);
    expect(handled).toBe(true);
  };

  const depositViaNpc = (slot: 0 | 1, partyPickIndex = 0) => {
    talkToLady();
    click(`daycare-deposit-slot-${slot}-btn`);
    const buttons = doc.querySelectorAll('.daycare-party-pick-btn');
    expect(buttons.length).toBeGreaterThan(partyPickIndex);
    buttons[partyPickIndex].click();
    registry.getDayCareModalUI().close();
  };

  const withdrawViaNpc = (slot: 0 | 1): PokemonInstance => {
    talkToLady();
    click(`daycare-withdraw-slot-${slot}-btn`);
    registry.getDayCareModalUI().close();
    return party[party.length - 1];
  };

  const advanceToLevel = (slotIndex: 0 | 1, targetLevel: number) => {
    const slot = manager.getSlot(slotIndex);
    expect(slot).not.toBeNull();
    while (slot!.pokemon.level < targetLevel) {
      slot!.pokemon.exp = (slot!.pokemon.nextLevelExp ?? (slot!.pokemon.level + 1) ** 3) - 1;
      manager.onStepTaken();
    }
    expect(slot!.pokemon.level).toBe(targetLevel);
  };

  return { manager, inventory, saveCurrentGame, registry, talkToLady, depositViaNpc, withdrawViaNpc, advanceToLevel };
}

/** Reference implementation of FillMoves with wSkipMovesBeforeLevelUp = TRUE. */
function expectedMovesAfterFill(
  speciesId: string,
  depositLevel: number,
  currentLevel: number,
  initialMoves: string[]
): string[] {
  const known = [...initialMoves];
  const entries = LEVEL_UP_MOVES[speciesId]?.split(',') ?? [];
  for (const entry of entries) {
    const [lvlStr, moveId] = entry.split(' ');
    const lvl = Number(lvlStr);
    if (lvl > currentLevel) break;
    if (lvl <= depositLevel) continue;
    if (known.includes(moveId)) continue;
    if (known.length >= 4) known.shift();
    known.push(moveId);
  }
  return known;
}

describe('Day-Care withdrawal move learning (RetrieveBreedmon + FillMoves)', () => {
  it('learns moves into empty slots first, then pushes out the oldest move via real Day-Care Lady NPC clicks', () => {
    const charmander = PokemonFactory.create('charmander', 5); // scratch, growl
    expect(moveIds(charmander)).toEqual(['scratch', 'growl']);
    const party = [charmander, PokemonFactory.create('pidgey', 10)];
    const rig = createDayCareRig(party);

    rig.depositViaNpc(0);
    rig.advanceToLevel(0, 19); // learns ember (7), smokescreen (13), rage (19)

    // Original fills moves on withdrawal, not while still in the Day-Care
    expect(moveIds(rig.manager.getSlot(0)!.pokemon)).toEqual(['scratch', 'growl']);

    const withdrawn = rig.withdrawViaNpc(0);
    expect(moveIds(withdrawn)).toEqual(['growl', 'ember', 'smokescreen', 'rage']);
    for (const move of withdrawn.moves) {
      expect(move.currentPp).toBe(move.maxPp);
      expect(move.maxPp).toBeGreaterThan(0);
    }
    expect(rig.saveCurrentGame).toHaveBeenCalled();
  });

  it('skips moves at or below depositLevel (wSkipMovesBeforeLevelUp = TRUE) and leaves moves unchanged if no level gained', () => {
    const bulbasaur = PokemonFactory.create('bulbasaur', 15, ['tackle']);
    const party = [bulbasaur, PokemonFactory.create('pidgey', 10)];
    const rig = createDayCareRig(party);

    rig.depositViaNpc(0);
    // Walk 1 step without levelling up
    rig.manager.onStepTaken();
    const sameLevel = rig.withdrawViaNpc(0);
    expect(sameLevel.level).toBe(15);
    expect(moveIds(sameLevel)).toEqual(['tackle']);

    // Now deposit again at 15 and level to 20: skips Lv 15 poisonpowder/sleeppowder, learns Lv 20 razorleaf
    rig.depositViaNpc(0, party.indexOf(sameLevel));
    rig.advanceToLevel(0, 20);
    const levelled = rig.withdrawViaNpc(0);
    expect(moveIds(levelled)).toEqual(['tackle', 'razorleaf']);
  });

  it('learns multiple moves at the same level in learnset order, pushing out the oldest', () => {
    // Bulbasaur learns poisonpowder and sleeppowder both at Lv. 15
    const bulbasaur = PokemonFactory.create('bulbasaur', 14, ['tackle', 'growl', 'leechseed', 'vinewhip']);
    const party = [bulbasaur, PokemonFactory.create('pidgey', 10)];
    const rig = createDayCareRig(party);

    rig.depositViaNpc(0);
    rig.advanceToLevel(0, 15);
    const withdrawn = rig.withdrawViaNpc(0);
    expect(moveIds(withdrawn)).toEqual(['leechseed', 'vinewhip', 'poisonpowder', 'sleeppowder']);
  });

  it('skips already-known moves without duplicating or shifting out the oldest move', () => {
    // Charmander at Lv. 12 already knows smokescreen (Lv. 13) in slot 0
    const charmander = PokemonFactory.create('charmander', 12, ['smokescreen', 'scratch', 'growl', 'ember']);
    const party = [charmander, PokemonFactory.create('pidgey', 10)];
    const rig = createDayCareRig(party);

    rig.depositViaNpc(0);
    rig.advanceToLevel(0, 13);
    const withdrawn = rig.withdrawViaNpc(0);
    expect(moveIds(withdrawn)).toEqual(['smokescreen', 'scratch', 'growl', 'ember']);
  });

  it('works identically for Slot 1 through the Day-Care Lady NPC', () => {
    const filler = PokemonFactory.create('magikarp', 10);
    const squirtle = PokemonFactory.create('squirtle', 5); // tackle, tailwhip
    const anchor = PokemonFactory.create('pidgey', 10);
    const party = [filler, squirtle, anchor];
    const rig = createDayCareRig(party);

    rig.depositViaNpc(0, 0);
    rig.depositViaNpc(1, 0); // squirtle is now index 0 in party after filler left
    rig.advanceToLevel(1, 13); // learns bubble (7), withdraw (10), watergun (13)

    const withdrawn = rig.withdrawViaNpc(1);
    expect(withdrawn.speciesId).toBe('squirtle');
    expect(moveIds(withdrawn)).toEqual(['tailwhip', 'bubble', 'withdraw', 'watergun']);
  });

  it('preserves depositLevel across save/load before withdrawal', () => {
    const cyndaquil = PokemonFactory.create('cyndaquil', 5); // tackle, leer
    const party = [cyndaquil, PokemonFactory.create('pidgey', 10)];
    const rig1 = createDayCareRig(party);

    rig1.depositViaNpc(0);
    rig1.advanceToLevel(0, 12); // learns smokescreen (6), ember (12)
    const saved = JSON.parse(JSON.stringify(rig1.manager.getState()));

    // Reload into a brand-new manager and withdraw via NPC
    const party2 = [PokemonFactory.create('pidgey', 10)];
    const rig2 = createDayCareRig(party2, 100000, new DayCareManager(saved));
    const withdrawn = rig2.withdrawViaNpc(0);
    expect(moveIds(withdrawn)).toEqual(['tackle', 'leer', 'smokescreen', 'ember']);
  });

  it('matches FillMoves on withdrawal for all 251 Gen 1–2 species through the real Day-Care Lady NPC', () => {
    const speciesEntries = Object.entries(LEVEL_UP_MOVES);
    expect(speciesEntries).toHaveLength(251);

    // Confirm raw asm source is present and contains the canonical RetrieveBreedmon -> FillMoves call
    const moveMonAsm = fs.readFileSync(
      path.resolve(process.cwd(), 'scripts/pokecrystal_raw/engine__pokemon__move_mon.asm'),
      'utf8'
    );
    expect(moveMonAsm).toContain('wSkipMovesBeforeLevelUp');
    expect(moveMonAsm).toContain('predef FillMoves');

    for (let i = 0; i < speciesEntries.length; i++) {
      const [speciesId] = speciesEntries[i];
      resetDefaultContainers(doc);
      const depositLevel = 5;
      const targetLevel = 100;
      const mon = PokemonFactory.create(speciesId, depositLevel);
      const initialMoves = moveIds(mon);
      const expected = expectedMovesAfterFill(speciesId, depositLevel, targetLevel, initialMoves);

      const party = [mon, PokemonFactory.create('pidgey', 10)];
      const slotIndex: 0 | 1 = (i % 2) as 0 | 1;
      const rig = createDayCareRig(party);
      if (slotIndex === 1) {
        party.unshift(PokemonFactory.create('magikarp', 10));
        rig.depositViaNpc(0, 0);
      }
      rig.depositViaNpc(slotIndex, 0);
      rig.advanceToLevel(slotIndex, targetLevel);

      const withdrawn = rig.withdrawViaNpc(slotIndex);
      expect(moveIds(withdrawn), `${speciesId} (slot ${slotIndex})`).toEqual(expected);
      for (const move of withdrawn.moves) {
        expect(move.currentPp, `${speciesId}:${move.moveId}`).toBe(move.maxPp);
      }
    }
  });
});
