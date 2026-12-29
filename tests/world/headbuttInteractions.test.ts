import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, Direction, PokemonInstance } from '../../src/types/game';
import type { FieldObstacleContext } from '../../src/types/gameContext';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { GridPhysics } from '../../src/world/GridPhysics';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { MissionManager } from '../../src/world/MissionManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import {
  HEADBUTT_TREE_TILES,
  HEADBUTT_DIALOGUE,
  HEADBUTT_ENCOUNTER_CHANCE,
  handleHeadbuttTreeInteraction,
  isHeadbuttTreeTile,
  findHeadbuttUser,
  getTreeScore,
  isRareHeadbuttTree,
  resolveHeadbuttOutcome,
  useHeadbuttFromParty,
} from '../../src/world/interactions/HeadbuttInteractions';
import { HEADBUTT_DATA, getHeadbuttSetForMap } from '../../src/world/headbuttData';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');

interface ReachableTree {
  playerX: number;
  playerY: number;
  direction: Direction;
  treeX: number;
  treeY: number;
  tile: string;
}

function loadMapJson(mapId: string): MapData {
  const filePath = path.join(repoRoot, 'public/assets/data/maps', `${mapId}.json`);
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as MapData;
}

function findReachableHeadbuttTree(map: MapData): ReachableTree | null {
  if (!map.tileMap) return null;
  const dirs: ReadonlyArray<[number, number, Direction]> = [
    [0, 1, 'UP'],
    [0, -1, 'DOWN'],
    [1, 0, 'LEFT'],
    [-1, 0, 'RIGHT'],
  ];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const idx = y * map.width + x;
      const tile = map.tileMap[idx];
      if (map.collisionGrid[idx] !== 1 || !HEADBUTT_TREE_TILES.has(tile)) continue;
      for (const [dx, dy, direction] of dirs) {
        const px = x + dx;
        const py = y + dy;
        if (px < 0 || px >= map.width || py < 0 || py >= map.height) continue;
        const pColl = map.collisionGrid[py * map.width + px];
        if (pColl === 0 || pColl === 2) {
          return { playerX: px, playerY: py, direction, treeX: x, treeY: y, tile };
        }
      }
    }
  }
  return null;
}

function createFieldContext(
  hud: OverworldHUD,
  map: MapData,
  player: { x: number; y: number; direction: Direction },
  party: PokemonInstance[],
  triggerBattle: ReturnType<typeof vi.fn>,
  playerTrainerId?: number
): FieldObstacleContext {
  const mockMapManager = {
    getCurrentMap: () => map,
    checkBgEvent: () => undefined,
  };
  return {
    playerName: 'GOLD',
    playerTrainerId,
    playerParty: party,
    inventory: {
      money: 3000,
      badges: [],
      balls: { 'poke-ball': 5 },
      items: {},
      keyItems: [],
      tms: [],
      berries: {},
    },
    storyFlags: new Set<string>(),
    player,
    mapManager: mockMapManager as any,
    overworldItemManager: new OverworldItemManager(),
    missionManager: new MissionManager(),
    visitedMaps: new Set<string>([map.id]),
    roamingManager: new RoamingManager(),
    detectChosenStarterSpecies: () => null,
    openStarterChoiceModal: vi.fn(),
    openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
    openChoiceDialogue: (pages, speaker, onSelect, options) =>
      hud.openChoiceDialogue(pages, speaker, onSelect, options),
    showToast: (msg) => hud.showToast(msg),
    openPcStorage: vi.fn(),
    openTownMap: vi.fn(),
    openRuinsPuzzleModal: vi.fn(),
    handleRuinsPuzzleSolve: vi.fn(),
    openMart: vi.fn(),
    healPlayerParty: vi.fn(),
    playHealingAnimation: vi.fn(),
    playFieldRestAnimation: vi.fn(),
    playFlashEffect: vi.fn(),
    playCutSlashEffect: vi.fn(),
    addOverworldItemToInventory: vi.fn(),
    removeItemBall: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    refreshItemfinderRadar: vi.fn(),
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    setSurfEnabled: vi.fn(),
    triggerBattle: triggerBattle as any,
    isItemfinderActive: () => false,
  };
}

