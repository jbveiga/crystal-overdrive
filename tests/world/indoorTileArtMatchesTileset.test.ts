/**
 * Every indoor tile PNG must be pixel-identical to a render of the original
 * pokecrystal tileset (gfx sheet + palette map + indoor palettes).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const root = path.resolve(__dirname, '../..');
const rawDir = path.join(root, 'scripts/pokecrystal_raw');
const tilesDir = path.join(root, 'public/assets/tiles');
const mapsDir = path.join(root, 'public/assets/data/maps');

const TILE_NAME = /^in_([a-z_]+?)_([0-9a-f]{2})_([0-9a-f]{2})_([0-9a-f]{2})_([0-9a-f]{2})$/;

/** Unfiltered scanlines of a non-interlaced PNG. */
function readPng(file: string) {
  const buf = fs.readFileSync(file);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const depth = buf[24];
  const channels = buf[25] === 6 ? 4 : buf[25] === 2 ? 3 : 1;
  const idat: Buffer[] = [];
  for (let pos = 8; pos < buf.length; pos += 12 + buf.readUInt32BE(pos)) {
    if (buf.toString('ascii', pos + 4, pos + 8) === 'IDAT') {
      idat.push(buf.subarray(pos + 8, pos + 8 + buf.readUInt32BE(pos)));
    }
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rowBytes = Math.ceil((width * channels * depth) / 8);
  const bpp = Math.max(1, (channels * depth) / 8);
  const data = Buffer.alloc(height * rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)];
    for (let i = 0; i < rowBytes; i++) {
      const a = i >= bpp ? data[y * rowBytes + i - bpp] : 0;
      const b = y ? data[(y - 1) * rowBytes + i] : 0;
      const c = y && i >= bpp ? data[(y - 1) * rowBytes + i - bpp] : 0;
      let predicted = 0;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      data[y * rowBytes + i] = (raw[y * (rowBytes + 1) + 1 + i] + predicted) & 255;
    }
  }
  return { width, height, channels, rowBytes, data };
}

/** 2-bit grayscale sheet as a shade lookup (0 = black, 3 = white). */
function loadSheet(file: string) {
  const png = readPng(file);
  return {
    height: png.height,
    shade: (x: number, y: number) => (png.data[y * png.rowBytes + (x >> 2)] >> (6 - (x % 4) * 2)) & 3,
  };
}

// The "; indoor" block of bg_tiles.pal, in the order the file lists its colours.
const palText = fs.readFileSync(path.join(rawDir, 'gfx__tilesets__bg_tiles.pal'), 'utf8');
const INDOOR = new Map<string, number[][]>(
  palText
    .split('; indoor')[1]
    .split('\n')
    .filter((l) => l.trim().startsWith('RGB'))
    .slice(0, 7)
    .map((line) => {
      const [rgb, name] = line.split(';');
      const v = rgb.match(/\d+/g)!.map((n) => Math.round((Number(n) * 255) / 31));
      return [name.trim().toUpperCase(), [0, 3, 6, 9].map((i) => v.slice(i, i + 3))];
    })
);

const water = loadSheet(path.join(rawDir, 'gfx__tilesets__water__water.png'));
const tilesets = new Map<string, ReturnType<typeof loadTileset>>();

function loadTileset(name: string) {
  const lines = fs
    .readFileSync(path.join(rawDir, `gfx__tilesets__${name}_palette_map.asm`), 'utf8')
    .split('\n')
    .map((l) => l.trim());
  const bank = (b: number) =>
    lines
      .filter((l) => l.startsWith(`tilepal ${b},`))
      .flatMap((l) => l.slice(`tilepal ${b},`.length).split(',').map((s) => s.trim()));
  return { sheet: loadSheet(path.join(rawDir, `gfx__tilesets__${name}.png`)), pals: [bank(0), bank(1)] };
}

/** Number of pixels of a 64x64 tile that differ from the original art. */
function wrongPixels(tile: string): number {
  const [, name, ...ids] = tile.match(TILE_NAME)!;
  if (!tilesets.has(name)) tilesets.set(name, loadTileset(name));
  const { sheet, pals } = tilesets.get(name)!;
  const png = readPng(path.join(tilesDir, `${tile}.png`));
  expect([png.width, png.height]).toEqual([64, 64]);

  let wrong = 0;
  ids.forEach((hex, q) => {
    const id = parseInt(hex, 16);
    const palette = INDOOR.get(id >= 0x80 ? pals[1][id - 0x80] : pals[0][id]) ?? INDOOR.get('GRAY')!;
    // Ids $80+ live in VRAM bank 1; sheets taller than 48px store them after the first $60 tiles.
    const sheetId = id >= 0x80 ? id - (sheet.height > 48 ? 0x20 : 0x80) : id;
    const animatedWater = id === 0x14 && ['cave', 'forest', 'port'].includes(name);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const shade = animatedWater
          ? water.shade(x >> 2, y >> 2)
          : sheet.shade((sheetId % 16) * 8 + (x >> 2), Math.floor(sheetId / 16) * 8 + (y >> 2));
        const want = palette[3 - shade];
        const o = ((q >> 1) * 32 + y) * png.rowBytes + ((q % 2) * 32 + x) * png.channels;
        if (png.data[o] !== want[0] || png.data[o + 1] !== want[1] || png.data[o + 2] !== want[2]) wrong++;
      }
    }
  });
  return wrong;
}

// The real lists: every indoor tile on disk and every indoor tile any map draws.
const onDisk = fs
  .readdirSync(tilesDir)
  .map((f) => f.replace(/\.png$/, ''))
  .filter((t) => TILE_NAME.test(t));
const usedByMaps = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .flatMap((f) => (JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')).tileMap ?? []) as string[])
  .filter((t) => TILE_NAME.test(t));
const allTiles = [...new Set([...onDisk, ...usedByMaps])].sort();
const byTileset = [...new Set(allTiles.map((t) => t.match(TILE_NAME)![1]))].map(
  (name) => [name, allTiles.filter((t) => t.match(TILE_NAME)![1] === name)] as const
);

describe('indoor tile art matches the original tilesets', () => {
  it.each(byTileset)('%s', (_name, tiles) => {
    expect(tiles.filter((t) => wrongPixels(t) > 0)).toEqual([]);
  });

  it("Wise Trio's Room exit mat is the original red and cream carpet, not pink and dark", () => {
    const map = JSON.parse(fs.readFileSync(path.join(mapsDir, 'wise_trios_room.json'), 'utf8'));
    for (const y of [4, 5]) {
      const tile: string = map.tileMap[y * map.width + 7];
      expect(wrongPixels(tile)).toBe(0);
      const png = readPng(path.join(tilesDir, `${tile}.png`));
      const centre = y === 4 ? 48 : 16; // a pure checker row of tile $36
      const colours = new Set<string>();
      for (let x = 0; x < 64; x++) {
        const o = centre * png.rowBytes + x * png.channels;
        colours.add([...png.data.subarray(o, o + 3)].join(','));
      }
      expect(colours).toEqual(new Set([INDOOR.get('RED')![0].join(','), INDOOR.get('RED')![2].join(',')]));
    }
  });
});
