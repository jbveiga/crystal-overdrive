/**
 * Parity & real-DOM interaction tests for:
 * - BankOfMom (scripts/pokecrystal_raw/engine__events__mom.asm, engine__events__mom_phone.asm, data__items__mom_phone.asm)
 * - BillsGrandfather (scripts/pokecrystal_raw/maps__BillsHouse.asm)
 * - PokeSeer (scripts/pokecrystal_raw/engine__events__poke_seer.asm, data__text__common_3.asm)
 */

import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_MONEY,
  MOM_FLAGS,
  MOM_ITEMS_1,
  MOM_ITEMS_2,
  MOM_MONEY_INTERVAL,
  depositToMom,
  getMomItemIndex,
  getMomMoney,
  getMomTriggerBalance,
  isMomBankActive,
  isMomSavingMoney,
  setMomMoney,
  splitBattleRewardForMom,
  tryMomBuyItem,
  withdrawFromMom,
} from '../../src/core/bankOfMom';
import { evaluatePokeSeer, getSeerAdviceText } from '../../src/core/pokeSeer';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { BILLS_GRANDPA_FLAGS, BILLS_GRANDPA_REQUESTS } from '../../src/world/interactions/BillsGrandpaInteractions';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import type { NpcInteractionContext } from '../../src/types/worldContext';
import type { PokemonInstance } from '../../src/types/pokemon';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const readRaw = (name: string) => fs.readFileSync(path.join(RAW_DIR, name), 'utf8');

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    uid: `test-${Math.random().toString(36).slice(2)}`,
    speciesId: 'cyndaquil',
    nickname: 'CYNDAQUIL',
    level: 10,
    types: ['Fire'],
    baseStats: { hp: 39, atk: 52, def: 43, spa: 60, spd: 50, spe: 65 },
    stats: { hp: 30, atk: 15, def: 14, spa: 17, spd: 15, spe: 18 },
    currentHp: 30,
    status: undefined,
    isTrapped: false,
    moves: [{ moveId: 'tackle', currentPp: 35, maxPp: 35 }],
    catchRate: 45,
    ...overrides,
  };
}

function makeNpc(id: string): GridEntity {
  return {
    id,
    x: 2,
    y: 3,
    gridX: 2,
    gridY: 3,
    targetX: 2,
    targetY: 3,
    renderX: 2,
    renderY: 3,
    direction: 'DOWN',
    isMoving: false,
    progress: 0,
    sprite: 'gramps',
    speaker: id,
    pages: [],
  } as GridEntity;
}

function makeMap(id: string): MapData {
  return { id, name: id, width: 10, height: 10, tiles: [], warps: [], bgEvents: [] } as unknown as MapData;
}

let doc: MockDocument;

function createDomHarness() {
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.setTextSpeed('INSTANT');
  hud.show();

  const storyFlags = new Set<string>();
  const inventory = {
    money: 5000,
    badges: [] as string[],
    balls: {} as Record<string, number>,
    items: {} as Record<string, number>,
    tms: [] as string[],
    berries: {} as Record<string, number>,
    keyItems: [] as string[],
  };
  const playerParty: PokemonInstance[] = [makeMon()];

  const ctx = {
    playerName: 'GOLD',
    playerTrainerId: 12345,
    playerParty,
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    player: makeNpc('player'),
    npcsByMap: {},
    openDialogue: hud.openDialogue.bind(hud),
    openChoiceDialogue: hud.openChoiceDialogue.bind(hud),
    openMenuDialogue: hud.openMenuDialogue.bind(hud),
    showToast: () => {},
    healPlayerParty: () => {},
    playHealingAnimation: (_n?: number, cb?: () => void) => cb?.(),
    playFieldRestAnimation: (cb?: () => void) => cb?.(),
    saveCurrentGame: () => {},
    getOppositeDirection: () => 'DOWN' as const,
  } as unknown as NpcInteractionContext;

  const el = (id: string): any => doc.getElementById(id);
  const shown = (id: string): boolean => Boolean(el(id)) && el(id).style.display !== 'none';
  const readPages = (): string[] => {
    const pages: string[] = [];
    for (let i = 0; i < 30 && shown('dialogue-box'); i++) {
      pages.push(el('dialogue-text').innerText);
      if (shown('dialogue-menu-box') || shown('dialogue-choice-box')) break;
      el('dialogue-box').click();
    }
    return pages;
  };
  const clickChoice = (yesNo: 'YES' | 'NO'): string[] => {
    const id = yesNo === 'YES' ? 'dialogue-choice-yes' : 'dialogue-choice-no';
    expect(shown('dialogue-choice-box'), `Expected choice box open for ${yesNo}`).toBe(true);
    el(id).click();
    return readPages();
  };
  const clickMenuOption = (labelContains: string): string[] => {
    expect(shown('dialogue-menu-box'), `Expected menu box open for "${labelContains}"`).toBe(true);
    const children: any[] = el('dialogue-menu-box').children;
    const labels = children.map((btn) => String(btn.children[1]?.innerText ?? btn.innerText ?? ''));
    const idx = labels.findIndex((l) => l.toUpperCase().includes(labelContains.toUpperCase()));
    expect(idx, `Expected menu option "${labelContains}" in [${labels.join(', ')}]`).toBeGreaterThanOrEqual(0);
    el(`dialogue-menu-option-${idx}`).click();
    return readPages();
  };

  return { hud, ctx, storyFlags, inventory, playerParty, readPages, clickChoice, clickMenuOption };
}

