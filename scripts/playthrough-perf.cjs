/**
 * Browser frame-time benchmark stage for AGENTS.md 10.3 ("stable frame rate on a phone").
 *
 * Walks 600 animation frames across busy maps (Goldenrod City and Route 32) under
 * 4x CPU throttling via Chrome DevTools Protocol (`Emulation.setCPUThrottlingRate`),
 * records per-frame `requestAnimationFrame` deltas, computes p50 / p95 / max, and writes
 * a JSON report to `<outDir>/perf-report.json`.
 *
 * Run via:
 *   node scripts/browser-playthrough.cjs --perf --resume <save> [--out <dir>]
 */
const fs = require('fs');
const path = require('path');

const SAVE_KEY = 'crystal-overdrive-save';
const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60_000;
const TARGET_FRAMES = 600;
const CPU_THROTTLE_RATE = 4;

const PERF_SCENARIOS = [
  {
    mapId: 'goldenrod_city',
    label: 'Goldenrod City (40x36)',
    startX: 18,
    startY: 18,
    startDir: 'DOWN',
    axis: 'vertical',
    minCoord: 16,
    maxCoord: 30,
    screenshot: 'perf-goldenrod-city.png',
  },
  {
    mapId: 'route_32',
    label: 'Route 32 (20x90, busiest land route)',
    startX: 10,
    startY: 44,
    startDir: 'DOWN',
    axis: 'vertical',
    minCoord: 42,
    maxCoord: 52,
    screenshot: 'perf-route-32.png',
  },
  {
    mapId: 'national_park',
    label: 'National Park (40x54, largest walkable town map)',
    startX: 17,
    startY: 26,
    startDir: 'DOWN',
    axis: 'vertical',
    minCoord: 25,
    maxCoord: 45,
    screenshot: 'perf-national-park.png',
  },
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function summarizeFrameTimes(deltas) {
  const sorted = deltas.slice().sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sorted.length > 0 ? sum / sorted.length : 0;
  const over16 = sorted.filter((v) => v > 16.67).length;
  const over33 = sorted.filter((v) => v > 33.33).length;
  return {
    frameCount: sorted.length,
    minMs: sorted.length > 0 ? Number(sorted[0].toFixed(2)) : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length > 0 ? Number(sorted[sorted.length - 1].toFixed(2)) : 0,
    meanMs: Number(mean.toFixed(2)),
    framesOver16ms: over16,
    framesOver33ms: over33,
    estimatedFpsP50: percentile(sorted, 50) > 0 ? Number((1000 / percentile(sorted, 50)).toFixed(1)) : 0,
  };
}

async function loadSaveAtMap(ctx, scenario) {
  const { page, url, waitFor, readDebug, clearModalsAndBattles } = ctx;
  await page.evaluate(
    ({ key, sc }) => {
      const raw = localStorage.getItem(key);
      if (!raw) throw new Error(`missing save in localStorage[${key}]`);
      const save = JSON.parse(raw);
      save.timestamp = Date.now() + 1000;
      save.player = {
        ...(save.player || {}),
        mapId: sc.mapId,
        x: sc.startX,
        y: sc.startY,
        direction: sc.startDir,
        speedMultiplier: 1,
      };
      // Prevent random wild encounters and trainer sight interruptions during the frame-cost walk
      save.options = {
        ...(save.options || {}),
        encounterRateMode: 'RELAXED',
      };
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: SAVE_KEY, sc: scenario }
  );

  const booted = page
    .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
    .then(() => true, () => false);
  await page.reload({ waitUntil: 'domcontentloaded' });
  if (!(await booted)) throw new Error(`no boot line reloading ${scenario.mapId}`);
  await page.waitForTimeout(1000);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await waitFor(
    async () => {
      const d = await readDebug(page);
      return d?.gameState === 'OVERWORLD' && d?.mapId === scenario.mapId;
    },
    `${scenario.mapId} overworld`,
    25_000,
    200
  );
  await clearModalsAndBattles(20);
  // Warm up 10 frames before throttling/measuring so lazy textures settle
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        let count = 0;
        const step = () => {
          if (++count >= 10) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      })
  );
}

