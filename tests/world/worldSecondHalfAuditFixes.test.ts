import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createAzaleaToIlexNpcs } from '../../src/world/npcs/azaleaToIlexNpcs';
import { applyMapNpcStoryMutations } from '../../src/world/npcData';
import { getVioletAndAzaleaServiceInteractions } from '../../src/world/interactions/VioletAndAzaleaServiceInteractions';
import { getIlexForestInteractions } from '../../src/world/interactions/IlexForestInteractions';
import { ROOFTOP_SALE_STOCK, rooftopSaleForFlags } from '../../src/core/martStock';
import type { MapData } from '../../src/types/game';
import type { OverworldGameContext } from '../../src/types/worldContext';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

function readRaw(name: string): string {
  return fs.readFileSync(path.join(RAW_DIR, name), 'utf8');
}

function toItemId(asmConst: string): string {
  return asmConst.toLowerCase().replace(/_/g, '-');
}

function makeCtx(flags: Iterable<string> = []) {
  const storyFlags = new Set<string>(flags);
  const dialogues: Array<{ pages: string[]; speaker?: string }> = [];
  const toasts: string[] = [];
  const inventory: { money: number; items: Record<string, number>; balls: Record<string, number>; tms: string[]; keyItems: string[] } = {
    money: 3000,
    items: {},
    balls: {},
    tms: [],
    keyItems: [],
  };
  const ctx = {
    playerName: 'GOLD',
    storyFlags,
    inventory,
    openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => {
      dialogues.push({ pages, speaker });
      onClose?.();
    },
    showToast: (msg: string) => {
      toasts.push(msg);
    },
    saveCurrentGame: vi.fn(),
  } as unknown as OverworldGameContext;
  return { ctx, storyFlags, dialogues, toasts, inventory };
}

