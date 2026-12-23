import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

/**
 * Explicit alias table for the 12 `maps__<Name>.asm` files whose game map IDs
 * in `public/assets/data/maps/` differ from mechanical CamelCase -> snake_case
 * conversion (omitting `Speech`, `Gym`, `Cave`, `Path`, or `1F`, or adding the
 * `goldenrod_` city prefix). Every entry is cross-checked against `.asm` warp
 * targets below to prove it points to the authentic map.
 */
const MAP_NAME_ALIASES: Record<string, string> = {
  // Goldenrod City: Bill's family's house is stored under the city prefix.
  BillsFamilysHouse: 'goldenrod_bill_house',
  // Cerulean City: shortened house IDs (drop `Gym`/`Speech`).
  CeruleanGymBadgeSpeechHouse: 'cerulean_badge_house',
  CeruleanTradeSpeechHouse: 'cerulean_trade_house',
  // Mahogany Town: single-floor Mart drops the `1F` suffix.
  MahoganyMart1F: 'mahogany_mart',
  // Pewter City: shortened house IDs (drop `Speech`).
  PewterNidoranSpeechHouse: 'pewter_nidoran_house',
  PewterSnoozeSpeechHouse: 'pewter_snooze_house',
  // Route 5 & 6 Underground Path entrances drop `Path`.
  Route5UndergroundPathEntrance: 'route_5_underground_entrance',
  Route6UndergroundPathEntrance: 'route_6_underground_entrance',
  // Vermilion City: shortened house IDs (drop `Cave`/`Speech`).
  VermilionDiglettsCaveSpeechHouse: 'vermilion_digletts_house',
  VermilionFishingSpeechHouse: 'vermilion_fishing_house',
  VermilionMagnetTrainSpeechHouse: 'vermilion_magnet_train_house',
  // Viridian City: shortened house ID (drop `Speech`).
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

function getRawAsmMapNames(): string[] {
  return fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .map((f) => f.slice('maps__'.length, -'.asm'.length))
    .sort();
}

function getGameMapIds(): Set<string> {
  return new Set(
    fs
      .readdirSync(MAPS_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.slice(0, -'.json'.length))
  );
}

function extractAsmWarpTargets(asmContent: string): string[] {
  const targets = new Set<string>();
  const re = /^\s*warp_event\s+\d+,\s*\d+,\s*([A-Z0-9_]+)/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(asmContent)) !== null) {
    targets.add(match[1].toLowerCase());
  }
  return [...targets].sort();
}

describe('Original pokecrystal map coverage (maps__*.asm -> public/assets/data/maps/*.json)', () => {
  const rawNames = getRawAsmMapNames();
  const gameMapIds = getGameMapIds();

  it('finds the full local snapshot of original maps__*.asm files', () => {
    expect(rawNames.length).toBeGreaterThanOrEqual(324);
  });

  it('maps every maps__<Name>.asm file to an existing game map JSON with matching id and zero missing maps', () => {
    const missing: Array<{ asm: string; expectedId: string }> = [];
    const mismatchedIds: Array<{ asm: string; expectedId: string; actualId: unknown }> = [];
    const seenIds = new Map<string, string>();
    const collisions: Array<{ id: string; first: string; second: string }> = [];

    for (const asmName of rawNames) {
      const expectedId = asmNameToMapId(asmName);

      if (seenIds.has(expectedId)) {
        collisions.push({ id: expectedId, first: seenIds.get(expectedId)!, second: asmName });
      } else {
        seenIds.set(expectedId, asmName);
      }

      if (!gameMapIds.has(expectedId)) {
        missing.push({ asm: asmName, expectedId });
        continue;
      }

      const rawJson = fs.readFileSync(path.join(MAPS_DIR, `${expectedId}.json`), 'utf8');
      const parsed = JSON.parse(rawJson) as { id?: unknown };
      if (parsed.id !== expectedId) {
        mismatchedIds.push({ asm: asmName, expectedId, actualId: parsed.id });
      }
    }

    expect(collisions, `Duplicate raw->game map collisions: ${JSON.stringify(collisions)}`).toEqual([]);
    expect(missing, `Missing original maps (${missing.length}): ${JSON.stringify(missing, null, 2)}`).toEqual([]);
    expect(mismatchedIds, `Map JSON id mismatches: ${JSON.stringify(mismatchedIds)}`).toEqual([]);
  });

  it('keeps MAP_NAME_ALIASES minimal (every entry exists in raw snapshot and is genuinely needed)', () => {
    const rawSet = new Set(rawNames);
    const stale: string[] = [];
    const redundant: string[] = [];

    for (const [asmName, aliasId] of Object.entries(MAP_NAME_ALIASES)) {
      if (!rawSet.has(asmName)) {
        stale.push(asmName);
        continue;
      }
      const mechanical = asmName
        .replace(/Pokecenter1F$/g, 'PokeCenter')
        .replace(/([a-z])([A-Z])/g, '$1_$2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
        .replace(/([a-zA-Z])(\d)/g, '$1_$2')
        .replace(/(\d)([A-Z][a-z])/g, '$1_$2')
        .replace(/_b_(\d)/gi, '_b$1')
        .toLowerCase();
      if (mechanical === aliasId) {
        redundant.push(asmName);
      }
    }

    expect(stale, `Stale alias keys not in pokecrystal_raw: ${stale.join(', ')}`).toEqual([]);
    expect(redundant, `Redundant aliases equal to mechanical conversion: ${redundant.join(', ')}`).toEqual([]);
  });

  it('verifies every aliased map matches its original .asm warp target set', () => {
    for (const [asmName, gameId] of Object.entries(MAP_NAME_ALIASES)) {
      const asmContent = fs.readFileSync(path.join(RAW_DIR, `maps__${asmName}.asm`), 'utf8');
      const jsonData = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${gameId}.json`), 'utf8')) as {
        warps?: Array<{ targetMapId: string }>;
      };
      const asmTargets = extractAsmWarpTargets(asmContent);
      const jsonTargets = [...new Set((jsonData.warps ?? []).map((w) => w.targetMapId))].sort();
      expect(jsonTargets, `Warp target mismatch for alias ${asmName} -> ${gameId}`).toEqual(asmTargets);
    }
  });
});
