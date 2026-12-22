import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, Direction, PokemonInstance } from '../../src/types/game';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import {
  FISHING_DATA,
  getFishingGroupForMap,
  rollFishing,
  type FishingRod,
} from '../../src/world/fishingData';
import {
  FISHING_DIALOGUE,
  FISHING_WAIT_MS,
  parseFishingRodKeyItem,
  isFacingWaterTile,
  handleFishingRodUse,
} from '../../src/world/interactions/FishingInteractions';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');

function createTestMap(id: string, waterAtFacing: boolean): MapData {
  // 3x3 map: player stands at (1, 1) facing UP toward (1, 0)
  return {
    id,
    name: id.toUpperCase(),
    width: 3,
    height: 3,
    tileset: 'johto',
    tileMap: Array(9).fill('grass'),
    collisionGrid: [
      0, waterAtFacing ? 3 : 0, 0,
      0, 0, 0,
      0, 0, 0,
    ],
    warps: [],
    npcs: [],
    connections: {},
    bgEvents: [],
    itemBalls: [],
    fruitTrees: [],
  } as unknown as MapData;
}

function getAllRodButtons(doc: MockDocument): any[] {
  const modal = doc.getElementById('bag-modal');
  if (!modal) return [];
  return modal.querySelectorAll('.use-fishing-rod-btn');
}

function findRealShoreMap(): string {
  for (const [mapId, group] of Object.entries(FISHING_DATA.maps)) {
    if (group === 'shore') {
      const full = path.join(repoRoot, 'public/assets/data/maps', `${mapId}.json`);
      if (fs.existsSync(full)) return mapId;
    }
  }
  throw new Error('Expected at least one shore fishing map in public/assets/data/maps');
}

function findNoneFishingMaps(): string[] {
  return Object.entries(FISHING_DATA.maps)
    .filter(([, group]) => group === 'none')
    .map(([mapId]) => mapId);
}

