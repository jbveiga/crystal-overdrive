/**
 * Part 2 of browser verification: Party Summary, Shop (BUY/SELL/Confirm),
 * Kurt's House + Crafting Modal, PC Box Management, and Battle Menus.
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
    berries: { ...(base.inventory?.berries || {}), berry: 3 },
    tms: Array.from(new Set([...(base.inventory?.tms || []), 'TM01', 'TM02', 'HM01'])),
    keyItems: Array.from(
      new Set([
        ...(base.inventory?.keyItems || []),
        'bicycle',
        'old-rod',
        'itemfinder',
        'town-map',
        'map-card',
        'radio-card',
        'phone-card',
      ])
    ),
  };
  base.storyFlags = {
    ...(base.storyFlags || {}),
    slowpoke_well_cleared: true,
    kurt_rescued: true,
    ...overrides.storyFlags,
  };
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
  console.log('Saved screenshot:', name);
}

async function dismissDialogues(page, maxPresses = 10) {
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

async function waitFor(page, fn, label, timeoutMs = 20000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await fn()) return true;
    await page.waitForTimeout(200);
  }
  const d = await readDebug(page);
  throw new Error(`Timed out waiting for: ${label} (debug=${JSON.stringify(d)})`);
}

async function loadAtMap(page, mapId, x, y, direction, extra = {}) {
  const save = buildEnrichedSave({ player: { mapId, x, y, direction }, ...extra });
  await page.evaluate(
    ({ key, data }) => localStorage.setItem(key, JSON.stringify(data)),
    { key: SAVE_KEY, data: save }
  );
  const booted = page
    .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: 60000 })
    .then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error(`Boot line not seen for ${mapId}`);
  await page.waitForTimeout(900);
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

async function run() {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}/`;
  const preview = spawn(
    path.join(ROOT, 'node_modules', '.bin', 'vite'),
    ['preview', '--port', String(port), '--host', '127.0.0.1', '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite preview timeout')), 20000);
    const onData = (b) => {
      if (b.toString().includes(String(port)) || b.toString().includes('Local:')) {
        clearTimeout(t);
        resolve();
      }
    };
    preview.stdout.on('data', onData);
    preview.stderr.on('data', onData);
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
    page.on('pageerror', (e) => pageErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);

    // A. Party Summary & Pokégear (with map-card)
    console.log('=== A. Party Summary & Pokégear ===');
    await loadAtMap(page, 'goldenrod_city', 18, 22, 'DOWN');
    // Test Pokégear with map-card
    await page.click('#start-menu-btn');
    await page.waitForTimeout(250);
    await page.click('#start-opt-pokegear');
    await page.waitForTimeout(450);
    const pgUi = await listVisibleUi(page);
    await shot(page, '10-pokegear-open.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    const pgEsc = await listVisibleUi(page);
    console.log('Pokégear UI:', pgUi, 'after Esc:', pgEsc);
    results.push({ screen: 'Pokégear (with map-card)', ui: pgUi, afterEsc: pgEsc });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Party Summary
    await page.click('#start-menu-btn');
    await page.waitForTimeout(250);
    await page.click('#start-opt-pokemon');
    await page.waitForTimeout(400);
    const card = await page.$('.party-card, [data-party-index="0"], #party-modal > div div[style*="cursor: pointer"]');
    if (card) {
      await card.click();
      await page.waitForTimeout(350);
      await shot(page, '05a-party-actions.png');
      const sumBtn = await page.$('button:has-text("SUMMARY"), button:has-text("STATS"), .party-summary-btn');
      if (sumBtn) {
        await sumBtn.click();
        await page.waitForTimeout(350);
        await shot(page, '05-summary.png');
        const before = await listVisibleUi(page);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
        const afterEsc = await listVisibleUi(page);
        console.log('Summary before:', before, 'after Escape:', afterEsc);
        results.push({ screen: 'Party Summary', before, afterEsc });
      } else {
        const htmlBtns = await page.evaluate(() =>
          Array.from(document.querySelectorAll('#party-modal button')).map((b) => b.innerText.trim()).filter(Boolean)
        );
        console.log('Party action buttons:', htmlBtns);
        results.push({ screen: 'Party Actions', buttons: htmlBtns });
      }
    }

    // B. Shop (Goldenrod Dept. Store 2F clerk at 13,6 facing LEFT; player stands at 11,6 facing RIGHT across counter)
    console.log('=== B. Shop (BUY / SELL / Confirm) ===');
    await loadAtMap(page, 'goldenrod_dept_store_2f', 11, 6, 'RIGHT');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 6);
    await page.waitForTimeout(350);
    let martUi = await listVisibleUi(page);
    if (!martUi.includes('bag-modal')) {
      // Check standing at 11,5 facing RIGHT across counter
      await page.keyboard.press('ArrowUp');
      await page.waitForTimeout(250);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(200);
      await page.keyboard.press('Enter');
      await page.waitForTimeout(450);
      await dismissDialogues(page, 6);
      martUi = await listVisibleUi(page);
    }
    console.log('Mart UI:', martUi);
    if (martUi.includes('bag-modal')) {
      await shot(page, '15-shop-buy.png');
      const sellMode = await page.$('.mart-mode-sell');
      if (sellMode) {
        await sellMode.click();
        await page.waitForTimeout(300);
        await shot(page, '16-shop-sell-list.png');
        const sellItem = await page.$('.mart-sell-btn');
        if (sellItem) {
          await sellItem.click();
          await page.waitForTimeout(300);
          await shot(page, '17-shop-sell-confirm.png');
          await page.keyboard.press('Escape');
          await page.waitForTimeout(250);
          const afterSellEsc = await listVisibleUi(page);
          console.log('Shop SELL confirm after Escape:', afterSellEsc);
          results.push({ screen: 'Shop SELL confirm', afterEsc: afterSellEsc });
        }
        results.push({ screen: 'Shop BUY & SELL', status: 'opened' });
      }
    } else {
      await shot(page, '15-shop-not-opened.png');
      results.push({ screen: 'Shop', status: 'not opened', dbg: await readDebug(page) });
    }

    // C. Kurt's House & Kurt Crafting Modal
    console.log("=== C. Kurt's House ===");
    await loadAtMap(page, 'kurts_house', 3, 3, 'UP');
    await shot(page, '18-kurts-house.png');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    await dismissDialogues(page, 8);
    await page.waitForTimeout(350);
    const kurtUi = await listVisibleUi(page);
    console.log("Kurt's house UI after talking:", kurtUi);
    if (kurtUi.some((id) => id.includes('kurt'))) {
      await shot(page, '19-kurt-crafting-modal.png');
      await page.keyboard.press('x');
      await page.waitForTimeout(250);
      const afterX = await listVisibleUi(page);
      console.log('Kurt crafting modal after X key:', afterX);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const afterEsc = await listVisibleUi(page);
      console.log('Kurt crafting modal after Escape:', afterEsc);
      results.push({ screen: 'Kurt Crafting Modal', afterX, afterEsc });
    } else {
      await shot(page, '19-kurt-after-talk.png');
      results.push({ screen: "Kurt's House", kurtUi });
    }

    // D. PC Box Management
    console.log('=== D. PC Box Management ===');
    await loadAtMap(page, 'goldenrod_poke_center', 9, 3, 'UP');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(450);
    await dismissDialogues(page, 4);
    await page.waitForTimeout(350);
    let pcUi = await listVisibleUi(page);
    if (!pcUi.some((id) => id.includes('box'))) {
      await loadAtMap(page, 'goldenrod_poke_center', 8, 3, 'UP');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(450);
      await dismissDialogues(page, 4);
      pcUi = await listVisibleUi(page);
    }
    console.log('PC UI:', pcUi);
    await shot(page, '20-pc-box.png');
    if (pcUi.some((id) => id.includes('box'))) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      const afterPcEsc = await listVisibleUi(page);
      console.log('PC Box after Escape:', afterPcEsc);
      results.push({ screen: 'PC Box', pcUi, afterEsc: afterPcEsc });
    } else {
      results.push({ screen: 'PC Box', pcUi, note: 'PC modal not opened at tested coords' });
    }

    // E. Battle Menus (Route 29)
    console.log('=== E. Battle Menus ===');
    await loadAtMap(page, 'route_29', 42, 10, 'LEFT', { encounterRateMode: 'NORMAL' });
    let inBattle = false;
    for (let step = 0; step < 35; step++) {
      const k = step % 2 === 0 ? 'ArrowLeft' : 'ArrowRight';
      await page.keyboard.down(k);
      await page.waitForTimeout(250);
      await page.keyboard.up(k);
      await page.waitForTimeout(200);
      const d = await readDebug(page);
      if (d?.gameState === 'BATTLE') {
        inBattle = true;
        break;
      }
    }
    console.log('In battle?', inBattle);
    if (inBattle) {
      await page.waitForTimeout(900);
      await dismissDialogues(page, 8);
      await page.waitForTimeout(400);
      await shot(page, '21-battle-main.png');
      const fight = await page.$('#btn-fight');
      if (fight) {
        await fight.click();
        await page.waitForTimeout(350);
        await shot(page, '22-battle-moves.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      const bag = await page.$('#btn-bag');
      if (bag) {
        await bag.click();
        await page.waitForTimeout(350);
        await shot(page, '23-battle-bag.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      const pkmn = await page.$('#btn-pokemon');
      if (pkmn) {
        await pkmn.click();
        await page.waitForTimeout(350);
        await shot(page, '24-battle-party.png');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(250);
      }
      results.push({ screen: 'Battle Menus', status: 'captured' });
    } else {
      await shot(page, '21-route29-no-battle.png');
      results.push({ screen: 'Battle Menus', status: 'no encounter in 35 steps' });
    }

    fs.writeFileSync(
      path.join(OUT_DIR, 'results-part2.json'),
      JSON.stringify({ results, pageErrors, consoleErrors }, null, 2)
    );
    console.log('PART 2 DONE. Page errors:', pageErrors.length, 'Console errors:', consoleErrors.length);
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
    preview.kill('SIGTERM');
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