async function measureScenario(ctx, cdp, scenario) {
  const { page, readDebug, shot } = ctx;
  await loadSaveAtMap(ctx, scenario);
  const startDbg = await readDebug(page);
  const npcCount = Array.isArray(startDbg?.npcs) ? startDbg.npcs.length : 0;

  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });
  try {
    // Start collecting 600 rAF deltas inside the page while walking continuously
    const collectorPromise = page.evaluate(
      (targetFrames) =>
        new Promise((resolve) => {
          const deltas = [];
          let last = null;
          const onFrame = (now) => {
            if (last !== null) {
              deltas.push(now - last);
            }
            last = now;
            if (deltas.length >= targetFrames) {
              resolve(deltas);
            } else {
              requestAnimationFrame(onFrame);
            }
          };
          requestAnimationFrame(onFrame);
        }),
      TARGET_FRAMES
    );

    // Drive real keyboard walking across the map until the 600-frame capture completes
    let done = false;
    collectorPromise.then(
      () => { done = true; },
      () => { done = true; }
    );

    const posKey = scenario.axis === 'vertical' ? 'y' : 'x';
    const fwdKey = scenario.axis === 'vertical' ? 'ArrowDown' : 'ArrowRight';
    const backKey = scenario.axis === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
    let goingFwd = true;
    let activeKey = fwdKey;
    let lastPos = startDbg?.[posKey] ?? 0;
    let tilesWalked = 0;
    let stuckTicks = 0;

    await page.keyboard.down(activeKey);
    try {
      while (!done) {
        await page.waitForTimeout(180);
        if (done) break;
        const dbg = await readDebug(page);
        if (dbg && dbg.gameState === 'OVERWORLD') {
          const curPos = dbg[posKey];
          if (curPos !== lastPos) {
            tilesWalked += Math.abs(curPos - lastPos);
            lastPos = curPos;
            stuckTicks = 0;
          } else {
            stuckTicks += 1;
          }
          const hitBound = goingFwd ? curPos >= scenario.maxCoord : curPos <= scenario.minCoord;
          if (hitBound || stuckTicks >= 3) {
            await page.keyboard.up(activeKey);
            goingFwd = !goingFwd;
            activeKey = goingFwd ? fwdKey : backKey;
            stuckTicks = 0;
            await page.keyboard.down(activeKey);
          }
        }
      }
    } finally {
      await page.keyboard.up(activeKey).catch(() => {});
    }

    const deltas = await collectorPromise;
    const stats = summarizeFrameTimes(deltas);
    await shot(scenario.screenshot);

    return {
      mapId: scenario.mapId,
      label: scenario.label,
      cpuThrottlingRate: CPU_THROTTLE_RATE,
      npcCount,
      tilesWalked,
      ...stats,
      rawDeltasSampleCount: deltas.length,
    };
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
  }
}

async function runPerfStages(ctx) {
  const { page, stage, log, outDir } = ctx;
  const cdp = await page.context().newCDPSession(page);
  const results = [];

  for (const scenario of PERF_SCENARIOS) {
    await stage(
      `perf: walk ${TARGET_FRAMES} frames on ${scenario.label} @ ${CPU_THROTTLE_RATE}x CPU throttle`,
      async () => {
        const res = await measureScenario(ctx, cdp, scenario);
        results.push(res);
        console.log(
          `PERF [${res.mapId}]: frames=${res.frameCount} npcs=${res.npcCount} tiles=${res.tilesWalked} ` +
            `p50=${res.p50Ms}ms p95=${res.p95Ms}ms max=${res.maxMs}ms mean=${res.meanMs}ms ` +
            `over16ms=${res.framesOver16ms} over33ms=${res.framesOver33ms}`
        );
      },
      log,
      240_000
    );
  }

  const report = {
    generatedAt: new Date().toISOString(),
    cpuThrottlingRate: CPU_THROTTLE_RATE,
    targetFrames: TARGET_FRAMES,
    viewport: page.viewportSize(),
    rendererNote: 'Headless Chrome with --use-angle=swiftshader --enable-unsafe-swiftshader',
    results,
  };
  const reportPath = path.join(outDir, 'perf-report.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`PERF: wrote JSON report to ${reportPath}`);
  return report;
}

module.exports = { runPerfStages, summarizeFrameTimes, PERF_SCENARIOS };
