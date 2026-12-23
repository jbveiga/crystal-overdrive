import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { BattleSessionContext, NpcInteractionContext, OverworldTickerContext, TriggerBattleOptions } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import {
  ROUTE29_TUTORIAL_FLAGS,
  ROUTE29_TUTORIAL_SPEAKER,
  ROUTE29_TUTORIAL_TEXTS,
  handleRoute29TutorialStep,
} from '../../src/world/interactions/Route29TutorialInteractions';
import { BattleSessionController } from '../../src/battle/BattleSessionController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { MapManager } from '../../src/world/MapManager';
import { GameClock } from '../../src/core/GameClock';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const ROUTE_29_MAP: MapData = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/route_29.json'), 'utf8')
);

const ROUTE_29_ASM = fs.readFileSync(
  path.resolve(__dirname, '../../scripts/pokecrystal_raw/maps__Route29.asm'),
  'utf8'
);

function snapshotState(party: PokemonInstance[], inventory: any, box: PokemonInstance[], seen: Set<string>, caught: Set<string>) {
  return {
    party: JSON.stringify(party),
    inventory: JSON.stringify(inventory),
    box: JSON.stringify(box),
    seen: [...seen].sort(),
    caught: [...caught].sort(),
  };
}

function advanceDialogue(doc: MockDocument, hud: OverworldHUD, maxClicks = 12): void {
  const box = doc.getElementById('dialogue-box') as MockElement | null;
  for (let i = 0; i < maxClicks; i++) {
    if (!box || box.style.display === 'none') break;
    const choiceBox = doc.getElementById('dialogue-choice-box') as MockElement | null;
    if (choiceBox && choiceBox.style.display !== 'none') break;
    hud.advanceDialogue();
  }
}

function clickYesOrNo(doc: MockDocument, choice: 'YES' | 'NO'): void {
  const btnId = choice === 'YES' ? 'dialogue-choice-yes' : 'dialogue-choice-no';
  const btn = doc.getElementById(btnId) as MockElement | null;
  expect(btn).toBeTruthy();
  btn!.click();
}

function makeBattleSessionContext(
  party: PokemonInstance[],
  inventory: any,
  box: PokemonInstance[],
  seenSpecies: Set<string>,
  caughtSpecies: Set<string>,
  storyFlags: Set<string>,
  hud: OverworldHUD,
  battleMessages: string[],
  rendererCalls: string[]
): BattleSessionContext & { caughtSpecies: Set<string> } {
  const mapManager = new MapManager();
  mapManager.registerMap(ROUTE_29_MAP);
  mapManager.setCurrentMap('route_29');

  return {
    setGameState: vi.fn(),
    overworldHUD: {
      hide: () => hud.hide(),
      show: () => hud.show(),
      showToast: vi.fn(),
      hideRoamerAlert: vi.fn(),
    },
    itemfinderHUD: { suspend: vi.fn(), resume: vi.fn() },
    player: { isMoving: true, progress: 0.5, x: 53, y: 8, direction: 'LEFT' },
    audioManager: {
      playBattleBgm: (type) => rendererCalls.push(`bgm:${type}`),
      restoreOverworldBgm: () => rendererCalls.push('bgm:restore'),
    },
    seenSpecies,
    caughtSpecies,
    playerParty: party,
    playerBox: box,
    setPlayerBox: vi.fn(),
    healPlayerParty: vi.fn(),
    battleHUD: {
      updateSpeedDisplay: vi.fn(),
      showMessage: async (msg: string) => {
        battleMessages.push(msg);
      },
      initBattle: vi.fn(),
      hide: () => rendererCalls.push('hud:hide'),
      showActionMenu: vi.fn(),
    } as any,
    battleRenderer: {
      setSpeedMultiplier: vi.fn(),
      startBattle: async (p: PokemonInstance, o: PokemonInstance) => {
        rendererCalls.push(`start:${p.speciesId}@${p.level}_vs_${o.speciesId}@${o.level}`);
      },
      animateThrowBall: async (ballId: string) => {
        rendererCalls.push(`throw:${ballId}`);
        return { ballId };
      },
      animateShake: async (_g: any, shakes: number, caught: boolean) => {
        rendererCalls.push(`shake:${shakes}:${caught}`);
      },
      endBattle: () => rendererCalls.push('end'),
    } as any,
    inventory,
    gameClock: new GameClock(),
    gameOptions: { expShare: 'CAPPED' },
    eventBus: { emit: vi.fn() },
    mapManager,
    boxManager: {
      flatten: () => box,
      deposit: vi.fn(),
      getBox: vi.fn(),
    } as any,
    storyFlags,
    bugContestManager: { state: { isActive: false } } as any,
    roamingManager: { markCaught: vi.fn(), markDefeated: vi.fn(), getAllRoamers: () => [] } as any,
    missionManager: { checkStoryFlags: vi.fn() } as any,
    playerName: 'GOLD',
    cycleBattleSpeed: () => 1,
    saveCurrentGame: vi.fn(),
    respawnAtLastPokecenter: vi.fn(),
    promptBugContestSpecimenSwap: vi.fn(),
    playEvolutionScene: vi.fn(),
    openMoveReplacementModal: vi.fn(),
  };
}

