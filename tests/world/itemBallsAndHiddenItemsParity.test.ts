/**
 * @fileoverview Dataset-wide parity audit for overworld item balls and hidden items
 * (Itemfinder spots) across all 362 `scripts/pokecrystal_raw/maps__*.asm` snapshots.
 *
 * Verifies:
 *  1. Positions (x, y), normalized item IDs (including TM/HM aliases), quantities,
 *     event flags, and per-map/global counts match original Pokémon Crystal:
 *       - 176 OBJECTTYPE_ITEMBALL entries (qty === 1 for all)
 *       - 1 scripted SPRITE_POKE_BALL item ball (DragonsDenB1F Dragon Fang)
 *       - 84 BGEVENT_ITEM / hiddenitem entries
 *  2. Zero duplicate eventFlags, zero duplicate coordinates within a category,
 *     strict map bounds, and summary counts match array lengths.
 *  3. Pocket classification matches `scripts/pokecrystal_raw/data__items__attributes.asm`
 *     (noting berries intentionally file into our separate BERRIES pocket).
 *  4. Every single one of the 177 item balls and 84 hidden items can be picked up
 *     through the real `FieldObstacleDispatcher.handleFieldAndBgInteraction` path
 *     with `OverworldTrainerSightAndTourController.addOverworldItemToInventory`,
 *     resolves to the exact pocket/code (including TM/HM codes), marks its eventFlag,
 *     and cannot be collected a second time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import overworldItemsJson from '../../public/assets/data/overworld_items.json';
import type { BagInventory, MapData, OverworldItemsDataset } from '../../src/types/game';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import {
  OverworldTrainerSightAndTourController,
  TM_MOVE_CODE_MAP,
} from '../../src/world/OverworldTrainerSightAndTourController';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');
const overworldItems = overworldItemsJson as unknown as OverworldItemsDataset;

/** Same alias table as tests/world/originalMapEventsParity.test.ts. */
const MAP_NAME_ALIASES: Record<string, string> = {
  BillsFamilysHouse: 'goldenrod_bill_house',
  CeruleanGymBadgeSpeechHouse: 'cerulean_badge_house',
  CeruleanTradeSpeechHouse: 'cerulean_trade_house',
  MahoganyMart1F: 'mahogany_mart',
  PewterNidoranSpeechHouse: 'pewter_nidoran_house',
  PewterSnoozeSpeechHouse: 'pewter_snooze_house',
  Route5UndergroundPathEntrance: 'route_5_underground_entrance',
  Route6UndergroundPathEntrance: 'route_6_underground_entrance',
  VermilionDiglettsCaveSpeechHouse: 'vermilion_digletts_house',
  VermilionFishingSpeechHouse: 'vermilion_fishing_house',
  VermilionMagnetTrainSpeechHouse: 'vermilion_magnet_train_house',
  ViridianNicknameSpeechHouse: 'viridian_nickname_house',
};

function asmNameToMapId(asmName: string): string {
  const aliased = MAP_NAME_ALIASES[asmName];
  if (aliased) return aliased;
  return asmName
    .replace(/Pokecenter1F$/g, 'PokeCenter')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/([a-zA-Z])(\d)/g, '$1_$2')
    .replace(/(\d)([A-Z][a-z])/g, '$1_$2')
    .replace(/_b_(\d)/gi, '_b$1')
    .toLowerCase();
}

/** Canonical TM/HM code aliases where our dataset stores the code (e.g. `TM34`) instead of move name (`tm_swagger`). */
const ITEM_ID_ALIASES: Record<string, string> = {
  TM_SWAGGER: 'TM34',
};

function normalizeItemId(raw: string): string {
  const upper = raw.toUpperCase();
  if (ITEM_ID_ALIASES[upper]) return ITEM_ID_ALIASES[upper].toLowerCase();
  return raw.toLowerCase();
}

interface OrigItemBall {
  mapId: string;
  asmName: string;
  x: number;
  y: number;
  item: string;
  qty: number;
  flag: string;
  kind: 'itemball' | 'scripted_ball';
}

interface OrigHiddenItem {
  mapId: string;
  asmName: string;
  x: number;
  y: number;
  item: string;
  flag: string;
}

