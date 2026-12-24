/**
 * extract-original-sprites.cjs
 * Converts original Pokemon Crystal 16x96 grayscale overworld sprite sheets
 * from .pokecrystal-ref/gfx/sprites/ into Crystal Overdrive's 144x32 RGBA
 * 9-frame sprite sheet format using the day palette from
 * .pokecrystal-ref/gfx/overworld/npc_sprites.pal.
 *
 * Pokémon on the map (SPRITE_HO_OH, SPRITE_LUGIA) have no sheet in gfx/sprites/:
 * the original draws them with their 16x32 two-frame menu icon (sprite_mons.asm,
 * then menu_icons.asm). Those icons are read from scripts/pokecrystal_raw/.
 */

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, '.pokecrystal-ref/gfx/sprites');
const PAL_FILE = path.join(ROOT, '.pokecrystal-ref/gfx/overworld/npc_sprites.pal');
const OUT_DIR = path.join(ROOT, 'public/assets/sprites/characters');

function parseDayPalettes(palText) {
  const palettes = {};
  let inDay = false;
  for (const rawLine of palText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '; day') {
      inDay = true;
      continue;
    }
    if (inDay && line.startsWith(';')) {
      break;
    }
    if (!inDay || !line.startsWith('RGB ')) continue;
    const [rgbPart, commentPart] = line.split(';');
    const name = (commentPart || '').trim();
    const nums = rgbPart
      .replace('RGB ', '')
      .split(',')
      .map((s) => Number(s.trim()));
    if (!name || nums.length !== 12) continue;
    palettes[name] = [0, 3, 6, 9].map((i) => [
      Math.round((nums[i] * 255) / 31),
      Math.round((nums[i + 1] * 255) / 31),
      Math.round((nums[i + 2] * 255) / 31),
    ]);
  }
  return palettes;
}

// 9 destination frames in 144x32 sheet:
// 0 downStand, 1 upStand, 2 sideStand, 3 downWalk1, 4 downWalk2,
// 5 upWalk1, 6 upWalk2, 7 sideWalk1, 8 sideWalk2
// Source 16x96 sheet has 6 frames: 0 downStand, 1 upStand, 2 sideStand,
// 3 downWalk, 4 upWalk, 5 sideWalk.
const FRAME_MAP = [
  { src: 0, flip: false },
  { src: 1, flip: false },
  { src: 2, flip: false },
  { src: 3, flip: false },
  { src: 3, flip: true },
  { src: 4, flip: false },
  { src: 4, flip: true },
  { src: 5, flip: false },
  { src: 2, flip: false },
];

const SPRITES = [
  { src: 'cooltrainer_m.png', out: 'cooltrainer_m.png', pal: 'blue' },
  { src: 'clair.png', out: 'clair.png', pal: 'red' },
  { src: 'pryce.png', out: 'pryce.png', pal: 'brown' },
  { src: 'fairy.png', out: 'fairy.png', pal: 'red' },
  { src: 'bird.png', out: 'bird.png', pal: 'red' },
  { src: 'monster.png', out: 'monster.png', pal: 'green' },
  { src: 'gym_guide.png', out: 'gym_guide.png', pal: 'blue' },
];

// Icon frame 0 fills the standing frames, icon frame 1 the walking frames.
const ICON_FRAME_MAP = [0, 0, 0, 1, 1, 1, 1, 1, 1].map((src) => ({ src, flip: false }));

// Palettes are the PAL_NPC_* of each object_event in TinTowerRoof.asm and WhirlIslandLugiaChamber.asm.
const ICONS = [
  { src: 'gfx__icons__ho_oh.png', out: 'ho_oh.png', pal: 'red' },
  { src: 'gfx__icons__lugia.png', out: 'lugia.png', pal: 'blue' },
];

function convertSprite(spec, palettes, srcDir = SRC_DIR, frameMap = FRAME_MAP) {
  const srcPath = path.join(srcDir, spec.src);
  const srcHeight = (Math.max(...frameMap.map((f) => f.src)) + 1) * 16;
  const pal = palettes[spec.pal];
  if (!pal) throw new Error(`Unknown palette: ${spec.pal}`);
  const srcPng = PNG.sync.read(fs.readFileSync(srcPath));
  if (srcPng.width !== 16 || srcPng.height < srcHeight) {
    throw new Error(`Unexpected dimensions for ${spec.src}: ${srcPng.width}x${srcPng.height}`);
  }

  const outPng = new PNG({ width: 144, height: 32 });
  for (let destIdx = 0; destIdx < frameMap.length; destIdx++) {
    const { src, flip } = frameMap[destIdx];
    const destStartX = destIdx * 16;
    const srcStartY = src * 16;

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const sx = flip ? 15 - x : x;
        const srcOff = ((srcStartY + y) * srcPng.width + sx) * 4;
        const lum = srcPng.data[srcOff]; // grayscale RGB
        const a = srcPng.data[srcOff + 3];

        // Map 2-bit GBC grayscale (white ~255, light ~170, dark ~85, black ~0)
        // to palette index 0 (transparent), 1, 2, 3.
        let idx;
        if (a === 0 || lum >= 220) idx = 0;
        else if (lum >= 130) idx = 1;
        else if (lum >= 45) idx = 2;
        else idx = 3;

        const destOff = ((y + 16) * 144 + destStartX + x) * 4;
        if (idx === 0) {
          outPng.data[destOff] = 0;
          outPng.data[destOff + 1] = 0;
          outPng.data[destOff + 2] = 0;
          outPng.data[destOff + 3] = 0;
        } else {
          outPng.data[destOff] = pal[idx][0];
          outPng.data[destOff + 1] = pal[idx][1];
          outPng.data[destOff + 2] = pal[idx][2];
          outPng.data[destOff + 3] = 255;
        }
      }
    }
  }

  const outPath = path.join(OUT_DIR, spec.out);
  fs.writeFileSync(outPath, PNG.sync.write(outPng));
  console.log(`Extracted ${spec.out} (${spec.pal})`);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rawDir = path.join(ROOT, 'scripts/pokecrystal_raw');
  const iconPalettes = parseDayPalettes(
    fs.readFileSync(path.join(rawDir, 'gfx__overworld__npc_sprites.pal'), 'utf8')
  );
  for (const spec of ICONS) {
    convertSprite(spec, iconPalettes, rawDir, ICON_FRAME_MAP);
  }

  const palettes = parseDayPalettes(fs.readFileSync(PAL_FILE, 'utf8'));
  for (const spec of SPRITES) {
    convertSprite(spec, palettes);
  }
}

main();
