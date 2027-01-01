/**
 * Real-browser verification script for Crystal Overdrive menus, bag toss/sell,
 * Goldenrod Dept. Store roof, Kurt's house, PC, shop, battle menus, and summary.
 *
 * Serves dist/ via `vite preview` on a free port, opens headless Chrome with
 * playwright-core, drives real clicks and key events, screenshots every screen,
 * checks back buttons / Escape / B (KeyX and KeyB), and writes JSON results to
 * docs/screenshots/browser-verify-2027-01-01/results.json.
 *
 * Usage: node scripts/verify-menus-browser.cjs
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

function buildEnrichedSave(overrides = {}) {
  const base = JSON.parse(fs.readFileSync(BASE_SAVE_PATH, 'utf8'));
  base.timestamp = Date.now() + 5000;
  base.player = {
    ...base.player,
    money: 25000,
    speedMultiplier: 4,
    battleSpeedMultiplier: 3,
    ...overrides.player,
  };
  base.options = {
    ...base.options,
    textSpeed: 'INSTANT',
    encounterRateMode: overrides.encounterRateMode || 'RELAXED',
    battleAnimations: false,
  };
  base.inventory = {
    ...base.inventory,
    items: {
      ...(base.inventory?.items || {}),
      potion: 5,
      'super-potion': 3,
      'hyper-potion': 2,
      repel: 3,
      nugget: 2,
      'fire-stone': 1,
      red_apricorn: 3,
      blu_apricorn: 2,
      ylw_apricorn: 2,
      grn_apricorn: 1,
      wht_apricorn: 1,
      blk_apricorn: 1,
      pnk_apricorn: 1,
    },
    balls: {
      ...(base.inventory?.balls || {}),
      'poke-ball': 10,
      'great-ball': 5,
    },
    berries: {
      ...(base.inventory?.berries || {}),
      berry: 3,
    },
    tms: Array.from(new Set([...(base.inventory?.tms || []), 'TM01', 'TM02', 'HM01', 'HM02', 'HM03'])),
    keyItems: Array.from(
      new Set([
        ...(base.inventory?.keyItems || []),
        'bicycle',
        'old-rod',
        'itemfinder',
        'squirtbottle',
        'town-map',
      ])
    ),
  };
  base.storyFlags = {
    ...(base.storyFlags || {}),
    slowpoke_well_cleared: true,
    kurt_rescued: true,
    ...overrides.storyFlags,
  };
  // Ensure Box 1 has a pokemon for PC test
  if (base.storage && Array.isArray(base.storage.boxes) && base.storage.boxes[0]) {
    if (base.storage.boxes[0].length === 0 && base.party && base.party[1]) {
      base.storage.boxes[0].push({ ...base.party[1], nickname: 'BoxTogepi' });
    }
  }
  return base;
}

async function readDebug(page) {
  return page.evaluate(() => (typeof window.__crystalDebug === 'function' ? window.__crystalDebug() : null));
}

async function listVisibleUi(page) {
  return page.evaluate(() => {
    const out = [];
    const candidates = document.querySelectorAll(
      '[id$="-modal"], [id$="-panel"], [id$="-overlay"], [role="dialog"]'
    );
    for (const el of candidates) {
      if (el.id === 'ui-overlay') continue;
      const style = window.getComputedStyle(el);
      if (style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity || '1') > 0) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          out.push(el.id || el.className);
        }
      }
    }
    return Array.from(new Set(out));
  });
}

async function listVisibleButtons(page, rootSelector = 'body') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel) || document.body;
    const btns = [];
    for (const b of root.querySelectorAll('button')) {
      const st = window.getComputedStyle(b);
      if (st.display === 'none' || st.visibility === 'hidden') continue;
      const r = b.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      btns.push({
        id: b.id || '',
        cls: b.className || '',
        text: (b.innerText || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40),
        disabled: b.disabled,
        pointerEvents: st.pointerEvents,
      });
    }
    return btns;
  }, rootSelector);
}

async function waitFor(page, fn, label, timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await fn()) return true;
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function shot(page, name) {
  const file = path.join(OUT_DIR, name);
  await page.screenshot({ path: file });
  return `docs/screenshots/browser-verify-2027-01-01/${name}`;
}

async function dismissDialogues(page, maxPresses = 15) {
  for (let i = 0; i < maxPresses; i++) {
    const dlg = await page.evaluate(() => {
      const box = document.querySelector('#dialogue-box, #overworld-dialogue, .dialogue-box');
      if (!box) return false;
      const st = window.getComputedStyle(box);
      return st.display !== 'none' && st.visibility !== 'hidden' && box.getBoundingClientRect().height > 0;
    });
    if (!dlg) break;
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
  }
}

async function loadAtMap(page, mapId, x, y, direction, extra = {}) {
  const save = buildEnrichedSave({
    player: { mapId, x, y, direction },
    ...extra,
  });
  await page.evaluate(
    ({ key, data }) => {
      localStorage.setItem(key, JSON.stringify(data));
    },
    { key: SAVE_KEY, data: save }
  );
  const booted = page
    .waitForEvent('console', {
      predicate: (m) => m.text().includes(BOOT_LINE),
      timeout: 60000,
    })
    .then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error(`Boot line not seen for ${mapId}`);
  await page.waitForTimeout(900);
  // Title screen -> CONTINUE
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await waitFor(
    page,
    async () => {
      const d = await readDebug(page);
      return d?.gameState === 'OVERWORLD' && d?.mapId === mapId;
    },
    `overworld ${mapId}`,
    25000
  );
  await page.waitForTimeout(400);
  await dismissDialogues(page, 5);
}

async function openStartMenu(page) {
  const open = await page.evaluate(() => {
    const p = document.getElementById('start-menu-panel');
    return p && window.getComputedStyle(p).display !== 'none';
  });
  if (open) return;
  const menuBtn = await page.$('#start-menu-btn');
  if (menuBtn) {
    await menuBtn.click();
    await page.waitForTimeout(300);
  }
  const openNow = await page.evaluate(() => {
    const p = document.getElementById('start-menu-panel');
    return p && window.getComputedStyle(p).display !== 'none';
  });
  if (!openNow) {
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
  }
}

async function closeAllOverlays(page) {
  for (let i = 0; i < 6; i++) {
    const vis = await listVisibleUi(page);
    if (vis.length === 0) return;
    await page.keyboard.press('Escape');
    await page.waitForTimeout(220);
  }
}

async function run() {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  const preview = spawn(
    path.join(ROOT, 'node_modules', '.bin', 'vite'),
    ['preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  // Wait for vite preview to listen
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('vite preview timeout')), 20000);
    const onData = (buf) => {
      const s = buf.toString();
      if (s.includes(String(port)) || s.includes('Local:')) {
        clearTimeout(timer);
        resolve();
      }
    };
    preview.stdout.on('data', onData);
    preview.stderr.on('data', onData);
    preview.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  const browser = await chromium.launch({
    headless: true,
    executablePath: CHROME_PATH,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
  });

  const pageErrors = [];
  const consoleErrors = [];
  const results = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // 1. Load Goldenrod City overworld
    console.log('Step 1: Goldenrod City overworld & Start Menu');
    await loadAtMap(page, 'goldenrod_city', 18, 22, 'DOWN');
    await shot(page, '01-overworld-goldenrod.png');

    // Open Start Menu
    await openStartMenu(page);
    await page.waitForTimeout(250);
    const startBtns = await listVisibleButtons(page, '#start-menu-panel');
    await shot(page, '02-start-menu.png');
    console.log('Start menu buttons:', startBtns.map((b) => `${b.id}:${b.text}`).join(', '));

    // Test Start Menu back via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const afterStartEsc = await listVisibleUi(page);
    await openStartMenu(page);
    await page.waitForTimeout(300);
    await page.keyboard.press('x');
    await page.waitForTimeout(300);
    const afterStartX = await listVisibleUi(page);
    await openStartMenu(page);
    await page.waitForTimeout(300);
    let startBackBtnTarget = 'none';
    const hasCancel = await page.evaluate(() => {
      const el = document.getElementById('start-opt-cancel');
      return el && window.getComputedStyle(el).display !== 'none';
    });
    if (hasCancel) {
      await page.click('#start-opt-cancel', { timeout: 5000 }).catch((e) => {
        startBackBtnTarget = 'CLICK_ERR: ' + e.message.split('\n')[0];
      });
      await page.waitForTimeout(300);
      if (startBackBtnTarget === 'none') {
        startBackBtnTarget = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      }
    }
    console.log('Start menu Esc:', afterStartEsc, 'X:', afterStartX, 'CancelBtn:', startBackBtnTarget);
    results.push({
      screen: 'Start Menu',
      howReached: '#start-menu-btn in overworld',
      buttons: startBtns.map((b) => b.text).join('; '),
      backBtn: startBackBtnTarget,
      escapeTarget: afterStartEsc.join(',') || 'OVERWORLD',
      bKeyXTarget: afterStartX.join(',') || 'OVERWORLD',
      screenshot: '02-start-menu.png',
    });

    // 2. Pokédex
    console.log('Step 2: Pokédex');
    await openStartMenu(page);
    await page.click('#start-opt-pokedex');
    await page.waitForTimeout(400);
    const dexUi = await listVisibleUi(page);
    await shot(page, '03-pokedex.png');
    const dexBtns = await listVisibleButtons(page, '#pokedex-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const dexEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    // Reopen and test X
    await openStartMenu(page);
    await page.click('#start-opt-pokedex');
    await page.waitForTimeout(300);
    await page.keyboard.press('x');
    await page.waitForTimeout(250);
    const dexX = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Pokédex',
      howReached: 'Start Menu -> #start-opt-pokedex',
      uiVisible: dexUi.join(','),
      buttons: dexBtns.slice(0, 12).map((b) => b.text).join('; '),
      escapeTarget: dexEsc,
      bKeyXTarget: dexX,
      screenshot: '03-pokedex.png',
    });

    // 3. Party & Summary
    console.log('Step 3: Party & Summary');
    await openStartMenu(page);
    await page.click('#start-opt-pokemon');
    await page.waitForTimeout(400);
    const partyUi = await listVisibleUi(page);
    await shot(page, '04-party.png');
    const partyBtns = await listVisibleButtons(page, '#party-modal');
    console.log('Party buttons:', partyBtns.map((b) => `${b.id}.${b.cls}:${b.text}`).join(' | '));
    // Try opening summary
    const summaryBtn = await page.$('button:has-text("SUMMARY"), .party-summary-btn, [data-action="summary"], button:has-text("STATS")');
    let summaryInfo = null;
    if (summaryBtn) {
      await summaryBtn.click();
      await page.waitForTimeout(350);
      await shot(page, '05-summary.png');
      const sumBtns = await listVisibleButtons(page, '#party-modal');
      const sumUi = await listVisibleUi(page);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const sumEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      summaryInfo = { uiVisible: sumUi.join(','), buttons: sumBtns.map((b) => b.text).join('; '), escapeTarget: sumEsc };
      console.log('Summary after Escape:', sumEsc);
    }
    await closeAllOverlays(page);
    // Test Party Escape & X
    await openStartMenu(page);
    await page.click('#start-opt-pokemon');
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const partyEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    await openStartMenu(page);
    await page.click('#start-opt-pokemon');
    await page.waitForTimeout(300);
    await page.keyboard.press('x');
    await page.waitForTimeout(250);
    const partyX = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Party',
      howReached: 'Start Menu -> POKÉMON',
      uiVisible: partyUi.join(','),
      buttons: partyBtns.slice(0, 12).map((b) => b.text).join('; '),
      escapeTarget: partyEsc,
      bKeyXTarget: partyX,
      screenshot: '04-party.png',
    });
    if (summaryInfo) {
      results.push({
        screen: 'Party Summary',
        howReached: 'Party -> SUMMARY button',
        ...summaryInfo,
        screenshot: '05-summary.png',
      });
    }

    // 4. Bag + Tabs + Toss Confirm
    console.log('Step 4: Bag & Toss confirm');
    await openStartMenu(page);
    await page.click('#start-opt-bag');
    await page.waitForTimeout(400);
    await shot(page, '06-bag-items.png');
    const bagBtns = await listVisibleButtons(page, '#bag-modal');
    // Click TMS tab
    await page.click('#tab-tms');
    await page.waitForTimeout(250);
    await shot(page, '07-bag-tms.png');
    // Click BALLS tab
    await page.click('#tab-balls');
    await page.waitForTimeout(250);
    await shot(page, '08-bag-balls.png');
    // Back to ITEMS and click TOSS
    await page.click('#tab-items');
    await page.waitForTimeout(250);
    const tossBtn = await page.$('.toss-item-btn');
    let tossInfo = null;
    if (tossBtn) {
      await tossBtn.click();
      await page.waitForTimeout(250);
      await page.click('.toss-qty-plus');
      await page.waitForTimeout(150);
      await shot(page, '09-bag-toss-confirm.png');
      const qtyBefore = await page.textContent('.toss-qty-value');
      // Test Escape while toss confirmation banner is visible
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const afterTossEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      tossInfo = { qtyBefore, afterTossEsc };
      console.log('Bag Toss after Escape:', afterTossEsc);
    }
    await closeAllOverlays(page);
    // Test Bag X key
    await openStartMenu(page);
    await page.click('#start-opt-bag');
    await page.waitForTimeout(300);
    await page.keyboard.press('x');
    await page.waitForTimeout(250);
    const bagX = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Bag (Items / TMs / Balls)',
      howReached: 'Start Menu -> #start-opt-bag',
      buttons: bagBtns.slice(0, 12).map((b) => b.text).join('; '),
      bKeyXTarget: bagX,
      screenshot: '06-bag-items.png',
    });
    if (tossInfo) {
      results.push({
        screen: 'Bag Toss Confirmation',
        howReached: 'Bag -> TOSS button',
        qty: tossInfo.qtyBefore,
        escapeTarget: tossInfo.afterTossEsc,
        screenshot: '09-bag-toss-confirm.png',
      });
    }

    // 5. Pokégear
    console.log('Step 5: Pokégear');
    await openStartMenu(page);
    await page.click('#start-opt-pokegear');
    await page.waitForTimeout(400);
    const pgUi = await listVisibleUi(page);
    await shot(page, '10-pokegear.png');
    const pgBtns = await listVisibleButtons(page, '#' + (pgUi[0] || 'modal-container'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const pgEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Pokégear',
      howReached: 'Start Menu -> #start-opt-pokegear',
      uiVisible: pgUi.join(','),
      buttons: pgBtns.slice(0, 12).map((b) => b.text).join('; '),
      escapeTarget: pgEsc,
      screenshot: '10-pokegear.png',
    });

    // 5b. Missions
    console.log('Step 5b: Missions');
    await openStartMenu(page);
    await page.waitForTimeout(250);
    const hasMissions = await page.evaluate(() => Boolean(document.getElementById('start-opt-missions')));
    if (hasMissions) {
      await page.click('#start-opt-missions', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(350);
      const misUi = await listVisibleUi(page);
      await shot(page, '10b-missions.png');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const misEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      await closeAllOverlays(page);
      results.push({
        screen: 'Missions',
        howReached: 'Start Menu -> #start-opt-missions',
        uiVisible: misUi.join(','),
        escapeTarget: misEsc,
        screenshot: '10b-missions.png',
      });
    }

    // 6. Trainer Card
    console.log('Step 6: Trainer Card');
    await openStartMenu(page);
    await page.click('#start-opt-trainer');
    await page.waitForTimeout(350);
    const tcUi = await listVisibleUi(page);
    await shot(page, '11-trainer-card.png');
    const tcBtns = await listVisibleButtons(page, '#trainer-card-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const tcEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Trainer Card',
      howReached: 'Start Menu -> #start-opt-trainer',
      uiVisible: tcUi.join(','),
      buttons: tcBtns.map((b) => b.text).join('; '),
      escapeTarget: tcEsc,
      screenshot: '11-trainer-card.png',
    });

    // 7. Options / Settings
    console.log('Step 7: Options');
    await openStartMenu(page);
    await page.click('#start-opt-settings');
    await page.waitForTimeout(350);
    const optUi = await listVisibleUi(page);
    await shot(page, '12-options.png');
    const optBtns = await listVisibleButtons(page, '#settings-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const optEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Options / Settings',
      howReached: 'Start Menu -> #start-opt-settings',
      uiVisible: optUi.join(','),
      buttons: optBtns.slice(0, 12).map((b) => b.text).join('; '),
      escapeTarget: optEsc,
      screenshot: '12-options.png',
    });

    // 8. Save Confirm
    console.log('Step 8: Save');
    await openStartMenu(page);
    await page.click('#start-opt-save');
    await page.waitForTimeout(350);
    const saveUi = await listVisibleUi(page);
    await shot(page, '13-save.png');
    const saveBtns = await listVisibleButtons(page, '#save-confirm-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const saveEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
    await closeAllOverlays(page);
    results.push({
      screen: 'Save Confirm',
      howReached: 'Start Menu -> #start-opt-save',
      uiVisible: saveUi.join(','),
      buttons: saveBtns.map((b) => b.text).join('; '),
      escapeTarget: saveEsc,
      screenshot: '13-save.png',
    });

    // 9. Goldenrod Dept. Store Roof
    console.log('Step 9: Goldenrod Dept. Store Roof');
    await loadAtMap(page, 'goldenrod_dept_store_roof', 8, 4, 'UP');
    await page.waitForTimeout(500);
    await shot(page, '14-goldenrod-dept-store-roof.png');
    const roofDbg = await readDebug(page);
    results.push({
      screen: 'Goldenrod Dept. Store Roof',
      howReached: 'Save load at goldenrod_dept_store_roof (8,4)',
      mapState: JSON.stringify({ mapId: roofDbg?.mapId, x: roofDbg?.x, y: roofDbg?.y }),
      screenshot: '14-goldenrod-dept-store-roof.png',
    });

    // 10. Goldenrod Dept. Store 2F Mart (BUY + SELL + SELL Confirm)
    console.log('Step 10: Shop (BUY & SELL)');
    await loadAtMap(page, 'goldenrod_dept_store_2f', 12, 6, 'RIGHT');
    await page.waitForTimeout(400);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 6);
    await page.waitForTimeout(350);
    let martUi = await listVisibleUi(page);
    if (!martUi.includes('bag-modal')) {
      // Try facing clerk above at (13,5) from (13,6) or (13,7)
      await loadAtMap(page, 'goldenrod_dept_store_2f', 13, 6, 'UP');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(400);
      await dismissDialogues(page, 6);
      martUi = await listVisibleUi(page);
    }
    if (martUi.includes('bag-modal')) {
      await shot(page, '15-shop-buy.png');
      const sellModeBtn = await page.$('.mart-mode-sell');
      if (sellModeBtn) {
        await sellModeBtn.click();
        await page.waitForTimeout(300);
        await shot(page, '16-shop-sell-list.png');
        const firstSellBtn = await page.$('.mart-sell-btn');
        if (firstSellBtn) {
          await firstSellBtn.click();
          await page.waitForTimeout(300);
          await shot(page, '17-shop-sell-confirm.png');
          // Test Escape on sell confirm
          await page.keyboard.press('Escape');
          await page.waitForTimeout(250);
          const afterSellConfirmEsc = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
          results.push({
            screen: 'Shop Sell Confirm',
            howReached: 'Mart Clerk -> SELL tab -> SELL item',
            escapeTarget: afterSellConfirmEsc,
            screenshot: '17-shop-sell-confirm.png',
          });
        }
        await closeAllOverlays(page);
        results.push({
          screen: 'Shop (BUY & SELL)',
          howReached: 'Goldenrod Dept. Store 2F Clerk',
          uiVisible: martUi.join(','),
          screenshot: '15-shop-buy.png',
        });
      }
    } else {
      console.log('Could not open mart modal; visible UI:', martUi);
      results.push({
        screen: 'Shop (BUY & SELL)',
        howReached: 'Goldenrod Dept. Store 2F Clerk',
        issue: 'Mart modal did not open after interacting with clerk',
      });
    }

    // 11. Kurt's House & Kurt Crafting Modal
    console.log("Step 11: Kurt's House");
    await loadAtMap(page, 'kurts_house', 3, 3, 'UP');
    await page.waitForTimeout(400);
    await shot(page, '18-kurts-house.png');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 6);
    await page.waitForTimeout(350);
    const kurtUi = await listVisibleUi(page);
    console.log("Kurt's house UI after talking:", kurtUi);
    if (kurtUi.some((id) => id.includes('kurt'))) {
      await shot(page, '19-kurt-crafting-modal.png');
      // Test X key in Kurt crafting modal
      await page.keyboard.press('x');
      await page.waitForTimeout(250);
      const afterKurtX = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      // Test B key
      await page.keyboard.press('b');
      await page.waitForTimeout(250);
      const afterKurtB = (await listVisibleUi(page)).join(',') || 'OVERWORLD';
      results.push({
        screen: "Kurt's Crafting Modal",
        howReached: "Kurt's House -> talk to Kurt",
        uiVisible: kurtUi.join(','),
        bKeyXTarget: afterKurtX,
        bKeyBTarget: afterKurtB,
        screenshot: '19-kurt-crafting-modal.png',
      });
    } else {
      results.push({
        screen: "Kurt's House",
        howReached: 'Save load at kurts_house (3,3)',
        uiVisible: kurtUi.join(','),
        screenshot: '18-kurts-house.png',
      });
    }

    // 12. PC / Box Management
    console.log('Step 12: PC Box Management');
    await loadAtMap(page, 'goldenrod_poke_center', 0, 2, 'UP');
    await page.waitForTimeout(350);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 4);
    await page.waitForTimeout(350);
    const pcUi = await listVisibleUi(page);
    console.log('PC UI:', pcUi);
    await shot(page, '20-pc-box.png');
    await closeAllOverlays(page);
    results.push({
      screen: 'PC / Box Management',
      howReached: 'Goldenrod Poké Center PC (0,2 facing UP)',
      uiVisible: pcUi.join(','),
      screenshot: '20-pc-box.png',
    });

    // 13. Wild Battle Menus (Route 29 grass)
    console.log('Step 13: Battle Menus');
    await loadAtMap(page, 'route_29', 42, 10, 'LEFT', { encounterRateMode: 'NORMAL' });
    let inBattle = false;
    for (let step = 0; step < 30; step++) {
      const dirKey = step % 2 === 0 ? 'ArrowLeft' : 'ArrowRight';
      await page.keyboard.down(dirKey);
      await page.waitForTimeout(260);
      await page.keyboard.up(dirKey);
      await page.waitForTimeout(220);
      const d = await readDebug(page);
      if (d?.gameState === 'BATTLE') {
        inBattle = true;
        break;
      }
    }
    if (inBattle) {
      await page.waitForTimeout(900);
      await dismissDialogues(page, 8);
      await page.waitForTimeout(400);
      await shot(page, '21-battle-main.png');
      const fightBtn = await page.$('#btn-fight, button:has-text("FIGHT")');
      if (fightBtn) {
        await fightBtn.click();
        await page.waitForTimeout(350);
        await shot(page, '22-battle-moves.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      const bagBtn = await page.$('#btn-bag, button:has-text("BAG")');
      if (bagBtn) {
        await bagBtn.click();
        await page.waitForTimeout(350);
        await shot(page, '23-battle-bag.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      const pkmnBtn = await page.$('#btn-pokemon, button:has-text("POKÉMON")');
      if (pkmnBtn) {
        await pkmnBtn.click();
        await page.waitForTimeout(350);
        await shot(page, '24-battle-party.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      results.push({
        screen: 'Battle Menus (Main/Fight/Bag/Party)',
        howReached: 'Walk in Route 29 tall grass',
        screenshot: '21-battle-main.png',
      });
    } else {
      console.log('Did not trigger wild battle in 30 steps on route_29');
      results.push({
        screen: 'Battle Menus',
        howReached: 'Walk in Route 29 tall grass',
        issue: 'No wild encounter triggered in 30 steps',
      });
    }

    fs.writeFileSync(
      path.join(OUT_DIR, 'results.json'),
      JSON.stringify({ results, pageErrors, consoleErrors }, null, 2)
    );
    console.log('DONE. Page errors:', pageErrors.length, 'Console errors:', consoleErrors.length);
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    preview.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
