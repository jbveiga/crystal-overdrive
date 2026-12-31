/**
 * Shared navigation helpers for the live browser playthrough stages after Clair
 * (scripts/playthrough-clair-to-red.cjs). Same behaviour as the closures inside
 * playthrough-pryce-to-clair.cjs: hop between maps by real warps / map edges,
 * follow a route, and use a tile by walking next to it and pressing Enter.
 * Real key input only; the BFS walker (ctx.walkTo) does the walking.
 */

const { isStepWalled } = require('./playthrough-diagnostics.cjs');

const DIR_EDGE = {
  NORTH: { dir: 'UP', on: (m, x, y) => y === 0, along: 'x' },
  SOUTH: { dir: 'DOWN', on: (m, x, y) => y === m.height - 1, along: 'x' },
  WEST: { dir: 'LEFT', on: (m, x) => x === 0, along: 'y' },
  EAST: { dir: 'RIGHT', on: (m, x) => x === m.width - 1, along: 'y' },
};
const DIR_VEC = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const OPP = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

/** Map of "x,y" -> [targetX, targetY] for self-warps (teleport pads) on a map, treated both ways. */
function getSelfPads(m) {
  const pads = new Map();
  for (const w of m.warps || []) {
    if (w.targetMapId !== m.id) continue;
    const from = `${w.x},${w.y}`;
    const to = `${w.targetX},${w.targetY}`;
    if (!pads.has(from)) pads.set(from, [w.targetX, w.targetY]);
    if (!pads.has(to)) pads.set(to, [w.x, w.y]);
  }
  return pads;
}

/**
 * BFS over positions on `m` where stepping onto a self-warp pad moves you to its paired pad.
 * Returns the list of step directions (['UP', ...]) from (startX, startY) to the first tile
 * matching `goal(x, y)`, or null if unreachable.
 */
function planPadRoute(m, startX, startY, goal, blocked = new Set()) {
  const pads = getSelfPads(m);
  const free = (x, y) => {
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
    const c = m.collisionGrid[y * m.width + x];
    return c === 0 || c === 2;
  };
  const startKey = `${startX},${startY}`;
  const seen = new Map([[startKey, null]]);
  const q = [[startX, startY]];
  while (q.length) {
    const [x, y] = q.shift();
    if (goal(x, y)) {
      const out = [];
      for (let k = `${x},${y}`; seen.get(k); k = seen.get(k).from) out.unshift(seen.get(k).dir);
      return out;
    }
    for (const [dir, [dx, dy]] of Object.entries(DIR_VEC)) {
      const nx = x + dx;
      const ny = y + dy;
      if (!free(nx, ny) || blocked.has(`${nx},${ny}`)) continue;
      if (isStepWalled(m.sideWalls, m.width, x, y, dx, dy)) continue;
      const padDest = pads.get(`${nx},${ny}`);
      const usePad = padDest && !goal(nx, ny);
      const dest = usePad ? padDest : [nx, ny];
      if (usePad && blocked.has(`${dest[0]},${dest[1]}`)) continue;
      const k = `${dest[0]},${dest[1]}`;
      if (seen.has(k)) continue;
      seen.set(k, { from: `${x},${y}`, dir });
      q.push(dest);
    }
  }
  return null;
}

