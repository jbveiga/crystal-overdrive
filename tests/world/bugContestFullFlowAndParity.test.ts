import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { BUG_CONTEST_POOL } from '../../src/world/bugContestPool';
import { CANONICAL_BUG_CONTEST_WINNERS, type CanonicalBugContestant } from '../../src/world/bugContestWinners';
import {
  BugContestManager,
  calculateJudgeScore,
  isContestDay,
} from '../../src/world/BugContestManager';
import { getRoute36AndNationalParkInteractions } from '../../src/world/interactions/Route36AndNationalParkInteractions';
import { BugContestHUDWidget } from '../../src/ui/BugContestHUDWidget';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { MapManager } from '../../src/world/MapManager';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const monsAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__wild__bug_contest_mons.asm');
const winnersAsmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__events__bug_contest_winners.asm');
const nationalParkMap: MapData = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/assets/data/maps/national_park.json'), 'utf8')
);

function parseContestMonsAsm(asm: string) {
  const rows: Array<{ weight: number; speciesId: string; minLevel: number; maxLevel: number }> = [];
  let fallback: { speciesId: string; minLevel: number; maxLevel: number } | null = null;
  let inTable = false;
  for (const raw of asm.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith(';')) continue;
    if (line === 'ContestMons:') {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    const m = line.match(/^db\s+(-?\d+)\s*,\s*([A-Za-z0-9_]+)\s*,\s*(\d+)\s*,\s*(\d+)$/);
    if (!m) continue;
    const weight = Number(m[1]);
    const entry = { speciesId: m[2].toLowerCase(), minLevel: Number(m[3]), maxLevel: Number(m[4]) };
    if (weight === -1) {
      fallback = entry;
      break;
    }
    rows.push({ weight, ...entry });
  }
  return { rows, fallback };
}

