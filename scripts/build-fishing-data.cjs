const fs = require('fs');
const path = require('path');
const { normalizeSpecies } = require('./sync-canonical-wild-encounters.cjs');

const RAW_DIR = path.resolve(__dirname, 'pokecrystal_raw');
const FISH_ASM_PATH = path.join(RAW_DIR, 'data__wild__fish.asm');
const MAPS_ASM_PATH = path.join(RAW_DIR, 'data__maps__maps.asm');
const MAP_ATTRIBUTES_ASM_PATH = path.join(RAW_DIR, 'data__maps__attributes.asm');
const MAPS_DIR = path.resolve(__dirname, '../public/assets/data/maps');
const OUTPUT_PATH = path.resolve(__dirname, '../public/assets/data/fishing.json');

/**
 * Explicit mapping from pokecrystal lowercase map_id (from data__maps__attributes.asm)
 * to our repository's renamed indoor map filenames in public/assets/data/maps/.
 */
const MAP_ID_ALIASES = {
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

function resolveOurMapId(asmMapId, ourMaps) {
  if (ourMaps.has(asmMapId)) return asmMapId;
  if (MAP_ID_ALIASES[asmMapId] && ourMaps.has(MAP_ID_ALIASES[asmMapId])) {
    return MAP_ID_ALIASES[asmMapId];
  }
  const pokeCenterAlias = asmMapId.replace(/_pokecenter_1f$/, '_poke_center');
  if (pokeCenterAlias !== asmMapId && ourMaps.has(pokeCenterAlias)) {
    return pokeCenterAlias;
  }
  return null;
}

/**
 * Parses a pokecrystal rgbds percentage byte expression such as:
 *   "50 percent + 1" -> floor(50 * 255 / 100) + 1 = 128
 *   "100 percent"    -> floor(100 * 255 / 100)    = 255
 *   "70 percent + 1" -> floor(70 * 255 / 100) + 1 = 179
 */
function parsePercentExpr(expr) {
  const m = expr.trim().match(/^(\d+)\s*percent(?:\s*\+\s*(\d+))?$/);
  if (!m) {
    throw new Error(`Invalid percent expression: "${expr}"`);
  }
  const base = Math.floor((parseInt(m[1], 10) * 255) / 100);
  const offset = m[2] ? parseInt(m[2], 10) : 0;
  const value = base + offset;
  if (value < 0 || value > 255) {
    throw new Error(`Percent byte out of range (0-255): "${expr}" -> ${value}`);
  }
  return value;
}

/**
 * Converts a local fish table label prefix (e.g. "WhirlIslands", "Qwilfish_NoSwarm")
 * to its canonical FISHGROUP_* lowercase key (e.g. "whirl_islands", "qwilfish_no_swarm").
 */
function labelPrefixToGroupKey(prefix) {
  return prefix
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toLowerCase();
}

/**
 * Parses scripts/pokecrystal_raw/data__wild__fish.asm into { groups, timeGroups }.
 */
function parseFishAsm(content) {
  const lines = content.split(/\r?\n/);

  const rawGroupDefs = [];
  const labelTables = new Map();
  const timeGroups = [];

  let section = null;
  let pendingLabels = [];
  let currentEntries = null;

  function flushCurrentTable() {
    if (pendingLabels.length > 0 && currentEntries && currentEntries.length > 0) {
      for (const lbl of pendingLabels) {
        labelTables.set(lbl, currentEntries);
      }
      pendingLabels = [];
      currentEntries = null;
    }
  }

  for (const rawLine of lines) {
    const withoutComment = rawLine.split(';')[0].trim();
    if (!withoutComment) continue;

    if (withoutComment === 'FishGroups:') {
      flushCurrentTable();
      section = 'groups';
      continue;
    }
    if (withoutComment === 'TimeFishGroups:') {
      flushCurrentTable();
      section = 'timeGroups';
      continue;
    }

    if (section === 'groups') {
      const m = withoutComment.match(
        /^fishgroup\s+([^,]+),\s*(\.[A-Za-z0-9_]+),\s*(\.[A-Za-z0-9_]+),\s*(\.[A-Za-z0-9_]+)$/
      );
      if (m) {
        rawGroupDefs.push({
          chance: parsePercentExpr(m[1]),
          oldLabel: m[2],
          goodLabel: m[3],
          superLabel: m[4],
        });
        continue;
      }
      if (withoutComment.startsWith('.')) {
        section = 'tables';
        // fall through to tables handling below
      } else {
        continue;
      }
    }

    if (section === 'tables') {
      if (withoutComment.match(/^\.[A-Za-z0-9_]+:$/)) {
        const label = withoutComment.slice(0, -1);
        if (currentEntries && currentEntries.length > 0) {
          flushCurrentTable();
        }
        pendingLabels.push(label);
        if (!currentEntries) currentEntries = [];
        continue;
      }

      const timeMatch = withoutComment.match(/^db\s+([^,]+),\s*time_group\s+(\d+)$/);
      if (timeMatch && pendingLabels.length > 0) {
        currentEntries.push({
          upTo: parsePercentExpr(timeMatch[1]),
          timeGroup: parseInt(timeMatch[2], 10),
        });
        continue;
      }

      const monMatch = withoutComment.match(/^db\s+([^,]+),\s*([A-Za-z0-9_]+),\s*(\d+)$/);
      if (monMatch && pendingLabels.length > 0) {
        currentEntries.push({
          upTo: parsePercentExpr(monMatch[1]),
          speciesId: normalizeSpecies(monMatch[2]),
          level: parseInt(monMatch[3], 10),
        });
        continue;
      }
    }

    if (section === 'timeGroups') {
      const m = withoutComment.match(
        /^db\s+([A-Za-z0-9_]+),\s*(\d+),\s*([A-Za-z0-9_]+),\s*(\d+)$/
      );
      if (m) {
        timeGroups.push({
          day: {
            speciesId: normalizeSpecies(m[1]),
            level: parseInt(m[2], 10),
          },
          night: {
            speciesId: normalizeSpecies(m[3]),
            level: parseInt(m[4], 10),
          },
        });
      }
    }
  }

  flushCurrentTable();

  const groups = {};
  for (const def of rawGroupDefs) {
    const prefix = def.oldLabel.replace(/^\./, '').replace(/_Old$/, '');
    const key = labelPrefixToGroupKey(prefix);

    const oldTable = labelTables.get(def.oldLabel);
    const goodTable = labelTables.get(def.goodLabel);
    const superTable = labelTables.get(def.superLabel);

    if (!oldTable || !goodTable || !superTable) {
      throw new Error(
        `Missing rod table(s) for fishgroup "${key}" (${def.oldLabel}, ${def.goodLabel}, ${def.superLabel})`
      );
    }

    for (const [rod, table] of [
      ['old', oldTable],
      ['good', goodTable],
      ['super', superTable],
    ]) {
      let prev = -1;
      for (const entry of table) {
        if (entry.upTo <= prev || entry.upTo > 255) {
          throw new Error(
            `Invalid cumulative upTo=${entry.upTo} (prev=${prev}) in ${key}.${rod}`
          );
        }
        if ('timeGroup' in entry && (entry.timeGroup < 0 || entry.timeGroup >= timeGroups.length)) {
          throw new Error(
            `Invalid timeGroup=${entry.timeGroup} in ${key}.${rod} (timeGroups.length=${timeGroups.length})`
          );
        }
        prev = entry.upTo;
      }
      if (prev !== 255) {
        throw new Error(`Last upTo in ${key}.${rod} is ${prev}, expected 255`);
      }
    }

    groups[key] = {
      chance: def.chance,
      old: oldTable.map((e) => ({ ...e })),
      good: goodTable.map((e) => ({ ...e })),
      super: superTable.map((e) => ({ ...e })),
    };
  }

  return { groups, timeGroups };
}

/**
 * Parses data__maps__attributes.asm (MapName -> map_id) and data__maps__maps.asm (map -> FISHGROUP_*),
 * returning a sorted map of { [ourMapId]: groupKey } for all matching map JSON files.
 */
function parseFishMapsAsm(mapsAsmContent, attributesAsmContent, availableMapIds) {
  const nameToId = new Map();
  for (const m of attributesAsmContent.matchAll(
    /^\s*map_attributes\s+([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)/gm
  )) {
    nameToId.set(m[1], m[2].toLowerCase());
  }

  const rawMapEntries = [];
  for (const m of mapsAsmContent.matchAll(
    /^\s*map\s+([A-Za-z0-9_]+),.*?(FISHGROUP_[A-Z0-9_]+)\s*$/gm
  )) {
    const rawName = m[1];
    const asmMapId = nameToId.get(rawName);
    if (!asmMapId) continue;
    const groupKey = m[2].replace(/^FISHGROUP_/, '').toLowerCase();
    const ourMapId = resolveOurMapId(asmMapId, availableMapIds);
    if (ourMapId) {
      rawMapEntries.push([ourMapId, groupKey]);
    }
  }

  rawMapEntries.sort((a, b) => a[0].localeCompare(b[0]));
  const maps = {};
  for (const [id, groupKey] of rawMapEntries) {
    maps[id] = groupKey;
  }
  return maps;
}

function getAvailableMapIds(mapsDir = MAPS_DIR) {
  return new Set(
    fs
      .readdirSync(mapsDir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
  );
}

function buildFishingData(
  fishAsmPath = FISH_ASM_PATH,
  mapsAsmPath = MAPS_ASM_PATH,
  attributesAsmPath = MAP_ATTRIBUTES_ASM_PATH,
  mapsDir = MAPS_DIR
) {
  const fishAsm = fs.readFileSync(fishAsmPath, 'utf8');
  const mapsAsm = fs.readFileSync(mapsAsmPath, 'utf8');
  const attrsAsm = fs.readFileSync(attributesAsmPath, 'utf8');
  const availableMapIds = getAvailableMapIds(mapsDir);

  const { groups, timeGroups } = parseFishAsm(fishAsm);
  const maps = parseFishMapsAsm(mapsAsm, attrsAsm, availableMapIds);

  for (const [mapId, groupKey] of Object.entries(maps)) {
    if (groupKey !== 'none' && !groups[groupKey]) {
      throw new Error(`Map "${mapId}" references unknown fish group "${groupKey}"`);
    }
  }

  return { groups, timeGroups, maps };
}

function run() {
  const data = buildFishingData();
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');

  const groupCount = Object.keys(data.groups).length;
  const timeGroupCount = data.timeGroups.length;
  const mapCount = Object.keys(data.maps).length;
  console.log(
    `Wrote ${OUTPUT_PATH} (${groupCount} groups, ${timeGroupCount} timeGroups, ${mapCount} maps).`
  );
}

if (require.main === module) {
  run();
}

module.exports = {
  FISH_ASM_PATH,
  MAPS_ASM_PATH,
  MAP_ATTRIBUTES_ASM_PATH,
  MAPS_DIR,
  OUTPUT_PATH,
  MAP_ID_ALIASES,
  parsePercentExpr,
  labelPrefixToGroupKey,
  parseFishAsm,
  parseFishMapsAsm,
  resolveOurMapId,
  buildFishingData,
};