describe('FishingInteractions (canonical pokecrystal fishing rod flow)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let party: PokemonInstance[];
  let inventory: BagInventory;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
    hud.setTextSpeed('INSTANT');
    party = [PokemonFactory.create('totodile', 12)];
    inventory = {
      money: 3000,
      badges: [],
      balls: { 'poke-ball': 5 },
      items: {},
      keyItems: ['old_rod', 'good_rod', 'super_rod'],
      tms: [],
      berries: {},
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforces layer purity (zero PixiJS, DOM, or npc module imports)', () => {
    const filePath = path.join(repoRoot, 'src/world/interactions/FishingInteractions.ts');
    const source = fs.readFileSync(filePath, 'utf8');
    expect(source).not.toMatch(/from\s+['"](pixi\.js|@pixi\/)/);
    expect(source).not.toMatch(/\b(document|window|HTMLElement)\b/);
    expect(source).not.toMatch(/world\/npcs\//);
  });

  it('normalizes all three rod key item IDs and rejects non-rod items', () => {
    const cases: Array<[string, FishingRod | null]> = [
      ['old_rod', 'old'],
      ['OLD ROD', 'old'],
      ['old-rod', 'old'],
      ['good_rod', 'good'],
      ['good-rod', 'good'],
      ['super_rod', 'super'],
      ['super-rod', 'super'],
      ['itemfinder', null],
      ['silver_wing', null],
    ];
    for (const [input, expected] of cases) {
      expect(parseFishingRodKeyItem(input), input).toBe(expected);
    }
  });

  it('renders clickable CAST ROD buttons for all 3 rods in BagAndMartUI and hides bag on click', () => {
    const onUseRod = vi.fn();
    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    bagUI.setOnUseFishingRod(onUseRod);

    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.open('ITEMS');
      expect(bagUI.isOpen()).toBe(true);

      const buttons = getAllRodButtons(doc);
      expect(buttons.length).toBe(3);

      const btn = buttons.find((b) => b.getAttribute('data-rod') === rod);
      expect(btn, `button for ${rod} rod`).toBeDefined();
      expect(btn.style.pointerEvents).not.toBe('none');
      expect(btn.textContent).toBe('CAST ROD');

      btn.click();
      expect(bagUI.isOpen()).toBe(false);
      expect(onUseRod).toHaveBeenCalledWith(rod);
    }
  });

  it('shows "Looks like there\'s nothing here." for all 3 rods when facing land or surfing', () => {
    const triggerBattle = vi.fn(async () => {});
    const landMap = createTestMap(findRealShoreMap(), false);
    const waterMap = createTestMap(findRealShoreMap(), true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };

    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    bagUI.setOnUseFishingRod((rod) => {
      handleFishingRodUse(
        rod,
        {
          player,
          currentMap: landMap,
          getTimeOfDay: () => 'DAY',
          openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
          triggerBattle,
        },
        { waitMs: 0 }
      );
    });

    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      const textEl = doc.getElementById('dialogue-text');
      expect(textEl?.innerText).toBe(FISHING_DIALOGUE.NOTHING_HERE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }

    // Also fails when surfing on water
    expect(isFacingWaterTile(waterMap, player)).toBe(true);
    handleFishingRodUse(
      'super',
      {
        player,
        currentMap: waterMap,
        isSurfEnabled: () => true,
        getTimeOfDay: () => 'DAY',
        openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
        triggerBattle,
      },
      { waitMs: 0 }
    );
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NOTHING_HERE);
    expect(triggerBattle).not.toHaveBeenCalled();
  });

  it('shows "Not even a nibble." on every map with fishing group "none" and unlisted maps', () => {
    const noneMaps = findNoneFishingMaps();
    expect(noneMaps.length).toBeGreaterThan(0);

    const testMaps = [...noneMaps, 'unlisted_test_map'];
    const triggerBattle = vi.fn(async () => {});
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const bagUI = new BagAndMartUI('modal-container', inventory, party);

    for (const mapId of testMaps) {
      const group = getFishingGroupForMap(mapId);
      expect(group === 'none' || group === null).toBe(true);

      const map = createTestMap(mapId, true);
      bagUI.setOnUseFishingRod((rod) => {
        handleFishingRodUse(
          rod,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'DAY',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng: () => 0 }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === 'super');
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText, mapId).toBe(FISHING_DIALOGUE.NO_BITE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }
  });

  it('triggers wild battle from rollFishing on bite and shows "Not even a nibble." on miss for all 3 rods', async () => {
    const mapId = findRealShoreMap();
    const map = createTestMap(mapId, true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const triggerBattle = vi.fn(async () => {});

    // 1. Test no-bite (biteRoll = 90 >= 51) for all 3 rods
    const bagUI = new BagAndMartUI('modal-container', inventory, party);
    const rods: FishingRod[] = ['old', 'good', 'super'];
    for (const rod of rods) {
      bagUI.setOnUseFishingRod((r) => {
        handleFishingRodUse(
          r,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'DAY',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng: () => 0.9 }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NO_BITE);
      expect(triggerBattle).not.toHaveBeenCalled();
      doc.getElementById('dialogue-box')!.click();
    }

    // 2. Test bite (biteRoll = floor(0.1 * 256) = 25 < 128, tableRoll = floor(0.95 * 256) = 243) for all 3 rods
    for (const rod of rods) {
      triggerBattle.mockClear();
      let calls = 0;
      const rng = () => (calls++ === 0 ? 0.1 : 0.95);
      const expected = rollFishing(mapId, rod, Math.floor(0.95 * 256), 'NIGHT', Math.floor(0.1 * 256));
      expect(expected).not.toBeNull();

      bagUI.setOnUseFishingRod((r) => {
        handleFishingRodUse(
          r,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => 'NIGHT',
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          { waitMs: 0, rng }
        );
      });

      bagUI.open('ITEMS');
      const btn = getAllRodButtons(doc).find((b) => b.getAttribute('data-rod') === rod);
      btn.click();

      expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.BITE);
      expect(triggerBattle).not.toHaveBeenCalled();

      // Advance dialogue via real click to start wild battle
      doc.getElementById('dialogue-box')!.click();
      expect(triggerBattle).toHaveBeenCalledTimes(1);
      const [wildMon, opts] = triggerBattle.mock.calls[0] as unknown as [PokemonInstance, { isRoamer?: boolean }];
      expect(wildMon.speciesId).toBe(expected!.speciesId);
      expect(wildMon.level).toBe(expected!.level);
      expect(opts.isRoamer).toBe(false);
    }
  });

  it('schedules a short wait scaled by player speed before resolving a cast', () => {
    const map = createTestMap(findRealShoreMap(), true);
    const player = { x: 1, y: 1, direction: 'UP' as Direction };
    const scheduled: Array<{ fn: () => void; ms: number }> = [];
    const triggerBattle = vi.fn(async () => {});

    handleFishingRodUse(
      'old',
      {
        player,
        currentMap: map,
        getTimeOfDay: () => 'DAY',
        getSpeedMultiplier: () => 2,
        openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
        triggerBattle,
      },
      {
        rng: () => 0.9,
        schedule: (fn, ms) => scheduled.push({ fn, ms }),
      }
    );

    expect(scheduled.length).toBe(1);
    expect(scheduled[0].ms).toBe(Math.round(FISHING_WAIT_MS / 2));
    expect(doc.getElementById('dialogue-text')?.innerText).toBeFalsy();

    scheduled[0].fn();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(FISHING_DIALOGUE.NO_BITE);
  });
});
