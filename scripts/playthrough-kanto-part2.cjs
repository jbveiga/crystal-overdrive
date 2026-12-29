/**
 * Kanto part 2 of the live browser playthrough (after `after-kanto-part1.save.json`):
 * Power Plant / Machine Part if not already done, Lavender Radio Tower EXPN Card, Vermilion City
 * Snorlax (Poké Flute broadcast, defeated without fleeing), Pewter Gym (Brock / Boulder Badge),
 * Fuchsia Gym (Janine / Soul Badge), Route 19/20 Surf to Seafoam Gym (Blaine / Volcano Badge),
 * Cinnabar Island (meet Blue), Viridian Gym (Blue / Earth Badge), and Prof. Oak's Mt. Silver
 * clearance in Pallet Town. Writes `after-kanto-part2.save.json` once all 16 badges are held.
 *
 * Original order and positions verified against scripts/pokecrystal_raw/:
 *   - maps__VermilionCity.asm:300 (single Snorlax blocking Diglett's Cave at (34,8); Crystal has
 *     no Route 11/12 Snorlax)
 *   - maps__PewterGym.asm (Brock at (5,1))
 *   - maps__FuchsiaGym.asm (Janine at (1,10))
 *   - maps__SeafoamGym.asm (Blaine at (5,2))
 *   - maps__CinnabarIsland.asm (Blue at (9,6) before returning to Viridian Gym)
 *   - maps__ViridianGym.asm (Blue at (5,3))
 *   - maps__OaksLab.asm (Prof. Oak at (4,2))
 *
 * Real key and click input only. Workarounds: the save-rewrite checkpoint boost used by every
 * earlier stage, and treating water as walkable in the walker's local collision copy while
 * Surfing (same as the Dragon's Den and Route 26/27 stages).
 */

const { CHECKPOINT_LEVELS, applyCheckpointBoost, teachFieldMove } = require('./playthrough-workarounds.cjs');
const { BlackoutError, selectBestMoveIndex } = require('./playthrough-trainer.cjs');
const { makeNav } = require('./playthrough-nav.cjs');

const DIRS4 = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] };
const JOHTO_BADGES = ['zephyr', 'hive', 'plain', 'fog', 'storm', 'mineral', 'glacier', 'rising'];
const KANTO_BADGES = ['boulder', 'cascade', 'thunder', 'rainbow', 'soul', 'marsh', 'volcano', 'earth'];
const ALL_BADGES = [...JOHTO_BADGES, ...KANTO_BADGES];

