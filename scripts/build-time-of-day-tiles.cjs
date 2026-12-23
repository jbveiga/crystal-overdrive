/**
 * Writes the morning, day and night versions of the tiles used by maps that follow the clock
 * (PALETTE_AUTO in data/maps/maps.asm) to public/assets/tiles_tod/{morn,day,nite}/.
 * Colors come from the original gfx/tilesets/bg_tiles.pal and roofs.pal, picked per 8x8 cell from the
 * tileset's palette map, as in engine/gfx/color.asm (LoadMapPals).
 * The day tiles in public/assets/tiles/ are only read. Run: node scripts/build-time-of-day-tiles.cjs
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const RAW = path.join(__dirname, 'pokecrystal_raw');
const TILES = path.join(ROOT, 'public/assets/tiles');
const OUT = path.join(ROOT, 'public/assets/tiles_tod');
const MAPS = path.join(ROOT, 'public/assets/data/maps');

/** Trees drawn around every outdoor map (OverworldRenderer), whether or not a map lists them. */
const BORDER_TILES = ['jt_1e_1f_2e_2f', 'jt_2e_2f_3e_3f'];

const read = (name) => fs.readFileSync(path.join(RAW, name), 'utf8');
const rgb = (c) => c.map((v) => Math.round((v * 255) / 31));

/** All `RGB r,g,b, ...` colors of a .pal file, four or two to a line. */
function palLines(name) {
  return read(name)
    .split('\n')
    .filter((l) => /^\s*RGB /.test(l))
    .map((l) => {
      const n = l.split(';')[0].replace(/^\s*RGB /, '').split(',').map(Number);
      const colors = [];
      for (let i = 0; i < n.length; i += 3) colors.push(rgb(n.slice(i, i + 3)));
      return colors;
    });
}

const NAMES = ['GRAY', 'RED', 'GREEN', 'WATER', 'YELLOW', 'BROWN', 'ROOF', 'TEXT'];
const BG = palLines('gfx__tilesets__bg_tiles.pal');
const section = (row) => Object.fromEntries(NAMES.map((n, i) => [n, BG[row * 8 + i]]));
const INDOOR = section(4);
/** EnvironmentColorsPointers .OutdoorColors: water is $28 (morning and day) or $29 (night). */
const OUTDOOR = {
  morn: { ...section(0), WATER: BG[40] },
  day: { ...section(1), WATER: BG[40] },
  nite: { ...section(2), WATER: BG[41] },
};

/** roofs.pal: two lines (morn/day, then nite) per map group, group 0 first. */
const ROOFS = palLines('gfx__tilesets__roofs.pal');
/** Tile name suffix -> the original map group whose roof colors were baked into it. */
const ROOF_GROUPS = {
  ol: 1, mh: 2, bt: 5, cn: 6, ce: 7, az: 8, lr: 9, vc: 10, gr: 11, ve: 12, pa: 13, pe: 14,
  in: 16, fu: 17, la: 18, cd: 21, ci: 22, vi: 23, nb: 24, sa: 25, cg: 26,
};

function roofPalette(set, period, suffix, defaultRoof = 'nb') {
  const group = ROOF_GROUPS[suffix] ?? ROOF_GROUPS[defaultRoof];
  const [c1, c2] = ROOFS[group * 2 + (period === 'nite' ? 1 : 0)];
  return [set.ROOF[0], c1, c2, set.ROOF[3]];
}

const TILESETS = {
  jt_m: { file: 'johto_modern', outdoor: true, roofs: true },
  jt: { file: 'johto', outdoor: true, roofs: true },
  bto: { file: 'battle_tower_outside', outdoor: true, roofs: true, defaultRoof: 'ci' },
  kt: { file: 'kanto', outdoor: true },
  park: { file: 'park', outdoor: true },
  in_port: { file: 'port', outdoor: false },
  in_tower: { file: 'tower', outdoor: false },
};

const paletteMaps = new Map();
function paletteMap(file) {
  if (!paletteMaps.has(file)) {
    const rows = [[], []];
    for (const line of read(`gfx__tilesets__${file}_palette_map.asm`).split('\n')) {
      const m = line.trim().match(/^tilepal ([01]), (.*)$/);
      if (m) rows[Number(m[1])].push(...m[2].split(',').map((s) => s.trim()));
    }
    paletteMaps.set(file, rows);
  }
  return paletteMaps.get(file);
}

