const fs = require('fs');
const path = require('path');
const { normalizeSpecies } = require('./sync-canonical-wild-encounters.cjs');

const RAW_DIR = path.resolve(__dirname, 'pokecrystal_raw');
const BUG_CONTEST_MONS_ASM_PATH = path.join(RAW_DIR, 'data__wild__bug_contest_mons.asm');
const OUTPUT_PATH = path.resolve(__dirname, '../public/assets/data/bugContest.json');

/**
 * Parses scripts/pokecrystal_raw/data__wild__bug_contest_mons.asm.
 * Each `db %, species, min, max` row uses an absolute percentage weight summing to 100.
 * The terminating `db -1, species, min, max` row is stored as `fallback`.
 */
function parseBugContestMonsAsm(content) {
  const rows = [];
  let fallback = null;
  let inTable = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;

    if (line === 'ContestMons:') {
      inTable = true;
      continue;
    }

    if (!inTable) continue;

    const match = line.match(/^db\s+(-?\d+)\s*,\s*([A-Za-z0-9_]+)\s*,\s*(\d+)\s*,\s*(\d+)$/);
    if (!match) continue;

    const weight = parseInt(match[1], 10);
    const speciesId = normalizeSpecies(match[2]);
    const minLevel = parseInt(match[3], 10);
    const maxLevel = parseInt(match[4], 10);

    if (minLevel > maxLevel) {
      throw new Error(`Invalid level range for ${speciesId}: ${minLevel}-${maxLevel}`);
    }

    if (weight === -1) {
      fallback = { speciesId, minLevel, maxLevel };
      break;
    }

    rows.push({ weight, speciesId, minLevel, maxLevel });
  }

  if (rows.length === 0) {
    throw new Error('No ContestMons rows found in bug_contest_mons.asm');
  }

  const totalWeight = rows.reduce((sum, r) => sum + r.weight, 0);
  if (totalWeight !== 100) {
    throw new Error(`ContestMons weights sum to ${totalWeight}, expected 100`);
  }

  if (!fallback) {
    throw new Error('Missing -1 fallback row in ContestMons');
  }

  return { rows, fallback };
}

function buildBugContestData(asmPath = BUG_CONTEST_MONS_ASM_PATH) {
  const content = fs.readFileSync(asmPath, 'utf8');
  return parseBugContestMonsAsm(content);
}

function run() {
  const data = buildBugContestData();
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
  console.log(
    `Wrote ${OUTPUT_PATH} (${data.rows.length} rows + fallback ${data.fallback.speciesId}).`
  );
}

if (require.main === module) {
  run();
}

module.exports = {
  BUG_CONTEST_MONS_ASM_PATH,
  OUTPUT_PATH,
  parseBugContestMonsAsm,
  buildBugContestData,
};
