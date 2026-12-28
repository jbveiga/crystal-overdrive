// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/gameContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { ModernHMHandler, type HMFieldMoveId } from '../../src/world/ModernHMHandler';
import { handleOverworldItemsAndHMObstacles } from '../../src/world/interactions/FieldCutRockAndWaterDispatcher';
import { getWhirlpoolFlag, isWhirlpoolTileName } from '../../src/world/whirlpools';

const ROOT = path.resolve(__dirname, '../..');
const TMHM_PATH = path.join(ROOT, 'scripts', 'pokecrystal_raw', 'data__pokemon__base_stats__tmhm.asm');
const ROUTE_41_PATH = path.join(ROOT, 'public', 'assets', 'data', 'maps', 'route_41.json');

const HMS: ReadonlyArray<{ id: HMFieldMoveId; asm: string }> = [
  { id: 'cut', asm: 'CUT' },
  { id: 'fly', asm: 'FLY' },
  { id: 'surf', asm: 'SURF' },
  { id: 'strength', asm: 'STRENGTH' },
  { id: 'flash', asm: 'FLASH' },
  { id: 'whirlpool', asm: 'WHIRLPOOL' },
  { id: 'waterfall', asm: 'WATERFALL' },
];

function parseTmhmSnapshot(): Array<{ species: string; moves: Set<string> }> {
  const lines = fs
    .readFileSync(TMHM_PATH, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line) => {
    const match = line.match(/^([a-z0-9_]+):\s*tmhm\s*(.*)$/);
    if (!match) {
      throw new Error(`Invalid tmhm line in ${TMHM_PATH}: ${line}`);
    }
    const species = match[1].toLowerCase().replace(/[^a-z0-9]/g, '');
    const moves = new Set(
      match[2]
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean)
    );
    return { species, moves };
  });
}

describe('Canonical HM Compatibility (scripts/pokecrystal_raw/data__pokemon__base_stats__tmhm.asm)', () => {
  const entries = parseTmhmSnapshot();

  it('matches pokecrystal for all 251 species x 7 HMs (1,757 combinations)', () => {
    expect(entries).toHaveLength(251);

    const mismatches: string[] = [];
    for (const { species, moves } of entries) {
      for (const hm of HMS) {
        const expected = moves.has(hm.asm);
        const actual = ModernHMHandler.canSpeciesUseFieldHM(species, hm.id);
        if (actual !== expected) {
          mismatches.push(`${species} x ${hm.id}: expected ${expected}, got ${actual}`);
        }
      }
    }

    expect(mismatches).toEqual([]);
  });

  it('normalizes special species ids and rejects rock_smash from innate HM sets', () => {
    expect(ModernHMHandler.canSpeciesUseFieldHM('ho-oh', 'fly')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM('ho-oh', 'strength')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM('ho-oh', 'flash')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM("farfetch'd", 'cut')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM("farfetch'd", 'fly')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM('mr-mime', 'flash')).toBe(true);
    expect(ModernHMHandler.canSpeciesUseFieldHM('nidoran-f', 'cut')).toBe(false);
    expect(ModernHMHandler.canSpeciesUseFieldHM('nidoran-m', 'surf')).toBe(false);
    expect(ModernHMHandler.canSpeciesUseFieldHM('dragonite', 'rock_smash')).toBe(false);
  });

  it('lets a Dragonite (without Whirlpool in battle slots) clear a real Route 41 whirlpool via the field-move path', () => {
    const map = JSON.parse(fs.readFileSync(ROUTE_41_PATH, 'utf8')) as MapData;
    const wx = 22;
    const wy = 12;
    const tileIdx = wy * map.width + wx;
    expect(isWhirlpoolTileName(map.tileMap?.[tileIdx])).toBe(true);

    const dragonite = PokemonFactory.create('dragonite', 55, ['wingattack', 'outrage']);
    dragonite.nickname = 'LANCE-DRAGON';
    expect(dragonite.types).not.toContain('Water');
    expect(ModernHMHandler.canSpeciesUseFieldHM('dragonite', 'whirlpool')).toBe(true);

    const storyFlags = new Set<string>(['pryce_defeated', 'has_glacier_badge', 'EVENT_GOT_HM06_WHIRLPOOL']);
    let capturedCallback: (() => void) | undefined;
    let capturedDialogue: string[] = [];

    const ctx = {
      playerName: 'GOLD',
      player: { x: wx, y: wy + 1, direction: 'UP' },
      playerParty: [dragonite],
      inventory: {
        money: 0,
        balls: {},
        items: {},
        tms: ['HM06'],
        keyItems: [],
        badges: ['glacier'],
      },
      storyFlags,
      getAutoHm: () => true,
      overworldItemManager: {
        checkItemBall: () => null,
        checkHiddenItemInteraction: () => null,
        checkFruitTree: () => null,
      },
      missionManager: { checkStoryFlags: vi.fn() },
      openDialogue: (pages: string[], _speaker?: string, onClose?: () => void) => {
        capturedDialogue = pages;
        capturedCallback = onClose;
      },
      renderMap: vi.fn(),
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
      syncMapOverworldItems: vi.fn(),
    } as unknown as FieldObstacleContext;

    const handled = handleOverworldItemsAndHMObstacles(ctx, map, wx, wy);
    expect(handled).toBe(true);
    expect(capturedDialogue.join(' ')).toContain('LANCE-DRAGON used WHIRLPOOL');
    expect(capturedCallback).toBeDefined();

    capturedCallback!();
    expect(map.collisionGrid[tileIdx]).toBe(3);
    expect(storyFlags.has(getWhirlpoolFlag(wx, wy))).toBe(true);
  });
});
