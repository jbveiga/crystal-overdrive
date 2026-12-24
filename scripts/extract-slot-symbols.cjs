#!/usr/bin/env node
/**
 * Extracts the 6 authentic Game Corner slot machine reel symbols (16x16 PNGs)
 * from .pokecrystal-ref/gfx/slots/slots_2.png with palettes from slots.pal.
 */
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SRC_PNG = path.join(ROOT, '.pokecrystal-ref/gfx/slots/slots_2.png');
const SRC_PAL = path.join(ROOT, '.pokecrystal-ref/gfx/slots/slots.pal');
const OUT_DIR = path.join(ROOT, 'public/assets/sprites/slots');

function parsePalettes(palText) {
  const colors = [];
  const re = /RGB\s+(\d+),\s*(\d+),\s*(\d+)/g;
  let m;
  while ((m = re.exec(palText)) !== null) {
    colors.push([
      Math.round((Number(m[1]) * 255) / 31),
      Math.round((Number(m[2]) * 255) / 31),
      Math.round((Number(m[3]) * 255) / 31),
      255,
    ]);
  }
  const palettes = [];
  for (let i = 0; i < colors.length; i += 4) {
    palettes.push(colors.slice(i, i + 4));
  }
  return palettes;
}

const SYMBOLS = [
  { name: 'seven', row: 0, palIndex: 8 },
  { name: 'pokeball', row: 1, palIndex: 8 },
  { name: 'cherry', row: 2, palIndex: 8 },
  { name: 'pikachu', row: 3, palIndex: 11 },
  { name: 'squirtle', row: 4, palIndex: 12 },
  { name: 'staryu', row: 5, palIndex: 13 },
];

const GRAY_TO_IDX = { 255: 0, 170: 1, 85: 2, 0: 3 };

function main() {
  const src = PNG.sync.read(fs.readFileSync(SRC_PNG));
  const palettes = parsePalettes(fs.readFileSync(SRC_PAL, 'utf8'));
  fs.mkdirSync(OUT_DIR, { recursive: true });

  for (const sym of SYMBOLS) {
    const out = new PNG({ width: 16, height: 16 });
    const pal = palettes[sym.palIndex];
    const y0 = sym.row * 16;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const si = ((y0 + y) * src.width + x) * 4;
        const di = (y * 16 + x) * 4;
        const idx = GRAY_TO_IDX[src.data[si]] ?? 0;
        const [r, g, b, a] = pal[idx];
        out.data[di] = r;
        out.data[di + 1] = g;
        out.data[di + 2] = b;
        out.data[di + 3] = a;
      }
    }
    const outPath = path.join(OUT_DIR, `${sym.name}.png`);
    fs.writeFileSync(outPath, PNG.sync.write(out));
    console.log(`wrote ${path.relative(ROOT, outPath)} (pal ${sym.palIndex})`);
  }
}

main();
