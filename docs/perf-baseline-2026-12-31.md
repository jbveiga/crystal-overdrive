# Overworld Frame-Time Baseline (2026-12-31)

Generated with:

```bash
node scripts/browser-playthrough.cjs --perf --resume test-results/playthrough/after-whitney.save.json --out test-results/perf
```

## Environment
- Browser: Headless Google Chrome (`--use-angle=swiftshader --enable-unsafe-swiftshader`)
- Viewport: `1280 x 800`
- Throttling: Chrome DevTools Protocol `Emulation.setCPUThrottlingRate({ rate: 4 })`
- Game speed: `speedMultiplier: 1` (default 1x overworld walking), `encounterRateMode: 'RELAXED'`
- Frames measured per map: `600` consecutive `requestAnimationFrame` deltas after 10 warmup frames

## Results

| Map | Size | NPCs | Tiles Walked | Min | p50 | p95 | p99 | Max | Mean | >16.67 ms | >33.33 ms |
| :--- | :---: | :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Goldenrod City (`goldenrod_city`) | 40x36 | 12 | 216 | 16.5 ms | 33.3 ms | 33.4 ms | 33.4 ms | 383.3 ms | 26.83 ms | 484 | 138 |
| Route 32 (`route_32`, boardwalk) | 20x90 | 12 | 211 | 16.5 ms | 16.7 ms | 33.4 ms | 50.0 ms | 50.1 ms | 24.61 ms | 476 | 107 |

## Notes
- Raw JSON report saved at `test-results/perf/perf-report.json` (git-ignored test output).
- Both maps show `p95 = 33.4 ms` because headless Chrome's `requestAnimationFrame` callback is quantized to 60 Hz vsync multiples (`16.7 ms`, `33.3–33.4 ms`, `50.0 ms`).
- Earlier run on Goldenrod City (`220` tiles walked) produced `p50 = 16.7 ms`, `p95 = 33.4 ms`, `max = 50.0 ms`, `mean = 24.42 ms`. The single `383.3 ms` max spike in the second run is consistent with a one-off GC or SwiftShader stall.
- Route 32 is measured along the water-side boardwalk (`x=10, y=42..52`) so random tall-grass wild encounters do not switch the page into the battle scene mid-capture. (An initial capture at `x=13, y=26` entered a wild Rattata battle and was discarded.)
- No production game code was changed: no pure-logic hot spot was observed, and `p95` sits at the 2-vsync (30 FPS) boundary even under **4x CPU throttling + software WebGL (SwiftShader)**.
- Pure-logic ticker cost is guarded by `tests/OverworldTickerPerf.test.ts` (10,000 simulated frames per busy map, asserting `< 1 ms` average per frame).
- Follow-up: profile on a real mid-range mobile device (hardware WebGL) and investigate occasional `max` frame stalls (e.g. GC/SwiftShader spike on Goldenrod City).
