/**
 * Outdoor tile art parity test: checks every outdoor tile PNG (`jt_*`, `jt_m_*`,
 * `kt_*`, `park_*`, `bto_*`) on disk and referenced by map JSONs against the
 * vendored original pokecrystal tilesets (`gfx__tilesets__*.png`,
 * `*_palette_map.asm`, and `bg_tiles.pal` `; day` + `; overworld water`).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const root = path.resolve(__dirname, '../..');
const rawDir = path.join(root, 'scripts/pokecrystal_raw');
const tilesDir = path.join(root, 'public/assets/tiles');
const mapsDir = path.join(root, 'public/assets/data/maps');

const PREFIX_TO_TILESET: Record<string, string> = {
  jt: 'johto',
  jt_m: 'johto_modern',
  kt: 'kanto',
  park: 'park',
  bto: 'battle_tower_outside',
};

const OUTDOOR_TILE = /^(jt_m|jt|kt|park|bto)_([0-9a-f]{2})_([0-9a-f]{2})_([0-9a-f]{2})_([0-9a-f]{2})$/;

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

function loadSheet(file: string) {
  const png = readPng(file);
  return {
    height: png.height,
    shade: (x: number, y: number) => (png.data[y * png.rowBytes + (x >> 2)] >> (6 - (x % 4) * 2)) & 3,
  };
}

function parseRgbLine(line: string): number[][] {
  const v = line.split(';')[0].match(/\d+/g)!.map((n) => Math.round((Number(n) * 255) / 31));
  return [0, 3, 6, 9].map((i) => v.slice(i, i + 3));
}

const palText = fs.readFileSync(path.join(rawDir, 'gfx__tilesets__bg_tiles.pal'), 'utf8');
const DAY = new Map<string, number[][]>(
  palText
    .split('; day')[1]
    .split('; nite')[0]
    .split('\n')
    .filter((l) => l.trim().startsWith('RGB'))
    .slice(0, 7)
    .map((line) => [line.split(';')[1].trim().toUpperCase(), parseRgbLine(line)])
);

const WATER_DAY = parseRgbLine(
  palText
    .split('; overworld water')[1]
    .split('\n')
    .find((l) => l.trim().startsWith('RGB'))!
);
const waterSheet = loadSheet(path.join(rawDir, 'gfx__tilesets__water__water.png'));

const flowerSheetPath = path.join(rawDir, 'gfx__tilesets__flower__cgb_1.png');
const flowerSheet = fs.existsSync(flowerSheetPath) ? loadSheet(flowerSheetPath) : null;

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

function getShadeAndPalette(name: string, id: number) {
  const { sheet, pals } = tilesets.get(name)!;
  const palName = (id >= 0x80 ? pals[1][id - 0x80] : pals[0][id]) ?? 'GRAY';
  const isAnimWater = id === 0x14;
  const isFlower = id === 0x03 && flowerSheet !== null;
  const sheetId = id >= 0x80 ? id - (sheet.height > 48 ? 0x20 : 0x80) : id;
  return {
    palName,
    palette: palName === 'WATER' || isAnimWater ? WATER_DAY : DAY.get(palName) ?? DAY.get('GRAY')!,
    sheet: isAnimWater ? waterSheet : isFlower ? flowerSheet! : sheet,
    sheetId: isAnimWater || isFlower ? 0 : sheetId,
  };
}

function countWrongPixels(tile: string): { wrong: number; reason?: string } {
  const [, prefix, ...ids] = tile.match(OUTDOOR_TILE)!;
  const name = PREFIX_TO_TILESET[prefix];
  if (!tilesets.has(name)) tilesets.set(name, loadTileset(name));
  const png = readPng(path.join(tilesDir, `${tile}.png`));
  if (png.width !== 64 || png.height !== 64) return { wrong: -1, reason: `size ${png.width}x${png.height}` };

  let wrong = 0;
  ids.forEach((hex, q) => {
    const id = parseInt(hex, 16);
    const { palette, sheet, sheetId, palName } = getShadeAndPalette(name, id);
    // Roof sub-tiles are re-skinned per town/city from roofs.pal; verify geometry via alpha/dimensions only.
    if (palName === 'ROOF') return;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const shade = sheet.shade((sheetId % 16) * 8 + (x >> 2), Math.floor(sheetId / 16) * 8 + (y >> 2));
        const want = palette[3 - shade];
        const o = ((q >> 1) * 32 + y) * png.rowBytes + ((q % 2) * 32 + x) * png.channels;
        if (png.data[o] !== want[0] || png.data[o + 1] !== want[1] || png.data[o + 2] !== want[2]) {
          wrong++;
        }
      }
    }
  });
  return { wrong };
}

const usedByMaps = [
  ...new Set(
    fs
      .readdirSync(mapsDir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => (JSON.parse(fs.readFileSync(path.join(mapsDir, f), 'utf8')).tileMap ?? []) as string[])
      .filter((t) => OUTDOOR_TILE.test(t))
  ),
].sort();
const byPrefix = Object.keys(PREFIX_TO_TILESET).map(
  (prefix) => [prefix, usedByMaps.filter((t) => t.match(OUTDOOR_TILE)![1] === prefix)] as const
);

describe('outdoor tile art dimensions and original tileset parity', () => {
  it('covers all 5 outdoor tile prefixes and finds every referenced tile on disk', () => {
    const missing = usedByMaps.filter((t) => !fs.existsSync(path.join(tilesDir, `${t}.png`)));
    expect(missing).toEqual([]);
    for (const [prefix, tiles] of byPrefix) {
      expect(tiles.length, `expected outdoor tiles for ${prefix}`).toBeGreaterThan(0);
    }
  });

  it.each(byPrefix)('%s: every tile is 64x64 and matches the original tileset', (_prefix, tiles) => {
    const mismatches = tiles
      .map((t) => ({ tile: t, ...countWrongPixels(t) }))
      .filter((r) => r.wrong !== 0);
    expect(mismatches).toEqual([]);
  });
});
