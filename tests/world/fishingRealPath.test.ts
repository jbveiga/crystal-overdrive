import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Direction, MapData, PokemonInstance } from '../../src/types/game';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  FISHING_DATA,
  rollFishing,
  type FishingRod,
  type FishingTimeOfDay,
} from '../../src/world/fishingData';
import {
  FISHING_DIALOGUE,
  FISHING_WAIT_MS,
  handleFishingRodUse,
} from '../../src/world/interactions/FishingInteractions';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(ROOT, 'scripts/pokecrystal_raw');
const MAPS_DIR = path.join(ROOT, 'public/assets/data/maps');

const FISH_ASM_PATH = path.join(RAW_DIR, 'data__wild__fish.asm');
const FISH_ENGINE_ASM_PATH = path.join(RAW_DIR, 'engine__events__fish.asm');
const COMMON2_ASM_PATH = path.join(RAW_DIR, 'data__text__common_2.asm');
const MAPS_ASM_PATH = path.join(RAW_DIR, 'data__maps__maps.asm');
const ATTRS_ASM_PATH = path.join(RAW_DIR, 'data__maps__attributes.asm');

const RODS: readonly FishingRod[] = ['old', 'good', 'super'];
const TIMES: readonly FishingTimeOfDay[] = ['MORNING', 'DAY', 'NIGHT'];

const MAP_ID_ALIASES: Record<string, string> = {
  battle_tower_1f: 'battle_tower_lobby',
  bills_familys_house: 'goldenrod_bill_house',
  cerulean_gym_badge_speech_house: 'cerulean_badge_house',
  cerulean_trade_speech_house: 'cerulean_trade_house',
  lav_radio_tower_1f: 'lavender_radio_tower_1f',
  mahogany_mart_1f: 'mahogany_mart',
  pewter_nidoran_speech_house: 'pewter_nidoran_house',
  pewter_snooze_speech_house: 'pewter_snooze_house',
  route_5_underground_path_entrance: 'route_5_underground_entrance',
  route_6_underground_path_entrance: 'route_6_underground_entrance',
  vermilion_digletts_cave_speech_house: 'vermilion_digletts_house',
  vermilion_fishing_speech_house: 'vermilion_fishing_house',
  vermilion_magnet_train_speech_house: 'vermilion_magnet_train_house',
  viridian_nickname_speech_house: 'viridian_nickname_house',
};

function normSpecies(raw: string): string {
  return raw.trim().toLowerCase().replace(/_/g, '');
}

function parseRgbdsPercent(expr: string): number {
  const m = expr.trim().match(/^(\d+)\s*percent(?:\s*\+\s*(\d+))?$/);
  if (!m) throw new Error(`Bad percent expr: ${expr}`);
  return Math.floor((parseInt(m[1], 10) * 255) / 100) + (m[2] ? parseInt(m[2], 10) : 0);
}

interface RawFishEntry {
  upTo: number;
  speciesId?: string;
  level?: number;
  timeGroup?: number;
}

interface RawFishGroup {
  chance: number;
  old: RawFishEntry[];
  good: RawFishEntry[];
  super: RawFishEntry[];
}

interface RawTimeGroup {
  day: { speciesId: string; level: number };
  night: { speciesId: string; level: number };
}

