#!/usr/bin/env node
/**
 * Extracts the authentic Game Corner card flip sprites from
 * .pokecrystal-ref/gfx/card_flip/ (card_flip_2.png, off.png, on.png)
 * with palettes from card_flip.pal into public/assets/sprites/card_flip/.
 */
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, '.pokecrystal-ref/gfx/card_flip');
const OUT_DIR = path.join(ROOT, 'public/assets/sprites/card_flip');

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

const GRAY_TO_IDX = { 255: 0, 170: 1, 85: 2, 0: 3 };

function extractRegion(src, x0, y0, w, h, pal, outName) {
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const si = ((y0 + y) * src.width + (x0 + x)) * 4;
      const di = (y * w + x) * 4;
      const idx = GRAY_TO_IDX[src.data[si]] ?? 0;
      const [r, g, b, a] = pal[idx];
      out.data[di] = r;
      out.data[di + 1] = g;
      out.data[di + 2] = b;
      out.data[di + 3] = a;
    }
  }
  const outPath = path.join(OUT_DIR, outName);
  fs.writeFileSync(outPath, PNG.sync.write(out));
  console.log(`wrote ${path.relative(ROOT, outPath)} (${w}x${h})`);
}

function main() {
  const sheet = PNG.sync.read(fs.readFileSync(path.join(SRC_DIR, 'card_flip_2.png')));
  const offPng = PNG.sync.read(fs.readFileSync(path.join(SRC_DIR, 'off.png')));
  const onPng = PNG.sync.read(fs.readFileSync(path.join(SRC_DIR, 'on.png')));
  const palettes = parsePalettes(fs.readFileSync(path.join(SRC_DIR, 'card_flip.pal'), 'utf8'));
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // Small 16x16 Pokémon icons (row headers on the bet board)
  extractRegion(sheet, 0, 0, 16, 16, palettes[1], 'pika_icon.png');
  extractRegion(sheet, 0, 16, 16, 16, palettes[2], 'jigg_icon.png');
  extractRegion(sheet, 0, 32, 16, 16, palettes[3], 'poli_icon.png');
  extractRegion(sheet, 0, 48, 16, 16, palettes[4], 'odd_icon.png');

  // Large 24x24 Pokémon portraits (turned-up cards)
  extractRegion(sheet, 0, 64, 24, 24, palettes[1], 'pika_card.png');
  extractRegion(sheet, 0, 88, 24, 24, palettes[2], 'jigg_card.png');
  extractRegion(sheet, 0, 112, 24, 24, palettes[4], 'odd_card.png');
  extractRegion(sheet, 0, 136, 24, 24, palettes[3], 'poli_card.png');

  // Indicator lights (8x8)
  extractRegion(offPng, 0, 0, 8, 8, palettes[0], 'light_off.png');
  extractRegion(onPng, 0, 0, 8, 8, palettes[8], 'light_on.png');
}

main();
