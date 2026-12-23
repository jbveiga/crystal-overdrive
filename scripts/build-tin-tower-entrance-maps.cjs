const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const projectRoot = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(__dirname, 'pokecrystal_raw');
const TILES_DIR = path.join(projectRoot, 'public/assets/tiles');
const MAPS_DIR = path.join(projectRoot, 'public/assets/data/maps');

function decode2BitPng(filePath) {
  const buf = fs.readFileSync(filePath);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  let pos = 8;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const rowBytes = Math.ceil((width * 2) / 8);
  const stride = 1 + rowBytes;
  const pixels = new Uint8Array(width * height);
  const prevRow = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * stride];
    const row = new Uint8Array(rowBytes);
    for (let i = 0; i < rowBytes; i++) {
      const x = raw[y * stride + 1 + i];
      const a = i >= 1 ? row[i - 1] : 0;
      const b = prevRow[i];
      const c = i >= 1 ? prevRow[i - 1] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + Math.floor((a + b) / 2)) & 0xff;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (x + pr) & 0xff;
      }
      row[i] = val;
    }
    prevRow.set(row);
    for (let x = 0; x < width; x++) {
      const byteIdx = Math.floor(x / 4);
      const shift = 6 - (x % 4) * 2;
      pixels[y * width + x] = (row[byteIdx] >> shift) & 0x03;
    }
  }
  return { width, height, pixels };
}

function createPNG(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }
  function createChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crc = crc32(Buffer.concat([typeBuf, data]));
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc, 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgbaBuffer.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    createChunk('IHDR', ihdr),
    createChunk('IDAT', zlib.deflateSync(raw)),
    createChunk('IEND', Buffer.alloc(0)),
  ]);
}

const gbc5to8 = (v) => Math.round((v * 255) / 31);
const makePal = (c0, c1, c2, c3) =>
  [c0, c1, c2, c3].map((c) => [gbc5to8(c[0]), gbc5to8(c[1]), gbc5to8(c[2]), 255]);

const INDOOR_PALETTES = {
  GRAY: makePal([30, 28, 26], [19, 19, 19], [13, 13, 13], [7, 7, 7]),
  RED: makePal([30, 28, 26], [31, 19, 24], [30, 10, 6], [7, 7, 7]),
  GREEN: makePal([18, 24, 9], [15, 20, 1], [9, 13, 0], [7, 7, 7]),
  WATER: makePal([30, 28, 26], [15, 16, 31], [9, 9, 31], [7, 7, 7]),
  YELLOW: makePal([30, 28, 26], [31, 31, 7], [31, 16, 1], [7, 7, 7]),
  BROWN: makePal([26, 24, 17], [21, 17, 7], [16, 13, 3], [7, 7, 7]),
  ROOF: makePal([30, 28, 26], [17, 19, 31], [14, 16, 31], [7, 7, 7]),
};

function mapCollToken(token) {
  if (token === 'HOP_DOWN') return 4;
  if (token === 'HOP_UP') return 5;
  if (token === 'HOP_LEFT') return 6;
  if (token === 'HOP_RIGHT') return 7;
  if (token === 'HOP_DOWN_LEFT') return 8;
  if (token === 'HOP_DOWN_RIGHT') return 9;
  if (
    token === 'FLOOR' ||
    token === 'DOOR' ||
    token.startsWith('WARP_CARPET') ||
    token === 'WARP_PANEL' ||
    token === 'LADDER' ||
    token === 'STAIRCASE' ||
    token === 'CAVE'
  ) {
    return 0;
  }
  if (token === 'TALL_GRASS' || token === 'LONG_GRASS') return 2;
  if (token.startsWith('WATER') || token === 'WHIRLPOOL') return 3;
  return 1;
}

function loadTileset(tsName) {
  const png = decode2BitPng(path.join(SOURCE_DIR, `gfx__tilesets__${tsName}.png`));
  const palText = fs.readFileSync(path.join(SOURCE_DIR, `gfx__tilesets__${tsName}_palette_map.asm`), 'utf8');
  const pal0 = [];
  const pal1 = [];
  for (const l of palText.split('\n').map((s) => s.trim())) {
    if (l.startsWith('tilepal 0,')) pal0.push(...l.replace('tilepal 0,', '').split(',').map((s) => s.trim()));
    if (l.startsWith('tilepal 1,')) pal1.push(...l.replace('tilepal 1,', '').split(',').map((s) => s.trim()));
  }

  const collLines = fs
    .readFileSync(path.join(SOURCE_DIR, `data__tilesets__${tsName}_collision.asm`), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('tilecoll'));
  const blockCollisions = collLines.map((line) => {
    const body = line.split(';')[0].replace('tilecoll', '').trim();
    return body.split(',').map((s) => mapCollToken(s.trim()));
  });

  const meta = fs.readFileSync(path.join(SOURCE_DIR, `data__tilesets__${tsName}_metatiles.bin`));
  return { tsName, png, pal0, pal1, blockCollisions, meta };
}

const generatedTiles = new Set();

