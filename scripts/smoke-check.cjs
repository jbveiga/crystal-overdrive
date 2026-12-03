/**
 * Smoke check on the real product: serves dist/ with `vite preview`, opens it in headless Chrome and
 * fails unless the game reports a completed boot, throws no page error, draws its title screen and, after
 * continuing a seeded save, draws the overworld on the game canvas.
 * Passing tests do not prove the game starts. Run `npm run build` first.
 *
 * usage: node scripts/smoke-check.cjs [--root <project-dir>] [--screenshot <file.png>]
 * CHROME_PATH selects a browser binary; otherwise the installed Google Chrome is used.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const { PNG } = require('pngjs');

const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60000;
const SETTLE_MS = 3000;
// A throwaway save in New Bark Town, read through the game's localStorage save mirror
const SEED_SAVE = {
  version: 1,
  timestamp: 1,
  player: { name: 'SMOKE', gender: 'BOY', mapId: 'new_bark_town', x: 13, y: 6, direction: 'DOWN', speedMultiplier: 1, badges: [], money: 3000 },
  party: [],
  inventory: { balls: {}, tms: [] },
  roamers: [],
  defeatedTrainers: [],
};
// A blank page is one flat colour; the title screen has gradients, sprites and text
const MIN_COLOURS = 24;
const MAX_DOMINANT_SHARE = 0.97;

function arg(name, fallback) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? path.resolve(process.argv[at + 1]) : fallback;
}

/** Colour variety of a screenshot, ignoring the lowest bits so that noise does not count. */
function measureScreen(buffer) {
  const { data } = PNG.sync.read(buffer);
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return { colours: counts.size, dominantShare: Math.max(...counts.values()) / (data.length / 4) };
}

async function main() {
  const root = arg('--root', path.resolve(__dirname, '..'));
  const shot = arg('--screenshot', path.join(os.tmpdir(), 'crystal-overdrive-smoke.png'));
  if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('no dist/index.html: run `npm run build` first');

  const { preview } = await import('vite');
  const server = await preview({ root, configFile: path.join(root, 'vite.config.ts'), preview: { port: 4179, host: '127.0.0.1' } });
  const url = server.resolvedUrls.local[0];
  let browser;
  const failures = [];
  const warnings = [];
  try {
    browser = await chromium.launch({
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript((save) => localStorage.setItem('crystal-overdrive-save', JSON.stringify(save)), SEED_SAVE);
    page.on('pageerror', (err) => failures.push(`page error: ${err.message}`));
    page.on('console', (msg) => msg.type() === 'error' && warnings.push(`console error: ${msg.text()}`));
    page.on('response', (res) => res.url().startsWith(url) && res.status() >= 400 && warnings.push(`HTTP ${res.status()}: ${res.url()}`));

    const booted = page
      .waitForEvent('console', { predicate: (msg) => msg.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
      .then(() => true, () => false);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    if (!(await booted)) failures.push(`the game did not report a completed boot within ${BOOT_TIMEOUT_MS / 1000} s`);
    await page.waitForTimeout(SETTLE_MS);

    const check = async (label, file) => {
      const { colours, dominantShare } = measureScreen(await page.screenshot({ path: file }));
      console.log(`SMOKE: ${label}: ${colours} colours, dominant ${(dominantShare * 100).toFixed(1)}% | ${file}`);
      if (colours < MIN_COLOURS || dominantShare > MAX_DOMINANT_SHARE) failures.push(`${label} is blank or nearly blank`);
    };
    const build = await page.evaluate(() => document.querySelector('meta[name="build-id"]')?.getAttribute('content'));
    console.log(`SMOKE: build ${build ?? '(untagged)'}`);
    await check('title screen', shot);

    // First key unlocks the title gate, the second picks CONTINUE
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1000);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(SETTLE_MS);
    await page.screenshot({ path: shot.replace(/\.png$/, '-overworld.png') });
    // The renderer already draws behind the title screen, so confirm that CONTINUE really left it
    if (await page.locator('#title-build-tag').isVisible()) failures.push('CONTINUE did not leave the title screen');
    if (!(await page.getByText('NEW BARK TOWN').first().isVisible())) failures.push('the overworld location label did not appear');
    // Hide every HTML overlay, so that only what the renderer drew is judged
    await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
    await check('game canvas', shot.replace(/\.png$/, '-canvas.png'));
  } catch (err) {
    // Keep what was already found: a broken page often also breaks the later steps
    failures.push(err.message.split('\n')[0]);
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }

  for (const line of warnings.slice(0, 10)) console.log(`SMOKE warning: ${line}`);
  for (const line of failures) console.error(`SMOKE FAIL: ${line}`);
  if (!failures.length) console.log('SMOKE OK');
  process.exit(failures.length ? 1 : 0);
}

main().catch((err) => {
  console.error(`SMOKE FAIL: ${err.message}`);
  process.exit(1);
});
