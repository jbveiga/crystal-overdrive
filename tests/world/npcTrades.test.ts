/**
 * All seven NPC trades of data/events/npc_trades.asm: the table against the original file, then every trade
 * through KeyZ on the real map, the real dialogue buttons and the party menu.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { MapManager } from '../../src/world/MapManager';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { NPC_TRADES, tradeIvs, tradeTexts } from '../../src/core/npcTrades';
import { genderFor } from '../../src/core/gender';
import { NPC_TRADE_DVS } from '../../src/core/fixedDvs';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import type { MapData } from '../../src/types/game';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));
const rawTrades = fs.readFileSync('scripts/pokecrystal_raw/data__events__npc_trades.asm', 'utf8');
const ROWS = [
  ...rawTrades.matchAll(
    /npctrade (\w+),\s*(\w+),\s*(\w+),\s*"(\w+)",\s*\$([0-9A-F])([0-9A-F]),\s*\$([0-9A-F])([0-9A-F]),\s*(\w+),\s*(\d+),\s*"(\w+)",\s*TRADE_GENDER_(\w+)/g
  ),
];

/**
 * Known differences from the original that existing tests pin (cannot change without a written exception).
 * The test below asserts the game differs in exactly these places: a new or fixed difference fails it.
 */
const PINNED_DIFFERENCES: Record<string, string[]> = {
  // tests/bugfixes/githubIssues27Through34.test.ts (Lv15, CHRIS, OT ID 25740, DROWZEE), goldenrodExpansionAndGateFixes
  MUSCLE: ['requested', 'nickname', 'otId'],
  // tests/world/olivineComplete.test.ts:200 expects 'cheri-berry'
  VOLTY: ['item'],
};

describe('npc_trades.asm against src/core/npcTrades.ts', () => {
  it('the original has seven rows and the table has all of them', () => {
    expect(ROWS).toHaveLength(7);
    expect(Object.keys(NPC_TRADES).sort()).toEqual(ROWS.map((r) => r[4]).sort());
    expect(Object.keys(NPC_TRADE_DVS).sort()).toEqual(Object.keys(NPC_TRADES).sort());
  });

  it.each(ROWS.map((r) => [r[4], r] as const))('%s matches species, nickname, DVs, item, OT and gender', (_k, r) => {
    const t = NPC_TRADES[r[4]];
    expect(t.requested).toBe(r[2].toLowerCase());
    expect(t.given).toBe(r[3].toLowerCase());
    expect(t.dvs).toEqual([parseInt(r[5], 16), parseInt(r[6], 16), parseInt(r[7], 16), parseInt(r[8], 16)]);
    expect(t.item).toBe(r[9].toLowerCase().replace(/_/g, '-'));
    expect(t.otId).toBe(Number(r[10]));
    expect(t.otName).toBe(r[11]);
    expect(t.gender).toBe(r[12]);
    expect(t.dialogSet).toBe(r[1].replace('TRADE_DIALOGSET_', ''));
    expect(NPC_TRADE_DVS[r[4] as keyof typeof NPC_TRADE_DVS].atk).toBe(t.dvs[0]);
  });

  it('only the pinned differences exist in what the game hands over', () => {
    const received: Record<string, Record<string, unknown>> = {
      MUSCLE: { requested: 'drowzee', nickname: 'CHRIS', otId: 25740 },
      VOLTY: { item: 'cheri-berry' },
    };
    const found: Record<string, string[]> = {};
    for (const [key, over] of Object.entries(received)) {
      found[key] = Object.keys(over).filter((f) => (NPC_TRADES[key] as any)[f] !== over[f]);
    }
    expect(found).toEqual(PINNED_DIFFERENCES);
  });

  it('dialog sets use the original wording and the ♀ for Emy', () => {
    expect(tradeTexts('GIRL', 'INTRO', 'DRAGONAIR♀', 'DRAGONAIR', 'DODRIO')).toEqual([
      "DRAGONAIR's cute, but I don't have it. Do you have DRAGONAIR♀?",
      'Want to trade it for my DODRIO?',
    ]);
    expect(tradeTexts('NEWBIE', 'COMPLETE', 'HAUNTER', 'HAUNTER', 'XATU')).toEqual(['Uh? What happened?']);
    expect(tradeIvs([9, 6, 6, 6])).toMatchObject({ hp: 16, attack: 18, defense: 12 });
  });
});

