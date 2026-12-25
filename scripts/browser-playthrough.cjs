/**
 * Browser playthrough: drives the built game from the title screen with real key events.
 * Serves dist/ with `vite preview` on a free port, opens headless Chrome, then walks the stages
 * in order. Each milestone writes a screenshot to test-results/playthrough/. Any page error fails
 * the run, and the run stops at the first stage it cannot pass, with a message naming that stage.
 *
 * usage: node scripts/browser-playthrough.cjs [--root <project-dir>] [--out <dir>]
 * CHROME_PATH selects a browser binary; otherwise the installed Google Chrome is used.
 * Run `npm run build` first.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { chromium } = require('playwright-core');

const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60000;
const STAGE_TIMEOUT_MS = 60000;
const PLAYER_NAME = 'ASH';
const ROOT = arg('--root', path.resolve(__dirname, '..'));
const OUT = arg('--out', path.join(ROOT, 'test-results', 'playthrough'));

function arg(name, fallback) {
  const at = process.argv.indexOf(name);
  return at >= 0 ? path.resolve(process.argv[at + 1]) : fallback;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

class StageFailure extends Error {}
let currentPage = null;

/** Runs the stage body; prints the result and rethrows failures with the stage name. */
async function stage(name, body, log) {
  const started = Date.now();
  try {
    await body();
    log.push({ name, ok: true, ms: Date.now() - started });
    console.log(`PLAYTHROUGH: PASS ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  } catch (err) {
    log.push({ name, ok: false, ms: Date.now() - started, error: err.message });
    if (currentPage) await currentPage.screenshot({ path: path.join(OUT, `fail-${log.length}.png`) }).catch(() => {});
    console.log(`PLAYTHROUGH: STOP at "${name}": ${err.message}`);
    throw new StageFailure(name);
  }
}

async function waitFor(predicate, label, timeout = STAGE_TIMEOUT_MS, interval = 250) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, interval));
  }
  throw new Error(`timed out after ${timeout / 1000} s waiting for ${label}`);
}

async function main() {
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('no dist/index.html: run `npm run build` first');
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT, f));

  const port = await freePort();
  const { preview } = await import('vite');
  const server = await preview({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), preview: { port, strictPort: true, host: '127.0.0.1' } });
  const url = server.resolvedUrls.local[0];

  const started = Date.now();
  const log = [];
  const pageErrors = [];
  let browser;
  let failedAt = null;
  try {
    browser = await chromium.launch({
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    currentPage = page;
    page.on('pageerror', (err) => pageErrors.push(err.message));
    const shot = (file) => page.screenshot({ path: path.join(OUT, file) });
    const press = async (key, wait = 400) => {
      await page.keyboard.press(key);
      await page.waitForTimeout(wait);
    };
    const titleVisible = () => page.evaluate(() => {
      const el = document.getElementById('title-build-tag');
      return !!el && el.offsetParent !== null;
    });
    const introVisible = () => page.evaluate(() => {
      const el = document.getElementById('intro-sequence-root');
      return !!el && getComputedStyle(el).display !== 'none';
    });
    // The location label lives in the overworld HUD; other screens also hold map names in the DOM
    const locationLabel = () => page.evaluate(() => document.getElementById('overworld-hud-container')?.textContent || '');

    await stage('boot: game reports a completed boot', async () => {
      const booted = page
        .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
        .then(() => true, () => false);
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      if (!(await booted)) throw new Error(`no boot line within ${BOOT_TIMEOUT_MS / 1000} s`);
      await page.waitForTimeout(1500);
      await shot('01-title.png');
      if (!(await titleVisible())) throw new Error('title screen not visible after boot');
    }, log);

    await stage('title: New Game starts the intro', async () => {
      await press('Enter', 1000); // unlock the "press any key" gate
      // No save exists, so the cursor already rests on NEW GAME
      await press('Enter', 1200);
      await waitFor(introVisible, 'the Professor Oak intro to appear');
      await shot('02-intro-start.png');
    }, log);

    await stage('intro: welcome, Pokémon reveal, gender, name, clock, shrink warp', async () => {
      const dialogueHas = (text) => page.evaluate((t) => (document.getElementById('intro-sequence-root')?.textContent || '').includes(t), text);
      // WELCOME has 3 pages and POKEMON_REVEAL has 3: six Enters reach GENDER_SELECT (BOY is the default)
      for (let i = 0; i < 6; i++) await press('Enter', 500);
      await waitFor(() => dialogueHas('Are you a BOY?'), 'the gender question', 10000, 200);
      await press('Enter', 500); // GENDER_SELECT -> NAME_INPUT
      await waitFor(() => dialogueHas("Let's begin with your name"), 'the name prompt', 10000, 200);
      for (const ch of PLAYER_NAME) await press(ch, 150);
      await press('Enter', 500); // NAME_INPUT -> CLOCK_SETUP
      await waitFor(() => dialogueHas('Pokégear clock'), 'the clock setup', 10000, 200);
      await press('Enter', 500); // CLOCK_SETUP -> SHRINK_WARP
      await waitFor(() => dialogueHas('are you ready'), 'the final intro line', 10000, 200);
      await press('Enter', 1000); // SHRINK_WARP -> complete
      await waitFor(async () => !(await introVisible()), 'the intro to close');
      await shot('03-intro-complete.png');
    }, log);

    await stage('bedroom: the overworld is drawn after the intro', async () => {
      await page.waitForTimeout(1500);
      if (await introVisible()) throw new Error('intro still visible');
      await shot('04-bedroom.png');
    }, log);

    // The stairs sit two tiles above the player's start in the bedroom (Player's Room)
    await stage('house: walk to the stairs and go down to Player\'s House', async () => {
      await page.keyboard.down('ArrowUp');
      await page.waitForTimeout(900);
      await page.keyboard.up('ArrowUp');
      // The label is drawn in uppercase by CSS, so match the text case-insensitively
      await waitFor(async () => /player.s house/i.test(await locationLabel()), 'the location label "Player\'s House"', 15000, 300);
      await press('Enter', 600); // Mom's first dialogue, if any
      await shot('05-players-house.png');
    }, log);

    // Down the right-hand wall, left along the bottom, then through the front door (red mat)
    await stage('New Bark Town: leave the house by the front door', async () => {
      const walk = async (key, ms) => {
        await page.keyboard.down(key);
        await page.waitForTimeout(ms);
        await page.keyboard.up(key);
        await page.waitForTimeout(300);
      };
      await walk('ArrowDown', 2000); // to the bottom row of the room
      await walk('ArrowRight', 2500); // along the bottom row to the door mat (about 11 tiles)
      await waitFor(async () => /new bark town/i.test(await locationLabel()), 'the location label "New Bark Town"', 15000, 300);
      await shot('06-new-bark-town.png');
    }, log);

    // Stages after New Bark Town need scripted walking to Elm's lab; not yet driven by this script,
    // so they are reported as not reached instead of guessed.
    const pending = [
      'Professor Elm\'s lab',
      'starter chosen (Elm\'s lab)',
      'Cherrygrove City',
      'Violet City and the first badge',
      'Elite Four and Red',
    ];
    console.log(`PLAYTHROUGH: NOT SCRIPTED YET (stopping here): ${pending.join(' | ')}`);
    void locationLabel; // kept for the stages above once walking is scripted
    void pageErrors;
  } catch (err) {
    if (!(err instanceof StageFailure)) console.log(`PLAYTHROUGH: unexpected error: ${err.stack || err.message}`);
    failedAt = err instanceof StageFailure ? err.message : 'unexpected error';
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close().catch(() => {});
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const last = [...log].reverse().find((s) => s.ok);
    console.log(`PLAYTHROUGH: last stage passed: ${last ? last.name : '(none)'}`);
    console.log(`PLAYTHROUGH: total time ${seconds} s; screenshots in ${path.relative(ROOT, OUT)}`);
    if (pageErrors.length) {
      console.log(`PLAYTHROUGH: page errors (${pageErrors.length}):`);
      for (const e of pageErrors) console.log(`  - ${e}`);
    } else {
      console.log('PLAYTHROUGH: no page errors');
    }
    if (failedAt || pageErrors.length) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
