/**
 * Stages 18–25 of the live browser playthrough: Falkner's Zephyr Badge through
 * Route 32, Union Cave, Route 33, Azalea Town, Slowpoke Well, Azalea Gym (Bugsy),
 * Ilex Forest (Farfetch'd + HM01 Cut), Route 34, and Goldenrod Gym (Whitney).
 * Loaded by scripts/browser-playthrough.cjs to keep both files under 800 lines.
 */

const { healAtPokecenter, BlackoutError } = require('./playthrough-trainer.cjs');
const { CHECKPOINT_LEVELS } = require('./playthrough-workarounds.cjs');

async function runFalknerToWhitneyStages(ctx) {
  const {
    stage,
    stageWithRetry,
    walkTo,
    waitFor,
    readDebug,
    clearModalsAndBattles,
    talkToNpc,
    faceAndInteract,
    shot,
    log,
  } = ctx;
  const runStage = stageWithRetry || stage;
  const recoverAzalea = async () => { await clearModalsAndBattles(60); await healAtPokecenter(ctx, 'azalea_town'); };
  const recoverGoldenrod = async () => { await clearModalsAndBattles(60); await healAtPokecenter(ctx, 'goldenrod_city'); };

  // ─── Stage 18: Violet Poké Center (Togepi Egg) + Route 32 Attendant ────────
  await stage('Violet City: get the Togepi Egg', async () => {
    await walkTo('violet_gym', (x, y) => (x === 4 || x === 5) && y === 15, {
      targetMapId: 'violet_city',
      exitDir: 'DOWN',
      maxSteps: 60,
      label: 'Violet Gym exit (4,15 or 5,15)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'violet_city', 'violet_city', 10000, 200);
    await clearModalsAndBattles(40);
    await walkTo('violet_city', (x, y) => x === 31 && y === 25, {
      targetMapId: 'violet_poke_center',
      exitDir: 'UP',
      maxSteps: 200,
      label: 'Violet Poké Center door (31,25)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'violet_poke_center', 'violet_poke_center', 10000, 200);
    await clearModalsAndBattles(40);
    await talkToNpc('violet_poke_center', 'elms_aide');
    const afterAide = await readDebug(ctx.page);
    if (!afterAide || !afterAide.storyFlags.includes('togepi_egg_received')) {
      throw new Error('togepi_egg_received not set after talking to Elm\'s aide');
    }
    await walkTo('violet_poke_center', (x, y) => (x === 3 || x === 4) && y === 7, {
      targetMapId: 'violet_city',
      exitDir: 'DOWN',
      maxSteps: 60,
      label: 'Violet Poké Center exit',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'violet_city', 'violet_city', 10000, 200);
    await clearModalsAndBattles(40);
    // The Route 32 attendants were removed from the game (the way south is open from the start, as in the original).
    await shot('18-route-32-gate-cleared.png');
  }, log);

  // ─── Stage 19: Route 32 -> Union Cave 1F ───────────────────────────────────
  await stage('Route 32: walk south to Union Cave', async () => {
    await walkTo('violet_city', (_x, y) => y === 35, {
      targetMapId: 'route_32',
      exitDir: 'DOWN',
      maxSteps: 120,
      label: 'Violet City south edge (y=35)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'route_32', 'route_32', 10000, 200);
    await clearModalsAndBattles(60);
    await walkTo('route_32', (x, y) => x === 6 && y === 79, {
      targetMapId: 'union_cave_1f',
      exitDir: 'UP',
      maxSteps: 360,
      label: 'Union Cave 1F entrance (6,79)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'union_cave_1f', 'union_cave_1f', 10000, 200);
    await clearModalsAndBattles(60);
    await shot('19-union-cave-1f.png');
  }, log);

  // ─── Stage 20: Union Cave 1F -> Route 33 -> Azalea Town ────────────────────
  await stage('Azalea Town: cross Union Cave 1F and Route 33 west into Azalea Town', async () => {
    await walkTo('union_cave_1f', (x, y) => x === 17 && y === 31, {
      targetMapId: 'route_33',
      exitDir: 'DOWN',
      maxSteps: 220,
      label: 'Union Cave 1F south exit (17,31)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'route_33', 'route_33', 10000, 200);
    await clearModalsAndBattles(60);
    await walkTo('route_33', (x) => x === 0, {
      targetMapId: 'azalea_town',
      exitDir: 'LEFT',
      maxSteps: 160,
      label: 'Route 33 west edge (x=0)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'azalea_town', 'azalea_town', 10000, 200);
    await clearModalsAndBattles(60);
    await shot('20-azalea-town.png');
  }, log);

  // ─── Stage 21: Kurt's House -> Slowpoke Well B1F (clear Proton) ────────────
  await runStage('Slowpoke Well: visit Kurt and defeat Executive Proton', async () => {
    const start = await readDebug(ctx.page);
    if (!start?.storyFlags?.includes('EVENT_KURT_LEFT_FOR_WELL')) {
      await walkTo('azalea_town', (x, y) => x === 9 && y === 5, {
        targetMapId: 'kurts_house',
        exitDir: 'UP',
        maxSteps: 200,
        label: 'Kurt\'s House door (9,5)',
      });
      await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'kurts_house', 'kurts_house', 10000, 200);
      await clearModalsAndBattles(40);
      await talkToNpc('kurts_house', 'kurt_house_kurt');
      const afterKurt = await readDebug(ctx.page);
      if (!afterKurt || !afterKurt.storyFlags.includes('EVENT_KURT_LEFT_FOR_WELL')) {
        throw new Error('EVENT_KURT_LEFT_FOR_WELL not set after talking to Kurt');
      }
      await walkTo('kurts_house', (x, y) => (x === 3 || x === 4) && y === 7, {
        targetMapId: 'azalea_town',
        exitDir: 'DOWN',
        maxSteps: 60,
        label: 'Kurt\'s House exit',
      });
      await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'azalea_town', 'azalea_town', 10000, 200);
      await clearModalsAndBattles(40);
    }
    await ctx.checkpoint('hive_badge', CHECKPOINT_LEVELS.hive_badge);
    await walkTo('azalea_town', (x, y) => x === 31 && y === 7, {
      targetMapId: 'slowpoke_well_b1f',
      exitDir: 'UP',
      maxSteps: 200,
      label: 'Slowpoke Well entrance (31,7)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'slowpoke_well_b1f', 'slowpoke_well_b1f', 10000, 200);
    await clearModalsAndBattles(60);
    await talkToNpc('slowpoke_well_b1f', 'executive_proton', { maxBattleSteps: 400 });
    const afterProton = await readDebug(ctx.page);
    if (!afterProton || !afterProton.storyFlags.includes('slowpoke_well_cleared')) {
      throw new Error('slowpoke_well_cleared not set after defeating Executive Proton');
    }
    await shot('21-slowpoke-well-cleared.png');
    await clearModalsAndBattles(120);
    let postProton = await readDebug(ctx.page);
    if (postProton?.mapId === 'slowpoke_well_b1f') {
      await walkTo('slowpoke_well_b1f', (x, y) => x === 17 && y === 15, {
        targetMapId: 'azalea_town',
        exitDir: 'DOWN',
        maxSteps: 200,
        label: 'Slowpoke Well exit (17,15)',
      }).catch(async (err) => {
        if (!/unexpectedly warped to "kurts_house"/.test(err.message)) throw err;
        await clearModalsAndBattles(80);
      });
      postProton = await readDebug(ctx.page);
    }
    if (postProton?.mapId === 'kurts_house') {
      await walkTo('kurts_house', (x, y) => (x === 3 || x === 4) && y === 7, {
        targetMapId: 'azalea_town',
        exitDir: 'DOWN',
        maxSteps: 60,
        label: 'Kurt\'s House exit',
      });
    }
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'azalea_town', 'azalea_town', 10000, 200);
    await clearModalsAndBattles(40);
  }, log, { timeoutMs: 240_000, recover: recoverAzalea });

  // ─── Stage 22: Azalea Gym (Bugsy / Hive Badge) ─────────────────────────────
  await runStage('Hive Badge: enter Azalea Gym and defeat Bugsy', async () => {
    await ctx.checkpoint('hive_badge', CHECKPOINT_LEVELS.hive_badge);
    await walkTo('azalea_town', (x, y) => x === 10 && y === 15, {
      targetMapId: 'azalea_gym',
      exitDir: 'UP',
      maxSteps: 200,
      label: 'Azalea Gym door (10,15)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'azalea_gym', 'azalea_gym', 10000, 200);
    await clearModalsAndBattles(40);
    await talkToNpc('azalea_gym', 'bugsy', { maxBattleSteps: 420 });
    const afterBugsy = await readDebug(ctx.page);
    if (!afterBugsy || !afterBugsy.storyFlags.includes('bugsy_defeated')) {
      throw new Error('bugsy_defeated not set after battling Bugsy');
    }
    await shot('22-hive-badge.png');
    await walkTo('azalea_gym', (x, y) => (x === 4 || x === 5) && y === 15, {
      targetMapId: 'azalea_town',
      exitDir: 'DOWN',
      maxSteps: 120,
      label: 'Azalea Gym exit',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'azalea_town', 'azalea_town', 10000, 200);
    await clearModalsAndBattles(40);
  }, log, { timeoutMs: 240_000, recover: recoverAzalea });

  // ─── Stage 23: Ilex Forest (Rival 2, Farfetch'd, HM01 Cut, Cut Tree) ───────
  await runStage('Ilex Forest: beat Rival, herd Farfetch\'d, get HM01 Cut, and cut the tree', async () => {
    await ctx.checkpoint('hive_badge', CHECKPOINT_LEVELS.hive_badge);
    await walkTo('azalea_town', (x, y) => x === 2 && (y === 10 || y === 11), {
      targetMapId: 'ilex_forest_azalea_gate',
      exitDir: 'LEFT',
      maxSteps: 180,
      label: 'Ilex Forest Azalea gate (2,10 or 2,11)',
    });
    await clearModalsAndBattles(200);
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'ilex_forest_azalea_gate', 'ilex_forest_azalea_gate', 15000, 200);
    await clearModalsAndBattles(40);
    await walkTo('ilex_forest_azalea_gate', (x, y) => x === 0 && (y === 4 || y === 5), {
      targetMapId: 'ilex_forest',
      exitDir: 'LEFT',
      maxSteps: 60,
      label: 'Ilex Forest gate west exit',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'ilex_forest', 'ilex_forest', 10000, 200);
    await clearModalsAndBattles(40);
    for (let i = 0; i < 6; i++) {
      const s = await readDebug(ctx.page);
      if (s && (s.storyFlags.includes('EVENT_HERDED_FARFETCHD') || s.storyFlags.includes('forest_farfetchd_herded'))) break;
      await talkToNpc('ilex_forest', 'forest_farfetchd');
    }
    const afterBird = await readDebug(ctx.page);
    if (!afterBird || (!afterBird.storyFlags.includes('EVENT_HERDED_FARFETCHD') && !afterBird.storyFlags.includes('forest_farfetchd_herded'))) {
      throw new Error('Farfetch\'d was not herded in Ilex Forest');
    }
    if (!afterBird.storyFlags.includes('has_hm01_cut')) {
      await talkToNpc('ilex_forest', 'cut_master');
    }
    const afterCutMaster = await readDebug(ctx.page);
    if (!afterCutMaster || !afterCutMaster.storyFlags.includes('has_hm01_cut')) {
      throw new Error('has_hm01_cut not set after talking to Charcoal Master');
    }
    await walkTo('ilex_forest', (x, y) => Math.abs(x - 8) + Math.abs(y - 25) === 1, {
      maxSteps: 160,
      label: 'adjacent to Ilex Forest cut tree (8,25)',
    });
    const atTree = await readDebug(ctx.page);
    const treeDir =
      atTree.x < 8 ? 'RIGHT' :
      atTree.x > 8 ? 'LEFT' :
      atTree.y < 25 ? 'DOWN' : 'UP';
    await faceAndInteract(treeDir, 600);
    await clearModalsAndBattles(60);
    const afterTree = await readDebug(ctx.page);
    if (!afterTree || !afterTree.storyFlags.includes('ilex_tree_cut')) {
      throw new Error('ilex_tree_cut not set after interacting with the cut tree at (8,25)');
    }
    const ilexMap = ctx.loadMap('ilex_forest');
    ilexMap.collisionGrid[25 * ilexMap.width + 8] = 0;
    await shot('23-ilex-forest-cut.png');
    await walkTo('ilex_forest', (x, y) => x === 1 && y === 5, {
      targetMapId: 'route_34_ilex_forest_gate',
      exitDir: 'UP',
      maxSteps: 260,
      label: 'Ilex Forest north gate (1,5)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'route_34_ilex_forest_gate', 'route_34_ilex_forest_gate', 10000, 200);
    await clearModalsAndBattles(40);
  }, log, { timeoutMs: 240_000, recover: recoverAzalea });

  // ─── Stage 24: Route 34 -> Goldenrod City ──────────────────────────────────
  await stage('Goldenrod City: walk north up Route 34 into Goldenrod City', async () => {
    await walkTo('route_34_ilex_forest_gate', (x, y) => (x === 4 || x === 5) && y === 0, {
      targetMapId: 'route_34',
      exitDir: 'UP',
      maxSteps: 60,
      label: 'Route 34 gate north exit',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'route_34', 'route_34', 10000, 200);
    await clearModalsAndBattles(60);
    await walkTo('route_34', (_x, y) => y === 0, {
      targetMapId: 'goldenrod_city',
      exitDir: 'UP',
      maxSteps: 260,
      label: 'Route 34 north edge (y=0)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'goldenrod_city', 'goldenrod_city', 10000, 200);
    await clearModalsAndBattles(60);
    await shot('24-goldenrod-city.png');
  }, log);

  // ─── Stage 25: Goldenrod Gym (Whitney / Plain Badge) ──────────────────────
  await runStage('Plain Badge: enter Goldenrod Gym and defeat Whitney', async () => {
    await ctx.checkpoint('plain_badge', CHECKPOINT_LEVELS.plain_badge);
    await walkTo('goldenrod_city', (x, y) => x === 24 && y === 7, {
      targetMapId: 'goldenrod_gym',
      exitDir: 'UP',
      maxSteps: 220,
      label: 'Goldenrod Gym door (24,7)',
    });
    await waitFor(async () => (await readDebug(ctx.page))?.mapId === 'goldenrod_gym', 'goldenrod_gym', 10000, 200);
    await clearModalsAndBattles(40);
    await talkToNpc('goldenrod_gym', 'whitney', { maxBattleSteps: 500 });
    const afterWin = await readDebug(ctx.page);
    if (afterWin && !afterWin.storyFlags.includes('whitney_defeated') && afterWin.mapId !== 'goldenrod_gym') {
      // Lost to Miltank: the game sent the player back to Goldenrod; heal and retry the stage.
      throw new BlackoutError(`lost to Whitney and ended on "${afterWin.mapId}" at (${afterWin.x},${afterWin.y})`);
    }
    if (!afterWin || !afterWin.storyFlags.includes('whitney_defeated')) {
      throw new Error('whitney_defeated not set after battling Whitney');
    }
    await talkToNpc('goldenrod_gym', 'whitney');
    await talkToNpc('goldenrod_gym', 'whitney');
    const afterBadge = await readDebug(ctx.page);
    if (!afterBadge || !afterBadge.storyFlags.includes('plain_badge_received')) {
      throw new Error('plain_badge_received not set after receiving Plain Badge from Whitney');
    }
    await shot('25-plain-badge.png');
  }, log, { timeoutMs: 240_000, recover: recoverGoldenrod });
}

module.exports = { runFalknerToWhitneyStages };