function dispatchInteract(
  ctx: FieldObstacleContext,
  map: MapData,
  player: { x: number; y: number; direction: Direction }
): boolean {
  const { dx, dy } = GridPhysics.getDirectionDelta(player.direction);
  return FieldObstacleDispatcher.handleFieldAndBgInteraction(
    ctx,
    map,
    player.x + dx,
    player.y + dy
  );
}

describe('Headbutt tree interactions (canonical pokecrystal)', () => {
  let mockDoc: MockDocument;
  let hud: OverworldHUD;

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    mockDoc = env.doc;
    // PartyManagementUI writes element.dataset.slotIndex; MockElement omits dataset.
    const baseCreate = mockDoc.createElement.bind(mockDoc);
    mockDoc.createElement = ((tag: string) =>
      Object.assign(baseCreate(tag), { dataset: {} })) as typeof mockDoc.createElement;
    resetDefaultContainers(mockDoc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('keeps HeadbuttInteractions.ts pure (no PixiJS, DOM, or src/world/npcs imports)', () => {
    const src = fs.readFileSync(
      path.join(repoRoot, 'src/world/interactions/HeadbuttInteractions.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/from ['"]pixi\.js['"]/);
    expect(src).not.toMatch(/from ['"]@pixi\//);
    expect(src).not.toMatch(/from ['"][^'"]*world\/npcs/);
    expect(src).not.toMatch(/from ['"]\.\.\/npcs/);
    expect(src).not.toMatch(/\b(document|window)\./);
  });

  it('matches the exact HEADBUTT_TREE 2x2 tile IDs from pokecrystal collision + metatile bins', () => {
    const tilesets: ReadonlyArray<{ name: string; prefix: string }> = [
      { name: 'johto', prefix: 'jt' },
      { name: 'johto_modern', prefix: 'jt_m' },
      { name: 'forest', prefix: 'in_forest' },
      { name: 'battle_tower_outside', prefix: 'bto' },
    ];
    const quads = [
      [0, 1, 4, 5],
      [2, 3, 6, 7],
      [8, 9, 12, 13],
      [10, 11, 14, 15],
    ];
    const derived = new Set<string>();
    const hex = (b: number) => b.toString(16).padStart(2, '0');

    for (const { name, prefix } of tilesets) {
      const collAsm = fs.readFileSync(
        path.join(repoRoot, `scripts/pokecrystal_raw/data__tilesets__${name}_collision.asm`),
        'utf8'
      );
      const bin = fs.readFileSync(
        path.join(repoRoot, `scripts/pokecrystal_raw/data__tilesets__${name}_metatiles.bin`)
      );
      const lines = collAsm.split('\n').filter((l) => l.trim().startsWith('tilecoll '));
      lines.forEach((line, id) => {
        if (!line.includes('HEADBUTT_TREE')) return;
        const cols = line
          .trim()
          .replace(/;.*$/, '')
          .replace('tilecoll ', '')
          .split(',')
          .map((s) => s.trim());
        const off = id * 16;
        quads.forEach((q, qi) => {
          if (cols[qi] === 'HEADBUTT_TREE') {
            derived.add(`${prefix}_${q.map((idx) => hex(bin[off + idx])).join('_')}`);
          }
        });
      });
    }

    expect(new Set(HEADBUTT_TREE_TILES)).toEqual(derived);
  });

  it('shows NO_MOVE dialogue when facing a tree without a Headbutt user (or with only an Egg)', () => {
    const map = loadMapJson('azalea_town');
    const spot = findReachableHeadbuttTree(map)!;
    expect(spot).not.toBeNull();

    const triggerBattle = vi.fn().mockResolvedValue(undefined);
    const eggWithHeadbutt = PokemonFactory.create('spearow', 10, ['headbutt']);
    eggWithHeadbutt.isEgg = true;
    const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };
    const ctx = createFieldContext(
      hud,
      map,
      player,
      [PokemonFactory.create('cyndaquil', 12, ['tackle', 'leer']), eggWithHeadbutt],
      triggerBattle
    );

    expect(findHeadbuttUser(ctx.playerParty)).toBeNull();
    expect(dispatchInteract(ctx, map, player)).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);

    const dialogueTextEl = mockDoc.getElementById('dialogue-text')!;
    // Advance typewriter to full text via real click
    mockDoc.getElementById('dialogue-box')!.click();
    expect(dialogueTextEl.innerText).toBe(HEADBUTT_DIALOGUE.NO_MOVE);

    // Close dialogue
    mockDoc.getElementById('dialogue-box')!.click();
    expect(hud.isDialogueOpen()).toBe(false);
    expect(triggerBattle).not.toHaveBeenCalled();
  });

  it('asks confirmation via real choice box, cancels cleanly on NO, and uses Headbutt on YES', () => {
    const map = loadMapJson('azalea_town');
    const spot = findReachableHeadbuttTree(map)!;
    const headbutter = PokemonFactory.create('spearow', 15, ['headbutt']);
    headbutter.nickname = 'SPEARY';

    const triggerBattle = vi.fn().mockResolvedValue(undefined);
    const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };
    const ctx = createFieldContext(hud, map, player, [headbutter], triggerBattle);

    // Test NO branch
    expect(dispatchInteract(ctx, map, player)).toBe(true);
    expect(hud.isDialogueOpen()).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click(); // finish typewriter & show YES/NO
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.ASK);
    expect(mockDoc.getElementById('dialogue-choice-box')!.style.display).toBe('flex');

    mockDoc.getElementById('dialogue-choice-no')!.click();
    expect(hud.isDialogueOpen()).toBe(false);
    expect(triggerBattle).not.toHaveBeenCalled();

    // Test YES branch -> wild encounter triggered
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    expect(dispatchInteract(ctx, map, player)).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click();
    mockDoc.getElementById('dialogue-choice-yes')!.click();

    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe('SPEARY did a HEADBUTT!');
    mockDoc.getElementById('dialogue-box')!.click();

    expect(triggerBattle).toHaveBeenCalledTimes(1);
    const [wildMon, opts] = triggerBattle.mock.calls[0];
    expect(opts).toEqual({ isRoamer: false });
    const table = HEADBUTT_DATA.sets[getHeadbuttSetForMap('azalea_town')!];
    const allowedSpecies = new Set([...table.common, ...table.rare].map((e) => e.speciesId));
    expect(allowedSpecies.has(wildMon.speciesId)).toBe(true);
  });

  it('shows "Nope. Nothing…" when the encounter roll misses', () => {
    const map = loadMapJson('route_29');
    const spot = findReachableHeadbuttTree(map)!;
    const headbutter = PokemonFactory.create('heracross', 15, ['headbutt']);
    const triggerBattle = vi.fn().mockResolvedValue(undefined);
    const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };
    const ctx = createFieldContext(hud, map, player, [headbutter], triggerBattle);

    const score = getTreeScore(spot.treeX, spot.treeY, 0);
    vi.spyOn(Math, 'random').mockReturnValue(HEADBUTT_ENCOUNTER_CHANCE[score]); // miss (>= tier chance)
    expect(dispatchInteract(ctx, map, player)).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click();
    mockDoc.getElementById('dialogue-choice-yes')!.click();

    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toContain('did a HEADBUTT!');
    mockDoc.getElementById('dialogue-box')!.click(); // advance to page 2
    mockDoc.getElementById('dialogue-box')!.click(); // finish typewriter
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.NOTHING);
    mockDoc.getElementById('dialogue-box')!.click(); // close

    expect(triggerBattle).not.toHaveBeenCalled();
  });

  it('covers every map in headbutt.json via real map files and player-facing interaction path', () => {
    const mapIds = Object.keys(HEADBUTT_DATA.maps);
    expect(mapIds.length).toBe(34);

    let testedWithTrees = 0;
    let testedSetWithTrees = 0;
    let testedNoneWithTrees = 0;

    for (const mapId of mapIds) {
      const setName = HEADBUTT_DATA.maps[mapId];
      const map = loadMapJson(mapId);
      const spot = findReachableHeadbuttTree(map);
      if (!spot) {
        // Maps without any placed HEADBUTT_TREE tiles should never trigger Headbutt
        expect(isHeadbuttTreeTile(map, 0, 0)).toBe(false);
        continue;
      }

      testedWithTrees++;
      const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };

      // 1) Without Headbutt -> NO_MOVE
      const noMoveBattle = vi.fn().mockResolvedValue(undefined);
      const noMoveCtx = createFieldContext(
        hud,
        map,
        player,
        [PokemonFactory.create('totodile', 10, ['scratch'])],
        noMoveBattle
      );
      expect(dispatchInteract(noMoveCtx, map, player), `${mapId} should handle tree`).toBe(true);
      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText, mapId).toBe(
        HEADBUTT_DIALOGUE.NO_MOVE
      );
      mockDoc.getElementById('dialogue-box')!.click();
      expect(noMoveBattle).not.toHaveBeenCalled();

      // 2) With Headbutt + YES -> battle (if set != 'none' and roll hits) or NOTHING (if set == 'none')
      const withMoveBattle = vi.fn().mockResolvedValue(undefined);
      const withMoveCtx = createFieldContext(
        hud,
        map,
        player,
        [PokemonFactory.create('aipom', 15, ['headbutt'])],
        withMoveBattle
      );
      vi.spyOn(Math, 'random').mockReturnValue(0.05);
      expect(dispatchInteract(withMoveCtx, map, player)).toBe(true);
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-choice-yes')!.click();
      mockDoc.getElementById('dialogue-box')!.click();

      if (setName === 'none') {
        testedNoneWithTrees++;
        mockDoc.getElementById('dialogue-box')!.click(); // page 2
        mockDoc.getElementById('dialogue-box')!.click(); // finish typewriter
        expect(mockDoc.getElementById('dialogue-text')!.innerText, mapId).toBe(
          HEADBUTT_DIALOGUE.NOTHING
        );
        mockDoc.getElementById('dialogue-box')!.click();
        expect(withMoveBattle, mapId).not.toHaveBeenCalled();
      } else {
        testedSetWithTrees++;
        mockDoc.getElementById('dialogue-box')!.click(); // close & trigger battle
        expect(withMoveBattle, mapId).toHaveBeenCalledTimes(1);
        const [wildMon] = withMoveBattle.mock.calls[0];
        const table = HEADBUTT_DATA.sets[setName];
        const expectedRare = isRareHeadbuttTree(spot.treeX, spot.treeY, 0);
        const expectedEntries = expectedRare ? table.rare : table.common;
        expect(
          expectedEntries.some((e) => e.speciesId === wildMon.speciesId && e.level === wildMon.level),
          `${mapId} (${setName}, rare=${expectedRare}) got ${wildMon.speciesId} Lv.${wildMon.level}`
        ).toBe(true);
      }

      // Direct outcome helper check for both rare=false and rare=true
      if (setName !== 'none') {
        const table = HEADBUTT_DATA.sets[setName];
        const commonRes = resolveHeadbuttOutcome(mapId, spot.treeX, spot.treeY, {
          rare: false,
          rng: () => 0.0,
        });
        expect(commonRes).toEqual({
          speciesId: table.common[0].speciesId,
          level: table.common[0].level,
        });
        const rareRes = resolveHeadbuttOutcome(mapId, spot.treeX, spot.treeY, {
          rare: true,
          rng: () => 0.0,
        });
        expect(rareRes).toEqual({
          speciesId: table.rare[0].speciesId,
          level: table.rare[0].level,
        });
      }
    }

    expect(testedWithTrees).toBe(24);
    expect(testedSetWithTrees).toBe(19);
    expect(testedNoneWithTrees).toBe(5);
  });

  it('ignores non-tree tiles and supports fallback execution when openChoiceDialogue is absent', () => {
    const map = loadMapJson('azalea_town');
    const spot = findReachableHeadbuttTree(map)!;
    const triggerBattle = vi.fn().mockResolvedValue(undefined);
    const ctx = createFieldContext(
      hud,
      map,
      { x: spot.playerX, y: spot.playerY, direction: spot.direction },
      [PokemonFactory.create('spearow', 10, ['headbutt'])],
      triggerBattle
    );
    delete ctx.openChoiceDialogue;

    // Non-tree tile (the walkable tile the player stands on) returns false
    expect(handleHeadbuttTreeInteraction(ctx, map, spot.playerX, spot.playerY)).toBe(false);

    // Tree tile executes directly with provided options
    expect(
      handleHeadbuttTreeInteraction(ctx, map, spot.treeX, spot.treeY, {
        rare: true,
        rng: () => 0.1,
      })
    ).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click();
    mockDoc.getElementById('dialogue-box')!.click();
    expect(triggerBattle).toHaveBeenCalledTimes(1);
  });

  it('applies BAD (10% common), GOOD (50% common), and RARE (80% rare) odds using ctx.playerTrainerId through real dialogue', () => {
    const map = loadMapJson('azalea_town');
    const spot = findReachableHeadbuttTree(map)!;
    expect(spot).not.toBeNull();
    const coordScore = Math.floor((spot.treeX * spot.treeY + spot.treeX + spot.treeY) / 5) % 10;
    const tidFor = (diff: number) => (coordScore - diff + 10) % 10;
    const table = HEADBUTT_DATA.sets[getHeadbuttSetForMap('azalea_town')!];

    const cases: ReadonlyArray<{
      expectedScore: 'BAD' | 'GOOD' | 'RARE';
      trainerId: number;
      hitRoll: number;
      missRoll: number;
      expectedTable: typeof table.common;
    }> = [
      { expectedScore: 'BAD', trainerId: tidFor(5), hitRoll: 0.09, missRoll: 0.1, expectedTable: table.common },
      { expectedScore: 'GOOD', trainerId: tidFor(1), hitRoll: 0.49, missRoll: 0.5, expectedTable: table.common },
      { expectedScore: 'RARE', trainerId: tidFor(0), hitRoll: 0.79, missRoll: 0.8, expectedTable: table.rare },
    ];

    for (const c of cases) {
      expect(getTreeScore(spot.treeX, spot.treeY, c.trainerId)).toBe(c.expectedScore);
      expect(isRareHeadbuttTree(spot.treeX, spot.treeY, c.trainerId)).toBe(c.expectedScore === 'RARE');

      // Hit just below threshold -> triggers battle from expected table
      const hitBattle = vi.fn().mockResolvedValue(undefined);
      const hitCtx = createFieldContext(
        hud,
        map,
        { x: spot.playerX, y: spot.playerY, direction: spot.direction },
        [PokemonFactory.create('spearow', 15, ['headbutt'])],
        hitBattle,
        c.trainerId
      );
      const randSpy = vi.spyOn(Math, 'random');
      randSpy.mockReturnValueOnce(c.hitRoll).mockReturnValueOnce(0.0);
      expect(dispatchInteract(hitCtx, map, { x: spot.playerX, y: spot.playerY, direction: spot.direction })).toBe(true);
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-choice-yes')!.click();
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-box')!.click();
      expect(hitBattle, `${c.expectedScore} hit at ${c.hitRoll}`).toHaveBeenCalledTimes(1);
      const [wildMon] = hitBattle.mock.calls[0];
      expect(wildMon.speciesId, `${c.expectedScore} species`).toBe(c.expectedTable[0].speciesId);
      expect(wildMon.level, `${c.expectedScore} level`).toBe(c.expectedTable[0].level);

      // Miss right at threshold -> "Nope. Nothing…"
      const missBattle = vi.fn().mockResolvedValue(undefined);
      const missCtx = createFieldContext(
        hud,
        map,
        { x: spot.playerX, y: spot.playerY, direction: spot.direction },
        [PokemonFactory.create('spearow', 15, ['headbutt'])],
        missBattle,
        c.trainerId
      );
      randSpy.mockReturnValueOnce(c.missRoll);
      expect(dispatchInteract(missCtx, map, { x: spot.playerX, y: spot.playerY, direction: spot.direction })).toBe(true);
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-choice-yes')!.click();
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-box')!.click();
      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText, `${c.expectedScore} miss`).toBe(
        HEADBUTT_DIALOGUE.NOTHING
      );
      mockDoc.getElementById('dialogue-box')!.click();
      expect(missBattle, `${c.expectedScore} miss should not battle`).not.toHaveBeenCalled();
    }
  });

  it('uses Headbutt from the real PartyManagementUI across 6 maps (incl. rare tree, miss, and none set)', () => {
    const cases: ReadonlyArray<{
      mapId: string;
      mode: 'common' | 'rare' | 'miss' | 'none';
    }> = [
      { mapId: 'azalea_town', mode: 'rare' },
      { mapId: 'ilex_forest', mode: 'common' },
      { mapId: 'route_29', mode: 'miss' },
      { mapId: 'route_44', mode: 'common' },
      { mapId: 'lake_of_rage', mode: 'common' },
      { mapId: 'violet_city', mode: 'none' },
    ];

    for (const c of cases) {
      const map = loadMapJson(c.mapId);
      const spot = findReachableHeadbuttTree(map)!;
      expect(spot, `${c.mapId} should have a reachable tree`).not.toBeNull();
      const coordScore = Math.floor((spot.treeX * spot.treeY + spot.treeX + spot.treeY) / 5) % 10;
      const trainerId =
        c.mode === 'rare' ? coordScore % 10 : (coordScore - 1 + 10) % 10;
      const expectedScore = getTreeScore(spot.treeX, spot.treeY, trainerId);
      if (c.mode === 'rare') expect(expectedScore).toBe('RARE');
      if (c.mode === 'common' || c.mode === 'miss') expect(expectedScore).toBe('GOOD');

      const leadMon = PokemonFactory.create('cyndaquil', 12, ['tackle']);
      const headbutter = PokemonFactory.create('aipom', 15, ['headbutt']);
      headbutter.nickname = 'POMMY';
      const egg = PokemonFactory.create('spearow', 10, ['headbutt']);
      egg.isEgg = true;
      const party = [leadMon, headbutter, egg];

      const triggerBattle = vi.fn().mockResolvedValue(undefined);
      const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };
      const ctx = createFieldContext(hud, map, player, party, triggerBattle, trainerId);

      const partyUI = new PartyManagementUI('modal-container', party);
      const closeMenus = vi.fn(() => partyUI.hide());
      partyUI.onUseHeadbutt = (user) => useHeadbuttFromParty(user, ctx, closeMenus);
      partyUI.open();

      const cards = mockDoc.getElementById('party-slot-grid')!.querySelectorAll('.party-slot-card');
      expect(cards.length).toBe(3);

      // Lead without Headbutt has no Headbutt button
      cards[0].click();
      expect(mockDoc.getElementById('party-slot-grid')!.querySelector('.party-action-headbutt-btn')).toBeNull();

      // Egg knowing Headbutt has no Headbutt button
      cards[2].click();
      expect(mockDoc.getElementById('party-slot-grid')!.querySelector('.party-action-headbutt-btn')).toBeNull();

      // Slot 2 (POMMY) shows Headbutt button
      cards[1].click();
      const headbuttBtn = mockDoc
        .getElementById('party-slot-grid')!
        .querySelector('.party-action-headbutt-btn') as HTMLElement | null;
      expect(headbuttBtn, `${c.mapId} should show HEADBUTT button`).not.toBeNull();

      const randSpy = vi.spyOn(Math, 'random');
      if (c.mode === 'miss') {
        randSpy.mockReturnValueOnce(HEADBUTT_ENCOUNTER_CHANCE[expectedScore]);
      } else if (c.mode === 'rare') {
        randSpy.mockReturnValueOnce(0.75).mockReturnValueOnce(0.55); // hits 80% rare roll, picks Heracross
      } else {
        randSpy.mockReturnValueOnce(0.05).mockReturnValueOnce(0.0);
      }

      headbuttBtn!.click();
      expect(closeMenus).toHaveBeenCalledTimes(1);
      expect(partyUI.isOpen()).toBe(false);
      expect(hud.isDialogueOpen()).toBe(true);

      // First page uses the SELECTED Pokémon's nickname ("POMMY"), not slot 1
      mockDoc.getElementById('dialogue-box')!.click();
      expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe('POMMY did a HEADBUTT!');

      if (c.mode === 'miss' || c.mode === 'none') {
        mockDoc.getElementById('dialogue-box')!.click();
        mockDoc.getElementById('dialogue-box')!.click();
        expect(mockDoc.getElementById('dialogue-text')!.innerText, c.mapId).toBe(
          HEADBUTT_DIALOGUE.NOTHING
        );
        mockDoc.getElementById('dialogue-box')!.click();
        expect(triggerBattle, c.mapId).not.toHaveBeenCalled();
      } else {
        mockDoc.getElementById('dialogue-box')!.click();
        expect(triggerBattle, c.mapId).toHaveBeenCalledTimes(1);
        const [wildMon] = triggerBattle.mock.calls[0];
        const setName = getHeadbuttSetForMap(c.mapId)!;
        const table = HEADBUTT_DATA.sets[setName];
        if (c.mode === 'rare') {
          expect(wildMon.speciesId).toBe('heracross');
          expect(wildMon.level).toBe(10);
        } else {
          expect(
            table.common.some((e) => e.speciesId === wildMon.speciesId && e.level === wildMon.level),
            `${c.mapId} (${setName}) got ${wildMon.speciesId} Lv.${wildMon.level}`
          ).toBe(true);
        }
      }
      randSpy.mockRestore();
      // Remove party modal before next iteration
      mockDoc.getElementById('party-management-modal')?.remove();
    }
  });

  it('refuses Headbutt from the party menu with "Can\'t use that here." when not facing a tree', () => {
    const map = loadMapJson('azalea_town');
    const spot = findReachableHeadbuttTree(map)!;
    const opposite: Record<Direction, Direction> = {
      UP: 'DOWN',
      DOWN: 'UP',
      LEFT: 'RIGHT',
      RIGHT: 'LEFT',
    };
    const headbutter = PokemonFactory.create('aipom', 15, ['headbutt']);
    const party = [headbutter];
    const triggerBattle = vi.fn().mockResolvedValue(undefined);
    const player = { x: spot.playerX, y: spot.playerY, direction: opposite[spot.direction] };
    const ctx = createFieldContext(hud, map, player, party, triggerBattle);

    const partyUI = new PartyManagementUI('modal-container', party);
    const closeMenus = vi.fn(() => partyUI.hide());
    partyUI.onUseHeadbutt = (user) => useHeadbuttFromParty(user, ctx, closeMenus);
    partyUI.open();

    const cards = mockDoc.getElementById('party-slot-grid')!.querySelectorAll('.party-slot-card');
    cards[0].click();
    const headbuttBtn = mockDoc
      .getElementById('party-slot-grid')!
      .querySelector('.party-action-headbutt-btn') as HTMLElement;
    headbuttBtn.click();

    expect(closeMenus).not.toHaveBeenCalled();
    expect(partyUI.isOpen()).toBe(true);
    expect(mockDoc.getElementById('party-prompt-banner')!.innerText).toBe(HEADBUTT_DIALOGUE.CANT_USE);
    expect(triggerBattle).not.toHaveBeenCalled();
  });

  it('keeps lake_of_rage (5,4) solid HEADBUTT_TREE matching maps__LakeOfRage.blk', () => {
    const map = loadMapJson('lake_of_rage');
    expect(isHeadbuttTreeTile(map, 5, 4)).toBe(true);
  });

  it('handles Headbutt trees on battle_tower_outside (unlisted in TreeMonMaps) via A and party menu', () => {
    const map = loadMapJson('battle_tower_outside');
    const spot = findReachableHeadbuttTree(map)!;
    expect(spot).not.toBeNull();
    expect(spot.tile).toBe('bto_1e_1f_3e_3f');
    expect(isHeadbuttTreeTile(map, spot.treeX, spot.treeY)).toBe(true);

    const player = { x: spot.playerX, y: spot.playerY, direction: spot.direction };

    // 1) Facing tree, press A without Headbutt user -> NO_MOVE
    const noMoveBattle = vi.fn().mockResolvedValue(undefined);
    const noMoveCtx = createFieldContext(
      hud,
      map,
      player,
      [PokemonFactory.create('cyndaquil', 12, ['tackle'])],
      noMoveBattle
    );
    expect(dispatchInteract(noMoveCtx, map, player)).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.NO_MOVE);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(noMoveBattle).not.toHaveBeenCalled();

    // 2) Facing tree, press A with Headbutt user + YES -> "Nope. Nothing…"
    const headbutter = PokemonFactory.create('aipom', 15, ['headbutt']);
    headbutter.nickname = 'TOWERY';
    const withMoveBattle = vi.fn().mockResolvedValue(undefined);
    const withMoveCtx = createFieldContext(hud, map, player, [headbutter], withMoveBattle);
    expect(dispatchInteract(withMoveCtx, map, player)).toBe(true);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.ASK);
    mockDoc.getElementById('dialogue-choice-yes')!.click();
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe('TOWERY did a HEADBUTT!');
    mockDoc.getElementById('dialogue-box')!.click();
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.NOTHING);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(withMoveBattle).not.toHaveBeenCalled();

    // 3) Facing tree, use Headbutt from real PartyManagementUI -> "Nope. Nothing…"
    const party = [headbutter];
    const partyCtx = createFieldContext(hud, map, player, party, withMoveBattle);
    const partyUI = new PartyManagementUI('modal-container', party);
    const closeMenus = vi.fn(() => partyUI.hide());
    partyUI.onUseHeadbutt = (user) => useHeadbuttFromParty(user, partyCtx, closeMenus);
    partyUI.open();

    const cards = mockDoc.getElementById('party-slot-grid')!.querySelectorAll('.party-slot-card');
    cards[0].click();
    const headbuttBtn = mockDoc
      .getElementById('party-slot-grid')!
      .querySelector('.party-action-headbutt-btn') as HTMLElement;
    headbuttBtn.click();

    expect(closeMenus).toHaveBeenCalledTimes(1);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe('TOWERY did a HEADBUTT!');
    mockDoc.getElementById('dialogue-box')!.click();
    mockDoc.getElementById('dialogue-box')!.click();
    expect(mockDoc.getElementById('dialogue-text')!.innerText).toBe(HEADBUTT_DIALOGUE.NOTHING);
    mockDoc.getElementById('dialogue-box')!.click();
    expect(withMoveBattle).not.toHaveBeenCalled();
  });
});