function parseAllOriginalItems(): {
  rawFileCount: number;
  origBalls: OrigItemBall[];
  origHidden: OrigHiddenItem[];
  starterBallObjects: Array<{ mapId: string; x: number; y: number; flag: string }>;
} {
  const rawFiles = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();

  const origBalls: OrigItemBall[] = [];
  const origHidden: OrigHiddenItem[] = [];
  const starterBallObjects: Array<{ mapId: string; x: number; y: number; flag: string }> = [];

  for (const file of rawFiles) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const mapId = asmNameToMapId(asmName);
    const asm = fs.readFileSync(path.join(RAW_DIR, file), 'utf8');

    for (const line of asm.split(/\r?\n/)) {
      const objM = line.match(
        /^\s*object_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*[A-Z0-9_]+,\s*-?\d+,\s*-?\d+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([A-Z0-9_]+),\s*[^,]+,\s*([A-Za-z0-9_]+),\s*([A-Z0-9_]+)/
      );
      if (objM) {
        const x = Number(objM[1]);
        const y = Number(objM[2]);
        const sprite = objM[3];
        const objectType = objM[4];
        const scriptLabel = objM[5];
        const flag = objM[6];

        if (objectType === 'OBJECTTYPE_ITEMBALL') {
          const sm = asm.match(
            new RegExp(`^${scriptLabel}:\\s*\\r?\\n\\s*itemball\\s+([A-Z0-9_]+)(?:\\s*,\\s*(\\d+))?`, 'm')
          );
          origBalls.push({
            mapId,
            asmName,
            x,
            y,
            item: sm ? sm[1] : 'UNKNOWN',
            qty: sm && sm[2] ? Number(sm[2]) : 1,
            flag,
            kind: 'itemball',
          });
        } else if (sprite === 'SPRITE_POKE_BALL' && objectType === 'OBJECTTYPE_SCRIPT') {
          const sm = asm.match(
            new RegExp(`^${scriptLabel}:\\s*\\r?\\n([\\s\\S]*?)(?=\\r?\\n[A-Za-z0-9_.]+:)`, 'm')
          );
          const body = sm?.[1] ?? '';
          const gm = body.match(/^[ \t]*(?:verbosegiveitem|giveitem)\s+([A-Z0-9_]+)(?:\s*,\s*(\d+))?/m);
          if (gm) {
            origBalls.push({
              mapId,
              asmName,
              x,
              y,
              item: gm[1],
              qty: gm[2] ? Number(gm[2]) : 1,
              flag,
              kind: 'scripted_ball',
            });
          } else {
            starterBallObjects.push({ mapId, x, y, flag });
          }
        }
      }

      const bgM = line.match(/^\s*bg_event\s+(-?\d+),\s*(-?\d+),\s*BGEVENT_ITEM,\s*([A-Za-z0-9_]+)/);
      if (bgM) {
        const x = Number(bgM[1]);
        const y = Number(bgM[2]);
        const label = bgM[3];
        const sm = asm.match(
          new RegExp(`^${label}:\\s*\\r?\\n\\s*hiddenitem\\s+([A-Z0-9_]+)\\s*,\\s*([A-Z0-9_]+)`, 'm')
        );
        origHidden.push({
          mapId,
          asmName,
          x,
          y,
          item: sm ? sm[1] : 'UNKNOWN',
          flag: sm ? sm[2] : 'UNKNOWN',
        });
      }
    }
  }

  return { rawFileCount: rawFiles.length, origBalls, origHidden, starterBallObjects };
}

function parseOriginalItemPockets(): Record<string, string> {
  const attrs = fs.readFileSync(path.join(RAW_DIR, 'data__items__attributes.asm'), 'utf8');
  const out: Record<string, string> = {};
  let current: string | null = null;
  for (const line of attrs.split(/\r?\n/)) {
    const cm = line.match(/^;\s*([A-Z0-9_]+)\s*$/);
    if (cm) current = cm[1];
    const am = line.match(/^\s*item_attribute\s+\d+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([A-Z_]+),/);
    if (am && current) {
      out[current] = am[1];
      current = null;
    }
  }
  return out;
}

