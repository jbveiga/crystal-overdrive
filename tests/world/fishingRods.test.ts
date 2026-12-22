import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { MockDocument, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = vi.fn();
(globalThis as any).removeEventListener = vi.fn();

import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import {
  OLD_ROD_GURU_OFFER_TEXT,
  OLD_ROD_GURU_YES_TEXT,
  OLD_ROD_GURU_GAVE_TEXT,
  OLD_ROD_GURU_NO_TEXT,
  OLD_ROD_GURU_AFTER_TEXT,
} from '../../src/world/interactions/VioletAndAzaleaServiceInteractions';
import {
  GOOD_ROD_GURU_OFFER_TEXT,
  GOOD_ROD_GURU_YES_TEXT,
  GOOD_ROD_GURU_GAVE_TEXT,
  GOOD_ROD_GURU_NO_TEXT,
  GOOD_ROD_GURU_AFTER_TEXT,
} from '../../src/world/interactions/JohtoTownServiceInteractions';
import {
  SUPER_ROD_GURU_OFFER_TEXT,
  SUPER_ROD_GURU_YES_TEXT,
  SUPER_ROD_GURU_GAVE_TEXT,
  SUPER_ROD_GURU_NO_TEXT,
} from '../../src/world/interactions/KantoAndLeagueInteractions';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const ASM_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');

function loadMap(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8'));
}

function parseAsmTextBlock(asm: string, label: string): string[] {
  const re = new RegExp(`${label}:\\r?\\n([\\s\\S]*?)\\r?\\n\\tdone`);
  const match = asm.match(re);
  if (!match) throw new Error(`Label ${label} not found in asm`);

  const paragraphs: string[] = [];
  let current = '';
  for (const rawLine of match[1].split(/\r?\n/)) {
    const m = rawLine.match(/^\t(text|line|cont|para)\s+"(.*)"$/);
    if (!m) continue;
    const [, dir, rawContent] = m;
    const content = rawContent.replace(/#MON/g, 'POKéMON');
    if (dir === 'text') {
      current = content;
    } else if (dir === 'para') {
      if (current) paragraphs.push(current);
      current = content;
    } else {
      current = current.endsWith('-') ? `${current.slice(0, -1)}${content}` : `${current} ${content}`;
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs;
}

interface RodVariant {
  rodId: 'old_rod' | 'good_rod' | 'super_rod';
  normId: 'old-rod' | 'good-rod' | 'super-rod';
  label: string;
  mapId: string;
  exteriorMapId: string;
  npcId: string;
  expectedX: number;
  expectedY: number;
  asmFile: string;
  hasFlag: string;
  eventFlag: string;
  labels: {
    offer: string;
    yes: string;
    gave: string;
    no: string;
    after: string;
  };
  texts: {
    offer: readonly string[];
    yes: readonly string[];
    gave: readonly string[];
    no: readonly string[];
    after: readonly string[];
  };
}

const ROD_VARIANTS: readonly RodVariant[] = [
  {
    rodId: 'old_rod',
    normId: 'old-rod',
    label: 'OLD ROD',
    mapId: 'route_32_poke_center',
    exteriorMapId: 'route_32',
    npcId: 'r32_old_rod_fisherman',
    expectedX: 1,
    expectedY: 4,
    asmFile: 'maps__Route32Pokecenter1F.asm',
    hasFlag: 'has_old_rod',
    eventFlag: 'EVENT_GOT_OLD_ROD',
    labels: {
      offer: 'Route32Pokecenter1FFishingGuruText_Question',
      yes: 'Route32Pokecenter1FFishingGuruText_Yes',
      gave: 'Route32Pokecenter1FFishingGuruText_GiveOldRod',
      no: 'Route32Pokecenter1FFishingGuruText_No',
      after: 'Route32Pokecenter1FFishingGuruText_After',
    },
    texts: {
      offer: OLD_ROD_GURU_OFFER_TEXT,
      yes: OLD_ROD_GURU_YES_TEXT,
      gave: OLD_ROD_GURU_GAVE_TEXT,
      no: OLD_ROD_GURU_NO_TEXT,
      after: OLD_ROD_GURU_AFTER_TEXT,
    },
  },
  {
    rodId: 'good_rod',
    normId: 'good-rod',
    label: 'GOOD ROD',
    mapId: 'olivine_good_rod_house',
    exteriorMapId: 'olivine_city',
    npcId: 'good_rod_guru',
    expectedX: 2,
    expectedY: 3,
    asmFile: 'maps__OlivineGoodRodHouse.asm',
    hasFlag: 'has_good_rod',
    eventFlag: 'EVENT_GOT_GOOD_ROD',
    labels: {
      offer: 'OfferGoodRodText',
      yes: 'GiveGoodRodText',
      gave: 'GaveGoodRodText',
      no: 'DontWantGoodRodText',
      after: 'HaveGoodRodText',
    },
    texts: {
      offer: GOOD_ROD_GURU_OFFER_TEXT,
      yes: GOOD_ROD_GURU_YES_TEXT,
      gave: GOOD_ROD_GURU_GAVE_TEXT,
      no: GOOD_ROD_GURU_NO_TEXT,
      after: GOOD_ROD_GURU_AFTER_TEXT,
    },
  },
  {
    rodId: 'super_rod',
    normId: 'super-rod',
    label: 'SUPER ROD',
    mapId: 'route_12_super_rod_house',
    exteriorMapId: 'route_12',
    npcId: 'route_12_super_rod_guru',
    expectedX: 5,
    expectedY: 3,
    asmFile: 'maps__Route12SuperRodHouse.asm',
    hasFlag: 'has_super_rod',
    eventFlag: 'EVENT_GOT_SUPER_ROD',
    labels: {
      offer: 'OfferSuperRodText',
      yes: 'GiveSuperRodText',
      gave: 'GaveSuperRodText',
      no: 'DontWantSuperRodText',
      after: 'GaveSuperRodText',
    },
    texts: {
      offer: SUPER_ROD_GURU_OFFER_TEXT,
      yes: SUPER_ROD_GURU_YES_TEXT,
      gave: SUPER_ROD_GURU_GAVE_TEXT,
      no: SUPER_ROD_GURU_NO_TEXT,
      after: SUPER_ROD_GURU_GAVE_TEXT,
    },
  },
];

function createRealContext(choiceResponse: 'YES' | 'NO' = 'YES') {
  const storyFlags = new Set<string>();
  const inventory: BagInventory = {
    balls: {},
    items: {},
    berries: {},
    tms: [],
    keyItems: [],
    money: 3000,
    badges: [],
  };

  let lastDialoguePages: string[] = [];
  let lastChoicePages: string[] = [];
  const saveCurrentGame = vi.fn();
  const showToast = vi.fn();
  const missionManager = { checkStoryFlags: vi.fn(), completeMission: vi.fn() } as any;

  const ctx: NpcInteractionContext = {
    player: {
      id: 'player',
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      renderX: 0,
      renderY: 0,
      direction: 'UP',
      isMoving: false,
      progress: 0,
      isPlayer: true,
    },
    playerName: 'GOLD',
    playerParty: [],
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    npcsByMap: {},
    mapManager: {} as any,
    gameClock: {} as any,
    audioManager: {
      playBattleBgm: vi.fn(),
      restoreOverworldBgm: vi.fn(),
      playMapBgm: vi.fn(),
      playSfx: vi.fn(),
    },
    missionManager,
    bugContestManager: {} as any,
    dayCareManager: {} as any,
    lastVisitedPokecenter: { mapId: 'new_bark_town', x: 0, y: 0 },
    setLastVisitedPokecenter: vi.fn(),
    openDialogue: (pages, _speaker, onComplete) => {
      lastDialoguePages = pages;
      onComplete?.();
    },
    openChoiceDialogue: (pages, _speaker, onSelect) => {
      lastChoicePages = pages;
      onSelect(choiceResponse);
    },
    showToast,
    healPlayerParty: vi.fn(),
    playHealingAnimation: vi.fn(),
    playFieldRestAnimation: vi.fn(),
    saveCurrentGame,
    openMart: vi.fn(),
    openPcStorage: vi.fn(),
    openTownMap: vi.fn(),
    addOverworldItemToInventory: (itemId: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(
        itemId,
        inventory,
        storyFlags,
        missionManager
      ),
    openDayCareModal: vi.fn(),
    openNamingModal: vi.fn(),
    openDeptElevatorModal: vi.fn(),
    openRadioTowerQuizModal: vi.fn(),
    openKurtCraftingModal: vi.fn(),
    openKyleTradeModal: vi.fn(),
    shakeScreen: vi.fn(),
    triggerBattle: vi.fn(async () => {}),
    buildTrainerTeamInstances: () => [],
    handleTrainerDefeatRewards: vi.fn(),
    getOppositeDirection: (dir) =>
      dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
    launchStadiumChallenge: vi.fn(),
    runGuideGentWalkingTour: vi.fn(async () => {}),
    triggerBeastsAwakeningCutscene: vi.fn(),
    triggerBurnedTowerRivalBattle: vi.fn(),
    triggerAzaleaRivalAmbush: vi.fn(),
    triggerCherrygroveRivalAmbush: vi.fn(),
    triggerSlowpokeWellGruntIntercept: vi.fn(async () => {}),
    setCutsceneLocked: vi.fn(),
    getCutsceneContext: () => ({} as any),
  };

  return {
    ctx,
    storyFlags,
    inventory,
    saveCurrentGame,
    showToast,
    getLastDialoguePages: () => lastDialoguePages,
    getLastChoicePages: () => lastChoicePages,
  };
}

describe('Fishing rod givers (Old Rod, Good Rod, Super Rod) — pokecrystal parity & Bag DOM', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
  });

  for (const variant of ROD_VARIANTS) {
    describe(`${variant.label} (${variant.mapId})`, () => {
      it('matches canonical pokecrystal asm text and has reachable reciprocal warps + walkable NPC tile', () => {
        const asm = fs.readFileSync(path.join(ASM_DIR, variant.asmFile), 'utf8');
        const normalizeText = (pages: readonly string[]) => pages.join(' ').replace(/\s+/g, ' ').trim();
        expect(normalizeText(variant.texts.offer)).toEqual(normalizeText(parseAsmTextBlock(asm, variant.labels.offer)));
        expect(normalizeText(variant.texts.yes)).toEqual(normalizeText(parseAsmTextBlock(asm, variant.labels.yes)));
        expect(normalizeText(variant.texts.gave)).toEqual(normalizeText(parseAsmTextBlock(asm, variant.labels.gave)));
        expect(normalizeText(variant.texts.no)).toEqual(normalizeText(parseAsmTextBlock(asm, variant.labels.no)));
        expect(normalizeText(variant.texts.after)).toEqual(normalizeText(parseAsmTextBlock(asm, variant.labels.after)));

        const npcs = createNpcsByMap()[variant.mapId] ?? [];
        const npc = npcs.find((n) => n.id === variant.npcId);
        expect(npc).toBeDefined();
        expect(npc!.x).toBe(variant.expectedX);
        expect(npc!.y).toBe(variant.expectedY);
        // No duplicate generated NPC at the same coordinates
        expect(npcs.filter((n) => n.x === variant.expectedX && n.y === variant.expectedY)).toHaveLength(1);

        const map = loadMap(variant.mapId);
        expect([0, 2]).toContain(map.collisionGrid[npc!.y * map.width + npc!.x]);
        expect(map.warps.some((w) => w.targetMapId === variant.exteriorMapId)).toBe(true);

        const exterior = loadMap(variant.exteriorMapId);
        expect(exterior.warps.some((w) => w.targetMapId === variant.mapId)).toBe(true);

        // NPC module fallback text matches canon offer text
        expect(npc!.pages).toEqual(variant.texts.offer);
      });

      it('resolves as KEY_ITEMS pocket in OverworldItemManager', () => {
        expect(OverworldItemManager.resolveItemPocket(variant.rodId)).toBe('KEY_ITEMS');
        expect(OverworldItemManager.resolveItemPocket(variant.normId)).toBe('KEY_ITEMS');
      });

      it('refusing YES/NO shows refusal text and does not grant the rod or set flags', () => {
        const router = createDefaultNpcInteractionRouter();
        const npc = createNpcsByMap()[variant.mapId].find((n) => n.id === variant.npcId)!;
        const map = loadMap(variant.mapId);
        const env = createRealContext('NO');

        const handled = router.dispatch(npc, map, env.ctx);
        expect(handled).toBe(true);
        expect(env.getLastChoicePages()).toEqual(variant.texts.offer);
        expect(env.getLastDialoguePages()).toEqual(variant.texts.no);
        expect(env.inventory.keyItems).toEqual([]);
        expect(env.storyFlags.has(variant.hasFlag)).toBe(false);
        expect(env.storyFlags.has(variant.eventFlag)).toBe(false);
      });

      it('accepting grants rod once as a Key Item, appears in Bag DOM, and second talk shows already-given text', () => {
        const router = createDefaultNpcInteractionRouter();
        const npc = createNpcsByMap()[variant.mapId].find((n) => n.id === variant.npcId)!;
        const map = loadMap(variant.mapId);
        const env = createRealContext('YES');

        // First talk: accept and receive rod
        const handled1 = router.dispatch(npc, map, env.ctx);
        expect(handled1).toBe(true);
        expect(env.getLastChoicePages()).toEqual(variant.texts.offer);
        expect(env.getLastDialoguePages()).toEqual([
          ...variant.texts.yes,
          `GOLD received ${variant.label}!`,
          ...variant.texts.gave,
        ]);
        expect(env.inventory.keyItems).toEqual([variant.rodId]);
        expect(env.storyFlags.has(variant.hasFlag)).toBe(true);
        expect(env.storyFlags.has(variant.eventFlag)).toBe(true);
        expect(env.saveCurrentGame).toHaveBeenCalledTimes(1);

        // Open real Bag UI on TMS, then click #tab-items to verify key item card renders in ITEMS pocket
        const bagUI = new BagAndMartUI('modal-container', env.inventory, []);
        bagUI.open('TMS');
        const tabItems = mockDoc.getElementById('tab-items')!;
        expect(tabItems).toBeTruthy();
        tabItems.click();

        const content = mockDoc.getElementById('bag-content')!;
        const cards = content.querySelectorAll(`[data-key-item="${variant.normId}"]`);
        expect(cards).toHaveLength(1);
        expect(cards[0].querySelector('.key-item-name')!.textContent).toContain(variant.label);
        expect(cards[0].querySelector('.key-item-badge')!.textContent).toBe('KEY ITEM');

        // Second talk: shows already-given text, does not duplicate
        const handled2 = router.dispatch(npc, map, env.ctx);
        expect(handled2).toBe(true);
        expect(env.getLastDialoguePages()).toEqual(variant.texts.after);
        expect(env.inventory.keyItems?.filter((k) => k === variant.rodId)).toHaveLength(1);
        expect(env.saveCurrentGame).toHaveBeenCalledTimes(1);
      });
    });
  }
});