function renderQuadrant64(ts, quad8x8) {
  const prefix = `in_${ts.tsName}`;
  const tileName = `${prefix}_${quad8x8.map((x) => x.toString(16).padStart(2, '0')).join('_')}`;
  const tilePath = path.join(TILES_DIR, `${tileName}.png`);
  if (!fs.existsSync(tilePath) && !generatedTiles.has(tileName)) {
    const rgba = Buffer.alloc(64 * 64 * 4);
    for (let qy = 0; qy < 2; qy++) {
      for (let qx = 0; qx < 2; qx++) {
        const tid = quad8x8[qy * 2 + qx];
        const palName = (tid >= 0x80 ? ts.pal1[tid - 0x80] : ts.pal0[tid]) || 'GRAY';
        const pal = INDOOR_PALETTES[palName] || INDOOR_PALETTES.GRAY;
        const pngTid = tid >= 0x80 ? (ts.png.height > 48 ? tid - 0x20 : tid - 0x80) : tid;
        const srcX = (pngTid % 16) * 8;
        const srcY = Math.floor(pngTid / 16) * 8;

        for (let py = 0; py < 8; py++) {
          for (let px = 0; px < 8; px++) {
            const val2b = ts.png.pixels[(srcY + py) * ts.png.width + (srcX + px)];
            // PNG gray 3 is the lightest shade, i.e. palette colour 0.
            const c = pal[3 - val2b];
            const destBaseX = (qx * 8 + px) * 4;
            const destBaseY = (qy * 8 + py) * 4;
            for (let sy = 0; sy < 4; sy++) {
              for (let sx = 0; sx < 4; sx++) {
                const destIdx = ((destBaseY + sy) * 64 + (destBaseX + sx)) * 4;
                rgba[destIdx + 0] = c[0];
                rgba[destIdx + 1] = c[1];
                rgba[destIdx + 2] = c[2];
                rgba[destIdx + 3] = c[3];
              }
            }
          }
        }
      }
    }
    fs.writeFileSync(tilePath, createPNG(64, 64, rgba));
    generatedTiles.add(tileName);
  }
  return tileName;
}

const tilesets = {
  tower: loadTileset('tower'),
  traditional_house: loadTileset('traditional_house'),
};

function buildMap({ id, name, tileset, blkFile, blocksW, blocksH, warps }) {
  const ts = tilesets[tileset];
  const blk = fs.readFileSync(path.join(SOURCE_DIR, blkFile));
  const width = blocksW * 2;
  const height = blocksH * 2;
  const tileMap = new Array(width * height);
  const collisionGrid = new Array(width * height);

  for (let by = 0; by < blocksH; by++) {
    for (let bx = 0; bx < blocksW; bx++) {
      const b = blk[by * blocksW + bx];
      const t = [];
      for (let i = 0; i < 16; i++) t.push(ts.meta[b * 16 + i]);
      const quads = [
        [t[0], t[1], t[4], t[5]],
        [t[2], t[3], t[6], t[7]],
        [t[8], t[9], t[12], t[13]],
        [t[10], t[11], t[14], t[15]],
      ];
      const colls = ts.blockCollisions[b] || [1, 1, 1, 1];
      for (let q = 0; q < 4; q++) {
        const mx = bx * 2 + (q % 2);
        const my = by * 2 + Math.floor(q / 2);
        const idx = my * width + mx;
        tileMap[idx] = renderQuadrant64(ts, quads[q]);
        collisionGrid[idx] = colls[q];
      }
    }
  }

  for (const w of warps) {
    collisionGrid[w.y * width + w.x] = 0;
  }

  const mapData = {
    id,
    name,
    width,
    height,
    tileSize: 64,
    groundLayer: [...collisionGrid],
    objectLayer: [],
    collisionGrid,
    tileMap,
    connections: {},
    warps,
    bgEvents: [],
    grassEncounters: [],
  };

  const outPath = path.join(MAPS_DIR, `${id}.json`);
  fs.writeFileSync(outPath, JSON.stringify(mapData, null, 2) + '\n');
  console.log(`Generated ${id}.json (${width}x${height}, ${warps.length} warps, ${generatedTiles.size} new tiles)`);
}

buildMap({
  id: 'ecruteak_tin_tower_entrance',
  name: 'Ecruteak Tin Tower Entrance',
  tileset: 'tower',
  blkFile: 'maps__EcruteakTinTowerEntrance.blk',
  blocksW: 10,
  blocksH: 9,
  warps: [
    { x: 4, y: 17, targetMapId: 'ecruteak_city', targetX: 18, targetY: 11 },
    { x: 5, y: 17, targetMapId: 'ecruteak_city', targetX: 18, targetY: 11 },
    { x: 5, y: 3, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 17, targetY: 15 },
    { x: 17, y: 15, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 5, targetY: 3 },
    { x: 17, y: 3, targetMapId: 'wise_trios_room', targetX: 1, targetY: 4 },
  ],
});

buildMap({
  id: 'wise_trios_room',
  name: "Wise Trio's Room",
  tileset: 'traditional_house',
  blkFile: 'maps__WiseTriosRoom.blk',
  blocksW: 4,
  blocksH: 4,
  warps: [
    { x: 7, y: 4, targetMapId: 'ecruteak_city', targetX: 20, targetY: 2 },
    { x: 7, y: 5, targetMapId: 'ecruteak_city', targetX: 20, targetY: 3 },
    { x: 1, y: 4, targetMapId: 'ecruteak_tin_tower_entrance', targetX: 17, targetY: 3 },
  ],
});
