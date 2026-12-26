/**
 * Training, healing, best-move selection, and blackout recovery helpers for
 * scripts/browser-playthrough.cjs. Reads opposing team levels directly from
 * the repository's trainer/cutscene data files so target levels never drift.
 */
const fs = require('fs');
const path = require('path');

const LEVEL_BUFFER = 3;
const DEFAULT_MAX_GRIND_MS = 120_000;
const RESPAWN_TOWNS = new Set([
  'new_bark_town',
  'cherrygrove_city',
  'violet_city',
  'azalea_town',
  'goldenrod_city',
]);

class BlackoutError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BlackoutError';
  }
}

const POKECENTERS = {
  cherrygrove_city: {
    townMapId: 'cherrygrove_city',
    centerMapId: 'cherrygrove_poke_center',
    doorX: 29,
    doorY: 3,
    nurseId: 'nurse_joy',
    counterX: 3,
    counterY: 3,
    exitXs: [3, 4],
    exitY: 7,
  },
  violet_city: {
    townMapId: 'violet_city',
    centerMapId: 'violet_poke_center',
    doorX: 31,
    doorY: 25,
    nurseId: 'nurse_violet',
    counterX: 3,
    counterY: 3,
    exitXs: [3, 4],
    exitY: 7,
  },
  azalea_town: {
    townMapId: 'azalea_town',
    centerMapId: 'azalea_poke_center',
    doorX: 15,
    doorY: 9,
    nurseId: 'azalea_nurse_joy',
    counterX: 3,
    counterY: 3,
    exitXs: [3, 4],
    exitY: 7,
  },
  goldenrod_city: {
    townMapId: 'goldenrod_city',
    centerMapId: 'goldenrod_poke_center',
    doorX: 15,
    doorY: 27,
    nurseId: 'goldenrod_nurse_joy',
    counterX: 3,
    counterY: 3,
    exitXs: [3, 4],
    exitY: 7,
  },
};

const RIVAL_SOURCES = {
  rival_cherrygrove: { file: 'src/world/StoryCutscenes.ts', anchor: 'const rivalPokemon = PokemonFactory.create(', lines: 3 },
  rival_azalea: { file: 'src/world/StoryCutscenes.ts', anchor: "PokemonFactory.create('gastly',", lines: 6 },
};

const trainerLevelCache = new Map();

function readLevelsFromBlock(block) {
  const levels = [];
  for (const m of block.matchAll(/\blevel:\s*(\d+)/g)) {
    levels.push(Number(m[1]));
  }
  return levels;
}

/**
 * Reads the maximum Pokémon level in a trainer's or rival's team from the real
 * source files (`src/world/npcs/*.ts` or `src/world/StoryCutscenes.ts`).
 */
