/**
 * Verifies the 4 fixes found during the 2027-01-01 browser pass:
 * 1. Bag Toss Confirm: Escape / X cancels toss banner first, keeps Bag open.
 * 2. Shop SELL Confirm: Escape / X returns to SELL list first, keeps Shop open.
 * 3. Goldenrod Dept. Store 2F clerk_13_6 talks across the counter from (11,6).
 * 4. Kurt Crafting Modal closes on X (shared B key) as well as Escape / B.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const BASE_SAVE_PATH = path.join(ROOT, 'test-results', 'playthrough', 'after-whitney.save.json');
const SAVE_KEY = 'crystal-overdrive-save';
const BOOT_LINE = '100% playable & booted';
const CHROME_PATH =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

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

function buildSave(mapId, x, y, direction) {
  const base = JSON.parse(fs.readFileSync(BASE_SAVE_PATH, 'utf8'));
  base.timestamp = Date.now() + 10000;
  base.player = { ...base.player, mapId, x, y, direction, money: 25000, speedMultiplier: 4 };
  base.options = { ...base.options, textSpeed: 'INSTANT', encounterRateMode: 'RELAXED', battleAnimations: false };
  base.inventory = {
    ...base.inventory,
    items: {
      ...(base.inventory?.items || {}),
      potion: 5,
      repel: 3,
      nugget: 2,
      red_apricorn: 3,
    },
    balls: { ...(base.inventory?.balls || {}), 'poke-ball': 10 },
    berries: { ...(base.inventory?.berries || {}), berry: 3 },
    tms: Array.from(new Set([...(base.inventory?.tms || []), 'TM01'])),
    keyItems: Array.from(new Set([...(base.inventory?.keyItems || []), 'map-card'])),
  };
  const flags = Array.isArray(base.storyFlags) ? base.storyFlags : [];
  base.storyFlags = Array.from(new Set([...flags, 'has_map_card', 'slowpoke_well_cleared', 'APRICORN_CRAFTING_UNLOCKED']));
  return base;
}

async function listUi(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('[id$="-modal"], [id$="-panel"], [id$="-overlay"], [role="dialog"]')) {
      if (el.id === 'ui-overlay') continue;
      const st = window.getComputedStyle(el);
      if (st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity || '1') > 0) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) out.push(el.id || el.className);
      }
    }
    return Array.from(new Set(out));
  });
}

async function dismiss(page, max = 6) {
  for (let i = 0; i < max; i++) {
    const open = await page.evaluate(() => {
      const b = document.querySelector('#dialogue-box, #overworld-dialogue, .dialogue-box');
      if (!b) return false;
      const st = window.getComputedStyle(b);
      return st.display !== 'none' && st.visibility !== 'hidden' && b.getBoundingClientRect().height > 0;
    });
    if (!open) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(220);
  }
}

async function loadAt(page, mapId, x, y, direction) {
  const save = buildSave(mapId, x, y, direction);
  await page.evaluate(({ k, d }) => localStorage.setItem(k, JSON.stringify(d)), { k: SAVE_KEY, d: save });
  const booted = page.waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: 60000 }).then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error('boot timeout ' + mapId);
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(450);
  await page.keyboard.press('Enter');
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const d = await page.evaluate(() => window.__crystalDebug?.());
    if (d?.gameState === 'OVERWORLD' && d?.mapId === mapId) break;
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(350);
  await dismiss(page, 4);
}

async function run() {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  const preview = spawn(
    path.join(ROOT, 'node_modules', '.bin', 'vite'),
    ['preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('vite timeout')), 20000);
    const on = (b) => { if (b.toString().includes(String(port)) || b.toString().includes('Local:')) { clearTimeout(t); res(); } };
    preview.stdout.on('data', on);
    preview.stderr.on('data', on);
  });

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });
  const errors = [];
  const checks = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    // 1. Bag Toss Confirm Escape
    await loadAt(page, 'goldenrod_city', 18, 22, 'DOWN');
    await page.click('#start-menu-btn');
    await page.waitForTimeout(250);
    await page.click('#start-opt-bag');
    await page.waitForTimeout(300);
    await page.click('.toss-item-btn');
    await page.waitForTimeout(200);
    const tossVisibleBefore = await page.evaluate(() => {
      const b = document.getElementById('bag-feedback-banner');
      return b && window.getComputedStyle(b).display !== 'none' && Boolean(b.querySelector('.toss-cancel-btn'));
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const uiAfterTossEsc1 = await listUi(page);
    const tossVisibleAfter1 = await page.evaluate(() => {
      const b = document.getElementById('bag-feedback-banner');
      return b && window.getComputedStyle(b).display !== 'none';
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const uiAfterTossEsc2 = await listUi(page);
    checks.push({
      fix: 'Bag Toss Confirm Escape',
      pass: tossVisibleBefore && !tossVisibleAfter1 && uiAfterTossEsc1.includes('bag-modal') && uiAfterTossEsc2.includes('start-menu-panel'),
      detail: { tossVisibleBefore, tossVisibleAfter1, uiAfterTossEsc1, uiAfterTossEsc2 },
    });

    // 2 & 3. Goldenrod Dept. Store 2F clerk_13_6 across counter + Shop SELL confirm Escape
    await loadAt(page, 'goldenrod_dept_store_2f', 11, 6, 'RIGHT');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    await dismiss(page, 6);
    await page.waitForTimeout(300);
    const martUi = await listUi(page);
    let sellConfirmPass = false;
    let sellDetail = {};
    if (martUi.includes('bag-modal')) {
      await page.click('.mart-mode-sell');
      await page.waitForTimeout(250);
      await page.click('.mart-sell-btn');
      await page.waitForTimeout(250);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const afterEsc1 = await listUi(page);
      const onSellList = await page.evaluate(() => Boolean(document.querySelector('.mart-sell-row')) && !document.querySelector('.mart-sell-confirm'));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      const afterEsc2 = await listUi(page);
      sellConfirmPass = afterEsc1.includes('bag-modal') && onSellList && afterEsc2.length === 0;
      sellDetail = { afterEsc1, onSellList, afterEsc2 };
    }
    checks.push({
      fix: 'Dept Store 2F clerk_13_6 talkAcrossCounter',
      pass: martUi.includes('bag-modal'),
      detail: { martUi },
    });
    checks.push({
      fix: 'Shop SELL Confirm Escape',
      pass: sellConfirmPass,
      detail: sellDetail,
    });

    // 4. Kurt Crafting Modal X key
    await loadAt(page, 'kurts_house', 3, 3, 'UP');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismiss(page, 6);
    await page.waitForTimeout(300);
    const kurtOpen = await listUi(page);
    await page.keyboard.press('x');
    await page.waitForTimeout(250);
    const kurtAfterX = await listUi(page);
    checks.push({
      fix: 'Kurt Crafting Modal closes on X',
      pass: kurtOpen.includes('kurt-crafting-modal-overlay') && !kurtAfterX.includes('kurt-crafting-modal-overlay'),
      detail: { kurtOpen, kurtAfterX },
    });

    console.log(JSON.stringify({ errors, checks }, null, 2));
    if (errors.length > 0 || checks.some((c) => !c.pass)) process.exitCode = 1;
  } finally {
    await browser.close();
    preview.kill('SIGTERM');
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
