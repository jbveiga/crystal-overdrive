import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = () => {};
(globalThis as any).removeEventListener = () => {};

import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';

interface AttributeRow {
  item: string;
  idHyphen: string;
  idUnderscore: string;
  pocket: string;
}

function parseAttributesFromRaw(): AttributeRow[] {
  const raw = readFileSync(
    resolve(process.cwd(), 'scripts/pokecrystal_raw/data__items__attributes.asm'),
    'utf8'
  );
  const rows: AttributeRow[] = [];
  let current: string | null = null;
  for (const line of raw.split(/\r?\n/)) {
    const comment = line.match(/^;\s*([A-Z0-9_]+)/);
    if (comment) {
      current = comment[1];
      continue;
    }
    const attr = line.match(/item_attribute\s+\S+,\s*\S+,\s*\S+,\s*[^,]+,\s*(\w+),/);
    if (attr && current) {
      const lower = current.toLowerCase();
      rows.push({
        item: current,
        idHyphen: lower.replace(/_/g, '-'),
        idUnderscore: lower,
        pocket: attr[1],
      });
      current = null;
    }
  }
  return rows;
}

const ALL_ROWS = parseAttributesFromRaw();
const KEY_ITEMS = ALL_ROWS.filter((r) => r.pocket === 'KEY_ITEM');
const BALLS = ALL_ROWS.filter((r) => r.pocket === 'BALL');

describe('OverworldItemManager.resolveItemPocket parity with data__items__attributes.asm', () => {
  beforeEach(() => {
    resetDefaultContainers(mockDoc);
  });

  it('parses all 22 KEY_ITEM entries and all BALL entries from scripts/pokecrystal_raw/data__items__attributes.asm', () => {
    expect(KEY_ITEMS.length).toBe(22);
    expect(KEY_ITEMS.some((r) => r.item === 'GS_BALL')).toBe(true);
    expect(BALLS.length).toBeGreaterThanOrEqual(12);
  });

  it.each(KEY_ITEMS)(
    'routes $item to KEY_ITEMS in both hyphen and underscore spellings',
    (row) => {
      expect(OverworldItemManager.resolveItemPocket(row.idHyphen)).toBe('KEY_ITEMS');
      expect(OverworldItemManager.resolveItemPocket(row.idUnderscore)).toBe('KEY_ITEMS');
    }
  );

  it('routes the s-s-ticket alias ss-ticket / ss_ticket to KEY_ITEMS', () => {
    expect(OverworldItemManager.resolveItemPocket('ss-ticket')).toBe('KEY_ITEMS');
    expect(OverworldItemManager.resolveItemPocket('ss_ticket')).toBe('KEY_ITEMS');
  });

  it.each(BALLS)(
    'routes $item to BALLS in both hyphen and underscore spellings',
    (row) => {
      expect(OverworldItemManager.resolveItemPocket(row.idHyphen)).toBe('BALLS');
      expect(OverworldItemManager.resolveItemPocket(row.idUnderscore)).toBe('BALLS');
    }
  );

  it('files GS_BALL into keyItems when added through addOverworldItemToInventory and renders it in the Bag ITEMS tab (not BALLS)', () => {
    const inventory: BagInventory = {
      money: 3000,
      badges: [],
      balls: {},
      items: {},
      berries: {},
      tms: [],
      keyItems: [],
    };
    OverworldTrainerSightAndTourController.addOverworldItemToInventory(
      { inventory: inventory as any, storyFlags: new Set<string>() },
      'gs_ball'
    );

    expect(inventory.keyItems).toContain('gs_ball');
    expect(inventory.balls['gs-ball']).toBeUndefined();
    expect(inventory.balls['gs_ball']).toBeUndefined();

    const ui = new BagAndMartUI('modal-container', inventory, [], () => {});
    ui.open('ITEMS');
    const itemsContent = mockDoc.querySelector('#bag-content') as MockElement;
    const itemsText = itemsContent.children.map((c) => c.innerHTML + ' ' + c.textContent).join('\n');
    expect(itemsText).toContain('GS BALL');

    ui.open('BALLS');
    const ballsContent = mockDoc.querySelector('#bag-content') as MockElement;
    const ballsText = ballsContent.children.map((c) => c.innerHTML + ' ' + c.textContent).join('\n');
    expect(ballsText).not.toContain('GS BALL');
  });
});
