/**
 * Part 3: captures the remaining screens (Pokégear with has_map_card, Party Summary,
 * Shop BUY / SELL list / SELL confirm, and PC Box Management) and records Escape / X targets.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'docs', 'screenshots', 'browser-verify-2027-01-01');
const BASE_SAVE_PATH = path.join(ROOT, 'test-results', 'playthrough', 'after-whitney.save.json');
const SAVE_KEY = 'crystal-overdrive-save';
const BOOT_LINE = '100% playable & booted';
const CHROME_PATH =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

fs.mkdirSync(OUT_DIR, { recursive: true });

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
  base.timestamp = Date.now() + 8000;
  base.player = { ...base.player, mapId, x, y, direction, money: 25000, speedMultiplier: 4 };
  base.options = { ...base.options, textSpeed: 'INSTANT', encounterRateMode: 'RELAXED', battleAnimations: false };
  base.inventory = {
    ...base.inventory,
    items: {
      ...(base.inventory?.items || {}),
      potion: 5,
      'super-potion': 3,
      repel: 3,
      nugget: 2,
      'fire-stone': 1,
    },
    balls: { ...(base.inventory?.balls || {}), 'poke-ball': 10, 'great-ball': 5 },
    berries: { ...(base.inventory?.berries || {}), berry: 3 },
    tms: Array.from(new Set([...(base.inventory?.tms || []), 'TM01', 'TM02'])),
    keyItems: Array.from(new Set([...(base.inventory?.keyItems || []), 'map-card', 'radio-card', 'town-map'])),
  };
  const flags = Array.isArray(base.storyFlags) ? base.storyFlags : [];
  base.storyFlags = Array.from(new Set([...flags, 'has_map_card', 'has_radio_card', 'slowpoke_well_cleared']));
  if (base.storage && Array.isArray(base.storage.boxes) && base.storage.boxes[0] && base.storage.boxes[0].length === 0 && base.party?.[1]) {
    base.storage.boxes[0].push({ ...base.party[1], nickname: 'BoxTogepi' });
  }
  return base;
}

async function listVisibleUi(page) {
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

async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT_DIR, name) });
  console.log('Saved:', name);
}

async function dismissDialogues(page, max = 8) {
  for (let i = 0; i < max; i++) {
    const dlg = await page.evaluate(() => {
      const b = document.querySelector('#dialogue-box, #overworld-dialogue, .dialogue-box');
      if (!b) return false;
      const st = window.getComputedStyle(b);
      return st.display !== 'none' && st.visibility !== 'hidden' && b.getBoundingClientRect().height > 0;
    });
    if (!dlg) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
  }
}

async function loadAt(page, mapId, x, y, direction) {
  const save = buildSave(mapId, x, y, direction);
  await page.evaluate(({ k, d }) => localStorage.setItem(k, JSON.stringify(d)), { k: SAVE_KEY, d: save });
  const booted = page.waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: 60000 }).then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error('boot timeout ' + mapId);
  await page.waitForTimeout(900);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    const d = await page.evaluate(() => window.__crystalDebug?.());
    if (d?.gameState === 'OVERWORLD' && d?.mapId === mapId) break;
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(400);
  await dismissDialogues(page, 4);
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
  const results = [];
  const pageErrors = [];
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    // 1. Pokégear with has_map_card
    await loadAt(page, 'goldenrod_city', 18, 22, 'DOWN');
    await page.click('#start-menu-btn');
    await page.waitForTimeout(250);
    await page.click('#start-opt-pokegear');
    await page.waitForTimeout(450);
    const pgUi = await listVisibleUi(page);
    await shot(page, '10-pokegear-open.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const pgEsc = await listVisibleUi(page);
    results.push({ screen: 'Pokégear (with map-card)', ui: pgUi, afterEsc: pgEsc });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // 2. Party Summary
    await page.click('#start-menu-btn');
    await page.waitForTimeout(250);
    await page.click('#start-opt-pokemon');
    await page.waitForTimeout(350);
    // Click the first Pokémon card inside #party-list or #party-modal
    await page.evaluate(() => {
      const slot = document.querySelector('[data-party-slot], .party-slot-card, #party-modal [data-index="0"]');
      if (slot) slot.click();
    });
    await page.waitForTimeout(250);
    let sumBtn = await page.$('.party-action-summary-btn');
    if (!sumBtn) {
      // Fallback: click element containing TYPHLOSION
      await page.click('#party-modal div:has-text("TYPHLOSION")').catch(() => {});
      await page.waitForTimeout(250);
      sumBtn = await page.$('.party-action-summary-btn');
    }
    if (sumBtn) {
      await sumBtn.click();
      await page.waitForTimeout(350);
      await shot(page, '05-summary.png');
      const sumUi = await listVisibleUi(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const sumEsc = await listVisibleUi(page);
      results.push({ screen: 'Party Summary', ui: sumUi, afterEsc: sumEsc });
    } else {
      await shot(page, '05-summary-debug.png');
      results.push({ screen: 'Party Summary', note: 'summary btn not found' });
    }

    // 3. Shop (dept_clerk_2f at 13,5 with talkAcrossCounter: true -> stand at 11,5 facing RIGHT)
    await loadAt(page, 'goldenrod_dept_store_2f', 11, 5, 'RIGHT');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 6);
    await page.waitForTimeout(350);
    const martUi = await listVisibleUi(page);
    if (martUi.includes('bag-modal')) {
      await shot(page, '15-shop-buy.png');
      await page.click('.mart-mode-sell');
      await page.waitForTimeout(300);
      await shot(page, '16-shop-sell-list.png');
      const sellBtn = await page.$('.mart-sell-btn');
      if (sellBtn) {
        await sellBtn.click();
        await page.waitForTimeout(300);
        await shot(page, '17-shop-sell-confirm.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
        const afterSellConfirmEsc = await listVisibleUi(page);
        const stillConfirm = await page.evaluate(() => Boolean(document.querySelector('.mart-sell-confirm')));
        results.push({ screen: 'Shop SELL confirm', afterEsc: afterSellConfirmEsc, stillConfirm });
      }
      results.push({ screen: 'Shop BUY & SELL', status: 'opened' });
    } else {
      await shot(page, '15-shop-not-opened.png');
      results.push({ screen: 'Shop', status: 'not opened', martUi });
    }

    // 4. PC Box Management (goldenrod_poke_center PC at 9,1 -> stand at 9,2 facing UP)
    await loadAt(page, 'goldenrod_poke_center', 9, 2, 'UP');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 6);
    await page.waitForTimeout(400);
    const pcUi = await listVisibleUi(page);
    await shot(page, '20-pc-box.png');
    if (pcUi.some((id) => id.includes('box'))) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const pcEsc = await listVisibleUi(page);
      results.push({ screen: 'PC Box', ui: pcUi, afterEsc: pcEsc });
    } else {
      results.push({ screen: 'PC Box', ui: pcUi, note: 'did not open' });
    }

    fs.writeFileSync(path.join(OUT_DIR, 'results-part3.json'), JSON.stringify({ results, pageErrors }, null, 2));
    console.log('PART 3 DONE. Errors:', pageErrors.length);
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    preview.kill('SIGTERM');
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
