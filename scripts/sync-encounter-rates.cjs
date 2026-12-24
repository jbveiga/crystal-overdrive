// Copies the original per-map wild encounter rates (`db N percent` in data/wild/*_grass.asm and
// *_water.asm) onto each map JSON as `encounterRates`. Then run scripts/build-world-maps.cjs.
const fs = require('fs');
const path = require('path');

const MAPS_DIR = path.resolve(__dirname, '../public/assets/data/maps');
const RAW_DIR = path.resolve(__dirname, 'pokecrystal_raw');

const rates = {};
for (const [kind, region] of [['grass', 'johto'], ['grass', 'kanto'], ['water', 'johto'], ['water', 'kanto']]) {
  let mapId = null;
  for (const line of fs.readFileSync(path.join(RAW_DIR, `data__wild__${region}_${kind}.asm`), 'utf8').split('\n')) {
    const def = line.match(new RegExp(`^\\s*def_${kind}_wildmons (\\w+)`));
    if (def) { mapId = def[1].toLowerCase(); continue; }
    const percents = [...line.matchAll(/(\d+) percent/g)].map((m) => Number(m[1]));
    if (!mapId || percents.length === 0) continue;
    rates[mapId] ??= {};
    rates[mapId][kind] = kind === 'water'
      ? percents[0]
      : { MORNING: percents[0], DAY: percents[1], NIGHT: percents[2] };
    mapId = null;
  }
}

const unused = new Set(Object.keys(rates));
const missing = [];
let written = 0;
for (const file of fs.readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json'))) {
  const id = file.slice(0, -5);
  const full = path.join(MAPS_DIR, file);
  const before = fs.readFileSync(full, 'utf8');
  const map = JSON.parse(before);
  unused.delete(id);
  const own = rates[id] ?? {};
  if ((map.grassEncounters?.length && !own.grass) || (map.waterEncounters?.length && !own.water)) missing.push(id);

  let text = before.replace(/"encounterRates":\s*\{(?:[^{}]|\{[^{}]*\})*\},\s*/, '');
  if (rates[id]) {
    const key = text.match(/([ \t]*)"grassEncounters"/);
    if (!key) throw new Error(`${file}: no grassEncounters key`);
    const pretty = before.includes('\n  "');
    const value = JSON.stringify(rates[id], null, pretty ? 2 : 0).replace(/\n/g, `\n${key[1]}`);
    text = text.replace('"grassEncounters"', () => `"encounterRates":${pretty ? ' ' : ''}${value},${pretty ? `\n${key[1]}` : ''}"grassEncounters"`);
    written++;
  }
  if (text !== before) fs.writeFileSync(full, text);
}

console.log(`encounterRates on ${written} maps`);
console.log(`original rate entries with no map of ours: ${[...unused].sort().join(', ') || 'none'}`);
console.log(`maps with encounter tables but no original rate: ${missing.sort().join(', ') || 'none'}`);
