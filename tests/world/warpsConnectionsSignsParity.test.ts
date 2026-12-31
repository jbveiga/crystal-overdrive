import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import type { MapData } from '../../src/types/game';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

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

function normText(s: string): string {
  return (s || '')
    .replace(/#-/g, 'poke')
    .replace(/#MON/gi, 'pokemon')
    .replace(/POK[eé]MON/gi, 'pokemon')
    .replace(/POKé/gi, 'poke')
    .replace(/#GEAR/gi, 'pokegear')
    .replace(/#DEX/gi, 'pokedex')
    .replace(/#BALL/gi, 'pokeball')
    .replace(/<PLAYER>/gi, 'gold')
    .replace(/<RIVAL>/gi, 'silver')
    .replace(/([a-z])-\s+([a-z])/gi, '$1$2')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim()
    .toLowerCase();
}

function getAsmLabelLines(asmLines: string[], label: string): string[] | null {
  const esc = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startRe = new RegExp(`^${esc}:\\s*$`);
  const i = asmLines.findIndex((l) => startRe.test(l));
  if (i < 0) return null;
  const out: string[] = [];
  for (let j = i + 1; j < asmLines.length; j++) {
    if (/^[A-Za-z0-9_]+:\s*$/.test(asmLines[j])) break;
    out.push(asmLines[j]);
  }
  return out;
}

function extractAsmText(asmLines: string[], label: string): string | null {
  const rawLines = getAsmLabelLines(asmLines, label);
  if (!rawLines) return null;
  // Standard international Crystal uses the else branch of if DEF(_CRYSTAL_AU).
  const lines = rawLines.join('\n').replace(/if DEF\(_CRYSTAL_AU\)[\s\S]*?\nelse\n/g, '').split('\n');
  const parts: string[] = [];
  for (const l of lines) {
    const m = l.match(/^\s*(?:text|line|cont|para|next)\s+"([^"]*)"/);
    if (m) parts.push(m[1]);
    if (/^\s*(?:done|prompt|text_end)\b/.test(l)) break;
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

interface OrigWarp {
  x: number;
  y: number;
  targetConst: string;
  targetAsm: string | null;
  targetMapId: string;
  warpId: number;
}

interface OrigConnection {
  mapId: string;
  offsetBlocks: number;
}

interface OrigSign {
  x: number;
  y: number;
  type: string;
  label: string;
}

function loadOriginalWorld() {
  const attrsText = fs.readFileSync(path.join(RAW_DIR, 'data__maps__attributes.asm'), 'utf8');
  const mapIdConstToAsm = new Map<string, string>();
  const connectionsByAsm = new Map<string, Partial<Record<'NORTH' | 'SOUTH' | 'WEST' | 'EAST', OrigConnection>>>();

  let curAsm: string | null = null;
  for (const line of attrsText.split(/\r?\n/)) {
    const ma = line.match(/^\s*map_attributes\s+([A-Za-z0-9_]+),\s*([A-Z0-9_]+),/);
    if (ma) {
      curAsm = ma[1];
      mapIdConstToAsm.set(ma[2], curAsm);
      if (!connectionsByAsm.has(curAsm)) connectionsByAsm.set(curAsm, {});
      continue;
    }
    const conn = line.match(/^\s*connection\s+(north|south|west|east),\s*([A-Za-z0-9_]+),\s*([A-Z0-9_]+),\s*(-?\d+)/);
    if (conn && curAsm) {
      const dir = conn[1].toUpperCase() as 'NORTH' | 'SOUTH' | 'WEST' | 'EAST';
      connectionsByAsm.get(curAsm)![dir] = {
        mapId: asmNameToMapId(conn[2]),
        offsetBlocks: parseInt(conn[4], 10),
      };
    }
  }

  const rawFiles = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();

  const warpsByAsm = new Map<string, OrigWarp[]>();
  const signsByAsm = new Map<string, OrigSign[]>();
  const linesByAsm = new Map<string, string[]>();

  for (const file of rawFiles) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split(/\r?\n/);
    linesByAsm.set(asmName, lines);

    const warps: OrigWarp[] = [];
    const signs: OrigSign[] = [];
    for (const line of lines) {
      const wm = line.match(/^\s*warp_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*(-?\d+)/);
      if (wm) {
        const targetConst = wm[3];
        const targetAsm = mapIdConstToAsm.get(targetConst) ?? null;
        warps.push({
          x: parseInt(wm[1], 10),
          y: parseInt(wm[2], 10),
          targetConst,
          targetAsm,
          targetMapId: targetAsm ? asmNameToMapId(targetAsm) : targetConst.toLowerCase(),
          warpId: parseInt(wm[4], 10),
        });
        continue;
      }
      const bm = line.match(/^\s*bg_event\s+(-?\d+),\s*(-?\d+),\s*([A-Z0-9_]+),\s*(\S+)/);
      if (bm && bm[3] !== 'BGEVENT_ITEM') {
        signs.push({
          x: parseInt(bm[1], 10),
          y: parseInt(bm[2], 10),
          type: bm[3],
          label: bm[4],
        });
      }
    }
    warpsByAsm.set(asmName, warps);
    signsByAsm.set(asmName, signs);
  }

  return { rawFiles, connectionsByAsm, warpsByAsm, signsByAsm, linesByAsm };
}

function loadOurMaps(): Map<string, MapData> {
  const out = new Map<string, MapData>();
  for (const file of fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const id = file.slice(0, -'.json'.length);
    out.set(id, JSON.parse(fs.readFileSync(path.join(MAPS_DIR, file), 'utf8')) as MapData);
  }
  return out;
}

/**
 * Known missing connections (intentionally separated by gates/Ilex Forest in gameplay).
 * Tracked under "Extras to confirm" in the audit report / OPEN_ITEMS.md.
 */
const EXPECTED_MISSING_CONNECTIONS = [
  'azalea_town.WEST->route_34',
  'route_31.WEST->violet_city',
  'route_34.EAST->azalea_town',
  'violet_city.EAST->route_31',
];

/**
 * Known warp target mismatches pinned so no new target drift can occur.
 * Includes contradicting existing tests (Ruins of Alph chambers, Goldenrod Underground)
 * and renamed maps (battle_tower_lobby, lavender_radio_tower_1f) plus FastShip1F gangplank.
 */
const EXPECTED_WRONG_WARP_TARGETS = [
  'battle_tower_outside@8,9:battle_tower_lobby!=battle_tower_1f',
  'battle_tower_outside@9,9:battle_tower_lobby!=battle_tower_1f',
  'fast_ship_1f@25,1:vermilion_port!=fast_ship_1f',
  'goldenrod_city@11,29:goldenrod_underground!=goldenrod_underground_switch_room_entrances',
  'goldenrod_city@9,5:goldenrod_underground!=goldenrod_underground_switch_room_entrances',
  'goldenrod_underground@18,6:goldenrod_underground_switch_room_entrances!=goldenrod_underground',
  'goldenrod_underground@3,2:goldenrod_city!=goldenrod_underground_switch_room_entrances',
  'goldenrod_underground@3,34:goldenrod_city!=goldenrod_underground_switch_room_entrances',
  'lavender_town@14,5:lavender_radio_tower_1f!=lav_radio_tower_1f',
  'ruins_of_alph_outside@16,33:ruins_of_alph_ho_oh_chamber!=ruins_of_alph_aerodactyl_chamber',
  'ruins_of_alph_outside@2,17:ruins_of_alph_omanyte_chamber!=ruins_of_alph_ho_oh_chamber',
  'ruins_of_alph_outside@2,29:ruins_of_alph_aerodactyl_chamber!=ruins_of_alph_omanyte_chamber',
  'union_cave_b1f@3,3:union_cave_1f!=ruins_of_alph_outside',
  'union_cave_b1f@7,19:ruins_of_alph_outside!=union_cave_1f',
];

/**
 * Signs fixed to match original pokecrystal verbatim in this audit.
 */
const FIXED_SIGN_CHECKS: Array<{ mapId: string; x: number; y: number; contains: string }> = [
  { mapId: 'route_35', x: 11, y: 31, contains: 'ROUTE 35' },
  { mapId: 'route_36', x: 29, y: 1, contains: 'Use DIG to return to the entrance' },
  { mapId: 'route_36', x: 21, y: 7, contains: 'stats vary--even within the same species' },
  { mapId: 'route_38', x: 5, y: 13, contains: 'Press the B Button during evolution' },
  { mapId: 'national_park', x: 27, y: 31, contains: "WARDEN'S OFFICE" },
  { mapId: 'national_park', x: 12, y: 4, contains: 'Print out MAIL by opening it' },
  { mapId: 'kurts_house', x: 4, y: 1, contains: "forest's protector" },
  { mapId: 'ruins_of_alph_aerodactyl_chamber', x: 4, y: 2, contains: 'saw-like fangs' },
  { mapId: 'ruins_of_alph_ho_oh_chamber', x: 4, y: 2, contains: 'rainbow-colored wings' },
  { mapId: 'ruins_of_alph_omanyte_chamber', x: 4, y: 2, contains: 'ten tentacles' },
  { mapId: 'azalea_town', x: 3, y: 9, contains: 'Enter through the gate' },
  { mapId: 'celadon_city', x: 19, y: 21, contains: 'The Playground for Everybody' },
  { mapId: 'ruins_of_alph_outside', x: 12, y: 16, contains: 'VISITORS WELCOME' },
  { mapId: 'ruins_of_alph_research_center', x: 3, y: 4, contains: 'Exploration Year 10' },
  { mapId: 'route_34', x: 10, y: 13, contains: 'LET US RAISE YOUR POKéMON FOR YOU' },
  { mapId: 'cianwood_city', x: 19, y: 47, contains: 'We Await Your Medicinal Queries' },
  { mapId: 'ecruteak_city', x: 2, y: 10, contains: 'Please stay away, as it is unsafe' },
];

describe('Dataset-wide parity: warps, connections, and signs vs pokecrystal_raw (362 maps)', () => {
  const orig = loadOriginalWorld();
  const ourMaps = loadOurMaps();

  it('matches all edge connections and offsets (orig offset * 2 tiles) with zero unexpected drift', () => {
    const missing: string[] = [];
    const extra: string[] = [];
    const wrongTarget: string[] = [];
    const wrongOffset: string[] = [];

    for (const file of orig.rawFiles) {
      const asmName = file.slice('maps__'.length, -'.asm'.length);
      const mapId = asmNameToMapId(asmName);
      const our = ourMaps.get(mapId);
      if (!our) continue;
      const oc = orig.connectionsByAsm.get(asmName) ?? {};
      const uc = our.connections ?? {};

      for (const dir of ['NORTH', 'SOUTH', 'WEST', 'EAST'] as const) {
        const o = oc[dir];
        const u = uc[dir];
        if (o && !u) {
          missing.push(`${mapId}.${dir}->${o.mapId}`);
        } else if (!o && u) {
          extra.push(`${mapId}.${dir}->${u.mapId}`);
        } else if (o && u) {
          if (o.mapId !== u.mapId) {
            wrongTarget.push(`${mapId}.${dir}:${u.mapId}!=${o.mapId}`);
          } else if (u.offset !== o.offsetBlocks * 2) {
            wrongOffset.push(`${mapId}.${dir}:${u.offset}!=${o.offsetBlocks * 2}`);
          }
        }
      }
    }

    expect(extra).toEqual([]);
    expect(wrongTarget).toEqual([]);
    expect(wrongOffset).toEqual([]);
    expect(missing.sort()).toEqual(EXPECTED_MISSING_CONNECTIONS);
  });

  it('pins all warp target mismatches and verifies cherrygrove_mart landing X equals original', () => {
    const wrongTarget: string[] = [];
    let missingCount = 0;
    let extraCount = 0;
    let landingOffByMoreThan1 = 0;

    for (const file of orig.rawFiles) {
      const asmName = file.slice('maps__'.length, -'.asm'.length);
      const mapId = asmNameToMapId(asmName);
      const our = ourMaps.get(mapId);
      if (!our) continue;
      const oWarps = orig.warpsByAsm.get(asmName) ?? [];
      const uWarps = our.warps ?? [];

      const oByPos = new Map(oWarps.map((w) => [`${w.x},${w.y}`, w]));
      const uByPos = new Map(uWarps.map((w) => [`${w.x},${w.y}`, w]));

      for (const [pos, ow] of oByPos) {
        const uw = uByPos.get(pos);
        if (!uw) {
          missingCount++;
          continue;
        }
        if (uw.targetMapId !== ow.targetMapId) {
          wrongTarget.push(`${mapId}@${pos}:${uw.targetMapId}!=${ow.targetMapId}`);
          continue;
        }
        const targetWarps = ow.targetAsm ? orig.warpsByAsm.get(ow.targetAsm) : undefined;
        const tw = targetWarps && ow.warpId >= 1 && ow.warpId <= targetWarps.length ? targetWarps[ow.warpId - 1] : undefined;
        if (tw) {
          const dist = Math.abs(uw.targetX - tw.x) + Math.abs(uw.targetY - tw.y);
          if (dist > 1) landingOffByMoreThan1++;
        }
      }
      for (const [pos] of uByPos) {
        if (!oByPos.has(pos)) extraCount++;
      }
    }

    expect(wrongTarget.sort()).toEqual(EXPECTED_WRONG_WARP_TARGETS);
    expect(missingCount).toBe(123);
    expect(extraCount).toBe(22);
    expect(landingOffByMoreThan1).toBe(27);

    // Regression check for the cherrygrove_city -> cherrygrove_mart landing X fix
    const cherrygrove = ourMaps.get('cherrygrove_city')!;
    const martWarp = cherrygrove.warps.find((w) => w.x === 23 && w.y === 3);
    expect(martWarp).toEqual({
      x: 23,
      y: 3,
      targetMapId: 'cherrygrove_mart',
      targetX: 3,
      targetY: 6,
    });
  });

  it('tracks missing/extra signs and enforces all 17 fixed canonical sign texts', () => {
    let missingSigns = 0;
    let extraSigns = 0;
    let textDiffCount = 0;

    for (const file of orig.rawFiles) {
      const asmName = file.slice('maps__'.length, -'.asm'.length);
      const mapId = asmNameToMapId(asmName);
      const our = ourMaps.get(mapId);
      if (!our) continue;
      const oSigns = orig.signsByAsm.get(asmName) ?? [];
      const uSigns = our.bgEvents ?? [];
      const lines = orig.linesByAsm.get(asmName) ?? [];

      const oByPos = new Map(oSigns.map((s) => [`${s.x},${s.y}`, s]));
      const uByPos = new Map(uSigns.map((b) => [`${b.x},${b.y}`, b]));

      for (const [pos, os] of oByPos) {
        const u = uByPos.get(pos);
        if (!u) {
          missingSigns++;
          continue;
        }
        const blk = getAsmLabelLines(lines, os.label);
        if (!blk) continue;
        const jt = blk.join('\n').match(/^\s*(?:jumptext|writetext)\s+([A-Za-z0-9_]+)/m);
        if (!jt) continue;
        const ot = extractAsmText(lines, jt[1]);
        if (!ot) continue;
        const ut = (u.pages ?? []).join(' ');
        if (mapId === 'vermilion_gym' && ut === 'VERMILION_GYM_TRASH_CAN') continue;
        const no = normText(ot);
        const nu = normText(ut);
        if (no !== nu && !nu.includes(no) && !no.includes(nu)) {
          textDiffCount++;
        }
      }
      for (const [pos] of uByPos) {
        if (!oByPos.has(pos)) extraSigns++;
      }
    }

    expect(missingSigns).toBe(32);
    expect(extraSigns).toBe(41);
    expect(textDiffCount).toBeLessThanOrEqual(45);

    for (const check of FIXED_SIGN_CHECKS) {
      const map = ourMaps.get(check.mapId)!;
      const bg = map.bgEvents?.find((b) => b.x === check.x && b.y === check.y);
      expect(bg, `Missing bgEvent ${check.mapId}@${check.x},${check.y}`).toBeDefined();
      expect((bg?.pages ?? []).join(' ')).toContain(check.contains);
    }
  });
});