describe('Route 29 Catching Tutorial (maps__Route29.asm)', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let party: PokemonInstance[];
  let inventory: any;
  let box: PokemonInstance[];
  let seenSpecies: Set<string>;
  let caughtSpecies: Set<string>;
  let storyFlags: Set<string>;
  let npcsByMap: Record<string, any[]>;
  let saveCurrentGame: ReturnType<typeof vi.fn>;
  let battleMessages: string[];
  let rendererCalls: string[];

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {});
    party = [PokemonFactory.create('cyndaquil', 5)];
    inventory = {
      money: 3000,
      items: { potion: 2 },
      balls: { 'poke-ball': 5 },
      keyItems: [],
      tms: [],
      badges: [],
      berries: {},
    };
    box = [];
    seenSpecies = new Set(['cyndaquil']);
    caughtSpecies = new Set(['cyndaquil']);
    storyFlags = new Set();
    npcsByMap = createNpcsByMap();
    saveCurrentGame = vi.fn();
    battleMessages = [];
    rendererCalls = [];
  });

  const makeTriggerBattle = (battleCtx: BattleSessionContext) => {
    return vi.fn(async (mon: PokemonInstance, options?: TriggerBattleOptions) => {
      await BattleSessionController.runBattleSession(battleCtx, mon, options);
    });
  };

  it('matches canonical Route 29 coordinates, walkability, and pokecrystal texts', () => {
    const tile = (x: number, y: number) => ROUTE_29_MAP.collisionGrid[y * ROUTE_29_MAP.width + x];
    expect([0, 2]).toContain(tile(50, 12));
    expect([0, 2]).toContain(tile(53, 8));
    expect([0, 2]).toContain(tile(53, 9));

    const dude = npcsByMap.route_29.find((n) => n.id === 'r29_dude');
    expect(dude).toBeTruthy();
    expect(dude.x).toBe(50);
    expect(dude.y).toBe(12);

    // Canonical strings verified against scripts/pokecrystal_raw/maps__Route29.asm
    expect(ROUTE_29_ASM).toContain('coord_event 53,  8, SCENE_ROUTE29_CATCH_TUTORIAL, Route29Tutorial1');
    expect(ROUTE_29_ASM).toContain('coord_event 53,  9, SCENE_ROUTE29_CATCH_TUTORIAL, Route29Tutorial2');
    expect(ROUTE_29_ASM).toContain('loadwildmon RATTATA, 5');
    expect(ROUTE_29_ASM).toContain('catchtutorial BATTLETYPE_TUTORIAL');
    expect(ROUTE29_TUTORIAL_TEXTS.intro[0]).toContain("I've seen you a couple times");
    expect(ROUTE29_TUTORIAL_TEXTS.repeat[0]).toContain('Huh? You want me to show you how to catch');
    expect(ROUTE29_TUTORIAL_TEXTS.debrief[0]).toBe("That's how you do it.");
    expect(ROUTE29_TUTORIAL_TEXTS.declined[0]).toBe('Oh. Fine, then.');
    expect(ROUTE29_TUTORIAL_TEXTS.boxFull[0]).toContain('hide in the grass');
  });

  it('keeps Route29TutorialInteractions.ts pure (zero PixiJS/DOM imports)', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '../../src/world/interactions/Route29TutorialInteractions.ts'),
      'utf8'
    );
    expect(src).not.toMatch(/from\s+['"]pixi\.js|from\s+['"]@pixi\//);
    expect(src).not.toMatch(/\b(document|window|HTMLElement)\b/);
  });

  it.each([8, 9])('step trigger at (53, %i): does nothing before Mystery Egg delivery', (y) => {
    const battleCtx = makeBattleSessionContext(party, inventory, box, seenSpecies, caughtSpecies, storyFlags, hud, battleMessages, rendererCalls);
    const triggerBattle = makeTriggerBattle(battleCtx);
    const tickerCtx = {
      player: { x: 53, y, direction: 'LEFT', isMoving: true, progress: 0.5 },
      storyFlags,
      npcsByMap,
      getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
      overworldHUD: hud,
      triggerBattle,
      saveCurrentGame,
    } as unknown as OverworldTickerContext;

    const handled = handleRoute29TutorialStep({ x: 53, y }, ROUTE_29_MAP, tickerCtx);
    expect(handled).toBe(false);
    expect(triggerBattle).not.toHaveBeenCalled();
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.dudeTalkedToYou)).toBe(false);
  });

  it.each([8, 9])('step trigger at (53, %i): accept runs scripted Rattata Lv.5 tutorial and changes nothing', async (y) => {
    storyFlags.add(ROUTE29_TUTORIAL_FLAGS.eggDelivered);
    const before = snapshotState(party, inventory, box, seenSpecies, caughtSpecies);
    const battleCtx = makeBattleSessionContext(party, inventory, box, seenSpecies, caughtSpecies, storyFlags, hud, battleMessages, rendererCalls);
    const triggerBattle = makeTriggerBattle(battleCtx);
    const player = { x: 53, y, direction: 'UP', isMoving: true, progress: 0.4 };
    const tickerCtx = {
      player,
      storyFlags,
      npcsByMap,
      getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
      overworldHUD: hud,
      triggerBattle,
      saveCurrentGame,
    } as unknown as OverworldTickerContext;

    const handled = handleRoute29TutorialStep({ x: 53, y }, ROUTE_29_MAP, tickerCtx);
    expect(handled).toBe(true);
    expect(player.direction).toBe('LEFT');
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.dudeTalkedToYou)).toBe(true);

    const dude = npcsByMap.route_29.find((n) => n.id === 'r29_dude');
    expect(dude.x).toBe(52);
    expect(dude.y).toBe(y);

    advanceDialogue(doc, hud);
    clickYesOrNo(doc, 'YES');
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));

    expect(triggerBattle).toHaveBeenCalledTimes(1);
    const [wildMon, opts] = triggerBattle.mock.calls[0];
    expect(wildMon.speciesId).toBe('rattata');
    expect(wildMon.level).toBe(5);
    expect(opts?.isTutorial).toBe(true);

    expect(rendererCalls).toContain('start:rattata@5_vs_rattata@5');
    expect(rendererCalls).toContain('throw:poke-ball');
    expect(rendererCalls).toContain('shake:3:true');
    expect(battleMessages.some((m) => m.includes('caught'))).toBe(true);

    // Debrief dialogue opens on battle end
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.debrief[0]);
    advanceDialogue(doc, hud);

    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch)).toBe(true);
    expect(dude.x).toBe(50);
    expect(dude.y).toBe(12);
    expect(saveCurrentGame).toHaveBeenCalled();

    // Party, Bag, Box, and Pokédex must be completely unchanged
    const after = snapshotState(party, inventory, box, seenSpecies, caughtSpecies);
    expect(after).toEqual(before);

    // Step trigger must not re-fire
    expect(handleRoute29TutorialStep({ x: 53, y }, ROUTE_29_MAP, tickerCtx)).toBe(false);
  });

  it.each([8, 9])('step trigger at (53, %i): decline skips battle and allows repeating via NPC talk', (y) => {
    storyFlags.add(ROUTE29_TUTORIAL_FLAGS.eggDelivered);
    const before = snapshotState(party, inventory, box, seenSpecies, caughtSpecies);
    const battleCtx = makeBattleSessionContext(party, inventory, box, seenSpecies, caughtSpecies, storyFlags, hud, battleMessages, rendererCalls);
    const triggerBattle = makeTriggerBattle(battleCtx);
    const tickerCtx = {
      player: { x: 53, y, direction: 'UP', isMoving: true, progress: 0.4 },
      storyFlags,
      npcsByMap,
      getActiveMapNpcs: (id: string) => npcsByMap[id] ?? [],
      overworldHUD: hud,
      triggerBattle,
      saveCurrentGame,
    } as unknown as OverworldTickerContext;

    expect(handleRoute29TutorialStep({ x: 53, y }, ROUTE_29_MAP, tickerCtx)).toBe(true);
    advanceDialogue(doc, hud);
    clickYesOrNo(doc, 'NO');

    expect(triggerBattle).not.toHaveBeenCalled();
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.dudeTalkedToYou)).toBe(true);
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch)).toBe(false);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.declined[0]);
    advanceDialogue(doc, hud);
    expect(saveCurrentGame).toHaveBeenCalled();

    const dude = npcsByMap.route_29.find((n) => n.id === 'r29_dude');
    expect(dude.x).toBe(50);
    expect(dude.y).toBe(12);
    expect(snapshotState(party, inventory, box, seenSpecies, caughtSpecies)).toEqual(before);

    // Step trigger won't fire again
    expect(handleRoute29TutorialStep({ x: 53, y }, ROUTE_29_MAP, tickerCtx)).toBe(false);
  });

  it('direct NPC talk covers before-egg, repeat-decline, repeat-accept, and post-learned states', async () => {
    const router = createDefaultNpcInteractionRouter();
    const dude = npcsByMap.route_29.find((n) => n.id === 'r29_dude');
    const battleCtx = makeBattleSessionContext(party, inventory, box, seenSpecies, caughtSpecies, storyFlags, hud, battleMessages, rendererCalls);
    const triggerBattle = makeTriggerBattle(battleCtx);

    const npcCtx = {
      player: { x: 50, y: 13, direction: 'UP', isMoving: false, progress: 0 },
      getOppositeDirection: (dir: string) =>
        dir === 'UP' ? 'DOWN' : dir === 'DOWN' ? 'UP' : dir === 'LEFT' ? 'RIGHT' : 'LEFT',
      storyFlags,
      npcsByMap,
      openDialogue: (p: string[], s?: string, cb?: () => void) => hud.openDialogue(p, s, cb),
      openChoiceDialogue: (p: string[], s: string | undefined, cb: (c: 'YES' | 'NO') => void, o?: any) =>
        hud.openChoiceDialogue(p, s, cb, o),
      triggerBattle,
      saveCurrentGame,
    } as unknown as NpcInteractionContext;

    // 1. Before Mystery Egg delivery -> boxFull text, no battle
    expect(router.dispatch(dude, ROUTE_29_MAP, npcCtx)).toBe(true);
    expect(doc.getElementById('dialogue-speaker')?.innerText).toBe(ROUTE29_TUTORIAL_SPEAKER);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.boxFull[0]);
    advanceDialogue(doc, hud);
    expect(triggerBattle).not.toHaveBeenCalled();

    // 2. After Mystery Egg delivery, decline repeat prompt
    storyFlags.add(ROUTE29_TUTORIAL_FLAGS.eggDelivered);
    const before = snapshotState(party, inventory, box, seenSpecies, caughtSpecies);
    expect(router.dispatch(dude, ROUTE_29_MAP, npcCtx)).toBe(true);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.repeat[0]);
    advanceDialogue(doc, hud);
    clickYesOrNo(doc, 'NO');
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.declined[0]);
    advanceDialogue(doc, hud);
    expect(triggerBattle).not.toHaveBeenCalled();
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch)).toBe(false);

    // 3. Talk again and accept
    expect(router.dispatch(dude, ROUTE_29_MAP, npcCtx)).toBe(true);
    advanceDialogue(doc, hud);
    clickYesOrNo(doc, 'YES');
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 10));

    expect(triggerBattle).toHaveBeenCalledTimes(1);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.debrief[0]);
    advanceDialogue(doc, hud);
    expect(storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch)).toBe(true);
    expect(snapshotState(party, inventory, box, seenSpecies, caughtSpecies)).toEqual(before);

    // 4. After learned -> boxFull text, no battle
    triggerBattle.mockClear();
    expect(router.dispatch(dude, ROUTE_29_MAP, npcCtx)).toBe(true);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')?.innerText).toBe(ROUTE29_TUTORIAL_TEXTS.boxFull[0]);
    advanceDialogue(doc, hud);
    expect(triggerBattle).not.toHaveBeenCalled();
  });
});
