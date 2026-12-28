import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = vi.fn();
(globalThis as any).removeEventListener = vi.fn();
(globalThis as any).innerWidth = 1024;
(globalThis as any).innerHeight = 768;

import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { MapData } from '../../src/types/game';
import type { FieldObstacleContext, NpcInteractionContext } from '../../src/types/worldContext';

const ROOT = path.resolve(__dirname, '../..');

function makeInjuredParty() {
  const mon = PokemonFactory.create('typhlosion', 50, ['flamethrower', 'thunderpunch', 'earthquake', 'quickattack']);
  mon.currentHp = 10;
  mon.status = 'PAR';
  if (mon.moves?.[0]) mon.moves[0].currentPp = 0;
  return [mon];
}

function advanceDialogueByClick() {
  const box = mockDoc.querySelector('#dialogue-box') as MockElement | null;
  expect(box).not.toBeNull();
  box!.click();
}

function getDialogueText(): string {
  const textEl = mockDoc.querySelector('#dialogue-text') as MockElement | null;
  return textEl?.innerText || textEl?.textContent || '';
}

function flushDialogueText(): string {
  vi.advanceTimersByTime(3000);
  return getDialogueText();
}

function readMap(id: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps', `${id}.json`), 'utf8'));
}

describe('playFieldRestAnimation callback wiring (S.S. Aqua cabin bed & Route 26 rest)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetDefaultContainers(mockDoc);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('wires playFieldRestAnimation callbacks in src/main.ts and FieldObstacleContext', () => {
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
    const typesSrc = fs.readFileSync(path.join(ROOT, 'src/types/worldContext.d.ts'), 'utf8');
    const asmSrc = fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw/maps__FastShipCabins_SW_SSW_NW.asm'), 'utf8');

    expect(asmSrc).toContain('FastShipBed:');
    expect(asmSrc).toContain('FastShipArrivedVermilionText');
    expect(asmSrc).toContain('FastShipArrivedOlivineText');

    expect(mainSrc.split('\n').length).toBeLessThanOrEqual(800);
    expect(mainSrc).not.toMatch(/playFieldRestAnimation:\s*\(\)\s*=>\s*overworldHUD\.playFieldRestAnimation\(\)/);

    const matches = mainSrc.match(/playFieldRestAnimation:\s*\(\s*(\w+)\s*\)\s*=>\s*overworldHUD\.playFieldRestAnimation\(\s*\1\s*\)/g) || [];
    expect(matches.length).toBeGreaterThanOrEqual(2);

    expect(typesSrc).toMatch(/export interface FieldObstacleContext[\s\S]*?playFieldRestAnimation:\s*\(onComplete\?:\s*\(\)\s*=>\s*void\)\s*=>\s*void;/);
    expect(typesSrc).toMatch(/export interface NpcInteractionContext[\s\S]*?playFieldRestAnimation:\s*\(onComplete\?:\s*\(\)\s*=>\s*void\)\s*=>\s*void;/);
  });

  const cabinMap = readMap('fast_ship_cabins_sw_ssw_nw');
  const bedBgEvents = (cabinMap.bgEvents || []).filter((e) => e.action === 'FAST_SHIP_CABIN_REST');

  const voyageCases = bedBgEvents.flatMap((bg) => [
    {
      label: `bed (${bg.x}, ${bg.y}) bound to Vermilion`,
      bg,
      initialFlags: ['starter_chosen', 'EVENT_FAST_SHIP_FIRST_TIME', 'ship_bound_vermilion'],
      expectedFlags: ['fast_ship_arrived_vermilion', 'EVENT_FAST_SHIP_ARRIVED_VERMILION'],
      expectedText: 'FAST SHIP S.S. AQUA has arrived in VERMILION CITY, KANTO!',
    },
    {
      label: `bed (${bg.x}, ${bg.y}) bound to Olivine`,
      bg,
      initialFlags: ['starter_chosen', 'EVENT_FAST_SHIP_FIRST_TIME', 'ship_bound_olivine'],
      expectedFlags: ['fast_ship_arrived_olivine'],
      expectedText: 'FAST SHIP S.S. AQUA has arrived in OLIVINE CITY, JOHTO!',
    },
  ]);

  it('discovers both canonical FAST_SHIP_CABIN_REST bed tiles from fast_ship_cabins_sw_ssw_nw.json', () => {
    expect(bedBgEvents.map((b) => [b.x, b.y])).toEqual([
      [7, 1],
      [7, 2],
    ]);
  });

  it.each(voyageCases)(
    'completes field rest and triggers arrival for $label via FieldObstacleDispatcher + OverworldHUD',
    ({ bg, initialFlags, expectedFlags, expectedText }) => {
      const hud = new OverworldHUD('overworld-hud-container');
      const party = makeInjuredParty();
      const storyFlags = new Set<string>(initialFlags);
      const saveCurrentGame = vi.fn();

      const ctx = {
        playerName: 'GOLD',
        playerParty: party,
        inventory: { money: 1000, badges: [], items: {}, keyItems: ['ss-ticket'], balls: {}, tms: [] },
        storyFlags,
        player: { x: bg.x - 1, y: bg.y, direction: 'RIGHT' },
        mapManager: { getCurrentMap: () => cabinMap },
        overworldItemManager: { getItemBallAt: () => undefined, isTreeHarvested: () => false },
        missionManager: { checkStoryFlags: vi.fn() },
        visitedMaps: new Set<string>([cabinMap.id]),
        roamingManager: {},
        detectChosenStarterSpecies: () => 'cyndaquil',
        openDialogue: (p, s, cb) => hud.openDialogue(p, s, cb),
        showToast: (m) => hud.showToast(m),
        healPlayerParty: () => {
          for (const mon of party) {
            mon.currentHp = mon.stats.hp;
            mon.status = undefined;
            mon.moves?.forEach((m) => (m.currentPp = m.maxPp));
          }
        },
        playHealingAnimation: (c) => hud.playHealingAnimation(c),
        playFieldRestAnimation: (cb) => hud.playFieldRestAnimation(cb),
        saveCurrentGame,
      } as unknown as FieldObstacleContext;

      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, cabinMap, bg.x, bg.y);
      expect(handled).toBe(true);
      expect(flushDialogueText()).toContain('A comfortable ship cabin bed');

      // Clicking through the bed intro dialogue starts the field rest animation.
      advanceDialogueByClick();
      const overlay = mockDoc.querySelector('#field-rest-overlay') as MockElement | null;
      expect(overlay).not.toBeNull();
      expect(overlay!.style.display).toBe('block');
      expect(party[0].currentHp).toBe(party[0].stats.hp);
      expect(party[0].status).toBeUndefined();
      expect(saveCurrentGame).toHaveBeenCalledTimes(1);

      // Arrival flags must wait until the rest animation finishes.
      for (const flag of expectedFlags) {
        expect(storyFlags.has(flag)).toBe(false);
      }

      vi.advanceTimersByTime(1200);

      for (const flag of expectedFlags) {
        expect(storyFlags.has(flag)).toBe(true);
      }
      expect(flushDialogueText()).toContain('DING-DONG!');
      advanceDialogueByClick();
      expect(flushDialogueText()).toContain(expectedText);
    }
  );

  // FastShipBed (maps__FastShipCabins_SW_SSW_NW.asm:82-87): arrive only if not yet arrived AND (FOUND_GIRL or FIRST_TIME).
  const conditionCases = bedBgEvents.flatMap((bg) => [
    { label: 'first trip, girl not found', flags: ['ship_bound_vermilion'], arrives: false },
    { label: 'first trip, girl found (coat handed over)', flags: ['ship_bound_vermilion', 'granddaughter_returned'], arrives: true },
    { label: 'later trip', flags: ['ship_bound_vermilion', 'EVENT_FAST_SHIP_FIRST_TIME'], arrives: true },
    { label: 'later trip, already arrived', flags: ['ship_bound_vermilion', 'EVENT_FAST_SHIP_FIRST_TIME', 'fast_ship_arrived_vermilion'], arrives: false },
  ].map((c) => ({ ...c, bg, label: `bed (${bg.x}, ${bg.y}) ${c.label}` })));

  it.each(conditionCases)('arrival condition matches the original: $label', ({ bg, flags, arrives }) => {
    const hud = new OverworldHUD('overworld-hud-container');
    const party = makeInjuredParty();
    const storyFlags = new Set<string>(['starter_chosen', ...flags]);
    const wasArrived = storyFlags.has('fast_ship_arrived_vermilion');
    const ctx = {
      playerName: 'GOLD', playerParty: party,
      inventory: { money: 0, badges: [], items: {}, keyItems: [], balls: {}, tms: [] },
      storyFlags, player: { x: bg.x - 1, y: bg.y, direction: 'RIGHT' },
      mapManager: { getCurrentMap: () => cabinMap },
      overworldItemManager: { getItemBallAt: () => undefined, isTreeHarvested: () => false },
      missionManager: { checkStoryFlags: vi.fn() }, visitedMaps: new Set<string>([cabinMap.id]), roamingManager: {},
      detectChosenStarterSpecies: () => 'cyndaquil',
      openDialogue: (p, s, cb) => hud.openDialogue(p, s, cb), showToast: (m) => hud.showToast(m),
      healPlayerParty: () => { for (const mon of party) mon.currentHp = mon.stats.hp; },
      playHealingAnimation: (c) => hud.playHealingAnimation(c), playFieldRestAnimation: (cb) => hud.playFieldRestAnimation(cb),
      saveCurrentGame: vi.fn(),
    } as unknown as FieldObstacleContext;

    expect(FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, cabinMap, bg.x, bg.y)).toBe(true);
    flushDialogueText();
    advanceDialogueByClick();
    vi.advanceTimersByTime(1200);
    expect(party[0].currentHp).toBe(party[0].stats.hp); // the bed always heals
    expect(storyFlags.has('fast_ship_arrived_vermilion')).toBe(arrives || wasArrived);
    const text = flushDialogueText();
    if (arrives) expect(text).toContain('DING-DONG!');
    else expect(text).not.toContain('DING-DONG!');
  });

  it('completes Route 26 rest house woman callback via NpcInteractionRouter + OverworldHUD', () => {
    const hud = new OverworldHUD('overworld-hud-container');
    const router = createDefaultNpcInteractionRouter();
    const npcsByMap = createNpcsByMap();
    const healHouseMap = readMap('route_26_heal_house');
    const healWoman = (npcsByMap['route_26_heal_house'] || []).find((n) => n.id === 'route_26_heal_woman');
    expect(healWoman).toBeDefined();

    const party = makeInjuredParty();
    const ctx = {
      playerName: 'GOLD',
      playerParty: party,
      inventory: { money: 1000, badges: [], items: {}, keyItems: [], balls: {}, tms: [] },
      storyFlags: new Set<string>(['starter_chosen']),
      defeatedTrainers: new Set<string>(),
      player: { x: healWoman!.x, y: healWoman!.y + 1, direction: 'UP' },
      npcsByMap,
      mapManager: { getCurrentMap: () => healHouseMap },
      openDialogue: (p, s, cb) => hud.openDialogue(p, s, cb),
      showToast: (m) => hud.showToast(m),
      healPlayerParty: () => {
        for (const mon of party) {
          mon.currentHp = mon.stats.hp;
          mon.status = undefined;
          mon.moves?.forEach((m) => (m.currentPp = m.maxPp));
        }
      },
      playHealingAnimation: (c, cb) => hud.playHealingAnimation(c ?? 1, cb),
      playFieldRestAnimation: (cb) => hud.playFieldRestAnimation(cb),
      saveCurrentGame: vi.fn(),
      getOppositeDirection: (d) => ({ UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' }[d] as any),
    } as unknown as NpcInteractionContext;

    const handled = router.dispatch(healWoman!, healHouseMap, ctx);
    expect(handled).toBe(true);
    expect(flushDialogueText()).toContain('Rest here before challenging the POKéMON LEAGUE');

    advanceDialogueByClick();
    const overlay = mockDoc.querySelector('#field-rest-overlay') as MockElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay!.style.display).toBe('block');
    expect(party[0].currentHp).toBe(party[0].stats.hp);
    expect(party[0].status).toBeUndefined();

    // Refresh dialogue only opens once the rest fade finishes.
    expect(getDialogueText()).not.toContain('fully refreshed');

    vi.advanceTimersByTime(1200);
    expect(flushDialogueText()).toContain('Your POKéMON are fully refreshed! Keep giving it your all!');
  });
});