function parseContestWinnersAsm(asm: string): CanonicalBugContestant[] {
  const pointerLabels: string[] = [];
  const blocks = new Map<string, CanonicalBugContestant>();
  let inPointers = false;
  let currentLabel: string | null = null;
  let currentHeader: { trainerClass: string; trainerId: string } | null = null;
  let currentEntries: Array<{ speciesId: string; score: number }> = [];

  const flush = () => {
    if (currentLabel && currentHeader && currentEntries.length === 3) {
      blocks.set(currentLabel, {
        label: currentLabel,
        trainerClass: currentHeader.trainerClass,
        trainerId: currentHeader.trainerId,
        entries: [currentEntries[0], currentEntries[1], currentEntries[2]],
      });
    }
    currentLabel = null;
    currentHeader = null;
    currentEntries = [];
  };

  for (const raw of asm.split(/\r?\n/)) {
    const line = raw.split(';')[0].trim();
    if (!line) continue;
    if (line === 'BugContestantPointers:') {
      inPointers = true;
      continue;
    }
    if (inPointers) {
      if (line.startsWith('assert_table_length')) {
        inPointers = false;
        continue;
      }
      const dw = line.match(/^dw\s+(BugContestant_[A-Za-z0-9_]+)$/);
      if (dw) pointerLabels.push(dw[1]);
      continue;
    }
    const labelMatch = line.match(/^(BugContestant_[A-Za-z0-9_]+):$/);
    if (labelMatch) {
      flush();
      currentLabel = labelMatch[1];
      continue;
    }
    if (currentLabel && !currentHeader) {
      const dbMatch = line.match(/^db\s+([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)$/);
      if (dbMatch) {
        currentHeader = { trainerClass: dbMatch[1], trainerId: dbMatch[2] };
      }
      continue;
    }
    if (currentLabel && currentHeader) {
      const dbwMatch = line.match(/^dbw\s+([A-Z0-9_]+)\s*,\s*(\d+)$/);
      if (dbwMatch) {
        currentEntries.push({ speciesId: dbwMatch[1].toLowerCase(), score: Number(dbwMatch[2]) });
      }
    }
  }
  flush();

  // First pointer slot reverts back to the player; slots 1..10 are the 10 NPC contestants
  return pointerLabels.slice(1).map((label) => {
    const block = blocks.get(label);
    if (!block) throw new Error(`Missing winner block for ${label}`);
    return block;
  });
}

/** A specimen whose original ContestScore is exactly 4*maxHp + floor(maxHp/8) (other stats 0, DVs 0). */
function makeSpecimenWithScore(speciesId: string, level: number, maxHp: number, _iv: number): PokemonInstance {
  const mon = PokemonFactory.create(speciesId, level);
  mon.ivs = { hp: 0, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 };
  mon.stats = { hp: maxHp, attack: 0, defense: 0, spAttack: 0, spDefense: 0, speed: 0 };
  mon.currentHp = maxHp;
  mon.heldItem = undefined;
  return mon;
}

describe('Bug-Catching Contest full flow & canonical dataset parity', () => {
  const officerReg = getRoute36AndNationalParkInteractions().find((r) =>
    r.npcIds?.includes('park_gate_officer')
  )!;

  beforeEach(() => {
    const dom = installMockDomGlobals();
    const hudContainer = dom.doc.createElement('div');
    hudContainer.id = 'overworld-hud-container';
    dom.doc.body.appendChild(hudContainer);
    const modalContainer = dom.doc.createElement('div');
    modalContainer.id = 'modal-container';
    dom.doc.body.appendChild(modalContainer);
  });

  it('matches data__wild__bug_contest_mons.asm pool, weights, and level ranges exactly', () => {
    const expected = parseContestMonsAsm(fs.readFileSync(monsAsmPath, 'utf8'));
    expect(expected.rows.length).toBe(10);
    expect(BUG_CONTEST_POOL.rows).toEqual(expected.rows);
    expect(BUG_CONTEST_POOL.fallback).toEqual(expected.fallback);
  });

  it('matches data__events__bug_contest_winners.asm all 10 contestants and 30 entries exactly', () => {
    const expected = parseContestWinnersAsm(fs.readFileSync(winnersAsmPath, 'utf8'));
    expect(expected.length).toBe(10);
    expect(CANONICAL_BUG_CONTEST_WINNERS).toEqual(expected);
  });

  it('keeps src/world/bugContestWinners.ts pure (zero PixiJS/DOM imports)', () => {
    const src = fs.readFileSync(path.join(repoRoot, 'src/world/bugContestWinners.ts'), 'utf8');
    expect(src).not.toMatch(/from\s+['"]pixi\.js['"]|from\s+['"]@pixi\//);
    expect(src).not.toMatch(/\b(document|window|HTMLElement)\b/);
  });

  it.each([
    { day: 0, name: 'Sunday', isContest: false },
    { day: 1, name: 'Monday', isContest: false },
    { day: 2, name: 'Tuesday', isContest: true },
    { day: 3, name: 'Wednesday', isContest: false },
    { day: 4, name: 'Thursday', isContest: true },
    { day: 5, name: 'Friday', isContest: false },
    { day: 6, name: 'Saturday', isContest: true },
  ])('handles park_gate_officer on $name (day=$day)', ({ day, isContest }) => {
    expect(isContestDay(day)).toBe(isContest);

    const manager = new BugContestManager();
    const hud = new BugContestHUDWidget('overworld-hud-container');
    const dialogues: string[][] = [];
    const openDialogue = vi.fn((lines: string[], _speaker?: string, onClose?: () => void) => {
      dialogues.push(lines);
      onClose?.();
    });
    const ctx: any = {
      playerName: 'GOLD',
      gameClock: { getDayOfWeek: () => day },
      bugContestManager: manager,
      storyFlags: new Set<string>(),
      openDialogue,
      mountBugContestHUD: (b: number, t: number) => hud.mount(b, t),
      destroyBugContestHUD: () => hud.destroy(),
      showToast: vi.fn(),
      addOverworldItemToInventory: vi.fn(),
      saveCurrentGame: vi.fn(),
    };

    officerReg.handler({ id: 'park_gate_officer' } as any, {} as any, ctx);

    if (!isContest) {
      expect(manager.state.isActive).toBe(false);
      expect(dialogues[0][0]).toContain('Tuesday, Thursday and Saturday');
      expect(document.getElementById('bug-contest-hud-widget')).toBeNull();
    } else {
      expect(manager.state.isActive).toBe(true);
      expect(manager.state.ballsRemaining).toBe(20);
      expect(manager.state.timeRemainingSec).toBe(1200);
      const hudEl = document.getElementById('bug-contest-hud-widget');
      expect(hudEl).not.toBeNull();
      expect(hudEl?.innerHTML).toContain('20/20');
      expect(hudEl?.innerHTML).toContain('20:00');
      hud.destroy();
    }
  });

  it('walks national_park during active contest, catches/swaps via real modal buttons, and awards 1st, 2nd, 3rd, and consolation prizes', () => {
    // 1. Walk national_park grass through OverworldTickerCoordinator with contest active
    const mapManager = new MapManager();
    mapManager.registerMap(nationalParkMap);
    mapManager.setCurrentMap('national_park');
    const grassIdx = nationalParkMap.collisionGrid.findIndex((t) => t === 2);
    const grassX = grassIdx % nationalParkMap.width;
    const grassY = Math.floor(grassIdx / nationalParkMap.width);
    const allowedSpecies = new Set([
      ...BUG_CONTEST_POOL.rows.map((r) => r.speciesId),
      BUG_CONTEST_POOL.fallback.speciesId,
    ]);

    const manager = new BugContestManager();
    const hud = new BugContestHUDWidget('overworld-hud-container');
    const inventoryAdded: string[] = [];
    const dialogueLog: Array<{ lines: string[]; speaker?: string }> = [];
    const storyFlags = new Set<string>();
    const saveCurrentGame = vi.fn();

    const destroyHudSpy = vi.fn(() => hud.destroy());
    const makeCtx = () => ({
      playerName: 'GOLD',
      gameClock: {
        getDayOfWeek: () => 2, // Tuesday
        tick: (dt: number) => ({ dtWorld: dt, dtPlayer: dt }),
        getTimeOfDay: () => 'DAY' as const,
        getDayProgress: () => 0.5,
        getDayTintHex: () => 0xffffff,
        getDayTintAlpha: () => 0,
      },
      bugContestManager: manager,
      storyFlags,
      openDialogue: (lines: string[], speaker?: string, onClose?: () => void) => {
        dialogueLog.push({ lines, speaker });
        onClose?.();
      },
      mountBugContestHUD: (b: number, t: number) => hud.mount(b, t),
      destroyBugContestHUD: destroyHudSpy,
      showToast: vi.fn(),
      addOverworldItemToInventory: (item: string) => inventoryAdded.push(item),
      saveCurrentGame,
    });

    // Enter contest on Tuesday
    officerReg.handler({ id: 'park_gate_officer' } as any, {} as any, makeCtx() as any);
    expect(manager.state.isActive).toBe(true);

    // Step in grass and capture real rolled wild encounter
    let triggeredSpecies: string | null = null;
    const player: GridEntity = {
      id: 'player',
      x: grassX,
      y: grassY,
      targetX: grassX,
      targetY: grassY,
      startX: grassX,
      startY: grassY,
      direction: 'DOWN',
      isMoving: true,
      progress: 0.99,
      stepParity: false,
      moveSpeed: 4,
      spriteType: 'gold',
      isPlayer: true,
    };
    const origRandom = Math.random;
    Math.random = () => 0; // force grass encounter roll and first row (caterpie)
    try {
      OverworldTickerCoordinator.updateOverworldTick(0.1, {
        getGameState: () => 'OVERWORLD' as const,
        isCutsceneLocked: () => false,
        isDialogueOpen: () => false,
        isMenuOpen: () => false,
        isAnyModalOpen: () => false,
        player,
        mapManager,
        overworldItemManager: { getActiveItemBalls: () => [], getHarvestedFruitTreeIds: () => new Set() } as any,
        gameClock: makeCtx().gameClock as any,
        storyFlags,
        visitedMaps: new Set(['national_park']),
        roamingManager: { getActiveRoamerOnRoute: () => undefined } as any,
        missionManager: {} as any,
        itemfinderHUD: { isActive: () => false } as any,
        overworldHUD: { showToast: vi.fn(), openDialogue: vi.fn(), isDialogueOpen: () => false, getHeldDirection: () => null } as any,
        audioManager: {} as any,
        overworldRenderer: { updateAmbientLighting: vi.fn(), spawnGrassRustle: vi.fn(), update: vi.fn() } as any,
        bugContestManager: manager,
        dayCareManager: { onStepTaken: vi.fn() } as any,
        playerParty: [{ speciesId: 'chikorita', level: 10, currentHp: 30, isEgg: false }],
        seenSpecies: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        getActiveMapNpcs: () => [],
        populateWorldNpcs: () => [],
        handleMapTransition: vi.fn(),
        executeWarpTransition: vi.fn(),
        runTrainerSightSequence: vi.fn(),
        triggerSlowpokeWellGruntIntercept: vi.fn(),
        triggerBeastsAwakeningCutscene: vi.fn(),
        triggerBurnedTowerRivalBattle: vi.fn(),
        triggerCherrygroveRivalAmbush: vi.fn(),
        triggerAzaleaRivalAmbush: vi.fn(),
        saveCurrentGame,
        triggerWildEncounter: (mon: any) => {
          triggeredSpecies = mon.speciesId;
        },
        addPlayTimeDelta: vi.fn(),
        isSurfEnabled: () => false,
      } as any);
    } finally {
      Math.random = origRandom;
    }
    expect(triggeredSpecies).not.toBeNull();
    expect(allowedSpecies.has(triggeredSpecies!)).toBe(true);

    // 2. First catch kept automatically; second catch swapped via real click on #btn-replace-catch
    const first = makeSpecimenWithScore('caterpie', 7, 1, 0);
    expect(manager.recordCatch(first)).toEqual({ promptSwap: false, kept: true });

    const second = makeSpecimenWithScore('scyther', 14, 100, 15);
    expect(manager.recordCatch(second)).toEqual({ promptSwap: true, kept: false });
    let decision: string | null = null;
    new BugContestSpecimenSwapModal('modal-container', {
      currentSpecimen: first,
      newCatch: second,
      ballsRemaining: 19,
      timeRemainingSec: 1190,
      onDecision: (choice) => {
        decision = choice;
        if (choice === 'replace') manager.swapSpecimen(second);
      },
    });
    const btnReplace = document.getElementById('btn-replace-catch') as any;
    expect(btnReplace).not.toBeNull();
    btnReplace.onclick?.({ preventDefault: () => {}, stopPropagation: () => {} });
    expect(decision).toBe('replace');
    expect(manager.state.bestCaughtPokemon?.speciesId).toBe('scyther');

    // 3. Hand in to judge across all 4 prize tiers
    const tiers: Array<{
      label: string;
      mon?: PokemonInstance;
      expectedRank: number;
      expectedItem: string;
      expectedName: string;
      setsFirstPrize: boolean;
    }> = [
      {
        label: '1st place',
        mon: makeSpecimenWithScore('scyther', 14, 92, 15), // 4*92 + 11 = 379
        expectedRank: 1,
        expectedItem: 'sun_stone',
        expectedName: 'SUN STONE',
        setsFirstPrize: true,
      },
      {
        label: '2nd place',
        mon: makeSpecimenWithScore('venonat', 10, 88, 3), // 4*88 + 11 = 363
        expectedRank: 2,
        expectedItem: 'everstone',
        expectedName: 'EVERSTONE',
        setsFirstPrize: false,
      },
      {
        label: '3rd place',
        mon: makeSpecimenWithScore('caterpie', 7, 84, 0), // 4*84 + 10 = 346
        expectedRank: 3,
        expectedItem: 'goldberry',
        expectedName: 'GOLD BERRY',
        setsFirstPrize: false,
      },
      {
        label: 'consolation (no catch)',
        mon: undefined,
        expectedRank: 4,
        expectedItem: 'berry',
        expectedName: 'BERRY',
        setsFirstPrize: false,
      },
    ];

    for (const tier of tiers) {
      storyFlags.clear();
      inventoryAdded.length = 0;
      dialogueLog.length = 0;
      destroyHudSpy.mockClear();
      manager.startContest();
      hud.mount(20, 1200);
      if (tier.mon) {
        // Original judging with rng 0: every contestant scores its 1st entry; top three are 366, 357, 341
        const s = calculateJudgeScore(tier.mon);
        if (tier.expectedRank === 1) expect(s).toBeGreaterThanOrEqual(366);
        if (tier.expectedRank === 2) {
          expect(s).toBeGreaterThanOrEqual(357);
          expect(s).toBeLessThan(366);
        }
        if (tier.expectedRank === 3) {
          expect(s).toBeGreaterThanOrEqual(341);
          expect(s).toBeLessThan(357);
        }
        manager.recordCatch(tier.mon);
      }

      const origRandom = Math.random;
      Math.random = () => 0;
      try {
        officerReg.handler({ id: 'park_gate_officer' } as any, {} as any, makeCtx() as any);
      } finally {
        Math.random = origRandom;
      }

      expect(manager.state.isActive, tier.label).toBe(false);
      expect(inventoryAdded, tier.label).toEqual([tier.expectedItem]);
      expect(storyFlags.has('EVENT_BUG_CATCHING_CONTEST_COMPLETED'), tier.label).toBe(true);
      expect(storyFlags.has('EVENT_BUG_CATCHING_CONTEST_1ST_PRIZE'), tier.label).toBe(tier.setsFirstPrize);
      expect(storyFlags.has('won_bug_contest'), tier.label).toBe(tier.setsFirstPrize);
      expect(destroyHudSpy, tier.label).toHaveBeenCalledTimes(1);
      const resultLines = dialogueLog[dialogueLog.length - 1].lines.join(' ');
      expect(resultLines, tier.label).toContain(`Rank ${tier.expectedRank}`);
      expect(resultLines, tier.label).toContain(tier.expectedName);
    }
  });
});