function emptyInventory(): BagInventory {
  return {
    balls: {},
    items: {},
    berries: {},
    keyItems: [],
    tms: [],
    badges: [],
    money: 0,
  };
}

function makePickupContext(map: MapData, x: number, y: number, itemMgr: OverworldItemManager) {
  const inventory = emptyInventory();
  const storyFlags = new Set<string>();
  const missionManager = { checkStoryFlags: vi.fn(), markGoalComplete: vi.fn() } as any;
  const dialogues: string[][] = [];
  const ctx = {
    playerName: 'GOLD',
    playerParty: [],
    inventory,
    storyFlags,
    player: { x, y, direction: 'UP' as const },
    mapManager: { getCurrentMap: () => map, checkBgEvent: () => undefined },
    overworldItemManager: itemMgr,
    missionManager,
    openDialogue: (pages: string[], _speaker?: string, onComplete?: () => void) => {
      dialogues.push(pages);
      onComplete?.();
    },
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    removeItemBall: vi.fn(),
    syncMapOverworldItems: vi.fn(),
    refreshItemfinderRadar: vi.fn(),
    isItemfinderActive: () => false,
    addOverworldItemToInventory: (rawItemId: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(
        rawItemId,
        inventory,
        storyFlags,
        missionManager
      ),
  } as any;
  return { ctx, inventory, storyFlags, dialogues };
}

describe('Overworld item balls and hidden items parity across all 362 pokecrystal maps', () => {
  const { rawFileCount, origBalls, origHidden, starterBallObjects } = parseAllOriginalItems();
  const mapCache = new Map<string, MapData>();
  const loadMap = (mapId: string): MapData => {
    let m = mapCache.get(mapId);
    if (!m) {
      m = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8')) as MapData;
      mapCache.set(mapId, m);
    }
    return m;
  };

  it('parses all 362 maps__*.asm snapshots with exact item ball and hidden item counts', () => {
    expect(rawFileCount).toBe(362);
    expect(origBalls.filter((b) => b.kind === 'itemball')).toHaveLength(176);
    expect(origBalls.filter((b) => b.kind === 'scripted_ball')).toHaveLength(1);
    expect(origBalls).toHaveLength(177);
    expect(origHidden).toHaveLength(84);
    expect(starterBallObjects).toHaveLength(3);
    expect(starterBallObjects.every((s) => s.mapId === 'elms_lab')).toBe(true);
    // Original pokecrystal has zero itemball macros with quantity != 1
    expect(origBalls.filter((b) => b.qty !== 1)).toEqual([]);

    expect(overworldItems.itemBalls).toHaveLength(177);
    expect(overworldItems.hiddenItems).toHaveLength(84);
    expect(overworldItems.summary.totalItemBalls).toBe(177);
    expect(overworldItems.summary.totalHiddenItems).toBe(84);
    expect(overworldItems.summary.totalMapsWithItems).toBe(Object.keys(overworldItems.byMap).length);
  });

  it('matches every single item ball (position, itemId, eventFlag, count) against the original', () => {
    const diffs: string[] = [];
    const matchedOurs = new Set<string>();

    for (const orig of origBalls) {
      const list = overworldItems.byMap[orig.mapId]?.itemBalls ?? [];
      const hit = list.find((b) => b.x === orig.x && b.y === orig.y);
      if (!hit) {
        diffs.push(`MISSING ball ${orig.mapId}@${orig.x},${orig.y} (${orig.item}, ${orig.flag})`);
        continue;
      }
      matchedOurs.add(hit.id);
      if (normalizeItemId(orig.item) !== hit.itemId.toLowerCase()) {
        diffs.push(
          `ITEM ball ${orig.mapId}@${orig.x},${orig.y}: orig=${orig.item} ours=${hit.itemId}`
        );
      }
      if (orig.flag !== hit.eventFlag) {
        diffs.push(
          `FLAG ball ${orig.mapId}@${orig.x},${orig.y}: orig=${orig.flag} ours=${hit.eventFlag}`
        );
      }
    }

    for (const b of overworldItems.itemBalls) {
      if (!matchedOurs.has(b.id)) {
        diffs.push(`EXTRA ball ${b.mapId}@${b.x},${b.y} (${b.itemId}, ${b.eventFlag})`);
      }
    }

    expect(diffs).toEqual([]);
  });

  it('matches every single hidden item (position, itemId, eventFlag, count) against the original', () => {
    const diffs: string[] = [];
    const matchedOurs = new Set<string>();

    for (const orig of origHidden) {
      const list = overworldItems.byMap[orig.mapId]?.hiddenItems ?? [];
      const hit = list.find((h) => h.x === orig.x && h.y === orig.y);
      if (!hit) {
        diffs.push(`MISSING hidden ${orig.mapId}@${orig.x},${orig.y} (${orig.item}, ${orig.flag})`);
        continue;
      }
      matchedOurs.add(hit.id);
      if (normalizeItemId(orig.item) !== hit.itemId.toLowerCase()) {
        diffs.push(
          `ITEM hidden ${orig.mapId}@${orig.x},${orig.y}: orig=${orig.item} ours=${hit.itemId}`
        );
      }
      if (orig.flag !== hit.eventFlag) {
        diffs.push(
          `FLAG hidden ${orig.mapId}@${orig.x},${orig.y}: orig=${orig.flag} ours=${hit.eventFlag}`
        );
      }
    }

    for (const h of overworldItems.hiddenItems) {
      if (!matchedOurs.has(h.id)) {
        diffs.push(`EXTRA hidden ${h.mapId}@${h.x},${h.y} (${h.itemId}, ${h.eventFlag})`);
      }
    }

    expect(diffs).toEqual([]);
  });

  it('has zero duplicate flags, zero duplicate coordinates per category, and strictly in-bounds coordinates', () => {
    const flags = new Set<string>();
    const dupFlags: string[] = [];
    const ballCoords = new Set<string>();
    const hiddenCoords = new Set<string>();
    const dupCoords: string[] = [];
    const oob: string[] = [];

    for (const b of overworldItems.itemBalls) {
      if (flags.has(b.eventFlag)) dupFlags.push(b.eventFlag);
      flags.add(b.eventFlag);
      const ck = `${b.mapId}@${b.x},${b.y}`;
      if (ballCoords.has(ck)) dupCoords.push(`ball:${ck}`);
      ballCoords.add(ck);
      const m = loadMap(b.mapId);
      if (b.x < 0 || b.y < 0 || b.x >= m.width || b.y >= m.height) oob.push(`ball:${ck}`);
    }

    for (const h of overworldItems.hiddenItems) {
      if (flags.has(h.eventFlag)) dupFlags.push(h.eventFlag);
      flags.add(h.eventFlag);
      const ck = `${h.mapId}@${h.x},${h.y}`;
      if (hiddenCoords.has(ck)) dupCoords.push(`hidden:${ck}`);
      hiddenCoords.add(ck);
      const m = loadMap(h.mapId);
      if (h.x < 0 || h.y < 0 || h.x >= m.width || h.y >= m.height) oob.push(`hidden:${ck}`);
    }

    expect(dupFlags).toEqual([]);
    expect(dupCoords).toEqual([]);
    expect(oob).toEqual([]);
  });

  it('classifies every unique item pocket as in data__items__attributes.asm (berries use our BERRIES pocket)', () => {
    const origPockets = parseOriginalItemPockets();
    const uniqueIds = [
      ...new Set([
        ...overworldItems.itemBalls.map((b) => b.itemId),
        ...overworldItems.hiddenItems.map((h) => h.itemId),
      ]),
    ].sort();

    const diffs: string[] = [];
    const berryPocketItems: string[] = [];
    const mapToOrigPocket: Record<string, string> = {
      ITEMS: 'ITEM',
      BALLS: 'BALL',
      KEY_ITEMS: 'KEY_ITEM',
      TMS: 'TM_HM',
      BERRIES: 'BERRIES',
    };

    for (const id of uniqueIds) {
      const ours = mapToOrigPocket[OverworldItemManager.resolveItemPocket(id)];
      if (ours === 'TM_HM') continue;
      const orig = origPockets[id.toUpperCase()];
      if (ours === 'BERRIES' && orig === 'ITEM') {
        berryPocketItems.push(id);
        continue;
      }
      if (orig !== ours) {
        diffs.push(`${id}: orig=${orig} ours=${ours}`);
      }
    }

    expect(diffs).toEqual([]);
    // Intentional Unbound-style separate Berries pocket
    expect(berryPocketItems).toEqual(['berry', 'gold_berry', 'mysteryberry', 'psncureberry']);
  });

  it('lets the player pick up every one of the 177 item balls and 84 hidden items via FieldObstacleDispatcher', () => {
    const failures: string[] = [];

    for (const b of overworldItems.itemBalls) {
      const map = loadMap(b.mapId);
      const itemMgr = new OverworldItemManager();
      const { ctx, inventory, storyFlags } = makePickupContext(map, b.x, b.y + 1, itemMgr);

      const first = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, b.x, b.y);
      if (!first) {
        failures.push(`ball ${b.id} not picked up`);
        continue;
      }
      if (!storyFlags.has(b.eventFlag)) failures.push(`ball ${b.id} did not set ${b.eventFlag}`);

      const pocket = OverworldItemManager.resolveItemPocket(b.itemId);
      const norm = b.itemId.toLowerCase().replace(/_/g, '-');
      if (pocket === 'TMS') {
        const expectedCode =
          TM_MOVE_CODE_MAP[b.itemId.toLowerCase()] || b.itemId.toUpperCase().match(/^(TM\d+|HM\d+)/)?.[1];
        if (!expectedCode || !inventory.tms.includes(expectedCode)) {
          failures.push(`ball ${b.id} TM/HM missing expected code ${expectedCode} (got ${inventory.tms})`);
        }
      } else if (pocket === 'BALLS') {
        if ((inventory.balls as Record<string, number>)[norm] !== 1) failures.push(`ball ${b.id} not in balls`);
      } else if (pocket === 'BERRIES') {
        if ((inventory.berries?.[b.itemId] ?? 0) !== 1) failures.push(`ball ${b.id} not in berries`);
      } else if (pocket === 'KEY_ITEMS') {
        if (!inventory.keyItems.includes(b.itemId)) failures.push(`ball ${b.id} not in keyItems`);
      } else {
        if ((inventory.items?.[norm] ?? 0) !== 1) failures.push(`ball ${b.id} not in items`);
      }

      // Second press must not re-collect
      const second = itemMgr.checkItemBall(b.mapId, b.x, b.y, storyFlags);
      if (second) failures.push(`ball ${b.id} re-collected after pickup`);
    }

    for (const h of overworldItems.hiddenItems) {
      const map = loadMap(h.mapId);
      const itemMgr = new OverworldItemManager();
      const { ctx, inventory, storyFlags } = makePickupContext(map, h.x, h.y + 1, itemMgr);
      if (h.mapId === 'cerulean_gym' && h.itemId === 'machine_part') {
        // Original gates the Cerulean Gym Machine Part behind defeating the Route 24 Rocket Grunt
        storyFlags.add('EVENT_DEFEATED_ROUTE24_GRUNT');
      }

      const first = FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, map, h.x, h.y);
      if (!first) {
        failures.push(`hidden ${h.id} not picked up`);
        continue;
      }
      if (!storyFlags.has(h.eventFlag)) failures.push(`hidden ${h.id} did not set ${h.eventFlag}`);

      const pocket = OverworldItemManager.resolveItemPocket(h.itemId);
      const norm = h.itemId.toLowerCase().replace(/_/g, '-');
      if (pocket === 'BALLS') {
        if ((inventory.balls as Record<string, number>)[norm] !== 1) failures.push(`hidden ${h.id} not in balls`);
      } else if (pocket === 'KEY_ITEMS') {
        const hasKey =
          inventory.keyItems.includes(h.itemId) || inventory.keyItems.includes(norm);
        if (!hasKey) failures.push(`hidden ${h.id} not in keyItems`);
      } else {
        if ((inventory.items?.[norm] ?? 0) !== 1) failures.push(`hidden ${h.id} not in items`);
      }

      const second = itemMgr.checkHiddenItemInteraction(h.mapId, h.x, h.y, h.x, h.y + 1, storyFlags);
      if (second) failures.push(`hidden ${h.id} re-collected after pickup`);
    }

    expect(failures).toEqual([]);
  });
});