function makeNav(ctx) {
  const { page, walkTo, waitFor, readDebug, clearModalsAndBattles, faceAndInteract, loadMap } = ctx;
  const here = async () => (await readDebug(page)).mapId;
  const flag = async (name) => !!(await readDebug(page))?.storyFlags?.includes(name);
  const needFlag = async (name, why) => {
    if (!(await flag(name))) throw new Error(`${name} not set ${why}`);
  };

  const warpExitDir = (m, w) => {
    const warpKeys = new Set(m.warps.map((o) => `${o.x},${o.y}`));
    const open = Object.entries(DIR_VEC).filter(([, [dx, dy]]) => {
      const x = w.x + dx;
      const y = w.y + dy;
      if (x < 0 || y < 0 || x >= m.width || y >= m.height || warpKeys.has(`${x},${y}`)) return false;
      const c = m.collisionGrid[y * m.width + x];
      return c === 0 || c === 2;
    }).map(([d]) => d);
    if (open.length === 1) return OPP[open[0]];
    if (w.x === 0) return 'LEFT';
    if (w.x === m.width - 1) return 'RIGHT';
    if (w.y === 0) return 'UP';
    if (w.y === m.height - 1) return 'DOWN';
    const closed = ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter((d) => !open.includes(d));
    if (open.length > 1 && closed.length) return closed[0];
    return 'UP';
  };

  /** Walk on a map that contains self-warp pads using `planPadRoute`, stepping through `exitDir` if given. */
  const walkViaPads = async (mapId, goal, { targetMapId = null, exitDir = null, maxSteps = 200, label = mapId } = {}) => {
    const m = loadMap(mapId);
    for (let guard = 0; guard < maxSteps; guard++) {
      await clearModalsAndBattles(40, { maxBattleSteps: 600 });
      const s = await readDebug(page);
      if (targetMapId && s.mapId === targetMapId) return;
      if (s.mapId !== mapId) throw new Error(`left ${mapId} unexpectedly while heading to ${label}: ${s.mapId}`);
      if (goal(s.x, s.y)) {
        if (!exitDir) return;
        await ctx.stepDir(exitDir, 1200);
        await clearModalsAndBattles(40, { maxBattleSteps: 600 });
        const after = await readDebug(page);
        if (!targetMapId || after.mapId === targetMapId) return;
        if (after.mapId !== mapId) throw new Error(`left ${mapId} to ${after.mapId} instead of ${targetMapId} (${label})`);
        continue;
      }
      const blocked = new Set((s.npcs || []).map((n) => `${n.x},${n.y}`));
      const dirs = planPadRoute(m, s.x, s.y, goal, blocked);
      if (!dirs || !dirs.length) throw new Error(`no pad-graph route from (${s.x},${s.y}) on ${mapId} to ${label}`);
      await ctx.stepDir(dirs[0], 1500);
    }
    throw new Error(`timed out after ${maxSteps} pad-graph steps on ${mapId} to ${label}`);
  };

  /** Move from the current map to the adjacent map `to` through a map-edge connection or a warp. */
  const hop = async (to, { at = null, maxSteps = 400, label = null } = {}) => {
    const from = await here();
    if (from === to) return;
    const m = loadMap(from);
    const conn = Object.entries(m.connections || {}).find(([, c]) => c.mapId === to);
    const warps = m.warps.filter((w) => w.targetMapId === to && (!at || (w.x === at[0] && w.y === at[1])));
    const name = label || `${from} -> ${to}`;
    if (at || !conn) {
      if (!warps.length) throw new Error(`no warp from ${from} to ${to}${at ? ` at ${at}` : ''}`);
      const goal = (x, y) => warps.some((w) => w.x === x && w.y === y);
      const exitDir = warpExitDir(m, warps[0]);
      if (getSelfPads(m).size > 0) {
        await walkViaPads(from, goal, { targetMapId: to, exitDir, maxSteps, label: name });
      } else {
        await walkTo(from, goal, { targetMapId: to, exitDir, maxSteps, label: name });
      }
    } else {
      const [side, c] = conn;
      const e = DIR_EDGE[side];
      const other = loadMap(to);
      await walkTo(from, (x, y) => {
        if (!e.on(m, x, y)) return false;
        const n = (e.along === 'x' ? x : y) - c.offset;
        if (n < 0 || n >= (e.along === 'x' ? other.width : other.height)) return false;
        const tx = e.along === 'x' ? n : side === 'WEST' ? other.width - 1 : 0;
        const ty = e.along === 'y' ? n : side === 'NORTH' ? other.height - 1 : 0;
        const tc = other.collisionGrid[ty * other.width + tx];
        return tc === 0 || tc === 2;
      }, { targetMapId: to, exitDir: e.dir, maxSteps, label: name });
    }
    await waitFor(async () => (await here()) === to, to, 10000, 200);
    await clearModalsAndBattles(60);
  };

  /** Hop through each map of `maps` after the current one ([mapId, [warpX, warpY]] pins a warp). */
  const follow = async (maps) => {
    const start = await here();
    const at = maps.findIndex((s) => (Array.isArray(s) ? s[0] : s) === start);
    if (at < 0) throw new Error(`current map ${start} is not on the route ${maps.map((s) => (Array.isArray(s) ? s[0] : s)).join(' > ')}`);
    for (let i = at + 1; i < maps.length; i++) {
      const s = maps[i];
      await hop(Array.isArray(s) ? s[0] : s, { at: Array.isArray(s) ? s[1] : null });
    }
  };

  /** Walk next to tile (x,y), face it, press Enter and (optionally) answer YES. */
  const useTile = async (mapId, x, y, label, { acceptChoice = false } = {}) => {
    const m = loadMap(mapId);
    const open = (ax, ay) => ax >= 0 && ay >= 0 && ax < m.width && ay < m.height && [0, 2].includes(m.collisionGrid[ay * m.width + ax]);
    await walkTo(mapId, (ax, ay) => Math.abs(ax - x) + Math.abs(ay - y) === 1 && open(ax, ay), { maxSteps: 250, label });
    const at = await readDebug(page);
    const dir = at.x < x ? 'RIGHT' : at.x > x ? 'LEFT' : at.y < y ? 'DOWN' : 'UP';
    await faceAndInteract(dir, 400);
    if (acceptChoice) {
      for (let i = 0; i < 20; i++) {
        const hasChoice = await page.evaluate(() => {
          const el = document.getElementById('dialogue-choice-box');
          return !!el && getComputedStyle(el).display !== 'none';
        });
        if (hasChoice) {
          await page.click('#dialogue-choice-yes');
          await page.waitForTimeout(400);
          break;
        }
        const dbg = await readDebug(page);
        if (dbg && dbg.gameState === 'OVERWORLD' && !dbg.isAnyModalOpen) break;
        await page.keyboard.press('Enter');
        await page.waitForTimeout(250);
      }
    }
    await clearModalsAndBattles(80, { maxBattleSteps: 600 });
  };

  return { here, flag, needFlag, hop, follow, useTile, walkViaPads, planPadRoute };
}

module.exports = { makeNav, getSelfPads, planPadRoute };
