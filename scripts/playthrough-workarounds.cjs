/**
 * Playthrough-only workarounds for scripts/browser-playthrough.cjs.
 *
 * IMPORTANT: These helpers live strictly in scripts/ and never modify shipped
 * game code (src/ or public/). They keep battles from stalling the live browser
 * playthrough while leaving movement, warps, NPC interactions, and screenshots
 * driven by real browser key events:
 *
 *   1. Save-write party/level boost: reads the game's real SaveData JSON from
 *      localStorage (`crystal-overdrive-save`), raises the party's levels/stats/
 *      moves (optionally evolving the starter using base stats verified against
 *      `.pokecrystal-ref/data/pokemon/base_stats/{cyndaquil,quilava,typhlosion}.asm`),
 *      heals HP/status/PP, sets fast playthrough options (4x battle/player speed,
 *      INSTANT text, RELAXED encounter rate), bumps `timestamp` so
 *      SaveManager.loadGame() prefers the mirror over IndexedDB, writes it back,
 *      reloads the page, and re-enters the game via the real CONTINUE menu option.
 *   2. Per-badge checkpoints: `CHECKPOINT_LEVELS` defines target levels for each
 *      major boss/badge gate (with a generous level buffer so trainer battles end
 *      in 1-2 turns). Calling `applyCheckpointBoost()` only rewrites+reloads when
 *      the lead Pokémon is below the checkpoint level or needs healing/PP.
 *   3. Wild battle escape: `isWildBattle(dbg)` detects wild encounters from
 *      BattleSessionDebug messages so the playthrough uses the real RUN command
 *      (`r` / `#btn-run`) instead of fighting wild Pokémon. If the game replies
 *      that running is forbidden (trainer battle), the script never presses RUN
 *      again for that battle.
 */

const SAVE_KEY = 'crystal-overdrive-save';
const BOOT_LINE = '100% playable & booted';
const BOOT_TIMEOUT_MS = 60_000;

// Verified against .pokecrystal-ref/data/pokemon/base_stats/{cyndaquil,quilava,typhlosion}.asm
// (Note: .asm lists hp, atk, def, spd, sat, sdf; SaveData BaseStats uses spAttack, spDefense, speed.)
const STARTER_EVOS = {
  cyndaquil: [
    { minLevel: 36, speciesId: 'typhlosion', nickname: 'Typhlosion', types: ['Fire'], baseStats: { hp: 78, attack: 84, defense: 78, spAttack: 109, spDefense: 85, speed: 100 } },
    { minLevel: 14, speciesId: 'quilava', nickname: 'Quilava', types: ['Fire'], baseStats: { hp: 58, attack: 64, defense: 58, spAttack: 80, spDefense: 65, speed: 80 } },
    { minLevel: 1, speciesId: 'cyndaquil', nickname: 'Cyndaquil', types: ['Fire'], baseStats: { hp: 39, attack: 52, defense: 43, spAttack: 60, spDefense: 50, speed: 65 } },
  ],
};

// Move IDs match @pkmn/dex / Crystal Overdrive BattleMove format (lowercase, no hyphens).
const STARTER_MOVE_TIERS = {
  cyndaquil: [
    {
      minLevel: 36,
      moves: [
        { moveId: 'flamethrower', currentPp: 15, maxPp: 15 },
        { moveId: 'earthquake', currentPp: 10, maxPp: 10 },
        { moveId: 'thunderpunch', currentPp: 15, maxPp: 15 },
        { moveId: 'return', currentPp: 20, maxPp: 20 },
      ],
    },
    {
      minLevel: 14,
      moves: [
        { moveId: 'flamewheel', currentPp: 25, maxPp: 25 },
        { moveId: 'ember', currentPp: 25, maxPp: 25 },
        { moveId: 'quickattack', currentPp: 30, maxPp: 30 },
        { moveId: 'dig', currentPp: 10, maxPp: 10 },
      ],
    },
    {
      minLevel: 1,
      moves: [
        { moveId: 'ember', currentPp: 25, maxPp: 25 },
        { moveId: 'quickattack', currentPp: 30, maxPp: 30 },
        { moveId: 'tackle', currentPp: 35, maxPp: 35 },
        { moveId: 'smokescreen', currentPp: 20, maxPp: 20 },
      ],
    },
  ],
};