beforeEach(() => {
  vi.useFakeTimers();
  const env = installMockDomGlobals();
  doc = env.doc;
  resetDefaultContainers(doc);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('BankOfMom parity & real DOM flow', () => {
  it('matches all MomItems_1 and MomItems_2 entries from scripts/pokecrystal_raw/data__items__mom_phone.asm', () => {
    const raw = readRaw('data__items__mom_phone.asm');
    const itemLines = [...raw.matchAll(/momitem\s+(\d+),\s*(\d+),\s*(MOM_ITEM|MOM_DOLL),\s*([A-Z0-9_]+)/g)];
    expect(itemLines.length).toBe(MOM_ITEMS_1.length + MOM_ITEMS_2.length);

    const parsed = itemLines.map((m) => ({
      trigger: Number(m[1]),
      cost: Number(m[2]),
      kind: m[3] === 'MOM_DOLL' ? 'doll' : 'item',
      constName: m[4],
    }));

    const mapConst = (c: string) => c.toLowerCase().replace(/^deco_/, '').replace(/_/g, '-');

    const expected1 = parsed.slice(0, MOM_ITEMS_1.length);
    const expected2 = parsed.slice(MOM_ITEMS_1.length);

    expect(MOM_ITEMS_1.map((e) => ({ trigger: e.trigger, cost: e.cost, kind: e.kind, id: e.itemId }))).toEqual(
      expected1.map((e) => ({ trigger: e.trigger, cost: e.cost, kind: e.kind, id: mapConst(e.constName) }))
    );
    expect(MOM_ITEMS_2.map((e) => ({ trigger: e.trigger, cost: e.cost, kind: e.kind, id: e.itemId }))).toEqual(
      expected2.map((e) => ({ trigger: e.trigger, cost: e.cost, kind: e.kind, id: mapConst(e.constName) }))
    );
  });

  it('splits battle reward 1/4 to Mom and 3/4 to wallet when saving is active', () => {
    const flags = new Set<string>([MOM_FLAGS.bankActive, MOM_FLAGS.savingMoney]);
    expect(splitBattleRewardForMom(400, flags)).toEqual({ toMom: 100, toWallet: 300, sentToMom: true });
    expect(splitBattleRewardForMom(1000, flags)).toEqual({ toMom: 250, toWallet: 750, sentToMom: true });

    // Bank maxed -> keep it all
    setMomMoney(flags, MAX_MONEY);
    expect(splitBattleRewardForMom(400, flags)).toEqual({ toMom: 0, toWallet: 400, sentToMom: false });

    // Saving disabled -> keep it all
    flags.delete(MOM_FLAGS.savingMoney);
    setMomMoney(flags, 0);
    expect(splitBattleRewardForMom(400, flags)).toEqual({ toMom: 0, toWallet: 400, sentToMom: false });
  });

  it('handles Mom bank initialization, SAVE, GET, CHANGE, CANCEL, and error checks via real DOM clicks', () => {
    const h = createDomHarness();
    const router = createDefaultNpcInteractionRouter();
    const mom = makeNpc('mom_npc');
    const map = makeMap('players_house_1f');

    // First talk after Mystery Egg delivery -> initializes bank with YES
    h.storyFlags.add('starter_chosen');
    h.storyFlags.add('EVENT_GAVE_MYSTERY_EGG_TO_ELM');
    router.dispatch(mom, map, h.ctx);
    h.readPages();
    h.clickChoice('YES');

    expect(isMomBankActive(h.storyFlags)).toBe(true);
    expect(isMomSavingMoney(h.storyFlags)).toBe(true);
    expect(h.storyFlags.has(MOM_FLAGS.firstTimeBanking)).toBe(true);
    expect(h.storyFlags.has(MOM_FLAGS.talkedAfterEgg)).toBe(true);

    // Second talk -> YES -> SAVE ¥1,000
    router.dispatch(mom, map, h.ctx);
    h.readPages();
    h.clickChoice('YES');
    h.clickMenuOption('SAVE');
    h.clickMenuOption('¥1,000');

    expect(getMomMoney(h.storyFlags)).toBe(1000);
    expect(h.inventory.money).toBe(4000);

    // Third talk -> YES -> GET ¥500
    router.dispatch(mom, map, h.ctx);
    h.readPages();
    h.clickChoice('YES');
    h.clickMenuOption('GET');
    h.clickMenuOption('¥500');

    expect(getMomMoney(h.storyFlags)).toBe(500);
    expect(h.inventory.money).toBe(4500);

    // Fourth talk -> YES -> CHANGE -> NO (stop saving)
    router.dispatch(mom, map, h.ctx);
    h.readPages();
    h.clickChoice('YES');
    h.clickMenuOption('CHANGE');
    h.clickChoice('NO');

    expect(isMomBankActive(h.storyFlags)).toBe(true);
    expect(isMomSavingMoney(h.storyFlags)).toBe(false);

    // Boundary checks
    expect(depositToMom(h.storyFlags, 100, 500).reason).toBe('insufficient_wallet');
    expect(withdrawFromMom(h.storyFlags, 100, 9999).reason).toBe('insufficient_bank');
    expect(depositToMom(h.storyFlags, 100, 0).reason).toBe('cancel');
  });

  it('triggers sequential MomItems_2 items/dolls and MOM_MONEY_INTERVAL MomItems_1 purchases', () => {
    const flags = new Set<string>([MOM_FLAGS.bankActive]);
    const inv = { items: {} as Record<string, number>, balls: {} as Record<string, number> };

    // First milestone: 900 -> Super Potion (600)
    setMomMoney(flags, 900);
    const first = tryMomBuyItem(flags, inv, 'GOLD', () => 0);
    expect(first?.entry.itemId).toBe('super-potion');
    expect(inv.items['super-potion']).toBe(1);
    expect(getMomMoney(flags)).toBe(300);
    expect(getMomItemIndex(flags)).toBe(1);

    // Exact interval match on MomItems_1 (2300) when MomItems_2 next trigger (4000) not met
    setMomMoney(flags, MOM_MONEY_INTERVAL);
    const interval = tryMomBuyItem(flags, inv, 'GOLD', () => 0.5);
    expect(interval).not.toBeNull();
    expect(getMomTriggerBalance(flags)).toBe(MOM_MONEY_INTERVAL * 2);

    // Skip to doll milestone (index 3 = Charmander Doll, trigger 10000, cost 1800)
    flags.add('mom_item_index:3');
    flags.delete('mom_item_index:1');
    setMomMoney(flags, 10000);
    const doll = tryMomBuyItem(flags, inv, 'GOLD', () => 0);
    expect(doll?.entry.kind).toBe('doll');
    expect(flags.has('DECO_CHARMANDER_DOLL')).toBe(true);
    expect(getMomMoney(flags)).toBe(8200);
  });
});

describe("Bill's Grandpa parity & real DOM flow", () => {
  it('matches all 5 Crystal requests in order from scripts/pokecrystal_raw/maps__BillsHouse.asm', () => {
    const raw = readRaw('maps__BillsHouse.asm');
    const checks = [
      ['LICKITUNG', 'EVERSTONE', 'EVENT_SHOWED_LICKITUNG_TO_BILLS_GRANDPA', 'EVENT_GOT_EVERSTONE_FROM_BILLS_GRANDPA'],
      ['ODDISH', 'LEAF_STONE', 'EVENT_SHOWED_ODDISH_TO_BILLS_GRANDPA', 'EVENT_GOT_LEAF_STONE_FROM_BILLS_GRANDPA'],
      ['STARYU', 'WATER_STONE', 'EVENT_SHOWED_STARYU_TO_BILLS_GRANDPA', 'EVENT_GOT_WATER_STONE_FROM_BILLS_GRANDPA'],
      ['GROWLITHE', 'FIRE_STONE', 'EVENT_SHOWED_GROWLITHE_VULPIX_TO_BILLS_GRANDPA', 'EVENT_GOT_FIRE_STONE_FROM_BILLS_GRANDPA'],
      ['PICHU', 'THUNDERSTONE', 'EVENT_SHOWED_PICHU_TO_BILLS_GRANDPA', 'EVENT_GOT_THUNDERSTONE_FROM_BILLS_GRANDPA'],
    ];
    expect(BILLS_GRANDPA_REQUESTS.length).toBe(checks.length);
    for (let i = 0; i < checks.length; i++) {
      const [species, reward, showedFlag, gotFlag] = checks[i];
      expect(raw).toContain(`ifnotequal ${species}, .WrongPokemon`);
      expect(raw).toContain(`verbosegiveitem ${reward}`);
      expect(raw).toContain(`setevent ${showedFlag}`);
      expect(raw).toContain(`setevent ${gotFlag}`);
      expect(BILLS_GRANDPA_REQUESTS[i].speciesId).toBe(species.toLowerCase());
      expect(BILLS_GRANDPA_REQUESTS[i].showedFlag).toBe(showedFlag);
      expect(BILLS_GRANDPA_REQUESTS[i].gotFlag).toBe(gotFlag);
    }
  });

  it('walks through all 5 requested Pokémon, wrong-mon rejection, temp cooldown, and final text via real DOM', () => {
    const h = createDomHarness();
    const router = createDefaultNpcInteractionRouter();
    const grandpa = makeNpc('bills_house_gramps');
    const map = makeMap('bills_house');

    // Set party with wrong mon first
    h.playerParty.splice(0, h.playerParty.length, makeMon({ speciesId: 'rattata', nickname: 'RATTATA' }));

    // First talk sets EVENT_MET_BILLS_GRANDPA and rejects wrong mon
    router.dispatch(grandpa, map, h.ctx);
    h.readPages(); // intro -> request
    h.clickChoice('YES');
    const wrongPages = h.clickMenuOption('RATTATA');

    expect(h.storyFlags.has(BILLS_GRANDPA_FLAGS.met)).toBe(true);
    expect(wrongPages.some((t) => t.includes("not the POKéMON"))).toBe(true);
    expect(h.storyFlags.has(BILLS_GRANDPA_FLAGS.gotEverstone)).toBe(false);

    // Complete all 5 requests in order
    for (const req of BILLS_GRANDPA_REQUESTS) {
      h.playerParty.splice(0, h.playerParty.length, makeMon({ speciesId: req.speciesId, nickname: req.speciesLabel }));
      router.dispatch(grandpa, map, h.ctx);
      h.readPages();
      h.clickChoice('YES');
      h.clickMenuOption(req.speciesLabel);

      expect(h.storyFlags.has(req.showedFlag)).toBe(true);
      expect(h.storyFlags.has(req.gotFlag)).toBe(true);
      expect(h.inventory.items[req.rewardItemId]).toBe(1);

      if (!req.isFinal) {
        // Temp flag blocks showing next mon until leaving map
        expect(h.storyFlags.has(BILLS_GRANDPA_FLAGS.justShowedTemp)).toBe(true);
        router.dispatch(grandpa, map, h.ctx);
        const tempPages = h.readPages();
        expect(tempPages.some((t) => t.includes('Come visit again sometime.'))).toBe(true);
        // Simulate leaving & re-entering BillsHouse
        h.storyFlags.delete(BILLS_GRANDPA_FLAGS.justShowedTemp);
      }
    }

    // After all 5, permanent final line
    router.dispatch(grandpa, map, h.ctx);
    const finalPages = h.readPages();
    expect(finalPages.some((t) => t.includes('lived such a long life'))).toBe(true);
  });
});

describe('PokeSeer parity & real DOM flow', () => {
  it('matches all SeerAdviceTexts level-diff thresholds from scripts/pokecrystal_raw/engine__events__poke_seer.asm', () => {
    const raw = readRaw('engine__events__poke_seer.asm');
    expect(raw).toContain('dbw 9,   SeerMoreCareText');
    expect(raw).toContain('dbw 29,  SeerMoreConfidentText');
    expect(raw).toContain('dbw 59,  SeerMuchStrengthText');
    expect(raw).toContain('dbw 89,  SeerMightyText');
    expect(raw).toContain('dbw 100, SeerImpressedText');

    expect(getSeerAdviceText('TEST', 19, 10)).toContain('little more care');
    expect(getSeerAdviceText('TEST', 20, 10)).toContain('more confident');
    expect(getSeerAdviceText('TEST', 39, 10)).toContain('more confident');
    expect(getSeerAdviceText('TEST', 40, 10)).toContain('much strength');
    expect(getSeerAdviceText('TEST', 69, 10)).toContain('much strength');
    expect(getSeerAdviceText('TEST', 70, 10)).toContain('grown mighty');
    expect(getSeerAdviceText('TEST', 99, 10)).toContain('grown mighty');
    expect(getSeerAdviceText('TEST', 100, 10)).toContain('impressed by your dedication');
    expect(getSeerAdviceText('TEST', 105, 5)).toContain('impressed by your dedication');
  });

  it('covers every PokeSeer branch (cancel, egg, no-data, gift, event, traded, met) via real DOM', () => {
    const h = createDomHarness();
    const router = createDefaultNpcInteractionRouter();
    const seer = makeNpc('poke_seer');
    const map = makeMap('poke_seers_house');

    // Pure evaluations for every variant
    expect(evaluatePokeSeer(makeMon({ isEgg: true }), 'GOLD', 12345).action).toBe('egg');
    expect(evaluatePokeSeer(makeMon(), 'GOLD', 12345).action).toBe('cant_tell');
    expect(evaluatePokeSeer(makeMon({ caughtLocation: 'gift', caughtLevel: 5 }), 'GOLD', 12345).action).toBe('cant_tell');
    expect(evaluatePokeSeer(makeMon({ caughtLocation: 'event', caughtLevel: 10, level: 40 }), 'GOLD', 12345).action).toBe('level_only');
    expect(
      evaluatePokeSeer(
        makeMon({
          speciesId: 'onix',
          nickname: 'ROCKY',
          caughtLocation: 'violet_city',
          caughtLevel: 6,
          caughtTime: 'Day',
          originalTrainer: 'KYLE',
          otId: '99999',
          level: 25,
        }),
        'GOLD',
        12345
      ).action
    ).toBe('traded');

    // Real DOM test: met Pokémon
    h.playerParty.splice(
      0,
      h.playerParty.length,
      makeMon({
        speciesId: 'cyndaquil',
        nickname: 'FLAME',
        caughtLocation: 'route_29',
        caughtLevel: 5,
        caughtTime: 'Morning',
        originalTrainer: 'GOLD',
        otId: '12345',
        level: 45,
      })
    );
    router.dispatch(seer, map, h.ctx);
    h.readPages(); // intro -> party picker
    const seerPages = h.clickMenuOption('FLAME');

    expect(seerPages.some((t) => t.includes('Route 29'))).toBe(true);
    expect(seerPages.some((t) => t.includes('Morning'))).toBe(true);
    expect(seerPages.some((t) => t.includes('level was 5'))).toBe(true);
    expect(seerPages.some((t) => t.includes('much strength'))).toBe(true);

    // Real DOM test: cancel
    router.dispatch(seer, map, h.ctx);
    h.readPages();
    const cancelPages = h.clickMenuOption('CANCEL');
    expect(cancelPages.some((t) => t.includes("you'd do nothing"))).toBe(true);
  });
});