function getTrainerMaxLevel(trainerId, rootDir = path.resolve(__dirname, '..')) {
  const cacheKey = `${rootDir}::${trainerId}`;
  if (trainerLevelCache.has(cacheKey)) return trainerLevelCache.get(cacheKey);

  let maxLevel = null;

  if (RIVAL_SOURCES[trainerId]) {
    const spec = RIVAL_SOURCES[trainerId];
    const fullPath = path.join(rootDir, spec.file);
    if (fs.existsSync(fullPath)) {
      const lines = fs.readFileSync(fullPath, 'utf8').split(/\r?\n/);
      const idx = lines.findIndex((l) => l.includes(spec.anchor));
      if (idx >= 0) {
        const snippet = lines.slice(idx, idx + spec.lines).join('\n');
        const levels = [];
        for (const m of snippet.matchAll(/PokemonFactory\.create\([^,]+,\s*(\d+)/g)) {
          levels.push(Number(m[1]));
        }
        if (levels.length > 0) maxLevel = Math.max(...levels);
      }
    }
  } else {
    const npcDir = path.join(rootDir, 'src', 'world', 'npcs');
    if (fs.existsSync(npcDir)) {
      const files = fs.readdirSync(npcDir).filter((f) => f.endsWith('.ts'));
      for (const file of files) {
        const content = fs.readFileSync(path.join(npcDir, file), 'utf8');
        const marker = `trainerId: '${trainerId}'`;
        let pos = content.indexOf(marker);
        if (pos < 0) pos = content.indexOf(`trainerId: "${trainerId}"`);
        if (pos < 0) continue;
        // Read forward until the closing `makeNpc(...)` boundary (approx 1200 chars)
        const nextNpc = content.indexOf('makeNpc(', pos + marker.length);
        const block = content.slice(pos, nextNpc > pos ? nextNpc : pos + 1500);
        const levels = readLevelsFromBlock(block);
        if (levels.length > 0) {
          maxLevel = Math.max(...levels);
          break;
        }
      }
    }
  }

  if (maxLevel === null) {
    throw new Error(`could not determine max level for trainer "${trainerId}" from ${rootDir}`);
  }
  trainerLevelCache.set(cacheKey, maxLevel);
  return maxLevel;
}

/**
 * Scores a rendered `#battle-fight-menu` move button so the playthrough always
 * picks the highest expected damaging move with PP > 0.
 *
 * Accepts `{ text, ariaDisabled }` (from `btn.textContent` and `btn.getAttribute('aria-disabled')`).
 */
function scoreMoveButton({ text = '', ariaDisabled = false } = {}) {
  const isDisabled = ariaDisabled === true || ariaDisabled === 'true';
  // Detect "PP 0/..." or "\b0/"
  const ppMatch = text.match(/\bPP\s+(\d+)\s*\/\s*(\d+)/i);
  const pp = ppMatch ? Number(ppMatch[1]) : (/\b0\s*\//.test(text) ? 0 : 1);
  if (isDisabled || pp <= 0) return -Infinity;

  // Effectiveness pill multiplier from EffectivenessHelper.getPillStyle labels
  let eff = 1;
  let isImmune = false;
  let isStatus = false;
  if (/\b4x\b/i.test(text)) eff = 4;
  else if (/\b2x\b/i.test(text)) eff = 2;
  else if (/\b0\.25x\b/i.test(text)) eff = 0.25;
  else if (/\b0\.5x\b/i.test(text)) eff = 0.5;
  else if (/\b0x\b|\bIMMUNE\b/i.test(text)) { eff = 0; isImmune = true; }
  else if (/\bSTATUS\b/i.test(text)) { eff = 0; isStatus = true; }

  const pwrMatch = text.match(/\bPWR\s+(\d+)/i);
  const power = pwrMatch ? Number(pwrMatch[1]) : 0;

  const accMatch = text.match(/\bACC\s+(\d+)\s*%/i);
  const acc = accMatch ? Number(accMatch[1]) / 100 : 1;

  if (isImmune) return -1;
  if (isStatus || power <= 0) return 0;
  return power * eff * acc;
}

function selectBestMoveIndex(buttons) {
  let bestIdx = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < Math.min(4, buttons.length); i++) {
    const score = scoreMoveButton(buttons[i]);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function getLeadPokemon(dbg) {
  if (!dbg || !Array.isArray(dbg.party)) return null;
  return dbg.party.find((p) => !p.isEgg) || dbg.party[0] || null;
}

function getLeadLevel(dbg) {
  const lead = getLeadPokemon(dbg);
  return lead && typeof lead.level === 'number' ? lead.level : 0;
}

function needsHealing(dbg, { hpRatio = 0.4, minPp = 2 } = {}) {
  const lead = getLeadPokemon(dbg);
  if (!lead) return false;
  if (lead.hp <= 0) return true;
  if (lead.maxHp > 0 && lead.hp / lead.maxHp <= hpRatio) return true;
  if (typeof lead.totalPp === 'number' && lead.totalPp <= minPp) return true;
  return false;
}

function isBlackoutMap(mapId, fromMapId, expectedTargetMapId) {
  if (!mapId || mapId === fromMapId || mapId === expectedTargetMapId) return false;
  return RESPAWN_TOWNS.has(mapId) || mapId.endsWith('_poke_center');
}

function findGrassPair(map, from = null) {
  // Picks the adjacent grass pair closest to `from` (default: first in reading order), so the
  // walk from the map entrance stays short instead of crossing the whole route.
  const { width, height, collisionGrid } = map;
  let best = null;
  let bestDist = Infinity;
  const consider = (a, b) => {
    const d = from ? Math.abs(a.x - from.x) + Math.abs(a.y - from.y) : 0;
    if (d < bestDist) {
      bestDist = d;
      best = [a, b];
    }
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (collisionGrid[y * width + x] !== 2) continue;
      if (x + 1 < width && collisionGrid[y * width + x + 1] === 2) consider({ x, y }, { x: x + 1, y });
      else if (y + 1 < height && collisionGrid[(y + 1) * width + x] === 2) consider({ x, y }, { x, y: y + 1 });
      if (!from && best) return best;
    }
  }
  return best;
}

/**
 * Heals at the nearest Poké Center for `townMapId`.
 * If the player is in `new_bark_town`, walks into Player's House 1F and talks to Mom
 * (who has `action: 'HEAL_AND_SAVE'`).
 */
async function healAtPokecenter(ctx, townMapId) {
  const { walkTo, waitFor, readDebug, clearModalsAndBattles, faceAndInteract, talkToNpc, page } = ctx;
  const s = await readDebug(page);
  if (!s) return;

  if (townMapId === 'new_bark_town' || s.mapId === 'new_bark_town') {
    await walkTo('new_bark_town', (x, y) => x === 13 && y === 5, {
      targetMapId: 'players_house_1f',
      exitDir: 'UP',
      maxSteps: 120,
      label: "Player's House door for Mom heal (13,5)",
    });
    await waitFor(async () => (await readDebug(page))?.mapId === 'players_house_1f', 'players_house_1f', 10000, 200);
    await clearModalsAndBattles(40);
    const inHouse = await readDebug(page);
    const mom = inHouse?.npcs?.find((n) => n.id.includes('mom'));
    if (mom) {
      await talkToNpc('players_house_1f', mom.id);
    }
    await walkTo('players_house_1f', (x, y) => (x === 6 || x === 7) && y === 7, {
      targetMapId: 'new_bark_town',
      exitDir: 'DOWN',
      maxSteps: 60,
      label: "Player's House exit",
    });
    await waitFor(async () => (await readDebug(page))?.mapId === 'new_bark_town', 'new_bark_town', 10000, 200);
    await clearModalsAndBattles(40);
    return;
  }

  const pc = POKECENTERS[townMapId];
  if (!pc) return;

  if (s.mapId !== pc.centerMapId) {
    if (s.mapId !== pc.townMapId) return;
    await walkTo(pc.townMapId, (x, y) => x === pc.doorX && y === pc.doorY, {
      targetMapId: pc.centerMapId,
      exitDir: 'UP',
      maxSteps: 220,
      label: `${pc.centerMapId} door (${pc.doorX},${pc.doorY})`,
    });
    await waitFor(async () => (await readDebug(page))?.mapId === pc.centerMapId, pc.centerMapId, 10000, 200);
    await clearModalsAndBattles(40);
  }

  await walkTo(pc.centerMapId, (x, y) => x === pc.counterX && y === pc.counterY, {
    maxSteps: 60,
    label: `${pc.nurseId} counter (${pc.counterX},${pc.counterY})`,
  });
  await faceAndInteract('UP', 600);
  await clearModalsAndBattles(60);

  await walkTo(pc.centerMapId, (x, y) => pc.exitXs.includes(x) && y === pc.exitY, {
    targetMapId: pc.townMapId,
    exitDir: 'DOWN',
    maxSteps: 60,
    label: `${pc.centerMapId} exit`,
  });
  await waitFor(async () => (await readDebug(page))?.mapId === pc.townMapId, pc.townMapId, 10000, 200);
  await clearModalsAndBattles(40);
}

/**
 * Grinds wild encounters in `grassMapId` until the lead Pokémon reaches `targetLevel`
 * or `maxGrindMs` elapses. Always picks the best move and heals at `townMapId`'s
 * Poké Center when HP or PP runs low.
 */
async function trainInGrass(ctx, options) {
  const {
    townMapId,
    grassMapId,
    enterGrass,
    exitGrass,
    targetLevel,
    maxGrindMs = DEFAULT_MAX_GRIND_MS,
    label = grassMapId,
  } = options;
  const { page, readDebug, loadMap, walkTo, waitFor, stepDir, clearModalsAndBattles } = ctx;

  let s = await readDebug(page);
  if (!s) return;
  const startLevel = getLeadLevel(s);
  if (startLevel >= targetLevel) {
    if (needsHealing(s) && s.mapId === townMapId) {
      await healAtPokecenter(ctx, townMapId);
    }
    return;
  }

  console.log(`PLAYTHROUGH: TRAIN ${label}: Lv.${startLevel} -> Lv.${targetLevel} (cap ${Math.round(maxGrindMs / 1000)} s)`);
  const grindEnd = Date.now() + maxGrindMs;
  const grassMap = loadMap(grassMapId);
  let pair = null;

  let toggle = 0;
  let battles = 0;

  while (Date.now() < grindEnd) {
    s = await readDebug(page);
    if (!s) return;
    if (getLeadLevel(s) >= targetLevel) break;

    if (needsHealing(s)) {
      if (s.mapId === grassMapId && exitGrass) {
        await exitGrass(ctx);
      }
      await healAtPokecenter(ctx, townMapId);
      s = await readDebug(page);
      if (!s || Date.now() >= grindEnd) break;
    }

    if (s.mapId !== grassMapId && enterGrass) {
      await enterGrass(ctx);
      await waitFor(async () => (await readDebug(page))?.mapId === grassMapId, grassMapId, 10000, 200).catch(() => {});
      s = await readDebug(page);
      if (!s || s.mapId !== grassMapId) break;
    }

    // Pick the grass pair nearest to where we entered. The walk used to be capped at 40 steps and
    // aimed at the first pair in reading order, so it never arrived and the grind ended with 0 battles.
    if (!pair) {
      pair = findGrassPair(grassMap, { x: s.x, y: s.y });
      if (!pair) {
        console.log(`PLAYTHROUGH: TRAIN skipped (${grassMapId} has no adjacent grass tiles)`);
        return;
      }
    }
    // Walk to the next tile in our grass pair to trigger wild encounters
    const targetTile = pair[toggle % 2];
    toggle += 1;
    try {
      await walkTo(grassMapId, (x, y) => x === targetTile.x && y === targetTile.y, {
        maxSteps: 200,
        label: `grass (${targetTile.x},${targetTile.y})`,
        walkTimeoutMs: Math.max(5_000, grindEnd - Date.now()),
      });
    } catch (err) {
      if (err instanceof BlackoutError) {
        console.log(`PLAYTHROUGH: TRAIN blackout on ${grassMapId}; healing and stopping grind`);
        await clearModalsAndBattles(60, { deadlineMs: grindEnd });
        return;
      }
      console.log(`PLAYTHROUGH: TRAIN stopped: ${err && err.message}`);
      break;
    }

    const post = await readDebug(page);
    if (post && post.gameState === 'BATTLE') {
      battles += 1;
      await clearModalsAndBattles(120, { deadlineMs: grindEnd });
    } else if (post && post.mapId === grassMapId) {
      // Take one extra step between adjacent grass tiles if walkTo returned early
      const dx = pair[toggle % 2].x - post.x;
      const dy = pair[toggle % 2].y - post.y;
      const dir = dx > 0 ? 'RIGHT' : dx < 0 ? 'LEFT' : dy > 0 ? 'DOWN' : 'UP';
      await stepDir(dir, 900, grindEnd);
      await clearModalsAndBattles(120, { deadlineMs: grindEnd });
    }
  }

  s = await readDebug(page);
  const endLevel = getLeadLevel(s);
  console.log(`PLAYTHROUGH: TRAIN done ${label}: Lv.${startLevel} -> Lv.${endLevel} (${battles} battles)`);

  if (s && s.mapId === grassMapId && exitGrass) {
    await exitGrass(ctx);
  }
  s = await readDebug(page);
  if (s && needsHealing(s) && s.mapId === townMapId) {
    await healAtPokecenter(ctx, townMapId);
  }
}

/**
 * Runs a stage body; treats the first blackout as a recoverable event (calls
 * `recover()` and retries the stage once with a fresh timeout). Stops cleanly
 * if a second blackout occurs.
 */
async function executeStageWithBlackoutRetry({
  name,
  runAttempt,
  recover,
  maxBlackouts = 1,
  onBlackout,
}) {
  let blackouts = 0;
  while (true) {
    try {
      await runAttempt(blackouts + 1);
      return { ok: true, blackouts };
    } catch (err) {
      if (err instanceof BlackoutError) {
        blackouts += 1;
        if (blackouts > maxBlackouts) {
          throw new Error(`blacked out twice in "${name}" (${blackouts}/${maxBlackouts + 1} attempts): ${err.message}`);
        }
        if (onBlackout) onBlackout(blackouts, err);
        if (recover) await recover();
        continue;
      }
      throw err;
    }
  }
}

async function runStageWithRetry({ name, body, log, timeoutMs, recover, onStart, onFail, StageFailureClass }) {
  const started = Date.now();
  try {
    const result = await executeStageWithBlackoutRetry({
      name,
      maxBlackouts: 1,
      runAttempt: async () => {
        onStart(timeoutMs);
        await body();
      },
      onBlackout: (n, err) => {
        console.log(`PLAYTHROUGH: BLACKOUT ${n}/2 in "${name}": ${err.message} — healing and retrying`);
      },
      recover: async () => {
        onStart(timeoutMs);
        if (recover) await recover();
      },
    });
    log.push({ name, ok: true, ms: Date.now() - started, blackouts: result.blackouts });
    console.log(`PLAYTHROUGH: PASS ${name} (${((Date.now() - started) / 1000).toFixed(1)} s${result.blackouts ? `, ${result.blackouts} blackout` : ''})`);
  } catch (err) {
    await onFail(name, err, started, log);
    throw new StageFailureClass(name);
  }
}

/** Recovers from a blackout during Stage 13 (Cherrygrove Rival 1). */
async function recoverCherrygroveRival(ctx) {
  const { page, readDebug, clearModalsAndBattles, walkTo, waitFor } = ctx;
  await clearModalsAndBattles(60);
  const s = await readDebug(page);
  if (s?.mapId === 'new_bark_town') {
    await healAtPokecenter(ctx, 'new_bark_town');
    await walkTo('new_bark_town', (x) => x === 0, { targetMapId: 'route_29', exitDir: 'LEFT', label: 'New Bark west edge' });
    await waitFor(async () => (await readDebug(page))?.mapId === 'route_29', 'route_29', 10000, 200);
    await walkTo('route_29', (x) => x === 0, { targetMapId: 'cherrygrove_city', exitDir: 'LEFT', maxSteps: 260, label: 'Route 29 west edge' });
    await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
  } else if (s?.mapId === 'cherrygrove_city' || s?.mapId === 'cherrygrove_poke_center') {
    await healAtPokecenter(ctx, 'cherrygrove_city');
  }
}

/** Trains on Route 30 grass near Cherrygrove City before Rival 1. */
async function trainNearCherrygrove(ctx, trainerId) {
  const { page, walkTo, waitFor, readDebug } = ctx;
  await trainInGrass(ctx, {
    townMapId: 'cherrygrove_city',
    grassMapId: 'route_30',
    targetLevel: getTrainerMaxLevel(trainerId) + LEVEL_BUFFER,
    maxGrindMs: DEFAULT_MAX_GRIND_MS,
    label: `${trainerId} (Route 30)`,
    enterGrass: async () => {
      await walkTo('cherrygrove_city', (_x, y) => y === 0, { targetMapId: 'route_30', exitDir: 'UP', maxSteps: 200, label: 'Cherrygrove north' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_30', 'route_30', 10000, 200);
    },
    exitGrass: async () => {
      await walkTo('route_30', (_x, y) => y === 53, { targetMapId: 'cherrygrove_city', exitDir: 'DOWN', maxSteps: 250, label: 'Route 30 south' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'cherrygrove_city', 'cherrygrove_city', 10000, 200);
    },
  });
}

/** Trains on Route 31 grass near Violet City before Elder Li / Falkner. */
async function trainNearViolet(ctx, trainerId) {
  const { page, walkTo, waitFor, readDebug } = ctx;
  await trainInGrass(ctx, {
    townMapId: 'violet_city',
    grassMapId: 'route_31',
    targetLevel: getTrainerMaxLevel(trainerId) + LEVEL_BUFFER,
    maxGrindMs: DEFAULT_MAX_GRIND_MS,
    label: `${trainerId} (Route 31)`,
    enterGrass: async () => {
      await walkTo('violet_city', (x, y) => x === 39 && (y === 24 || y === 25), { targetMapId: 'route_31_violet_gate', exitDir: 'RIGHT', maxSteps: 220, label: 'Violet gate east' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_31_violet_gate', 'route_31_violet_gate', 10000, 200);
      await walkTo('route_31_violet_gate', (x, y) => x === 9 && (y === 4 || y === 5), { targetMapId: 'route_31', exitDir: 'RIGHT', maxSteps: 60, label: 'Route 31 east exit' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_31', 'route_31', 10000, 200);
    },
    exitGrass: async () => {
      await walkTo('route_31', (x, y) => x === 4 && (y === 6 || y === 7), { targetMapId: 'route_31_violet_gate', exitDir: 'LEFT', maxSteps: 220, label: 'Violet gate' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_31_violet_gate', 'route_31_violet_gate', 10000, 200);
      await walkTo('route_31_violet_gate', (x, y) => x === 0 && (y === 4 || y === 5), { targetMapId: 'violet_city', exitDir: 'LEFT', maxSteps: 60, label: 'Violet City exit' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'violet_city', 'violet_city', 10000, 200);
    },
  });
}

/** Trains on Route 33 grass near Azalea Town before Proton / Bugsy / Rival 2. */
async function trainNearAzalea(ctx, trainerId) {
  const { page, walkTo, waitFor, readDebug } = ctx;
  await trainInGrass(ctx, {
    townMapId: 'azalea_town',
    grassMapId: 'route_33',
    targetLevel: getTrainerMaxLevel(trainerId) + LEVEL_BUFFER,
    maxGrindMs: DEFAULT_MAX_GRIND_MS,
    label: `${trainerId} (Route 33)`,
    enterGrass: async () => {
      await walkTo('azalea_town', (x) => x === 39, { targetMapId: 'route_33', exitDir: 'RIGHT', maxSteps: 200, label: 'Azalea east edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_33', 'route_33', 10000, 200);
    },
    exitGrass: async () => {
      await walkTo('route_33', (x) => x === 0, { targetMapId: 'azalea_town', exitDir: 'LEFT', maxSteps: 160, label: 'Route 33 west edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'azalea_town', 'azalea_town', 10000, 200);
    },
  });
}

/** Trains on Route 34 grass near Goldenrod City before Whitney. */
async function trainNearGoldenrod(ctx, trainerId) {
  const { page, walkTo, waitFor, readDebug } = ctx;
  await trainInGrass(ctx, {
    townMapId: 'goldenrod_city',
    grassMapId: 'route_34',
    targetLevel: getTrainerMaxLevel(trainerId) + LEVEL_BUFFER,
    maxGrindMs: DEFAULT_MAX_GRIND_MS,
    label: `${trainerId} (Route 34)`,
    enterGrass: async () => {
      await walkTo('goldenrod_city', (_x, y) => y === 35, { targetMapId: 'route_34', exitDir: 'DOWN', maxSteps: 200, label: 'Goldenrod south edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'route_34', 'route_34', 10000, 200);
    },
    exitGrass: async () => {
      await walkTo('route_34', (_x, y) => y === 0, { targetMapId: 'goldenrod_city', exitDir: 'UP', maxSteps: 260, label: 'Route 34 north edge' });
      await waitFor(async () => (await readDebug(page))?.mapId === 'goldenrod_city', 'goldenrod_city', 10000, 200);
    },
  });
}

module.exports = {
  LEVEL_BUFFER,
  DEFAULT_MAX_GRIND_MS,
  RESPAWN_TOWNS,
  POKECENTERS,
  BlackoutError,
  getTrainerMaxLevel,
  scoreMoveButton,
  selectBestMoveIndex,
  getLeadPokemon,
  getLeadLevel,
  needsHealing,
  isBlackoutMap,
  findGrassPair,
  healAtPokecenter,
  trainInGrass,
  executeStageWithBlackoutRetry,
  runStageWithRetry,
  recoverCherrygroveRival,
  trainNearCherrygrove,
  trainNearViolet,
  trainNearAzalea,
  trainNearGoldenrod,
};