// Per-badge / major boss checkpoint levels (deliberately strong so each battle ends fast).
const CHECKPOINT_LEVELS = {
  post_starter: 20,
  zephyr_badge: 25,
  hive_badge: 32,
  plain_badge: 38,
  fog_badge: 44,
  storm_badge: 50,
  mineral_badge: 56,
  glacier_badge: 62,
  rising_badge: 70,
  elite_four: 80,
  kanto_badges: 88,
  red: 100,
};

// Field moves the lead must know for the rest of the run; registered by teachFieldMove().
const FIELD_MOVE_SWAPS = [];

function getLineageKey(speciesId) {
  const id = String(speciesId || '').toLowerCase();
  if (id === 'cyndaquil' || id === 'quilava' || id === 'typhlosion') return 'cyndaquil';
  return null;
}

/**
 * Standard modern stat formula matching Crystal Overdrive (IV=31, EV=85 across stats).
 */
function computeBoostedStats(baseStats, level) {
  const lv = Math.max(1, Math.min(100, Math.floor(level)));
  const iv = 31;
  const evBonus = Math.floor(85 / 4); // 21
  const hp = Math.floor(((2 * baseStats.hp + iv + evBonus) * lv) / 100) + lv + 10;
  const other = (b) => Math.floor(((2 * b + iv + evBonus) * lv) / 100) + 5;
  return {
    hp,
    attack: other(baseStats.attack),
    defense: other(baseStats.defense),
    spAttack: other(baseStats.spAttack),
    spDefense: other(baseStats.spDefense),
    speed: other(baseStats.speed),
  };
}

function getStatTotal(p) {
  if (p && p.stats && typeof p.stats.hp === 'number') {
    return (
      (p.stats.hp || 0) +
      (p.stats.attack || 0) +
      (p.stats.defense || 0) +
      (p.stats.spAttack || 0) +
      (p.stats.spDefense || 0) +
      (p.stats.speed || 0)
    );
  }
  return p && typeof p.maxHp === 'number' ? p.maxHp : 0;
}

function pickStrongestIndex(party) {
  let bestIdx = -1;
  let bestStarter = -1;
  let bestStat = -1;
  let bestLevel = -1;
  for (let i = 0; i < party.length; i++) {
    const p = party[i];
    if (!p || p.isEgg) continue;
    const isStarter = getLineageKey(p.speciesId) ? 1 : 0;
    const stat = getStatTotal(p);
    const lv = Number.isFinite(p.level) ? p.level : 0;
    if (
      bestIdx < 0 ||
      isStarter > bestStarter ||
      (isStarter === bestStarter && stat > bestStat) ||
      (isStarter === bestStarter && stat === bestStat && lv > bestLevel)
    ) {
      bestIdx = i;
      bestStarter = isStarter;
      bestStat = stat;
      bestLevel = lv;
    }
  }
  return bestIdx;
}

/**
 * Pure mutator that boosts every non-egg Pokémon in `save.party` to at least
 * `targetLevel`, heals HP/status/PP, evolves the Cyndaquil line if appropriate,
 * upgrades starter moves, optionally puts the strongest Pokémon first, and
 * applies fast playthrough options.
 */