/** The tileset, four 8x8 tile ids and roof suffix a generated tile name stands for. */
function parseTileName(name) {
  const prefix = Object.keys(TILESETS).find((p) => name.startsWith(`${p}_`));
  if (!prefix) return null;
  const parts = name.slice(prefix.length + 1).split('_');
  const ids = parts.slice(0, 4).map((h) => parseInt(h, 16));
  return ids.length === 4 && ids.every(Number.isInteger) ? { ...TILESETS[prefix], ids, suffix: parts[4] } : null;
}

/** For each of the tile's four cells: the palette it was baked with and the one it gets in `period`. */
function cellPalettes(tile, period) {
  const [pal0, pal1] = paletteMap(tile.file);
  const baked = tile.outdoor ? OUTDOOR.day : INDOOR;
  return tile.ids.map((id) => {
    let name = (id >= 0x80 ? pal1[id - 0x80] : pal0[id]) || 'GRAY';
    // Same fallbacks as generate-authentic-tiles.cjs: an unknown name is GRAY, and only the Johto
    // and Battle Tower tilesets were baked with roof colors.
    const isRoof = name === 'ROOF' && (tile.roofs || Boolean(tile.suffix));
    if (!baked[name] || (name === 'ROOF' && tile.outdoor && !isRoof)) name = 'GRAY';
    return {
      from: isRoof ? roofPalette(OUTDOOR.day, 'day', tile.suffix, tile.defaultRoof) : baked[name],
      to: isRoof ? roofPalette(OUTDOOR[period], period, tile.suffix, tile.defaultRoof) : OUTDOOR[period][name],
    };
  });
}

function recolor(png, cells, label) {
  const out = new PNG({ width: png.width, height: png.height });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const i = (y * png.width + x) * 4;
      const { from, to } = cells[(y < png.height / 2 ? 0 : 2) + (x < png.width / 2 ? 0 : 1)];
      const c = from.findIndex((f) => f[0] === png.data[i] && f[1] === png.data[i + 1] && f[2] === png.data[i + 2]);
      if (c < 0) throw new Error(`${label}: pixel ${x},${y} is not in the palette it should have been drawn with`);
      out.data[i] = to[c][0];
      out.data[i + 1] = to[c][1];
      out.data[i + 2] = to[c][2];
      out.data[i + 3] = png.data[i + 3];
    }
  }
  return out;
}

/** Every tile name drawn on a map that follows the clock. */
function clockMapTiles() {
  const clock = new Set();
  for (const line of read('data__maps__maps.asm').split('\n')) {
    const m = line.match(/^\s*map\s+(\w+),(?:[^,]*,){5}\s*PALETTE_AUTO\b/);
    if (m) clock.add(m[1].toLowerCase());
  }
  const names = new Set(BORDER_TILES);
  for (const file of fs.readdirSync(MAPS)) {
    if (!file.endsWith('.json')) continue;
    const map = JSON.parse(fs.readFileSync(path.join(MAPS, file), 'utf8'));
    if (!map.id || !clock.has(map.id.replace(/_/g, ''))) continue;
    for (const t of [...(map.tileMap || []), ...(map.overlayMap || [])]) if (t) names.add(t);
  }
  return [...names].sort();
}

function build() {
  fs.rmSync(OUT, { recursive: true, force: true });
  for (const period of ['morn', 'day', 'nite']) fs.mkdirSync(path.join(OUT, period), { recursive: true });
  const skipped = [];
  let written = 0;
  for (const name of clockMapTiles()) {
    const tile = parseTileName(name);
    if (!tile) {
      skipped.push(name);
      continue;
    }
    // Outdoor tiles are already baked in day colors; the indoor-baked ones (ports, Tin Tower roof) are not.
    const periods = tile.outdoor ? ['morn', 'nite'] : ['morn', 'day', 'nite'];
    for (const file of [name, `${name}__w1`, `${name}__w2`]) {
      const src = path.join(TILES, `${file}.png`);
      if (!fs.existsSync(src)) continue;
      const png = PNG.sync.read(fs.readFileSync(src));
      for (const period of periods) {
        const out = recolor(png, cellPalettes(tile, period), file);
        fs.writeFileSync(path.join(OUT, period, `${file}.png`), PNG.sync.write(out));
        written++;
      }
    }
  }
  console.log(`Wrote ${written} tiles to ${path.relative(ROOT, OUT)}`);
  if (skipped.length) console.log(`No palette information, left as they are: ${skipped.join(', ')}`);
}

build();
