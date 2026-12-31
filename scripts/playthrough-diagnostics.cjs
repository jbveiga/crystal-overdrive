/**
 * Hard timeout and diagnostic helpers for scripts/browser-playthrough.cjs.
 * Keeps stage/walk limits cooperative and prints map, tile, game state,
 * recent keys, and nearest blocking NPCs whenever a stage stops or times out.
 */

const fs = require('fs');
const path = require('path');

const STAGE_HARD_TIMEOUT_MS = 180_000;
const WALK_HARD_TIMEOUT_MS = 180_000;
const MAX_RECENT_KEYS = 20;
const DEFAULT_RADIO_QUIZ_FILE = path.resolve(__dirname, '../src/world/radio/radioQuizData.ts');

function normalizeDialogueText(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function unquoteTsString(raw) {
  if (raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (raw.startsWith("'") && raw.endsWith("'")) {
    return raw.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  }
  return raw;
}

/**
 * Loads canonical Radio Tower quiz questions directly from src/world/radio/radioQuizData.ts
 * so playthrough scripts never duplicate answers or depend on question lead-ins.
 */
function loadRadioQuizQuestions(quizFile = DEFAULT_RADIO_QUIZ_FILE) {
  const src = fs.readFileSync(quizFile, 'utf8');
  const offerMatch = src.match(/offer:\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*")/);
  const offer = offerMatch ? unquoteTsString(offerMatch[1]) : null;
  const blockRe = /\{\s*id:\s*(\d+),\s*leadIn:\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"),\s*prompt:\s*('(?:\\'|[^'])*'|"(?:\\"|[^"])*"),\s*correctAnswer:\s*(true|false),?\s*\}/g;
  const questions = [];
  let m;
  while ((m = blockRe.exec(src)) !== null) {
    questions.push({
      id: Number(m[1]),
      leadIn: unquoteTsString(m[2]),
      prompt: unquoteTsString(m[3]),
      correctAnswer: m[4] === 'true',
    });
  }
  if (questions.length === 0) {
    throw new Error(`No RADIO_TOWER_QUIZ_QUESTIONS parsed from ${quizFile}`);
  }
  return { offer, questions };
}

/**
 * Chooses the Yes/No button selector for the Radio Tower quiz by matching the shown
 * prompt text (not the lead-in) against RADIO_TOWER_QUIZ_QUESTIONS.
 */
function resolveRadioQuizChoice(shownText, quizData = null) {
  const data = quizData || loadRadioQuizQuestions();
  const normalized = normalizeDialogueText(shownText);
  for (const q of data.questions) {
    if (normalized.includes(normalizeDialogueText(q.prompt))) {
      return q.correctAnswer ? '#dialogue-choice-yes' : '#dialogue-choice-no';
    }
  }
  if (data.offer && normalized.includes(normalizeDialogueText(data.offer))) {
    return '#dialogue-choice-yes';
  }
  if (normalized.toLowerCase().includes('take the quiz')) {
    return '#dialogue-choice-yes';
  }
  throw new Error(`Unrecognized Radio Tower quiz prompt: ${JSON.stringify(normalized)}`);
}

function createKeyTracker(limit = MAX_RECENT_KEYS) {
  const keys = [];
  return {
    record(key) {
      keys.push(String(key));
      if (keys.length > limit) keys.shift();
    },
    getRecent() {
      return keys.slice();
    },
    reset() {
      keys.length = 0;
    },
  };
}

function findNearestNpcs(dbg, count = 5) {
  if (!dbg || !Array.isArray(dbg.npcs) || typeof dbg.x !== 'number' || typeof dbg.y !== 'number') {
    return [];
  }
  return dbg.npcs
    .map((n) => ({
      id: n.id,
      x: n.x,
      y: n.y,
      dist: Math.abs(n.x - dbg.x) + Math.abs(n.y - dbg.y),
    }))
    .sort((a, b) => a.dist - b.dist || String(a.id).localeCompare(String(b.id)))
    .slice(0, count);
}

function formatDiagnostics(dbg, recentKeys = []) {
  const parts = [];
  if (dbg) {
    parts.push(`state=${dbg.gameState}`);
    parts.push(`map=${dbg.mapId}`);
    parts.push(`pos=(${dbg.x},${dbg.y})`);
    parts.push(`dir=${dbg.direction}`);
    parts.push(`modal=${dbg.isAnyModalOpen}`);
    parts.push(`locked=${dbg.isCutsceneLocked}`);
    parts.push(`moving=${dbg.isMoving}`);
    parts.push(`party=${dbg.partyCount}`);
    if (dbg.battle) {
      const b = dbg.battle;
      parts.push(
        `battle={active:${b.active},turn:${b.turn},awaiting:${b.awaiting ?? 'none'},error:${b.lastError ?? 'none'},lastMessages:${JSON.stringify(b.lastMessages)}}`
      );
    }
    if (Array.isArray(dbg.openUi) && dbg.openUi.length > 0) {
      parts.push(`openUi=[${dbg.openUi.join(',')}]`);
    }
  }
  if (recentKeys.length > 0) {
    parts.push(`lastKeys=[${recentKeys.join(',')}]`);
  } else {
    parts.push('lastKeys=[]');
  }
  const nearest = findNearestNpcs(dbg, 5);
  if (nearest.length > 0) {
    parts.push(`nearestNpcs=[${nearest.map((n) => `${n.id}@(${n.x},${n.y}):d${n.dist}`).join(',')}]`);
  } else {
    parts.push('nearestNpcs=[]');
  }
  if (dbg && Array.isArray(dbg.storyFlags)) {
    parts.push(`flags=${dbg.storyFlags.join(',')}`);
  }
  return `[${parts.join(' ')}]`;
}

function checkDeadline(deadlineMs, label) {
  if (deadlineMs && Date.now() >= deadlineMs) {
    const err = new Error(`hard timeout reached during ${label}`);
    err.name = 'PlaythroughTimeoutError';
    throw err;
  }
}

async function runWithHardTimeout(label, body, timeoutMs = STAGE_HARD_TIMEOUT_MS) {
  let timer = null;
  try {
    return await Promise.race([
      Promise.resolve().then(() => body()),
      new Promise((_resolve, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`timed out after ${Math.round(timeoutMs / 1000)} s in ${label}`);
          err.name = 'PlaythroughTimeoutError';
          reject(err);
        }, timeoutMs);
        if (typeof timer.unref === 'function') timer.unref();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const DIRS = {
  UP: { dx: 0, dy: -1, key: 'ArrowUp' },
  DOWN: { dx: 0, dy: 1, key: 'ArrowDown' },
  LEFT: { dx: -1, dy: 0, key: 'ArrowLeft' },
  RIGHT: { dx: 1, dy: 0, key: 'ArrowRight' },
};

function isWalkable(col) {
  return col === 0 || col === 2;
}

function canJumpLedge(dir, col) {
  if (dir === 'DOWN') return col === 4 || col === 8 || col === 9;
  if (dir === 'UP') return col === 5;
  if (dir === 'LEFT') return col === 6 || col === 8;
  if (dir === 'RIGHT') return col === 7 || col === 9;
  return false;
}

/**
 * True when a one-sided wall (map.sideWalls) blocks stepping from (x, y) by (dx, dy).
 * Bitmask matches GridPhysics.isStepWalled: 1=UP, 2=DOWN, 4=LEFT, 8=RIGHT.
 */
function isStepWalled(sideWalls, width, x, y, dx, dy) {
  if (!sideWalls) return false;
  const leaving = dy < 0 ? 1 : dy > 0 ? 2 : dx < 0 ? 4 : 8;
  const entering = dy < 0 ? 2 : dy > 0 ? 1 : dx < 0 ? 8 : 4;
  const fromMask = sideWalls[y * width + x] || 0;
  const toMask = sideWalls[(y + dy) * width + (x + dx)] || 0;
  return (fromMask & leaving) !== 0 || (toMask & entering) !== 0;
}

/**
 * Returns true if stepping from (x, y) in `dirName` would either step onto a warp tile
 * not allowed by `goalFn`/`allowWarpKeys` OR trigger a doorway-threshold warp off the
 * current tile when `goalFn(x, y)` is false.
 */
function wouldTriggerDisallowedWarp(map, x, y, dirName, goalFn, allowWarpKeys = null) {
  const { width, height, warps = [] } = map;
  const d = DIRS[dirName];
  if (!d) return false;
  const nx = x + d.dx;
  const ny = y + d.dy;
  const isAllowed = (tx, ty) => goalFn(tx, ty) || !!(allowWarpKeys && allowWarpKeys.has(`${tx},${ty}`));

  // Stepping onto a disallowed warp tile
  if (warps.some((w) => w.x === nx && w.y === ny) && !isAllowed(nx, ny)) {
    return true;
  }

  // Already standing on a warp tile and pushing outward toward the map edge (doorway threshold)
  const standingOnWarp = warps.some((w) => w.x === x && w.y === y);
  if (standingOnWarp && !isAllowed(x, y)) {
    if (nx < 0 || nx >= width || ny < 0 || ny >= height) return true;
    const isBottomDoor = dirName === 'DOWN' && y >= height - 3;
    const isTopDoor = dirName === 'UP' && y <= 1;
    const isLeftDoor = dirName === 'LEFT' && x <= 1;
    const isRightDoor = dirName === 'RIGHT' && x >= width - 2;
    if (isBottomDoor || isTopDoor || isLeftDoor || isRightDoor) return true;
  }
  return false;
}

/**
 * Shortest-path Dijkstra on a map's collisionGrid (respecting map.sideWalls).
 * Prefers non-grass walkable tiles (cost 1) over grass tiles (cost 15) to reduce wild battles.
 */
function findPath(map, startX, startY, goalFn, blockedSet, { allowWarpKeys = null } = {}) {
  const { width, height, collisionGrid, sideWalls, warps = [] } = map;
  const warpSet = new Set(warps.map((w) => `${w.x},${w.y}`));
  const startKey = startY * width + startX;
  if (goalFn(startX, startY)) return [];

  // Binary min-heap keyed by node.cost so large maps stay O(V log V).
  const heap = [{ x: startX, y: startY, cost: 0, path: [] }];
  const heapPush = (node) => {
    let i = heap.length;
    heap.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].cost <= heap[i].cost) break;
      const tmp = heap[p];
      heap[p] = heap[i];
      heap[i] = tmp;
      i = p;
    }
  };
  const heapPop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      const n = heap.length;
      while (true) {
        let s = i;
        const l = (i << 1) + 1;
        const r = l + 1;
        if (l < n && heap[l].cost < heap[s].cost) s = l;
        if (r < n && heap[r].cost < heap[s].cost) s = r;
        if (s === i) break;
        const tmp = heap[i];
        heap[i] = heap[s];
        heap[s] = tmp;
        i = s;
      }
    }
    return top;
  };

  const bestCost = new Float64Array(width * height);
  bestCost.fill(Infinity);
  bestCost[startKey] = 0;

  while (heap.length > 0) {
    const cur = heapPop();
    const curIdx = cur.y * width + cur.x;
    if (cur.cost > bestCost[curIdx]) continue;
    if (goalFn(cur.x, cur.y)) return cur.path;

    for (const [dirName, { dx, dy }] of Object.entries(DIRS)) {
      if (cur.x === startX && cur.y === startY && wouldTriggerDisallowedWarp(map, cur.x, cur.y, dirName, goalFn, allowWarpKeys)) {
        continue;
      }
      let nx = cur.x + dx;
      let ny = cur.y + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      if (isStepWalled(sideWalls, width, cur.x, cur.y, dx, dy)) continue;

      let col = collisionGrid[ny * width + nx];
      if (!isWalkable(col)) {
        if (canJumpLedge(dirName, col)) {
          const lx = cur.x + dx * 2;
          const ly = cur.y + dy * 2;
          if (lx < 0 || lx >= width || ly < 0 || ly >= height) continue;
          const landCol = collisionGrid[ly * width + lx];
          if (!isWalkable(landCol)) continue;
          nx = lx;
          ny = ly;
          col = landCol;
        } else {
          continue;
        }
      }

      const key = `${nx},${ny}`;
      if (blockedSet && blockedSet.has(key)) continue;
      if (warpSet.has(key) && !goalFn(nx, ny) && !(allowWarpKeys && allowWarpKeys.has(key))) continue;

      const stepCost = col === 2 ? 15 : 1;
      const nextCost = cur.cost + stepCost;
      const nextIdx = ny * width + nx;
      if (nextCost >= bestCost[nextIdx]) continue;
      bestCost[nextIdx] = nextCost;
      heapPush({ x: nx, y: ny, cost: nextCost, path: cur.path.concat(dirName) });
    }
  }
  return null;
}

function collectVisibleOpenUiIds() {
  const isRendered = (el) => {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (getComputedStyle(cur).display === 'none') return false;
      cur = cur.parentElement;
    }
    return true;
  };
  return Array.from(document.querySelectorAll('[id]'))
    .filter((el) => /modal|menu|battle|dialog|evolution/i.test(el.id) && isRendered(el))
    .map((el) => el.id)
    .slice(0, 12);
}

module.exports = {
  STAGE_HARD_TIMEOUT_MS,
  WALK_HARD_TIMEOUT_MS,
  MAX_RECENT_KEYS,
  DIRS,
  isWalkable,
  isStepWalled,
  canJumpLedge,
  findPath,
  wouldTriggerDisallowedWarp,
  createKeyTracker,
  findNearestNpcs,
  formatDiagnostics,
  checkDeadline,
  runWithHardTimeout,
  collectVisibleOpenUiIds,
  normalizeDialogueText,
  loadRadioQuizQuestions,
  resolveRadioQuizChoice,
};