function parseRawFishAsm(content: string): {
  groups: Record<string, RawFishGroup>;
  timeGroups: RawTimeGroup[];
} {
  const lines = content.split(/\r?\n/);
  const defs: Array<{ chance: number; oldL: string; goodL: string; superL: string }> = [];
  const tables = new Map<string, RawFishEntry[]>();
  const timeGroups: RawTimeGroup[] = [];

  let mode: 'none' | 'defs' | 'tables' | 'time' = 'none';
  let labels: string[] = [];
  let entries: RawFishEntry[] = [];

  const flush = () => {
    if (labels.length && entries.length) {
      for (const l of labels) tables.set(l, entries);
      labels = [];
      entries = [];
    }
  };

  for (const raw of lines) {
    const line = raw.split(';')[0].trim();
    if (!line) continue;
    if (line === 'FishGroups:') {
      flush();
      mode = 'defs';
      continue;
    }
    if (line === 'TimeFishGroups:') {
      flush();
      mode = 'time';
      continue;
    }
    if (mode === 'defs') {
      const m = line.match(
        /^fishgroup\s+([^,]+),\s*(\.[A-Za-z0-9_]+),\s*(\.[A-Za-z0-9_]+),\s*(\.[A-Za-z0-9_]+)$/
      );
      if (m) {
        defs.push({ chance: parseRgbdsPercent(m[1]), oldL: m[2], goodL: m[3], superL: m[4] });
        continue;
      }
      if (line.startsWith('.')) mode = 'tables';
      else continue;
    }
    if (mode === 'tables') {
      if (/^\.[A-Za-z0-9_]+:$/.test(line)) {
        if (entries.length) flush();
        labels.push(line.slice(0, -1));
        continue;
      }
      const tm = line.match(/^db\s+([^,]+),\s*time_group\s+(\d+)$/);
      if (tm) {
        entries.push({ upTo: parseRgbdsPercent(tm[1]), timeGroup: parseInt(tm[2], 10) });
        continue;
      }
      const mm = line.match(/^db\s+([^,]+),\s*([A-Za-z0-9_]+),\s*(\d+)$/);
      if (mm) {
        entries.push({
          upTo: parseRgbdsPercent(mm[1]),
          speciesId: normSpecies(mm[2]),
          level: parseInt(mm[3], 10),
        });
        continue;
      }
    }
    if (mode === 'time') {
      const m = line.match(/^db\s+([A-Za-z0-9_]+),\s*(\d+),\s*([A-Za-z0-9_]+),\s*(\d+)$/);
      if (m) {
        timeGroups.push({
          day: { speciesId: normSpecies(m[1]), level: parseInt(m[2], 10) },
          night: { speciesId: normSpecies(m[3]), level: parseInt(m[4], 10) },
        });
      }
    }
  }
  flush();

  const groups: Record<string, RawFishGroup> = {};
  for (const d of defs) {
    const key = d.oldL
      .replace(/^\./, '')
      .replace(/_Old$/, '')
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
      .toLowerCase();
    groups[key] = {
      chance: d.chance,
      old: tables.get(d.oldL)!,
      good: tables.get(d.goodL)!,
      super: tables.get(d.superL)!,
    };
  }
  return { groups, timeGroups };
}

function parseRawTextBlock(content: string, label: string): string {
  const re = new RegExp(`${label}::\\r?\\n([\\s\\S]*?)\\r?\\n\\tprompt`);
  const match = content.match(re);
  if (!match) throw new Error(`Missing text label ${label}`);
  const parts: string[] = [];
  for (const line of match[1].split(/\r?\n/)) {
    const m = line.match(/^\t(?:text|line|cont)\s+"(.*)"$/);
    if (m) parts.push(m[1]);
  }
  return parts.join(' ');
}

function findWaterSpot(map: MapData): { x: number; y: number; dir: Direction } {
  const dirs: Array<[Direction, number, number]> = [
    ['UP', 0, -1],
    ['DOWN', 0, 1],
    ['LEFT', -1, 0],
    ['RIGHT', 1, 0],
  ];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.collisionGrid[y * map.width + x];
      if (tile !== 0 && tile !== 2) continue;
      for (const [dir, dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < map.width && ny >= 0 && ny < map.height) {
          if (map.collisionGrid[ny * map.width + nx] === 3) {
            return { x, y, dir };
          }
        }
      }
    }
  }
  throw new Error(`No walkable tile facing water found on map ${map.id}`);
}

function oppositeDir(dir: Direction): Direction {
  if (dir === 'UP') return 'DOWN';
  if (dir === 'DOWN') return 'UP';
  if (dir === 'LEFT') return 'RIGHT';
  return 'LEFT';
}

