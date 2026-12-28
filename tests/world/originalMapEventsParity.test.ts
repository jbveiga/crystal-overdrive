import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap } from '../../src/world/npcData';
import overworldItemsJson from '../../public/assets/data/overworld_items.json';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { MapManager } from '../../src/world/MapManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import type { MapData, OverworldItemsDataset } from '../../src/types/game';
import baselineJson from './originalMapEventsBaseline.json';
import { SKIPPED_EVENTS } from './originalMapEventsSkips';

const skipped = new Set(SKIPPED_EVENTS.flatMap((s) => s.keys.map((k) => `${s.mapId}|${k}`)));
/** Filled while diffing: skip entries that exist in the original and are absent from our data. */
const usedSkips = new Set<string>();

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const overworldItems = overworldItemsJson as unknown as OverworldItemsDataset;

/** Same alias table as tests/world/originalMapCoverage.test.ts. */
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

type OrigObjKind = 'itemball' | 'fruit_tree' | 'npc';
type OrigBgKind = 'hidden_item' | 'bg';

interface MapEventDiff {
  missing: string[];
  extra: string[];
}

function parseAsmEvents(asmText: string): {
  objectEvents: Array<{ x: number; y: number; kind: OrigObjKind }>;
  bgEvents: Array<{ x: number; y: number; kind: OrigBgKind }>;
} {
  const objectEvents: Array<{ x: number; y: number; kind: OrigObjKind }> = [];
  const bgEvents: Array<{ x: number; y: number; kind: OrigBgKind }> = [];

  for (const line of asmText.split(/\r?\n/)) {
    const objMatch = line.match(
      /^\s*object_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*[A-Z0-9_]+,\s*-?\d+,\s*-?\d+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([A-Z0-9_]+),\s*[^,]+,\s*([A-Za-z0-9_]+),/
    );
    if (objMatch) {
      const x = Number(objMatch[1]);
      const y = Number(objMatch[2]);
      const sprite = objMatch[3];
      const objectType = objMatch[4];
      const scriptLabel = objMatch[5];
      const isScriptedGiveItemBall =
        sprite === 'SPRITE_POKE_BALL' &&
        objectType === 'OBJECTTYPE_SCRIPT' &&
        (() => {
          const m = asmText.match(new RegExp(`^${scriptLabel}:\\s*\\r?\\n([\\s\\S]*?)(?=\\r?\\n[A-Za-z0-9_]+:)`, 'm'));
          return Boolean(m && /^\s*(?:verbosegiveitem|giveitem)\s+[A-Z0-9_]+/m.test(m[1]));
        })();
      const kind: OrigObjKind =
        objectType === 'OBJECTTYPE_ITEMBALL' || isScriptedGiveItemBall
          ? 'itemball'
          : sprite === 'SPRITE_FRUIT_TREE'
            ? 'fruit_tree'
            : 'npc';
      objectEvents.push({ x, y, kind });
      continue;
    }

    const bgMatch = line.match(/^\s*bg_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*(\S+)/);
    if (bgMatch) {
      const x = Number(bgMatch[1]);
      const y = Number(bgMatch[2]);
      const bgType = bgMatch[3];
      const kind: OrigBgKind = bgType === 'BGEVENT_ITEM' ? 'hidden_item' : 'bg';
      bgEvents.push({ x, y, kind });
    }
  }

  return { objectEvents, bgEvents };
}

function collectEventDiffsByMap(): {
  rawFileCount: number;
  diffsByMap: Record<string, MapEventDiff>;
} {
  const rawFiles = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();

  const diffsByMap: Record<string, MapEventDiff> = {};

  for (const file of rawFiles) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const mapId = asmNameToMapId(asmName);
    const mapPath = path.join(MAPS_DIR, `${mapId}.json`);
    if (!fs.existsSync(mapPath)) continue;

    const asmText = fs.readFileSync(path.join(RAW_DIR, file), 'utf8');
    const orig = parseAsmEvents(asmText);
    const mapData = JSON.parse(fs.readFileSync(mapPath, 'utf8')) as MapData;

    const origKeys = new Set<string>();
    for (const e of orig.objectEvents) origKeys.add(`obj:${e.kind}@${e.x},${e.y}`);
    for (const e of orig.bgEvents) origKeys.add(`bg:${e.kind}@${e.x},${e.y}`);

    const ourKeys = new Set<string>();
    const mapItems = overworldItems.byMap[mapId];
    for (const b of mapItems?.itemBalls ?? []) ourKeys.add(`obj:itemball@${b.x},${b.y}`);
    for (const t of mapItems?.fruitTrees ?? []) ourKeys.add(`obj:fruit_tree@${t.x},${t.y}`);
    for (const h of mapItems?.hiddenItems ?? []) ourKeys.add(`bg:hidden_item@${h.x},${h.y}`);
    for (const n of npcsByMap[mapId] ?? []) ourKeys.add(`obj:npc@${n.x},${n.y}`);
    for (const bg of mapData.bgEvents ?? []) ourKeys.add(`bg:bg@${bg.x},${bg.y}`);

    const missing = [...origKeys]
      .filter((k) => !ourKeys.has(k))
      .filter((k) => {
        if (!skipped.has(`${mapId}|${k}`)) return true;
        usedSkips.add(`${mapId}|${k}`);
        return false;
      })
      .sort();
    const extra = [...ourKeys].filter((k) => !origKeys.has(k)).sort();
    if (missing.length > 0 || extra.length > 0) {
      diffsByMap[mapId] = { missing, extra };
    }
  }

  return { rawFileCount: rawFiles.length, diffsByMap };
}

