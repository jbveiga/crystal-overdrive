/**
 * Stages 26-32 of the live browser playthrough: after Whitney's Plain Badge, the Goldenrod Radio
 * Tower quiz (Radio Card), the Flower Shop SquirtBottle, Route 35, the National Park, Route 36
 * Sudowoodo, Route 37, Ecruteak City, the Burned Tower (rival battle + beasts scene) and Morty's
 * Fog Badge. Loaded by scripts/browser-playthrough.cjs. Real key and click input only; the only
 * workaround is the save-rewrite checkpoint boost used by every earlier stage.
 * Original: scripts/pokecrystal_raw (RadioTower1F quiz, GoldenrodCity flower shop, Route36 Sudowoodo,
 * BurnedTower1F rival, EcruteakGym). The game's own flow was read in src/world/interactions/*.
 */

const { CHECKPOINT_LEVELS } = require('./playthrough-workarounds.cjs');
const { findPath, loadRadioQuizQuestions, resolveRadioQuizChoice } = require('./playthrough-diagnostics.cjs');

/** Safe tiles of the invisible floor (src/world/ecruteakGymMaze.ts); any other tile drops the player back. */
const ECRUTEAK_GYM_SAFE_TILES = new Set([
  '4,14', '5,14', '4,13', '3,13', '3,12', '2,12', '4,12', '5,12', '6,12', '7,12', '6,11', '7,11',
  '6,10', '7,10', '7,9', '6,9', '5,9', '4,9', '3,9', '2,9', '3,8', '2,8', '2,7', '3,7', '4,7', '5,7',
  '6,7', '6,6', '7,5', '6,5', '5,5', '4,5', '4,4', '5,4',
]);

/** Mirror the invisible floor in the walker's collision copy so paths stay on the real safe tiles. */
function blockEcruteakGymUnsafeTiles(gym) {
  for (let y = 4; y <= 14; y++) {
    for (let x = 1; x <= 8; x++) if (!ECRUTEAK_GYM_SAFE_TILES.has(`${x},${y}`)) gym.collisionGrid[y * gym.width + x] = 1;
  }
}

