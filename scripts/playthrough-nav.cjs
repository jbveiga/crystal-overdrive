/**
 * Shared navigation helpers for the live browser playthrough stages after Clair
 * (scripts/playthrough-clair-to-red.cjs). Same behaviour as the closures inside
 * playthrough-pryce-to-clair.cjs: hop between maps by real warps / map edges,
 * follow a route, and use a tile by walking next to it and pressing Enter.
 * Real key input only; the BFS walker (ctx.walkTo) does the walking.
 */

const DIR_EDGE = {
  NORTH: { dir: 'UP', on: (m, x, y) => y === 0, along: 'x' },
  SOUTH: { dir: 'DOWN', on: (m, x, y) => y === m.height - 1, along: 'x' },
  WEST: { dir: 'LEFT', on: (m, x) => x === 0, along: 'y' },
  EAST: { dir: 'RIGHT', on: (m, x) => x === m.width - 1, along: 'y' },
};
const DIR_VEC = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const OPP = { UP: 'DOWN', DOWN: 'UP', LEFT: 'RIGHT', RIGHT: 'LEFT' };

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
    const closed = ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter((d) => !open.includes(d));
    if (open.length > 1 && closed.length) return closed[0];
    return w.x === 0 ? 'LEFT' : w.x === m.width - 1 ? 'RIGHT' : w.y === m.height - 1 ? 'DOWN' : 'UP';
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
      await walkTo(from, (x, y) => warps.some((w) => w.x === x && w.y === y), {
        targetMapId: to, exitDir: warpExitDir(m, warps[0]), maxSteps, label: name,
      });
    } else {
      const [side, c] = conn;
      const e = DIR_EDGE[side];
      const other = loadMap(to);
      await walkTo(from, (x, y) => {
        if (!e.on(m, x, y)) return false;
        const n = (e.along === 'x' ? x : y) - c.offset;
        return n >= 0 && n < (e.along === 'x' ? other.width : other.height);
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

  return { here, flag, needFlag, hop, follow, useTile };
}

module.exports = { makeNav };
