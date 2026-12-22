const fs = require('fs');
const path = require('path');
const { normalizeSpecies } = require('./sync-canonical-wild-encounters.cjs');

const RAW_DIR = path.resolve(__dirname, 'pokecrystal_raw');
const TREEMONS_ASM_PATH = path.join(RAW_DIR, 'data__wild__treemons.asm');
const TREEMON_MAPS_ASM_PATH = path.join(RAW_DIR, 'data__wild__treemon_maps.asm');
const OUTPUT_PATH = path.resolve(__dirname, '../public/assets/data/headbutt.json');

/**
 * Parses scripts/pokecrystal_raw/data__wild__treemons.asm.
 * Each `db %, species, level` row uses an ABSOLUTE percentage weight (rows in a table sum to 100).
 * TreeMonSet_None has no rows.
 * TreeMonSet_Rock has a single table with no ; common / ; rare header, stored under `common` (rare: []).
 */
function parseTreeMonsAsm(content) {
  const sets = {};
  const lines = content.split(/\r?\n/);

  let currentSet = null;
  let currentTable = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const setHeader = line.match(/^TreeMonSet_([A-Za-z0-9_]+):$/);
    if (setHeader) {
      currentSet = setHeader[1].toLowerCase();
      sets[currentSet] = { common: [], rare: [] };
      currentTable = null;
      continue;
    }

    if (!currentSet) continue;

    if (line === '; common') {
      currentTable = 'common';
      continue;
    }
    if (line === '; rare') {
      currentTable = 'rare';
      continue;
    }
    if (line.startsWith(';')) continue;

    if (line === 'db -1') {
      currentTable = null;
      continue;
    }

    const row = line.match(/^db\s+(\d+)\s*,\s*([A-Za-z0-9_]+)\s*,\s*(\d+)$/);
    if (row) {
      const targetTable = currentTable || 'common';
      sets[currentSet][targetTable].push({
        weight: parseInt(row[1], 10),
        speciesId: normalizeSpecies(row[2]),
        level: parseInt(row[3], 10),
      });
    }
  }

  for (const [setName, table] of Object.entries(sets)) {
    for (const bucket of ['common', 'rare']) {
      const rows = table[bucket];
      if (rows.length > 0) {
        const total = rows.reduce((sum, r) => sum + r.weight, 0);
        if (total !== 100) {
          throw new Error(
            `TreeMonSet_${setName}.${bucket} weights sum to ${total}, expected 100`
          );
        }
      }
    }
  }

  return sets;
}

/**
 * Parses scripts/pokecrystal_raw/data__wild__treemon_maps.asm.
 * Keeps TreeMonMaps (Headbutt trees) in `maps` and RockMonMaps (Rock Smash rocks) in `rockMaps`.
 */
function parseTreeMonMapsAsm(content) {
  const maps = {};
  const rockMaps = {};
  const lines = content.split(/\r?\n/);

  let section = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line === 'TreeMonMaps:') {
      section = 'tree';
      continue;
    }
    if (line === 'RockMonMaps:') {
      section = 'rock';
      continue;
    }
    if (line === 'db -1') {
      section = null;
      continue;
    }
    if (!section || line.startsWith(';')) continue;

    const match = line.match(/^treemon_map\s+([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)$/);
    if (match) {
      const mapId = match[1].toLowerCase();
      const setName = match[2].replace(/^TREEMON_SET_/i, '').toLowerCase();
      if (section === 'tree') {
        maps[mapId] = setName;
      } else if (section === 'rock') {
        rockMaps[mapId] = setName;
      }
    }
  }

  return { maps, rockMaps };
}

function buildHeadbuttData(
  treemonsPath = TREEMONS_ASM_PATH,
  treemonMapsPath = TREEMON_MAPS_ASM_PATH
) {
  const treemonsContent = fs.readFileSync(treemonsPath, 'utf8');
  const treemonMapsContent = fs.readFileSync(treemonMapsPath, 'utf8');

  const sets = parseTreeMonsAsm(treemonsContent);
  const { maps, rockMaps } = parseTreeMonMapsAsm(treemonMapsContent);

  return { sets, maps, rockMaps };
}

function run() {
  const data = buildHeadbuttData();
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');

  const setCount = Object.keys(data.sets).length;
  const mapCount = Object.keys(data.maps).length;
  const rockMapCount = Object.keys(data.rockMaps).length;
  console.log(
    `Wrote ${OUTPUT_PATH} (${setCount} sets, ${mapCount} TreeMonMaps, ${rockMapCount} RockMonMaps).`
  );
}

if (require.main === module) {
  run();
}

module.exports = {
  TREEMONS_ASM_PATH,
  TREEMON_MAPS_ASM_PATH,
  OUTPUT_PATH,
  parseTreeMonsAsm,
  parseTreeMonMapsAsm,
  buildHeadbuttData,
};