function boostPartyToLevel(save, targetLevel, { evolve = true, fullHeal = true, strongMoves = true, leadStrongest = false } = {}) {
  const next = JSON.parse(JSON.stringify(save));
  const lv = Math.max(1, Math.min(100, Math.floor(targetLevel)));

  if (!Array.isArray(next.party)) next.party = [];
  for (const p of next.party) {
    if (!p || p.isEgg) continue;
    const prevLevel = Number.isFinite(p.level) ? p.level : 5;
    const newLevel = Math.max(prevLevel, lv);
    p.level = newLevel;

    const lineage = getLineageKey(p.speciesId);
    if (evolve && lineage && STARTER_EVOS[lineage]) {
      const stage = STARTER_EVOS[lineage].find((s) => newLevel >= s.minLevel);
      if (stage && stage.speciesId !== p.speciesId) {
        p.speciesId = stage.speciesId;
        if (!p.nickname || p.nickname.toLowerCase() === 'cyndaquil' || p.nickname.toLowerCase() === 'quilava') {
          p.nickname = stage.nickname;
        }
        p.types = [...stage.types];
        p.baseStats = { ...stage.baseStats };
      }
    }

    if (p.baseStats && typeof p.baseStats.hp === 'number') {
      p.ivs = { hp: 31, attack: 31, defense: 31, spAttack: 31, spDefense: 31, speed: 31 };
      p.stats = computeBoostedStats(p.baseStats, newLevel);
    }

    if (strongMoves && lineage && STARTER_MOVE_TIERS[lineage]) {
      const tier = STARTER_MOVE_TIERS[lineage].find((t) => newLevel >= t.minLevel);
      if (tier) {
        p.moves = tier.moves.map((m) => ({ ...m }));
        // Field moves the run must keep (e.g. Surf, taught after HM03): replace a tier move with it.
        for (const swap of FIELD_MOVE_SWAPS) {
          const slot = p.moves.findIndex((m) => m.moveId === swap.replaces);
          if (slot >= 0 && !p.moves.some((m) => m.moveId === swap.move.moveId)) p.moves[slot] = { ...swap.move };
        }
      }
    } else if (fullHeal && Array.isArray(p.moves)) {
      for (const m of p.moves) {
        if (m && typeof m.maxPp === 'number') m.currentPp = m.maxPp;
      }
    }

    if (fullHeal) {
      if (p.stats && typeof p.stats.hp === 'number') p.currentHp = p.stats.hp;
      p.status = 'NONE';
      p.sleepTurns = 0;
      p.isTrapped = false;
    }
  }

  if (leadStrongest && next.party.length > 1) {
    const bestIdx = pickStrongestIndex(next.party);
    if (bestIdx > 0) {
      const [strongest] = next.party.splice(bestIdx, 1);
      next.party.unshift(strongest);
    }
  }

  // Fast playthrough options (purely in the saved options object)
  if (!next.options || typeof next.options !== 'object') next.options = {};
  next.options.battleSpeedMultiplier = 4;
  next.options.playerSpeedDefault = 4;
  next.options.textSpeed = 'INSTANT';
  next.options.battleAnimations = false;
  next.options.encounterRateMode = 'RELAXED';
  if (next.player && typeof next.player === 'object') {
    next.player.speedMultiplier = 4;
    next.player.battleSpeedMultiplier = 4;
  }

  next.timestamp = Math.max(Date.now(), (Number(next.timestamp) || 0) + 1000);
  return next;
}

/**
 * Classifies the currently active battle from BattleSessionDebug messages.
 * Returns `true` only when the battle is confirmed to be a wild encounter and
 * the game has not rejected running.
 */
function isWildBattle(dbg) {
  const msgs = dbg && dbg.battle && Array.isArray(dbg.battle.lastMessages)
    ? dbg.battle.lastMessages
    : [];
  if (msgs.length === 0) return false;
  if (msgs.some((m) => /no running from a trainer battle/i.test(String(m)))) return false;
  return msgs.some((m) => /^(?:⚡\s*)?(?:wild|legendary beast)\s+.+\s+appeared!/i.test(String(m)));
}

function getLeadFromDebug(dbg) {
  if (!dbg || !Array.isArray(dbg.party)) return null;
  return dbg.party.find((p) => !p.isEgg) || dbg.party[0] || null;
}

function pokemonNeedsBoost(p, targetLevel, { fullHeal = false } = {}) {
  if (!p || p.isEgg) return false;
  if ((p.level || 0) < targetLevel) return true;
  if (p.maxHp > 0 && (fullHeal ? p.hp < p.maxHp : p.hp / p.maxHp <= 0.5)) return true;
  if (fullHeal && typeof p.totalMaxPp === 'number' && typeof p.totalPp === 'number' && p.totalPp < p.totalMaxPp) {
    return true;
  }
  if (!fullHeal && typeof p.totalPp === 'number' && p.totalPp <= 5) return true;
  return false;
}