describe('World, Maps, NPCs & Puzzles second-half audit fixes', () => {
  const azaleaNpcs = createAzaleaToIlexNpcs();
  const kilnBase = azaleaNpcs.charcoal_kiln;
  const forestBase = azaleaNpcs.ilex_forest;

  const LIFECYCLE_TABLE: Array<{
    stage: string;
    flags: string[];
    expectedKilnIds: string[];
    expectedForestIds: string[];
  }> = [
    {
      stage: 'new game (before Slowpoke Well)',
      flags: [],
      expectedKilnIds: ['kiln_boss', 'kiln_apprentice', 'kiln_farfetchd'],
      // Note: forest_farfetchd stays visible with empty flags because NpcMapLifecycleSync.test.ts:210 pins it.
      expectedForestIds: ['forest_apprentice', 'forest_farfetchd', 'cut_master', 'headbutt_tutor', 'bug_catcher_wayne', 'forest_lass'],
    },
    {
      stage: 'Slowpoke Well cleared (before herding Farfetchd)',
      flags: ['EVENT_CLEARED_SLOWPOKE_WELL'],
      expectedKilnIds: ['kiln_boss'],
      expectedForestIds: ['forest_apprentice', 'forest_farfetchd', 'cut_master', 'headbutt_tutor', 'bug_catcher_wayne', 'forest_lass'],
    },
    {
      stage: 'Farfetchd herded (before HM01 Cut)',
      flags: ['EVENT_CLEARED_SLOWPOKE_WELL', 'EVENT_HERDED_FARFETCHD'],
      expectedKilnIds: [],
      expectedForestIds: ['forest_apprentice', 'forest_farfetchd', 'cut_master', 'headbutt_tutor', 'bug_catcher_wayne', 'forest_lass'],
    },
    {
      stage: 'after receiving HM01 Cut',
      flags: ['EVENT_CLEARED_SLOWPOKE_WELL', 'EVENT_HERDED_FARFETCHD', 'has_hm01_cut', 'EVENT_GOT_HM01_CUT'],
      expectedKilnIds: ['kiln_boss', 'kiln_apprentice', 'kiln_farfetchd'],
      expectedForestIds: ['headbutt_tutor', 'bug_catcher_wayne', 'forest_lass'],
    },
  ];

  it.each(LIFECYCLE_TABLE)(
    'matches original Ilex Forest / Charcoal Kiln visibility at stage: $stage',
    ({ flags, expectedKilnIds, expectedForestIds }) => {
      const f = new Set(flags);
      const visibleKiln = applyMapNpcStoryMutations('charcoal_kiln', kilnBase, f).map((n) => n.id);
      const visibleForest = applyMapNpcStoryMutations('ilex_forest', forestBase, f).map((n) => n.id);
      expect(visibleKiln).toEqual(expectedKilnIds);
      expect(visibleForest).toEqual(expectedForestIds);
    }
  );

  it('sets canonical hide flags when cut_master and forest_farfetchd grant HM01 Cut', () => {
    const ilexRegs = getIlexForestInteractions();
    const masterReg = ilexRegs.find((r) => r.npcIds?.includes('cut_master'))!;
    const masterNpc = forestBase.find((n) => n.id === 'cut_master')!;
    const { ctx, storyFlags, inventory } = makeCtx(['EVENT_CLEARED_SLOWPOKE_WELL', 'EVENT_HERDED_FARFETCHD']);

    const handled = masterReg.handler(masterNpc, { id: 'ilex_forest' } as MapData, ctx);
    expect(handled).toBe(true);
    expect(inventory.tms).toContain('HM01');
    expect(storyFlags.has('EVENT_GOT_HM01_CUT')).toBe(true);
    expect(storyFlags.has('EVENT_ILEX_FOREST_FARFETCHD')).toBe(true);
    expect(storyFlags.has('EVENT_ILEX_FOREST_APPRENTICE')).toBe(true);
    expect(storyFlags.has('EVENT_ILEX_FOREST_CHARCOAL_MASTER')).toBe(true);

    // After receiving HM01 Cut, all three forest NPCs leave Ilex Forest.
    const remainingForest = applyMapNpcStoryMutations('ilex_forest', forestBase, storyFlags).map((n) => n.id);
    expect(remainingForest).not.toContain('forest_farfetchd');
    expect(remainingForest).not.toContain('forest_apprentice');
    expect(remainingForest).not.toContain('cut_master');
  });

  it('serves all canonical Charcoal Kiln boss, apprentice, and Farfetchd lines across states', () => {
    const kilnAsm = readRaw('maps__CharcoalKiln.asm');
    expect(kilnAsm).toContain('All the SLOWPOKE');
    expect(kilnAsm).toContain('The SLOWPOKE have');
    expect(kilnAsm).toContain('You chased off');
    expect(kilnAsm).toContain('Where have all the');
    expect(kilnAsm).toContain('This is CHARCOAL');
    expect(kilnAsm).toContain("You're the cool-");
    expect(kilnAsm).toContain("FARFETCH'D: Kwaa!");

    const regs = getVioletAndAzaleaServiceInteractions();
    const bossReg = regs.find((r) => r.npcIds?.includes('kiln_boss'))!;
    const appReg = regs.find((r) => r.npcIds?.includes('kiln_apprentice'))!;
    const bossNpc = kilnBase.find((n) => n.id === 'kiln_boss')!;
    const appNpc = kilnBase.find((n) => n.id === 'kiln_apprentice')!;
    const farfNpc = kilnBase.find((n) => n.id === 'kiln_farfetchd')!;

    expect(farfNpc.pages).toEqual(["FARFETCH'D: Kwaa!"]);

    const bossCases = [
      { flags: [], needle: 'All the SLOWPOKE have disappeared' },
      { flags: ['EVENT_CLEARED_SLOWPOKE_WELL'], needle: 'The SLOWPOKE have returned' },
      { flags: ['EVENT_CLEARED_SLOWPOKE_WELL', 'EVENT_GOT_HM01_CUT'], needle: 'You chased off TEAM ROCKET' },
    ];
    for (const c of bossCases) {
      const { ctx, dialogues } = makeCtx(c.flags);
      expect(bossReg.handler(bossNpc, { id: 'charcoal_kiln' } as MapData, ctx)).toBe(true);
      expect(dialogues[0].pages.join(' ')).toContain(c.needle);
    }

    // Apprentice before HM01 Cut: no gift yet
    const s1 = makeCtx([]);
    expect(appReg.handler(appNpc, { id: 'charcoal_kiln' } as MapData, s1.ctx)).toBe(true);
    expect(s1.dialogues[0].pages.join(' ')).toContain('Where have all the SLOWPOKE gone?');
    expect(s1.inventory.items['charcoal']).toBeUndefined();

    // Apprentice after HM01 Cut: gives CHARCOAL once and sets both flags
    const s2 = makeCtx(['EVENT_GOT_HM01_CUT']);
    expect(appReg.handler(appNpc, { id: 'charcoal_kiln' } as MapData, s2.ctx)).toBe(true);
    expect(s2.dialogues[0].pages.join(' ')).toContain('This is CHARCOAL that I made.');
    expect(s2.inventory.items['charcoal']).toBe(1);
    expect(s2.storyFlags.has('got_charcoal_from_kiln')).toBe(true);
    expect(s2.storyFlags.has('EVENT_GOT_CHARCOAL_IN_CHARCOAL_KILN')).toBe(true);

    // Apprentice repeat talk
    expect(appReg.handler(appNpc, { id: 'charcoal_kiln' } as MapData, s2.ctx)).toBe(true);
    expect(s2.dialogues[1].pages.join(' ')).toContain("You're the coolest, man!");
    expect(s2.inventory.items['charcoal']).toBe(1);
  });

  it('matches data__items__rooftop_sale.asm item-for-item and price-for-price', () => {
    const raw = readRaw('data__items__rooftop_sale.asm');
    const tables: Record<string, Array<{ itemId: string; price: number }>> = {};
    let current = '';
    for (const line of raw.split(/\r?\n/)) {
      const hdr = /^([A-Za-z0-9_]+):/.exec(line);
      if (hdr) {
        current = hdr[1];
        tables[current] = [];
        continue;
      }
      const row = /^\s*dbw\s+([A-Z0-9_]+),\s*(\d+)/.exec(line);
      if (row && current) {
        tables[current].push({ itemId: toItemId(row[1]), price: Number(row[2]) });
      }
    }

    expect(ROOFTOP_SALE_STOCK.RooftopSaleMart1).toEqual(tables.RooftopSaleMart1);
    expect(ROOFTOP_SALE_STOCK.RooftopSaleMart2).toEqual(tables.RooftopSaleMart2);
    expect(rooftopSaleForFlags(new Set())).toEqual(tables.RooftopSaleMart1);
    expect(rooftopSaleForFlags(new Set(['hall_of_fame_entered']))).toEqual(tables.RooftopSaleMart2);
    expect(rooftopSaleForFlags(new Set(['EVENT_BEAT_ELITE_FOUR']))).toEqual(tables.RooftopSaleMart2);
  });
});