describe('Fishing canonical verification & real player input path', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  let inventory: BagInventory;
  let party: PokemonInstance[];
  let keyListeners: Array<(e: KeyboardEvent) => void>;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
    hud.setTextSpeed('INSTANT');
    party = [PokemonFactory.create('totodile', 12)];
    inventory = {
      money: 3000,
      badges: [],
      balls: { 'poke-ball': 5 },
      items: {},
      keyItems: ['old_rod', 'good_rod', 'super_rod'],
      tms: [],
      berries: {},
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches engine/events/fish.asm comparison logic and data/text/common_2.asm strings verbatim', () => {
    const fishEngineAsm = fs.readFileSync(FISH_ENGINE_ASM_PATH, 'utf8');
    // Bite check: cp [hl] / jr nc, .no_bite  => hit when biteRoll < chance
    expect(fishEngineAsm).toMatch(/call Random\s+cp \[hl\]\s+jr nc, \.no_bite/);
    // Entry check: cp [hl] / jr z, .ok / jr c, .ok  => select when roll <= upTo
    expect(fishEngineAsm).toMatch(/cp \[hl\]\s+jr z, \.ok\s+jr c, \.ok/);
    // Time-of-day check: cp NITE_F / jr c, .time_species  => MORNING/DAY use day, NIGHT uses night
    expect(fishEngineAsm).toMatch(/cp NITE_F\s+jr c, \.time_species/);

    const common2 = fs.readFileSync(COMMON2_ASM_PATH, 'utf8');
    expect(FISHING_DIALOGUE.BITE).toBe(parseRawTextBlock(common2, '_RodBiteText'));
    expect(FISHING_DIALOGUE.NO_BITE).toBe(parseRawTextBlock(common2, '_RodNothingText'));
    expect(FISHING_DIALOGUE.NOTHING_HERE).toBe(parseRawTextBlock(common2, '_UnusedNothingHereText'));
  });

  it('dataset parity: every map in data__wild__fish.asm / maps.asm matches species and levels per rod and time', () => {
    const rawFish = parseRawFishAsm(fs.readFileSync(FISH_ASM_PATH, 'utf8'));
    const mapsAsm = fs.readFileSync(MAPS_ASM_PATH, 'utf8');
    const attrsAsm = fs.readFileSync(ATTRS_ASM_PATH, 'utf8');
    const availableMaps = new Set(
      fs
        .readdirSync(MAPS_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => f.replace(/\.json$/, ''))
    );

    const nameToId = new Map<string, string>();
    for (const m of attrsAsm.matchAll(/^\s*map_attributes\s+([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)/gm)) {
      nameToId.set(m[1], m[2].toLowerCase());
    }

    const expectedMapGroups = new Map<string, string>();
    for (const m of mapsAsm.matchAll(/^\s*map\s+([A-Za-z0-9_]+),.*?(FISHGROUP_[A-Z0-9_]+)\s*$/gm)) {
      const asmId = nameToId.get(m[1]);
      if (!asmId) continue;
      const groupKey = m[2].replace(/^FISHGROUP_/, '').toLowerCase();
      let ourId: string | null = null;
      if (availableMaps.has(asmId)) ourId = asmId;
      else if (MAP_ID_ALIASES[asmId] && availableMaps.has(MAP_ID_ALIASES[asmId])) ourId = MAP_ID_ALIASES[asmId];
      else {
        const pc = asmId.replace(/_pokecenter_1f$/, '_poke_center');
        if (pc !== asmId && availableMaps.has(pc)) ourId = pc;
      }
      if (ourId) expectedMapGroups.set(ourId, groupKey);
    }

    expect(Object.keys(FISHING_DATA.maps).sort()).toEqual([...expectedMapGroups.keys()].sort());
    expect(expectedMapGroups.size).toBeGreaterThan(300);

    const resolveRaw = (entry: RawFishEntry, tod: FishingTimeOfDay) => {
      if (entry.timeGroup !== undefined) {
        const tg = rawFish.timeGroups[entry.timeGroup];
        return tod === 'NIGHT' ? tg.night : tg.day;
      }
      return { speciesId: entry.speciesId!, level: entry.level! };
    };

    for (const [mapId, groupKey] of expectedMapGroups.entries()) {
      expect(FISHING_DATA.maps[mapId], mapId).toBe(groupKey);
      if (groupKey === 'none') {
        for (const rod of RODS) {
          for (const tod of TIMES) {
            expect(rollFishing(mapId, rod, 0, tod, 0), `${mapId}.${rod}.${tod}`).toBeNull();
          }
        }
        continue;
      }

      const rawGroup = rawFish.groups[groupKey];
      expect(rawGroup, `rawGroup ${groupKey} for ${mapId}`).toBeDefined();

      // Verify bite boundary matches original cp [hl] / jr nc, .no_bite
      expect(rollFishing(mapId, 'old', 0, 'DAY', rawGroup.chance), `${mapId} no-bite at ${rawGroup.chance}`).toBeNull();
      expect(rollFishing(mapId, 'old', 0, 'DAY', rawGroup.chance - 1), `${mapId} bite at ${rawGroup.chance - 1}`).not.toBeNull();

      for (const rod of RODS) {
        let lower = 0;
        for (const entry of rawGroup[rod]) {
          for (const tod of TIMES) {
            const expected = resolveRaw(entry, tod);
            expect(rollFishing(mapId, rod, lower, tod, 0), `${mapId}.${rod}@${lower}/${tod}`).toEqual(expected);
            expect(rollFishing(mapId, rod, entry.upTo, tod, 0), `${mapId}.${rod}@${entry.upTo}/${tod}`).toEqual(expected);
          }
          lower = entry.upTo + 1;
        }
      }
    }

    // Verify Qwilfish swarm swaps only FISHGROUP_QWILFISH to qwilfish_swarm
    const qwilfishMap = [...expectedMapGroups.entries()].find(([, g]) => g === 'qwilfish')?.[0];
    expect(qwilfishMap).toBeDefined();
    expect(rollFishing(qwilfishMap!, 'old', 255, 'DAY', 0, true)).toEqual({
      speciesId: 'qwilfish',
      level: 5,
    });
    expect(rollFishing(qwilfishMap!, 'old', 255, 'DAY', 0, false)).toEqual({
      speciesId: 'tentacool',
      level: 10,
    });
  });

  it('proves all 3 rods via real Bag DOM + Enter key across 10 fishable groups + none map, including time of day and no-bite', () => {
    const rawFish = parseRawFishAsm(fs.readFileSync(FISH_ASM_PATH, 'utf8'));
    const representativeMaps = [
      'cherrygrove_city', // shore (time_group 0/1: Corsola day vs Staryu night)
      'cinnabar_island', // ocean
      'dark_cave_blackthorn_entrance', // lake
      'blackthorn_city', // pond
      'dragons_den_b1f', // dratini
      'fuchsia_city', // gyarados
      'route_32', // qwilfish
      'route_12', // qwilfish_no_swarm
      'route_45', // dratini_2
      'whirl_island_b2f', // whirl_islands
      'celadon_city', // none
    ];

    const pressA = () => {
      const ev = {
        key: 'Enter',
        code: 'Enter',
        repeat: false,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
        target: doc.body,
      } as unknown as KeyboardEvent;
      for (const l of [...keyListeners]) l(ev);
    };

    const bagUI = new BagAndMartUI('modal-container', inventory, party);

    for (const mapId of representativeMaps) {
      const map: MapData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8'));
      const groupKey = FISHING_DATA.maps[mapId];
      const spot = findWaterSpot(map);
      const player = { x: spot.x, y: spot.y, direction: spot.dir };
      const triggerBattle = vi.fn(async () => {});
      const scheduled: Array<{ fn: () => void; ms: number }> = [];

      let currentTod: FishingTimeOfDay = 'DAY';
      let nextBiteRoll = 0;
      let nextTableRoll = 255;

      bagUI.setOnUseFishingRod((rod) => {
        let calls = 0;
        handleFishingRodUse(
          rod,
          {
            player,
            currentMap: map,
            getTimeOfDay: () => currentTod,
            openDialogue: (pages, speaker, onComplete) => hud.openDialogue(pages, speaker, onComplete),
            triggerBattle,
          },
          {
            rng: () => (calls++ === 0 ? nextBiteRoll : nextTableRoll) / 256,
            schedule: (fn, ms) => scheduled.push({ fn, ms }),
          }
        );
      });

      const castViaBagDom = (rod: FishingRod) => {
        bagUI.open('ITEMS');
        const btn = doc
          .getElementById('bag-modal')!
          .querySelectorAll('.use-fishing-rod-btn')
          .find((b) => b.getAttribute('data-rod') === rod);
        expect(btn, `${mapId} button for ${rod}`).toBeDefined();
        btn!.click();
      };

      // Facing water, test all 3 rods
      for (const rod of RODS) {
        // 1. No-bite case (biteRoll = 128)
        triggerBattle.mockClear();
        scheduled.length = 0;
        nextBiteRoll = 128;
        nextTableRoll = 255;
        currentTod = 'DAY';
        castViaBagDom(rod);
        expect(scheduled, `${mapId}.${rod} wait scheduled`).toHaveLength(1);
        expect(scheduled[0].ms).toBe(FISHING_WAIT_MS);
        scheduled[0].fn();
        expect(doc.getElementById('dialogue-text')?.innerText, `${mapId}.${rod} no-bite`).toBe(
          'Not even a nibble!'
        );
        pressA();
        expect(hud.isDialogueOpen()).toBe(false);
        expect(triggerBattle).not.toHaveBeenCalled();

        // 2. Bite case across MORNING, DAY, NIGHT (or no-bite on 'none' map)
        for (const tod of TIMES) {
          triggerBattle.mockClear();
          scheduled.length = 0;
          nextBiteRoll = 127;
          // Use byte 243 to hit time_group on Good Rod (100% slot) and final entry on Old/Super
          nextTableRoll = 243;
          currentTod = tod;

          castViaBagDom(rod);
          expect(scheduled).toHaveLength(1);
          scheduled[0].fn();

          if (groupKey === 'none') {
            expect(doc.getElementById('dialogue-text')?.innerText, `${mapId}.${rod}.${tod}`).toBe(
              'Not even a nibble!'
            );
            pressA();
            expect(triggerBattle).not.toHaveBeenCalled();
          } else {
            expect(doc.getElementById('dialogue-text')?.innerText, `${mapId}.${rod}.${tod}`).toBe(
              'Oh! A bite!'
            );
            pressA();
            expect(triggerBattle, `${mapId}.${rod}.${tod} battle started`).toHaveBeenCalledTimes(1);

            const [wildMon, opts] = triggerBattle.mock.calls[0] as unknown as [
              PokemonInstance,
              { isRoamer?: boolean; isFishing?: boolean }
            ];
            const rawEntries = rawFish.groups[groupKey][rod];
            const picked = rawEntries.find((e) => nextTableRoll <= e.upTo)!;
            const expected =
              picked.timeGroup !== undefined
                ? tod === 'NIGHT'
                  ? rawFish.timeGroups[picked.timeGroup].night
                  : rawFish.timeGroups[picked.timeGroup].day
                : { speciesId: picked.speciesId!, level: picked.level! };

            expect(wildMon.speciesId, `${mapId}.${rod}.${tod} species`).toBe(expected.speciesId);
            expect(wildMon.level, `${mapId}.${rod}.${tod} level`).toBe(expected.level);
            expect(opts).toEqual({ isRoamer: false, isFishing: true });
          }
        }
      }

      // 3. Turned away from water on a real map -> immediate "Looks like there's nothing here."
      const awayDir = oppositeDir(spot.dir);
      const ax = spot.x + (awayDir === 'LEFT' ? -1 : awayDir === 'RIGHT' ? 1 : 0);
      const ay = spot.y + (awayDir === 'UP' ? -1 : awayDir === 'DOWN' ? 1 : 0);
      const awayIsWater =
        ax >= 0 && ax < map.width && ay >= 0 && ay < map.height && map.collisionGrid[ay * map.width + ax] === 3;
      if (!awayIsWater) {
        triggerBattle.mockClear();
        scheduled.length = 0;
        player.direction = awayDir;
        castViaBagDom('old');
        expect(scheduled).toHaveLength(0);
        expect(doc.getElementById('dialogue-text')?.innerText, `${mapId} facing away`).toBe(
          "Looks like there's nothing here."
        );
        pressA();
        expect(triggerBattle).not.toHaveBeenCalled();
      }
    }
  });
});