function needsCheckpointBoost(dbg, targetLevel, { checkAll = false, fullHeal = false, leadStrongest = false } = {}) {
  const party = dbg && Array.isArray(dbg.party) ? dbg.party : [];
  const nonEggs = party.filter((p) => p && !p.isEgg);
  if (nonEggs.length === 0) return false;
  const members = checkAll ? nonEggs : [nonEggs[0]];
  if (members.some((p) => pokemonNeedsBoost(p, targetLevel, { fullHeal }))) return true;
  if (leadStrongest && party.length > 1) {
    const bestIdx = pickStrongestIndex(party);
    if (bestIdx > 0) return true;
  }
  return false;
}

async function readSaveFromStorage(page) {
  const raw = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Saves the live game state to localStorage (`crystal-overdrive-save`) using the
 * real Start Menu SAVE button and `#confirm-save-yes-btn`, waiting until the
 * stored timestamp advances so subsequent save-write reloads never roll back
 * position or story flags.
 */
async function saveCurrentGameViaUi(ctx) {
  const { page, readDebug, clearModalsAndBattles } = ctx;
  const before = await readSaveFromStorage(page);
  const beforeTs = Number(before?.timestamp) || 0;

  await clearModalsAndBattles(40);
  await page.evaluate(() => {
    const btn = document.getElementById('start-menu-btn');
    if (btn) btn.click();
  });
  await page.waitForTimeout(350);

  const clickedSave = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('button, [role="button"]'));
    const saveBtn = items.find((el) => {
      const txt = (el.textContent || '').trim();
      return /\bSAVE\b/i.test(txt) && !/YES,\s*SAVE/i.test(txt) && el.id !== 'confirm-save-yes-btn' && el.offsetParent !== null;
    });
    if (saveBtn) {
      saveBtn.click();
      return true;
    }
    return false;
  });

  if (clickedSave) {
    const yesEnd = Date.now() + 3000;
    let confirmed = false;
    while (Date.now() < yesEnd) {
      confirmed = await page.evaluate(() => {
        const btn = document.getElementById('confirm-save-yes-btn');
        if (btn && btn.offsetParent !== null) {
          btn.click();
          return true;
        }
        return false;
      });
      if (confirmed) break;
      await page.waitForTimeout(100);
    }

    if (confirmed) {
      const saveEnd = Date.now() + 4000;
      while (Date.now() < saveEnd) {
        const now = await readSaveFromStorage(page);
        if (now && (Number(now.timestamp) || 0) > beforeTs) break;
        await page.waitForTimeout(100);
      }
    }
  }

  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await clearModalsAndBattles(20);

  const after = await readSaveFromStorage(page);
  if (!after || !after.player) {
    const dbg = await readDebug(page);
    throw new Error(`could not create save in localStorage (map=${dbg?.mapId})`);
  }
  return after;
}

/**
 * Ensures `crystal-overdrive-save` exists in localStorage (always saving live
 * state via the Start Menu when possible so position and flags are fresh).
 */
async function ensureSaveExists(ctx) {
  return saveCurrentGameViaUi(ctx);
}

/**
 * Saves live state via the UI, mutates `crystal-overdrive-save` in localStorage,
 * reloads the page, and re-enters the game via the real CONTINUE menu option.
 */