async function runWhitneyToMortyStages(ctx) {
  const {
    page, stage, stageWithRetry, walkTo, waitFor, readDebug, clearModalsAndBattles,
    talkToNpc, faceAndInteract, loadMap, shot, log,
  } = ctx;
  const runStage = stageWithRetry || stage;
  const mapIs = (id) => async () => (await readDebug(page))?.mapId === id;
  const flag = async (name) => !!(await readDebug(page))?.storyFlags?.includes(name);
  const needFlag = async (name, why) => {
    if (!(await flag(name))) throw new Error(`${name} not set ${why}`);
  };
  /** Walk to a tile on `from` and step through its warp into `to`. */
  const through = async (from, goal, to, exitDir, label, maxSteps = 200) => {
    await walkTo(from, goal, { targetMapId: to, exitDir, maxSteps, label });
    await waitFor(mapIs(to), to, 10000, 200);
    await clearModalsAndBattles(60);
  };
  const recover = async () => { await clearModalsAndBattles(60); };
  const T = { timeoutMs: 120_000, recover };

  // ─── Stage 26: Radio Tower quiz -> Radio Card ──────────────────────────────
  await runStage('Radio Card: leave the gym and pass the Goldenrod Radio Tower quiz', async () => {
    if ((await readDebug(page))?.mapId === 'goldenrod_gym') {
      await through('goldenrod_gym', (x, y) => (x === 2 || x === 3) && y === 17, 'goldenrod_city', 'DOWN', 'Goldenrod Gym exit');
    }
    await through('goldenrod_city', (x, y) => x === 5 && y === 15, 'radio_tower_1f', 'UP', 'Radio Tower door (5,15)');
    if (!(await readDebug(page)).npcs.some((n) => n.id === 'radio_rec')) throw new Error('radio_rec (Quiz Receptionist) not present on radio_tower_1f');
    // She stands behind the counter (wall row y=5), so talk across it from (5,4) facing DOWN.
    await walkTo('radio_tower_1f', (x, y) => x === 5 && y === 4, { maxSteps: 60, label: 'in front of the counter (5,4)' });
    await faceAndInteract('DOWN', 400);
    // Real clicks on the Yes/No box: match each shown prompt against RADIO_TOWER_QUIZ_QUESTIONS.
    const quizData = loadRadioQuizQuestions();
    for (let i = 0; i < 80 && !(await flag('has_radio_card')); i++) {
      const ui = await page.evaluate(() => {
        const vis = (id) => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none'; };
        return { choice: vis('dialogue-choice-box'), text: document.getElementById('dialogue-text')?.innerText || '' };
      });
      if (ui.choice) {
        const id = resolveRadioQuizChoice(ui.text, quizData);
        await page.click(id);
        await page.waitForTimeout(400);
      } else {
        await page.keyboard.press('Enter');
        await page.waitForTimeout(300);
      }
    }
    await clearModalsAndBattles(40);
    await needFlag('has_radio_card', 'after answering the 5 quiz questions');
    await shot('26-radio-card.png');
  }, log, T);

  // ─── Stage 27: Flower Shop -> SquirtBottle ─────────────────────────────────
  await runStage('SquirtBottle: the Goldenrod Flower Shop florist lends it after the Plain Badge', async () => {
    await through('radio_tower_1f', (x, y) => (x === 2 || x === 3) && y === 7, 'goldenrod_city', 'DOWN', 'Radio Tower exit');
    await through('goldenrod_city', (x, y) => x === 29 && y === 5, 'goldenrod_flower_shop', 'UP', 'Flower Shop door (29,5)');
    await talkToNpc('goldenrod_flower_shop', 'florist');
    await needFlag('has_squirtbottle', 'after talking to the florist');
    await shot('27-squirtbottle.png');
    await through('goldenrod_flower_shop', (x, y) => (x === 2 || x === 3) && y === 7, 'goldenrod_city', 'DOWN', 'Flower Shop exit');
  }, log, T);

  // ─── Stage 28: Route 35 + National Park -> Route 36 ────────────────────────
  await runStage('Route 35 and National Park: walk through the gate, the park and out to Route 36', async () => {
    await through('goldenrod_city', (x, y) => x === 19 && y === 1, 'route_35_goldenrod_gate', 'UP', 'Route 35 gate (19,1)');
    await through('route_35_goldenrod_gate', (x, y) => x === 4 && y === 0, 'route_35', 'UP', 'gate north exit (4,0)', 60);
    await shot('28a-route-35.png');
    await through('route_35', (x, y) => x === 3 && y === 5, 'route_35_national_park_gate', 'UP', 'National Park gate door (3,5)', 260);
    await through('route_35_national_park_gate', (x, y) => x === 3 && y === 0, 'national_park', 'UP', 'park gate north exit (3,0)', 60);
    await shot('28b-national-park.png');
    await through('national_park', (x, y) => x === 33 && y === 18, 'route_36_national_park_gate', 'RIGHT', 'park east exit (33,18)', 300);
    await through('route_36_national_park_gate', (x, y) => x === 9 && y === 4, 'route_36', 'RIGHT', 'Route 36 gate east exit (9,4)', 60);
    await shot('28c-route-36.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 29: Sudowoodo ───────────────────────────────────────────────────
  await runStage('Route 36: wake Sudowoodo with the SquirtBottle and win the battle', async () => {
    await ctx.checkpoint('fog_badge', CHECKPOINT_LEVELS.plain_badge);
    await talkToNpc('route_36', 'sudowoodo', { maxBattleSteps: 300 });
    await needFlag('sudowoodo_cleared', 'after the Sudowoodo battle');
    await shot('29-sudowoodo.png');
  }, log, T);

  // ─── Stage 30: Route 36 -> Route 37 -> Ecruteak City ───────────────────────
  await runStage('Ecruteak City: walk north over Route 36 and Route 37', async () => {
    await through('route_36', (_x, y) => y === 0, 'route_37', 'UP', 'Route 36 north edge (y=0)', 300);
    await through('route_37', (_x, y) => y === 0, 'ecruteak_city', 'UP', 'Route 37 north edge (y=0)', 300);
    await shot('30-ecruteak-city.png');
  }, log, { timeoutMs: 180_000, recover });

  // ─── Stage 31: Burned Tower (rival + beasts) ───────────────────────────────
  await runStage('Burned Tower: beat the rival, fall to B1F, see the beasts released', async () => {
    await ctx.checkpoint('fog_badge', CHECKPOINT_LEVELS.fog_badge);
    await through('ecruteak_city', (x, y) => x === 5 && y === 5, 'burned_tower_1f', 'UP', 'Burned Tower door (5,5)', 260);
    // Log arrival tile, blocked NPCs, and planned path before walking to the rival trigger (11,9).
    const btEntry = await readDebug(page);
    if (btEntry && btEntry.mapId === 'burned_tower_1f') {
      const btMap = loadMap('burned_tower_1f');
      const btBlocked = new Set((btEntry.npcs || []).map((n) => `${n.x},${n.y}`));
      const btPlan = findPath(btMap, btEntry.x, btEntry.y, (x, y) => x === 11 && y === 9, btBlocked);
      console.log(`PLAYTHROUGH: [burned_tower_1f] arrival=(${btEntry.x},${btEntry.y}) dir=${btEntry.direction} blocked=[${Array.from(btBlocked).join(' ')}] planLen=${btPlan ? btPlan.length : 'null'} firstSteps=[${btPlan ? btPlan.slice(0, 8).join(',') : ''}]`);
    }
    // Walking to (11,9) triggers the rival ambush (BurnedTower1F.asm coord_event); the fight ends with a fall to B1F.
    await walkTo('burned_tower_1f', (x, y) => x === 11 && y === 9, {
      targetMapId: 'burned_tower_b1f', maxSteps: 120, label: 'Burned Tower 1F rival trigger (11,9)',
    });
    await clearModalsAndBattles(200, { maxBattleSteps: 500 });
    await waitFor(mapIs('burned_tower_b1f'), 'burned_tower_b1f', 20000, 200);
    await needFlag('EVENT_BEAT_BURNED_TOWER_SILVER', 'after the Burned Tower rival fight');
    await shot('31a-burned-tower-rival-done.png');
    // B1F: walking to the north altar (y <= 6, x 7..12) starts the Raikou/Entei/Suicune scene.
    await walkTo('burned_tower_b1f', (x, y) => y <= 6 && x >= 7 && x <= 12, { maxSteps: 120, label: 'B1F beasts altar' });
    await clearModalsAndBattles(300);
    await waitFor(() => flag('beasts_awakened'), 'beasts_awakened', 30000, 300);
    await shot('31b-beasts-awakened.png');
    // Leave: ladder (7,15) on B1F, then the door on 1F.
    await through('burned_tower_b1f', (x, y) => x === 7 && y === 15, 'burned_tower_1f', 'DOWN', 'B1F ladder (7,15)', 200);
    await through('burned_tower_1f', (x, y) => (x === 9 || x === 10) && y === 15, 'ecruteak_city', 'DOWN', 'Burned Tower exit (9,15)', 120);
  }, log, { timeoutMs: 240_000, recover });

  // ─── Stage 32: Ecruteak Gym (Morty / Fog Badge) ────────────────────────────
  await runStage('Fog Badge: cross the invisible floor and defeat Morty', async () => {
    await ctx.checkpoint('fog_badge', CHECKPOINT_LEVELS.fog_badge);
    // The invisible floor drops the player back to the entrance; mirror it in the walker's
    // collision copy so the path stays on the real safe tiles (src/world/ecruteakGymMaze.ts).
    const gym = loadMap('ecruteak_gym');
    blockEcruteakGymUnsafeTiles(gym);
    await through('ecruteak_city', (x, y) => x === 6 && y === 27, 'ecruteak_gym', 'UP', 'Ecruteak Gym door (6,27)', 260);
    await talkToNpc('ecruteak_gym', 'morty', { maxBattleSteps: 600 });
    await needFlag('morty_defeated', 'after battling Morty');
    // The game awards the badge on victory (no separate flag): check the saved player's badge list.
    await clearModalsAndBattles(60);
    await page.waitForTimeout(500);
    const badges = await page.evaluate(() => JSON.parse(localStorage.getItem('crystal-overdrive-save') || '{}').player?.badges || []);
    if (!badges.includes('fog')) throw new Error(`"fog" not in saved badges after beating Morty: [${badges.join(',')}]`);
    await shot('32-fog-badge.png');
  }, log, { timeoutMs: 240_000, recover });
}

module.exports = { runWhitneyToMortyStages, blockEcruteakGymUnsafeTiles };