describe('Original pokecrystal object_events and bg_events parity (362 maps)', () => {
  const { rawFileCount, diffsByMap } = collectEventDiffsByMap();

  it('covers all 362 local maps__*.asm snapshots with lossless event parsing', () => {
    expect(rawFileCount).toBe(362);
    // 2 game maps (battle_tower_lobby, lavender_radio_tower_1f) have no matching alias in raw snapshot.
    const gameMapCount = fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).length;
    expect(gameMapCount).toBe(364);
  });

  it('matches the explicit baseline of position+type differences across all 362 maps', () => {
    expect(diffsByMap).toEqual(baselineJson);
  });

  it('skips only original entries that we really do not have, each with a reason', () => {
    expect([...skipped].filter((k) => !usedSkips.has(k))).toEqual([]);
    for (const s of SKIPPED_EVENTS) expect(s.reason).toMatch(/^(Hardware|Time|Event): /);
  });

  it('has 0 hidden item differences on the 4 fixed maps and 0 extra/missing fruit trees globally', () => {
    for (const mapId of ['ice_path_b1f', 'ice_path_b2f_blackthorn_side', 'tin_tower_4f', 'tin_tower_5f']) {
      const diff = diffsByMap[mapId];
      expect(diff?.missing.filter((k) => k.startsWith('bg:hidden_item@')) ?? []).toEqual([]);
      expect(diff?.extra.filter((k) => k.startsWith('bg:hidden_item@')) ?? []).toEqual([]);
    }

    for (const [mapId, diff] of Object.entries(diffsByMap)) {
      expect(
        diff.missing.filter((k) => k.startsWith('obj:fruit_tree@')),
        `Unexpected missing fruit tree on ${mapId}`
      ).toEqual([]);
      expect(
        diff.extra.filter((k) => k.startsWith('obj:fruit_tree@')),
        `Unexpected extra fruit tree on ${mapId}`
      ).toEqual([]);
    }
  });

  it('keeps every fixed sign and hidden item reachable and triggerable via player interaction', () => {
    const fixedHidden: Array<{ mapId: string; x: number; y: number; itemId: string }> = [
      { mapId: 'ice_path_b1f', x: 17, y: 30, itemId: 'max_potion' },
      { mapId: 'ice_path_b2f_blackthorn_side', x: 2, y: 10, itemId: 'ice_heal' },
      { mapId: 'tin_tower_4f', x: 11, y: 6, itemId: 'max_potion' },
      { mapId: 'tin_tower_5f', x: 16, y: 14, itemId: 'full_restore' },
      { mapId: 'tin_tower_5f', x: 3, y: 15, itemId: 'carbos' },
    ];

    const itemMgr = new OverworldItemManager();
    for (const h of fixedHidden) {
      const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${h.mapId}.json`), 'utf8')) as MapData;
      expect(h.x >= 0 && h.x < mapData.width && h.y >= 0 && h.y < mapData.height).toBe(true);
      const found = itemMgr.checkHiddenItem(h.mapId, h.x, h.y);
      expect(found?.itemId).toBe(h.itemId);
    }

    const fixedSigns: Array<{ mapId: string; x: number; y: number; expectText: string }> = [
      { mapId: 'pallet_town', x: 7, y: 9, expectText: 'PALLET TOWN' },
      { mapId: 'pallet_town', x: 3, y: 5, expectText: "RED'S HOUSE" },
      { mapId: 'pallet_town', x: 13, y: 13, expectText: 'OAK #MON RESEARCH LAB' },
      { mapId: 'pallet_town', x: 11, y: 5, expectText: "BLUE'S HOUSE" },
      { mapId: 'cinnabar_island', x: 12, y: 11, expectText: '#MON CENTER' },
      { mapId: 'cinnabar_island', x: 9, y: 11, expectText: 'CINNABAR GYM' },
      { mapId: 'cinnabar_island', x: 7, y: 7, expectText: 'CINNABAR ISLAND' },
      { mapId: 'azalea_town', x: 16, y: 9, expectText: '#MON CENTER' },
      { mapId: 'azalea_town', x: 22, y: 5, expectText: '#MON MART' },
      { mapId: 'route_1', x: 7, y: 27, expectText: 'ROUTE 1' },
      { mapId: 'route_2', x: 7, y: 51, expectText: 'ROUTE 2' },
      { mapId: 'route_2', x: 11, y: 9, expectText: "DIGLETT'S CAVE" },
      { mapId: 'route_10_north', x: 5, y: 11, expectText: 'KANTO POWER PLANT' },
      { mapId: 'route_10_north', x: 12, y: 1, expectText: '#MON CENTER' },
    ];

    for (const s of fixedSigns) {
      const mapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${s.mapId}.json`), 'utf8')) as MapData;
      const mapManager = new MapManager();
      mapManager.registerMap(mapData);
      mapManager.setCurrentMap(s.mapId);
      let openedPages: string[] | null = null;
      const handled = FieldObstacleDispatcher.handleFieldAndBgInteraction(
        {
          player: { x: s.x, y: s.y + 1, direction: 'UP' },
          mapManager,
          storyFlags: new Set(),
          playerParty: [],
          openDialogue: (pages: string[]) => {
            openedPages = pages;
          },
        } as any,
        mapData,
        s.x,
        s.y
      );
      expect(handled, `Sign ${s.mapId}@${s.x},${s.y} was not handled`).toBe(true);
      expect(openedPages?.join(' '), `Sign ${s.mapId}@${s.x},${s.y} text`).toContain(s.expectText);
    }
  });
});