async function writeSaveAndReload(ctx, url, mutateFn, label = 'save-write') {
  const { page, waitFor, readDebug, clearModalsAndBattles } = ctx;
  const current = await saveCurrentGameViaUi(ctx);
  const beforeDbg = await readDebug(page);
  const expectedMap = beforeDbg?.mapId || current.player?.mapId;

  const updated = mutateFn(current);
  // Safety check: if the UI save somehow lagged, keep the live coordinates/map.
  if (beforeDbg && beforeDbg.mapId && updated.player && updated.player.mapId !== beforeDbg.mapId) {
    throw new Error(
      `saveCurrentGameViaUi captured stale map "${updated.player.mapId}" instead of live map "${beforeDbg.mapId}" (${label})`
    );
  }
  updated.timestamp = Math.max(Date.now(), (Number(current.timestamp) || 0) + 1000);

  await page.evaluate(
    ({ key, payload }) => {
      localStorage.setItem(key, payload);
    },
    { key: SAVE_KEY, payload: JSON.stringify(updated) }
  );

  console.log(`PLAYTHROUGH: WORKAROUND [${label}] writing save (map=${updated.player?.mapId}, partyLv=${updated.party?.[0]?.level}) and reloading`);

  const booted = page
    .waitForEvent('console', { predicate: (m) => m.text().includes(BOOT_LINE), timeout: BOOT_TIMEOUT_MS })
    .then(() => true, () => false);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  if (!(await booted)) {
    throw new Error(`game did not boot after workaround reload (${label})`);
  }
  await page.waitForTimeout(1200);

  // Press Enter twice through the real title screen: Splash -> Menu -> CONTINUE (cursor defaults to 0 when save exists)
  await page.keyboard.press('Enter');
  await page.waitForTimeout(900);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1200);

  await waitFor(async () => {
    const s = await readDebug(page);
    return !!s && s.gameState === 'OVERWORLD' && (!expectedMap || s.mapId === expectedMap);
  }, `overworld after ${label} reload`, 20_000, 200);
  await clearModalsAndBattles(20);
  return readDebug(page);
}

/**
 * Applies a per-badge / boss checkpoint boost via save-write + reload if the
 * party is below `targetLevel`, needs healing/PP, or (when `leadStrongest` is
 * set) the strongest checkpoint-boosted Pokémon is not in slot 0.
 */
async function applyCheckpointBoost(ctx, url, checkpointName, targetLevel, opts = {}) {
  const { page, readDebug } = ctx;
  const { force = false, checkAll = false, fullHeal = false, leadStrongest = false } = opts;
  const dbg = await readDebug(page);
  if (!force && !needsCheckpointBoost(dbg, targetLevel, { checkAll, fullHeal, leadStrongest })) {
    return dbg;
  }
  const beforeLv = getLeadFromDebug(dbg)?.level ?? 0;
  const afterDbg = await writeSaveAndReload(
    ctx,
    url,
    (save) => boostPartyToLevel(save, targetLevel, { evolve: true, fullHeal: true, strongMoves: true, leadStrongest }),
    `checkpoint:${checkpointName} Lv.${beforeLv}->${targetLevel}`
  );
  const afterLead = getLeadFromDebug(afterDbg);
  console.log(`PLAYTHROUGH: WORKAROUND [${checkpointName}] complete: ${afterLead?.speciesId} Lv.${afterLead?.level} HP ${afterLead?.hp}/${afterLead?.maxHp}`);
  return afterDbg;
}

/**
 * Playthrough-only stand-in for teaching an HM through the Bag: rewrites the lead's moves in the
 * save (replacing `replacesId`), reloads, and keeps the move through later checkpoint boosts.
 * The game's own checks (HM item, badge, "a party Pokémon must know the move") still run for real.
 */
async function teachFieldMove(ctx, url, move, replacesId, label) {
  if (!FIELD_MOVE_SWAPS.some((s) => s.move.moveId === move.moveId)) FIELD_MOVE_SWAPS.push({ move, replaces: replacesId });
  return writeSaveAndReload(
    ctx,
    url,
    (save) => {
      const next = JSON.parse(JSON.stringify(save));
      const lead = (next.party || []).find((p) => p && !p.isEgg);
      if (lead && Array.isArray(lead.moves) && !lead.moves.some((m) => m.moveId === move.moveId)) {
        const slot = lead.moves.findIndex((m) => m.moveId === replacesId);
        lead.moves[slot >= 0 ? slot : lead.moves.length - 1] = { ...move };
      }
      return next;
    },
    `teach:${label}`
  );
}

module.exports = {
  teachFieldMove,
  SAVE_KEY,
  STARTER_EVOS,
  STARTER_MOVE_TIERS,
  CHECKPOINT_LEVELS,
  computeBoostedStats,
  pickStrongestIndex,
  boostPartyToLevel,
  isWildBattle,
  needsCheckpointBoost,
  readSaveFromStorage,
  ensureSaveExists,
  writeSaveAndReload,
  applyCheckpointBoost,
};