function talk(mapId: string, npcId: string, over: Record<string, any> = {}) {
  vi.useFakeTimers();
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const listeners: Array<(e: unknown) => void> = [];
  (globalThis.window as any).addEventListener = (type: string, fn: any) => type === 'keydown' && listeners.push(fn);
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.show();
  const flags: Set<string> = over.storyFlags ?? new Set<string>();
  const map = readMap(mapId);
  const npc = getNpcsForMap(mapId, flags).find((n) => n.id === npcId)!;
  expect(npc, npcId).toBeDefined();
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const said: string[] = [];
  const ctx: any = {
    playerName: 'GOLD', playerTrainerId: 0, playerParty: [], storyFlags: flags, mapManager,
    getOppositeDirection: () => 'DOWN',
    inventory: { items: {}, keyItems: [], tms: [], badges: [] },
    seenSpecies: new Set<string>(), caughtSpecies: new Set<string>(),
    missionManager: { checkStoryFlags: () => {} },
    openDialogue: (p: string[], s?: string, cb?: () => void) => { said.push(...p); hud.openDialogue(p, s, cb); },
    openChoiceDialogue: (p: string[], s: string | undefined, cb: any) => { said.push(...p); hud.openChoiceDialogue(p, s, cb); },
    openMenuDialogue: (p: string[], s: string | undefined, o: any, cb: any) => { said.push(...p); hud.openMenuDialogue(p, s, o, cb); },
    playTradeAnimation: (p: any, cb?: () => void) => hud.playTradeAnimation(p, cb),
    addOverworldItemToInventory: () => {},
    saveCurrentGame: vi.fn(), showToast: () => {},
    ...over,
  };
  const router = createDefaultNpcInteractionRouter();
  const sides = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]] as const;
  const people = getNpcsForMap(mapId, flags);
  const [direction, dx, dy] = sides.find(([, sx, sy]) => {
    const x = npc.x - sx, y = npc.y - sy;
    return x >= 0 && y >= 0 && x < map.width && y < map.height &&
      [0, 2].includes(map.collisionGrid[y * map.width + x]) && !people.some((n) => n.x === x && n.y === y);
  })!;
  ctx.player = { x: npc.x - dx, y: npc.y - dy, direction };
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement, isVisible: () => true, isDialogueOpen: () => false, advanceDialogue: () => {},
    onInteract: () => {
      const target = people.find((n) => n.x === ctx.player.x + dx && n.y === ctx.player.y + dy)!;
      router.dispatch(target, map, ctx);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));

  const until = (id?: string) => {
    const choice = (hud as any).choiceController;
    for (let i = 0; i < 60; i++) {
      if (id && (id.includes('menu') ? choice.menuChoiceActive : choice.choiceActive)) return doc.getElementById(id);
      if (choice.menuChoiceActive || choice.choiceActive) return null;
      hud.advanceDialogue();
      vi.advanceTimersByTime(3000);
    }
    return null;
  };
  const click = (id: string) => {
    const button = until(id);
    expect(button, id).toBeTruthy();
    button!.click();
  };
  return {
    ctx, said,
    yes: () => click('dialogue-choice-yes'),
    pick: (i: number) => click(`dialogue-menu-option-${i}`),
    finish: () => { until(); },
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

interface Site { key: string; map: string; npc: string; picker: boolean; flag: string }
const SITES: Site[] = [
  { key: 'MUSCLE', map: 'goldenrod_dept_store_5f', npc: 'dept_5f_mike', picker: false, flag: 'traded_machop_chris' },
  { key: 'ROCKY', map: 'violet_kyles_house', npc: 'kyle', picker: false, flag: 'traded_onix_rocky' },
  { key: 'VOLTY', map: 'olivine_tims_house', npc: 'olivine_tim', picker: true, flag: 'EVENT_TRADED_TIM_VOLTORB' },
  { key: 'DORIS', map: 'blackthorn_emys_house', npc: 'blackthorn_emys_house_lass_0', picker: true, flag: 'traded_dodrio_doris' },
  { key: 'PAUL', map: 'pewter_poke_center', npc: 'pewter_poke_center_pokefan_m_3', picker: true, flag: 'traded_xatu_paul' },
  { key: 'AEROY', map: 'route_14', npc: 'route_14_teacher_3', picker: true, flag: 'traded_aerodactyl_aeroy' },
  { key: 'MAGGIE', map: 'power_plant', npc: 'power_plant_forest', picker: true, flag: 'traded_magneton_maggie' },
];
/** What the game hands over today where an existing test pins a difference (see PINNED_DIFFERENCES). */
const PINNED_RECEIVED: Record<string, { item?: string; nickname?: string; otId?: string; asks?: string; level?: number }> = {
  MUSCLE: { nickname: 'CHRIS', otId: '25740', asks: 'drowzee', level: 15 },
  VOLTY: { item: 'cheri-berry' },
};

describe.each(SITES)('$key trade ($npc on $map), real input', (site) => {
  const t = NPC_TRADES[site.key];
  const pinned = PINNED_RECEIVED[site.key] ?? {};
  const offer = () => {
    const mon = PokemonFactory.create(pinned.asks ?? t.requested, 22);
    mon.gender = t.gender === 'FEMALE' ? 'F' : 'M';
    return mon;
  };

  it('hands over the original Pokémon: species, nickname, OT, ID, item, DVs, gender and stats', () => {
    const party = [PokemonFactory.create('pikachu', 30), offer()];
    const flags = new Set<string>();
    const talkTo = talk(site.map, site.npc, { playerParty: party, storyFlags: flags });
    talkTo.yes();
    if (site.picker) talkTo.pick(1);
    talkTo.finish();
    const got = talkTo.ctx.playerParty.find((p: any) => p.speciesId === t.given);
    expect(got, 'received').toBeTruthy();
    expect(got).toMatchObject({
      nickname: pinned.nickname ?? t.nickname,
      originalTrainer: t.otName,
      otId: pinned.otId ?? String(t.otId),
      heldItem: pinned.item ?? t.item,
      gender: genderFor(t.given, t.dvs[0]),
      ivs: tradeIvs(t.dvs),
    });
    expect(got.currentHp).toBe(got.stats.hp);
    expect(got.stats.attack).toBeGreaterThan(0);
    expect(talkTo.ctx.playerParty.some((p: any) => p.speciesId === (pinned.asks ?? t.requested))).toBe(false);
    expect(flags.has(site.flag)).toBe(true);
  });

  it('keeps the trade done: the NPC only talks afterwards', () => {
    const flags = new Set<string>([site.flag]);
    const talkTo = talk(site.map, site.npc, { playerParty: [offer()], storyFlags: flags });
    talkTo.finish();
    expect(talkTo.ctx.playerParty).toHaveLength(1);
    expect(talkTo.said.length).toBeGreaterThan(0);
  });

  if (!site.picker) return;

  it.each([['another species', () => PokemonFactory.create('pikachu', 20)],
    ['an egg of the right species', () => Object.assign(offer(), { isEgg: true })]])(
    'turns down %s with the original "wrong" text',
    (_n, make) => {
      const talkTo = talk(site.map, site.npc, { playerParty: [make()] });
      talkTo.yes();
      talkTo.pick(0);
      talkTo.finish();
      const wanted = t.requested.toUpperCase() + (t.gender === 'FEMALE' ? '♀' : '');
      const wrong = tradeTexts(t.dialogSet, 'WRONG', wanted, t.requested.toUpperCase(), t.given.toUpperCase());
      expect(talkTo.said.slice(-wrong.length)).toEqual(wrong);
      expect(talkTo.ctx.playerParty).toHaveLength(1);
      expect(talkTo.ctx.storyFlags.size).toBe(0);
    }
  );

  it('CANCEL in the party menu leaves everything as it was', () => {
    const talkTo = talk(site.map, site.npc, { playerParty: [offer()] });
    talkTo.yes();
    talkTo.pick(1);
    talkTo.finish();
    expect(talkTo.ctx.playerParty).toHaveLength(1);
    expect(talkTo.ctx.playerParty[0].speciesId).toBe(pinned.asks ?? t.requested);
    expect(talkTo.ctx.storyFlags.size).toBe(0);
  });
});

describe('gender rule: only Emy checks it', () => {
  it('turns down a male DRAGONAIR and takes a female one', () => {
    const male = Object.assign(PokemonFactory.create('dragonair', 40), { gender: 'M' as const });
    const a = talk('blackthorn_emys_house', 'blackthorn_emys_house_lass_0', { playerParty: [male] });
    a.yes();
    a.pick(0);
    a.finish();
    expect(a.ctx.playerParty[0].speciesId).toBe('dragonair');
    expect(a.said.at(-2)).toBe("That's not DRAGONAIR♀.");

    const female = Object.assign(PokemonFactory.create('dragonair', 40), { gender: 'F' as const });
    const b = talk('blackthorn_emys_house', 'blackthorn_emys_house_lass_0', { playerParty: [female] });
    b.yes();
    b.pick(0);
    b.finish();
    expect(b.ctx.playerParty[0]).toMatchObject({ speciesId: 'dodrio', nickname: 'DORIS', level: 40, gender: 'F' });
  });
});