function makeSurf(ctx) {
  const { walkTo, faceAndInteract, clearModalsAndBattles, readDebug, page, loadMap } = ctx;
  const originals = new Map();
  const setWaterWalkable = (mapIds, on) => {
    for (const id of mapIds) {
      const map = loadMap(id);
      if (on) {
        if (!originals.has(id)) originals.set(id, map.collisionGrid.slice());
        for (let i = 0; i < map.collisionGrid.length; i++) if (map.collisionGrid[i] === 3) map.collisionGrid[i] = 0;
      } else if (originals.has(id)) {
        map.collisionGrid = originals.get(id).slice();
        originals.delete(id);
      }
    }
  };
  const shoreTile = (mapId, dir, accept) => {
    const map = loadMap(mapId);
    const d = DIRS4[dir];
    const grid = originals.get(mapId) || map.collisionGrid;
    return (x, y) => {
      if (grid[y * map.width + x] !== 0 && grid[y * map.width + x] !== 2) return false;
      const wx = x + d[0];
      const wy = y + d[1];
      if (wx < 0 || wy < 0 || wx >= map.width || wy >= map.height) return false;
      return grid[wy * map.width + wx] === 3 && (!accept || accept(x, y));
    };
  };
  const startSurf = async (mapId, dir, accept, label) => {
    const knowsSurf = await page.evaluate(() => {
      const party = JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').party || [];
      return party.some((p) => p && !p.isEgg && (p.moves || []).some((m) => (m.moveId || m.id || m) === 'surf'));
    });
    if (!knowsSurf) {
      await teachFieldMove(ctx, ctx.url, { moveId: 'surf', currentPp: 15, maxPp: 15 }, 'return', 'HM03 Surf');
    }
    await walkTo(mapId, shoreTile(mapId, dir, accept), { maxSteps: 250, label });
    await faceAndInteract(dir, 600);
    for (let i = 0; i < 15; i++) {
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
    await clearModalsAndBattles(40);
    const before = await readDebug(page);
    await ctx.stepDir(dir, 1200);
    const after = await readDebug(page);
    if (!after || (after.x === before.x && after.y === before.y)) {
      throw new Error(`surf did not start on ${mapId} at (${before.x},${before.y}) facing ${dir} (${label})`);
    }
  };
  return { setWaterWalkable, startSurf };
}

async function runKantoPart2Stages(ctx) {
  const { page, stage, stageWithRetry, walkTo, readDebug, clearModalsAndBattles, talkToNpc, shot, log, loadMap, faceAndInteract } = ctx;
  const runStage = stageWithRetry || stage;
  const nav = makeNav(ctx);
  const { here, flag, needFlag, hop: rawHop, useTile } = nav;
  const { setWaterWalkable, startSurf } = makeSurf(ctx);

  const bossCheckpoint = (name, level) =>
    applyCheckpointBoost(ctx, ctx.url, name, level, { checkAll: true, fullHeal: true, leadStrongest: true });
  const recover = async () => {
    await clearModalsAndBattles(60);
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
  };
  const badges = () =>
    page.evaluate(() =>
      (JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []).map((b) =>
        String(b).toLowerCase().replace(/_?badge$/, '')
      )
    );
  const hasKeyItem = (itemId) =>
    page.evaluate(
      (id) => {
        const inv = JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').inventory || {};
        const keyItems = (inv.keyItems || []).map((k) => String(k).toLowerCase().replace(/[\s_]+/g, '-'));
        return keyItems.includes(id) || Boolean(inv.items?.[id]);
      },
      itemId
    );

  /** Shortest chain of maps from `from` to `to` over map-edge connections and warps. */
  const mapPath = (from, to, avoid = []) => {
    const prev = new Map([[from, null]]);
    const queue = [from];
    while (queue.length) {
      const cur = queue.shift();
      if (cur === to) break;
      const m = loadMap(cur);
      const gateShadowed = new Set(
        Object.values(m.connections || {})
          .map((c) => c.mapId)
          .filter((cid) => {
            const stem = cid.replace(/_(city|town)$/, '');
            return m.warps.some((w) => w.targetMapId.includes(stem) && w.targetMapId.includes('gate'));
          })
      );
      const next = [
        ...Object.values(m.connections || {}).map((c) => c.mapId).filter((cid) => !gateShadowed.has(cid)),
        ...m.warps.map((w) => w.targetMapId),
      ];
      for (const n of next) {
        if (n === cur || prev.has(n) || avoid.includes(n) || n.startsWith('fast_ship')) continue;
        try { loadMap(n); } catch { continue; }
        prev.set(n, cur);
        queue.push(n);
      }
    }
    if (!prev.has(to)) throw new Error(`no map route from ${from} to ${to}`);
    const out = [];
    for (let c = to; c; c = prev.get(c)) out.unshift(c);
    return out;
  };

  /**
   * Route 9's Cut tree at (5,8) is a map tile: the game puts it back every time Route 9 loads (the
   * original does too), so the walker's cached copy must follow the game, not earlier stages. Reset
   * the cached tile to the tree, cut it for real with the Cut interaction, and open the walker's copy
   * only after the player has actually stepped onto (5,8).
   */
  const ROUTE9_TREE = [5, 8];
  const setRoute9Tree = (value) => {
    const m = loadMap('route_9');
    m.collisionGrid[ROUTE9_TREE[1] * m.width + ROUTE9_TREE[0]] = value;
  };
  const ensureRoute9TreeCut = async () => {
    const [tx, ty] = ROUTE9_TREE;
    setRoute9Tree(1);
    await useTile('route_9', tx, ty, 'Route 9 Cut tree (5,8)');
    const at = await readDebug(page);
    if (at.y !== ty || Math.abs(at.x - tx) !== 1) {
      throw new Error(`expected to stand beside the Route 9 Cut tree (5,8), got (${at.x},${at.y})`);
    }
    await ctx.stepDir(at.x < tx ? 'RIGHT' : 'LEFT', 1200);
    const after = await readDebug(page);
    const crossed = at.x < tx ? after.x >= tx : after.x <= tx;
    if (!crossed || after.y !== ty) {
      throw new Error(`Route 9 Cut tree still blocks (5,8) after Cut: player at (${after.x},${after.y})`);
    }
    setRoute9Tree(0);
  };
  const hop = async (to, opts) => {
    if (to === 'route_9') setRoute9Tree(1);
    if (to === 'route_2') {
      const m = loadMap('route_2');
      m.collisionGrid[8 * m.width + 5] = 1;
    }
    if ((await here()) === 'route_9') {
      const s = await readDebug(page);
      const westSide = s.x < ROUTE9_TREE[0];
      const needsWest = to === 'cerulean_city';
      if (s.x === ROUTE9_TREE[0]) setRoute9Tree(0);
      else if (westSide !== needsWest) await ensureRoute9TreeCut();
    }
    if ((await here()) === 'route_2' && (to === 'pewter_city' || to === 'digletts_cave')) {
      const s = await readDebug(page);
      const m = loadMap('route_2');
      // (5,8) separates the Pewter (west/north-west: x < 5 or (y < 8 && x < 11)) side from Diglett's Cave (east).
      const onPewterSide = s && (s.x < 5 || (s.y < 8 && s.x < 11));
      const needsPewter = to === 'pewter_city';
      if (s && s.x === 5 && s.y === 8) {
        m.collisionGrid[8 * m.width + 5] = 0;
      } else if (s && s.y < 14 && onPewterSide !== needsPewter) {
        m.collisionGrid[8 * m.width + 5] = 1;
        await useTile('route_2', 5, 8, 'Route 2 Cut tree (5,8)');
        const at = await readDebug(page);
        const dx = 5 - at.x;
        const dy = 8 - at.y;
        if (Math.abs(dx) + Math.abs(dy) !== 1) {
          throw new Error(`expected to stand beside the Route 2 Cut tree (5,8), got (${at.x},${at.y})`);
        }
        const dir = dx > 0 ? 'RIGHT' : dx < 0 ? 'LEFT' : dy > 0 ? 'DOWN' : 'UP';
        await ctx.stepDir(dir, 1200);
        const after = await readDebug(page);
        const crossed = dx > 0 ? after.x >= 5 : dx < 0 ? after.x <= 5 : dy > 0 ? after.y >= 8 : after.y <= 8;
        if (!crossed) {
          throw new Error(`Route 2 Cut tree still blocks (5,8) after Cut: player at (${after.x},${after.y})`);
        }
        m.collisionGrid[8 * m.width + 5] = 0;
      }
    }
    await rawHop(to, opts);
  };

  /** A warp can land on a return-warp tile; step one tile off it or the next hop is a no-op. */
  const stepOffWarp = async () => {
    await clearModalsAndBattles(80);
    const cur = await readDebug(page);
    const curMap = loadMap(cur.mapId);
    if (!curMap.warps.some((w) => w.x === cur.x && w.y === cur.y)) return;
    const warpKeys = new Set(curMap.warps.map((w) => `${w.x},${w.y}`));
    const ok = (d) => {
      const x = cur.x + DIRS4[d][0];
      const y = cur.y + DIRS4[d][1];
      return x >= 0 && y >= 0 && x < curMap.width && y < curMap.height
        && [0, 2].includes(curMap.collisionGrid[y * curMap.width + x]) && !warpKeys.has(`${x},${y}`);
    };
    for (const d of ['UP', 'DOWN', 'LEFT', 'RIGHT'].filter(ok)) {
      await ctx.stepDir(d, 1200);
      const after = await readDebug(page);
      if (after.mapId !== cur.mapId) {
        throw new Error(`stepping off the warp at (${cur.x},${cur.y}) on ${cur.mapId} changed the map to ${after.mapId}`);
      }
      if (after.x !== cur.x || after.y !== cur.y) return;
    }
  };

  const goTo = async (to, avoid = []) => {
    await stepOffWarp();
    const from = await here();
    // Route 9's Rock Tunnel door pocket (x=43..48, y=12..15) is sealed off from the rest of Route 9
    // by UP_WALL tiles at y=12, x=46..48 (original maps__Route9.blk blocks 0x3f/0x3b). The only
    // authentic path from Route 9 (5,8) to Rock Tunnel (48,15) dips SOUTH onto Route 10 North
    // (R9(54,17) -> R10N(14,0)), walks west past the Poké Center to R10N(9,0), and re-enters
    // Route 9 at (49,17) right below the cave entrance. Route 10 North is still sealed from Route 10 South.
    const sealed = ['route_10_north', 'power_plant'];
    const withSeal = sealed.includes(to) || sealed.includes(from) ? avoid : [...avoid, 'route_10_north'];
    const route = mapPath(from, to, withSeal);
    for (let i = 1; i < route.length; i++) {
      const prevMap = route[i - 1];
      const next = route[i];
      if (prevMap === 'route_9' && next === 'rock_tunnel_1f') {
        const s = await readDebug(page);
        if (s && s.mapId === 'route_9' && (s.y < 12 || s.x < 43 || s.x > 49)) {
          await hop('route_10_north');
          setRoute9Tree(1);
          await walkTo(
            'route_10_north',
            (x, y) => y === 0 && (x === 8 || x === 9),
            { targetMapId: 'route_9', exitDir: 'UP', maxSteps: 200, label: 'route_10_north -> route_9 (Rock Tunnel pocket)' }
          );
          await clearModalsAndBattles(60);
        }
      }
      if (prevMap === 'rock_tunnel_1f' && next === 'route_10_south') {
        const s = await readDebug(page);
        if (s && s.mapId === 'rock_tunnel_1f' && s.y < 12) {
          // Rock Tunnel 1F/B1F has 4 pockets separated by sideWalls (original pokecrystal layout).
          // North (15,2) -> (27,3) -> B1F (25,22) -> (23,3) -> 1F (5,2) -> (15,9) -> B1F (17,8) -> (3,3) -> 1F (27,12) -> exit (11,25).
          await hop('rock_tunnel_b1f', { at: [27, 3], label: 'rock_tunnel_1f (27,3) -> b1f' });
          await stepOffWarp();
          await hop('rock_tunnel_1f', { at: [23, 3], label: 'rock_tunnel_b1f (23,3) -> 1f' });
          await stepOffWarp();
          await hop('rock_tunnel_b1f', { at: [15, 9], label: 'rock_tunnel_1f (15,9) -> b1f' });
          await stepOffWarp();
          await hop('rock_tunnel_1f', { at: [3, 3], label: 'rock_tunnel_b1f (3,3) -> 1f' });
          await stepOffWarp();
        }
      }
      if (prevMap === 'rock_tunnel_1f' && next === 'route_9') {
        const s = await readDebug(page);
        if (s && s.mapId === 'rock_tunnel_1f' && s.y >= 12) {
          await hop('rock_tunnel_b1f', { at: [27, 13], label: 'rock_tunnel_1f (27,13) -> b1f' });
          await stepOffWarp();
          await hop('rock_tunnel_1f', { at: [17, 9], label: 'rock_tunnel_b1f (17,9) -> 1f' });
          await stepOffWarp();
          await hop('rock_tunnel_b1f', { at: [5, 3], label: 'rock_tunnel_1f (5,3) -> b1f' });
          await stepOffWarp();
          await hop('rock_tunnel_1f', { at: [25, 23], label: 'rock_tunnel_b1f (25,23) -> 1f' });
          await stepOffWarp();
        }
      }
      await hop(next);
      if (next !== to) await stepOffWarp();
    }
  };

  const battleAndWin = async (room, npcId, defeatedFlag, label, maxBattleSteps = 900) => {
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    await talkToNpc(room, npcId, { maxBattleSteps });
    if (!(await flag(defeatedFlag))) {
      const now = await here();
      if (now && now !== room) throw new BlackoutError(`blacked out to "${now}" during battle with ${npcId} in ${room}`);
      await needFlag(defeatedFlag, label);
    }
  };

  /** Fight a scripted wild encounter (Snorlax) to completion without ever pressing RUN. */
  const fightNoFlee = async (maxSteps = 500) => {
    for (let i = 0; i < maxSteps; i++) {
      const s = await readDebug(page);
      if (!s) return;
      const menu = await page.evaluate(() => {
        const vis = (id) => {
          const el = document.getElementById(id);
          return !!el && getComputedStyle(el).display !== 'none';
        };
        const buttons = Array.from(document.querySelectorAll('#battle-fight-menu button')).map((btn) => ({
          text: btn.textContent || '',
          ariaDisabled: btn.getAttribute('aria-disabled') === 'true',
        }));
        return {
          actionOpen: vis('battle-action-menu'),
          fightOpen: vis('battle-fight-menu'),
          partyOpen: vis('battle-party-menu'),
          moveLearnOpen: vis('move-learn-modal'),
          evoOpen: vis('evolution-scene-modal'),
          buttons,
        };
      });
      if (menu.moveLearnOpen) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(400);
        continue;
      }
      if (menu.evoOpen) {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(450);
        continue;
      }
      if (s.gameState !== 'BATTLE' && !menu.actionOpen && !menu.fightOpen && !menu.partyOpen) return;
      if (menu.partyOpen) {
        await page.evaluate(() => {
          const menuEl = document.getElementById('battle-party-menu');
          if (!menuEl) return;
          for (const btn of menuEl.querySelectorAll('button')) {
            const t = btn.textContent || '';
            if (t.includes('(OUT)') || t.includes('EGG') || t.includes('BACK') || /HP\s+0\s*\//.test(t)) continue;
            btn.focus();
            break;
          }
        });
        await page.keyboard.press('Enter');
        await page.waitForTimeout(400);
      } else if (menu.fightOpen) {
        const bestKey = String(selectBestMoveIndex(menu.buttons) + 1);
        await page.keyboard.press(bestKey);
        await page.waitForTimeout(450);
      } else if (menu.actionOpen) {
        await page.keyboard.press('f');
        await page.waitForTimeout(300);
      } else {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(350);
      }
    }
  };

  // ─── 1. Power Plant and Machine Part (only if part 1 did not finish it) ─────────────────────
  await runStage('Kanto 2: ensure Power Plant generator is restored', async () => {
    if (await flag('EVENT_RESTORED_POWER_TO_KANTO')) return;
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    if (!(await flag('EVENT_LEARNED_ABOUT_MACHINE_PART'))) {
      await goTo('power_plant', ['digletts_cave']);
      await talkToNpc('power_plant', 'power_plant_manager');
      await needFlag('EVENT_LEARNED_ABOUT_MACHINE_PART', 'after the Power Plant manager');
    }
    if (!(await flag('EVENT_DEFEATED_ROUTE24_GRUNT'))) {
      await goTo('route_24', ['digletts_cave']);
      await battleAndWin('route_24', 'route_24_rocket_grunt', 'EVENT_DEFEATED_ROUTE24_GRUNT', 'after the Route 24 grunt');
    }
    if (!(await flag('EVENT_FOUND_MACHINE_PART')) && !(await hasKeyItem('machine-part'))) {
      await goTo('cerulean_gym', ['digletts_cave']);
      await useTile('cerulean_gym', 4, 8, 'Cerulean Gym pool Machine Part (4,8)');
      await needFlag('EVENT_FOUND_MACHINE_PART', 'after searching the Cerulean Gym pool');
    }
    await goTo('power_plant', ['digletts_cave']);
    await talkToNpc('power_plant', 'power_plant_manager');
    await needFlag('EVENT_RESTORED_POWER_TO_KANTO', 'after returning the Machine Part');
    await shot('k2-1-power-restored.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 2. Lavender Radio Tower: EXPN Card (required for the Poké Flute channel) ────────────────
  await runStage('Kanto 2: Lavender Radio Tower EXPN Card', async () => {
    if ((await flag('has_expn_card')) || (await flag('EVENT_GOT_EXPN_CARD')) || (await hasKeyItem('expn-card'))) return;
    if ((await here()) !== 'lavender_radio_tower_1f') {
      const avoid = (await flag('snorlax_cleared')) ? [] : ['digletts_cave'];
      await goTo('lavender_radio_tower_1f', avoid);
    }
    await talkToNpc('lavender_radio_tower_1f', 'lavender_radio_tower_director');
    await clearModalsAndBattles(60);
    if (!(await flag('EVENT_GOT_EXPN_CARD')) && !(await flag('has_expn_card'))) {
      await needFlag('EVENT_GOT_EXPN_CARD', 'after talking to the Lavender Radio Tower Director');
    }
    await shot('k2-2-expn-card.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 3. Vermilion City Snorlax (Crystal has one Snorlax blocking Diglett's Cave at 34,8) ────
  await runStage('Kanto 2: wake and defeat Snorlax with the Poké Flute channel', async () => {
    if ((await flag('snorlax_cleared')) || (await flag('EVENT_FOUGHT_SNORLAX'))) return;
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    if ((await here()) !== 'vermilion_city') {
      await goTo('vermilion_city', ['digletts_cave']);
    }
    await walkTo(
      'vermilion_city',
      (x, y) => Math.abs(x - 34) + Math.abs(y - 8) === 1,
      { maxSteps: 200, label: 'Snorlax at Digletts Cave (34,8)' }
    );
    const at = await readDebug(page);
    const dir = at.x < 34 ? 'RIGHT' : at.x > 34 ? 'LEFT' : at.y < 8 ? 'DOWN' : 'UP';
    await faceAndInteract(dir, 500);
    // Advance dialogue until the Lv. 50 Snorlax battle starts, then defeat without fleeing.
    for (let i = 0; i < 30; i++) {
      const s = await readDebug(page);
      if (s?.gameState === 'BATTLE') break;
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
    }
    await fightNoFlee(500);
    await clearModalsAndBattles(60);
    if (!(await flag('snorlax_cleared')) && !(await flag('EVENT_FOUGHT_SNORLAX'))) {
      await needFlag('snorlax_cleared', 'after waking and defeating Snorlax');
    }
    await shot('k2-3-snorlax-cleared.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 4. Pewter Gym: Brock (Boulder Badge) ────────────────────────────────────────────────────
  await runStage('Kanto 2: Pewter Gym (Brock)', async () => {
    if ((await badges()).includes('boulder')) return;
    if ((await here()) !== 'pewter_gym') {
      await goTo('pewter_city', ['mount_moon']);
      await hop('pewter_gym');
    }
    await battleAndWin('pewter_gym', 'pewter_gym_brock_0', 'brock_defeated', 'after beating Brock');
    if (!(await badges()).includes('boulder')) throw new Error('Boulder Badge not in the save after Brock');
    await shot('k2-4-boulder-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 5. Fuchsia Gym: Janine (Soul Badge) ─────────────────────────────────────────────────────
  await runStage('Kanto 2: return to Vermilion City (via Diglett\'s Cave)', async () => {
    if ((await badges()).includes('soul')) return;
    if ((await here()) === 'fuchsia_gym' || (await here()) === 'fuchsia_city' || /^route_1[1-5]/.test(await here())) return;
    await goTo('vermilion_city', ['mount_moon', 'route_21', 'cinnabar_island', 'route_20', 'route_19']);
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Kanto 2: reach Fuchsia City (Routes 11-15)', async () => {
    if ((await badges()).includes('soul')) return;
    if ((await here()) === 'fuchsia_gym' || (await here()) === 'fuchsia_city') return;
    await goTo('fuchsia_city', ['mount_moon', 'route_21', 'cinnabar_island', 'route_20', 'route_19', 'route_19_fuchsia_gate']);
  }, log, { timeoutMs: 120_000, recover });

  await runStage('Kanto 2: Fuchsia Gym (Janine)', async () => {
    if ((await badges()).includes('soul')) return;
    if ((await here()) !== 'fuchsia_gym') {
      await goTo('fuchsia_city', ['mount_moon', 'route_21', 'cinnabar_island', 'route_20', 'route_19', 'route_19_fuchsia_gate']);
      await hop('fuchsia_gym');
    }
    await battleAndWin('fuchsia_gym', 'fuchsia_gym_janine', 'janine_defeated', 'after beating Janine');
    if (!(await badges()).includes('soul')) throw new Error('Soul Badge not in the save after Janine');
    await shot('k2-5-soul-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 6. Seafoam Gym: Blaine (Volcano Badge) via Route 19/20 ──────────────────────────────────
  await runStage('Kanto 2: Route 19/20 Surf to Seafoam Gym (Blaine)', async () => {
    if ((await badges()).includes('volcano')) return;
    if ((await here()) !== 'seafoam_gym') {
      if ((await here()) !== 'route_19' && (await here()) !== 'route_20') {
        await goTo('fuchsia_city', ['mount_moon']);
        await hop('route_19_fuchsia_gate');
        await hop('route_19');
      }
      if ((await here()) === 'route_19') {
        await startSurf('route_19', 'DOWN', (x, y) => y === 13 && x >= 4 && x <= 10, 'Route 19 south shore');
        setWaterWalkable(['route_19', 'route_20'], true);
        try {
          await hop('route_20');
        } finally {
          setWaterWalkable(['route_19', 'route_20'], false);
        }
      }
      if ((await here()) === 'route_20') {
        setWaterWalkable(['route_20'], true);
        try {
          await hop('seafoam_gym', { at: [38, 7] });
        } finally {
          setWaterWalkable(['route_20'], false);
        }
      }
    }
    if ((await here()) !== 'seafoam_gym') throw new Error(`expected seafoam_gym, got ${await here()}`);
    await bossCheckpoint('kanto_badges', CHECKPOINT_LEVELS.kanto_badges);
    const dbg = await readDebug(page);
    const blaine = (dbg?.npcs || []).find((n) => /blaine/i.test(n.id || '') || /BLAINE/i.test(n.speaker || '') || (n.x === 5 && n.y === 2));
    if (!blaine) throw new Error('Blaine not found in seafoam_gym');
    await battleAndWin('seafoam_gym', blaine.id, 'blaine_defeated', 'after beating Blaine');
    if (!(await badges()).includes('volcano')) throw new Error('Volcano Badge not in the save after Blaine');
    await shot('k2-6-volcano-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 7. Cinnabar Island: meet Blue (moves him back to Viridian Gym) ──────────────────────────
  await runStage('Kanto 2: Cinnabar Island (meet Blue)', async () => {
    if ((await flag('blue_met_cinnabar')) || (await flag('blue_defeated'))) return;
    if ((await here()) === 'seafoam_gym') await hop('route_20', { at: [5, 5] });
    if ((await here()) === 'route_20') {
      await startSurf(
        'route_20',
        'RIGHT',
        (x, y) => x === 41 && (y === 8 || y === 9),
        'Seafoam Island east shore'
      );
      setWaterWalkable(['route_20', 'cinnabar_island'], true);
      try {
        await hop('cinnabar_island');
      } finally {
        setWaterWalkable(['route_20', 'cinnabar_island'], false);
      }
    }
    if ((await here()) !== 'cinnabar_island') throw new Error(`expected cinnabar_island, got ${await here()}`);
    setWaterWalkable(['cinnabar_island'], true);
    try {
      await talkToNpc('cinnabar_island', 'cinnabar_island_blue');
    } finally {
      setWaterWalkable(['cinnabar_island'], false);
    }
    await clearModalsAndBattles(40);
    await needFlag('blue_met_cinnabar', 'after meeting Blue on Cinnabar Island');
    await shot('k2-7-cinnabar-blue.png');
    await ctx.saveProgress('after-cinnabar.save.json');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 8. Viridian Gym: Blue (Earth Badge) ─────────────────────────────────────────────────────
  await runStage('Kanto 2: Viridian Gym (Blue)', async () => {
    if ((await badges()).includes('earth')) return;
    if ((await here()) === 'cinnabar_island') {
      await startSurf('cinnabar_island', 'LEFT', (x, y) => x === 4 && (y === 10 || y === 11), 'Cinnabar west shore');
      setWaterWalkable(['cinnabar_island', 'route_21', 'pallet_town'], true);
      try {
        await hop('route_21');
        await hop('pallet_town');
        await walkTo('pallet_town', (x, y) => y === 13 && x >= 4 && x <= 7, { maxSteps: 30, label: 'Pallet Town south beach' });
      } finally {
        setWaterWalkable(['cinnabar_island', 'route_21', 'pallet_town'], false);
      }
    }
    if ((await here()) !== 'viridian_gym') {
      await goTo('viridian_city', ['mount_moon', 'digletts_cave']);
      await hop('viridian_gym');
    }
    await battleAndWin('viridian_gym', 'viridian_gym_blue_0', 'blue_defeated', 'after beating Blue');
    if (!(await badges()).includes('earth')) throw new Error('Earth Badge not in the save after Blue');
    await shot('k2-8-earth-badge.png');
  }, log, { timeoutMs: 120_000, recover });

  // ─── 9. Pallet Town: Prof. Oak's Mt. Silver clearance + save ─────────────────────────────────
  await runStage('Kanto 2: Oak permit for Mt. Silver (all 16 badges)', async () => {
    if (await flag('mt_silver_cleared')) return;
    const held = await badges();
    const missing = ALL_BADGES.filter((b) => !held.includes(b));
    if (missing.length) throw new Error(`missing badges before Oak clearance: ${missing.join(', ')}`);
    if ((await here()) !== 'oaks_lab') {
      await goTo('pallet_town', ['mount_moon', 'digletts_cave']);
      await hop('oaks_lab');
    }
    await talkToNpc('oaks_lab', 'oaks_lab_oak');
    await clearModalsAndBattles(80);
    await needFlag('mt_silver_cleared', 'after Prof. Oak grants Mt. Silver clearance');
    await shot('k2-9-oak-permit.png');
    await ctx.saveProgress('after-kanto-part2.save.json');
  }, log, { timeoutMs: 120_000, recover });
}

module.exports = { runKantoPart2Stages };
