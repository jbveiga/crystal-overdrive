/**
 * End-to-end headless playthrough test: New Game (players_house_2f) -> Badge 4 (Ecruteak / Fog Badge).
 *
 * Drives the player through the REAL game systems:
 * - Real MapData loaded from public/assets/data/maps/*.json into MapManager
 * - Real NPC lists from createNpcsByMap() + applyMapNpcStoryMutations()
 * - Real GridPhysics.updateEntity() step-by-step via OverworldTickerCoordinator.updateOverworldTick()
 * - Real OverworldWarpAndMapTransitionController.handleMapTransition() / executeWarpTransition()
 * - Real OverworldWarpProgressionGuards.evaluateWarpProgressionGuards()
 * - Real createDefaultNpcInteractionRouter() for NPC talk & trainer battles (forced to win)
 * - Real StoryCutscenes & SuicuneAndBeastsCutscenes (with synchronous scheduler)
 *
 * NO internal shortcuts are used to set story flags. Every flag is earned by
 * walking to the NPC/trigger/warp and interacting through the real path.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { createHarness } from './playthroughHarness';

// Silence audio during headless test run
vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playMenuSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playWarpSound').mockImplementation(() => {});
vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Playthrough: New Game through Badge 4 (Ecruteak / Fog Badge)', () => {
  let randomSpy: ReturnType<typeof vi.spyOn>;
  let nowSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    randomSpy = vi.spyOn(Math, 'random').mockImplementation(createSeededRandom(0x20261224));
    nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1766577799000);
  });

  afterEach(() => {
    randomSpy.mockRestore();
    nowSpy.mockRestore();
  });

  it('replays the story from players_house_2f to Morty and records every gate/blocker', async () => {
    const h = createHarness();
    const report: string[] = [];
    const note = (s: string) => report.push(s);

    // 1. Start in players_house_2f -> players_house_1f -> new_bark_town
    expect(h.mapManager.getCurrentMap()?.id).toBe('players_house_2f');
    const downStairs = await h.warpTo('players_house_1f');
    note(`1. players_house_2f -> players_house_1f: ${downStairs}`);

    const momTalk = await h.talkToNpc('mom_npc');
    note(`2. Talk to Mom (Pokegear): ${momTalk} flags=${[...h.storyFlags].join(',')}`);

    const exitHome = await h.warpTo('new_bark_town');
    expect(exitHome).toBe(true);
    note(`3. players_house_1f -> new_bark_town: ${exitHome}`);

    // Gate check: exiting New Bark Town west before getting a starter must block
    const westBlocked = await h.crossBorder('WEST', 'route_29');
    expect(westBlocked).toBe(false);
    expect(h.mapManager.getCurrentMap()?.id).toBe('new_bark_town');
    note(`3b. Gate check - new_bark_town west blocked without starter: ${!westBlocked}`);

    // 2. Enter Elm's Lab, get starter via real FieldObstacleDispatcher, walk out (Aide Potion)
    const enterLab = await h.warpTo('elms_lab');
    expect(enterLab).toBe(true);
    note(`4. new_bark_town -> elms_lab: ${enterLab}`);

    const elmTalk1 = await h.talkToNpc('elm_npc');
    expect(elmTalk1).toBe(true);
    note(`5. Talk to Prof Elm (pre-starter): ${elmTalk1}`);

    const pickedStarter = await h.pickStarter('cyndaquil');
    expect(pickedStarter).toBe(true);
    expect(h.playerParty.length).toBe(1);
    expect(h.playerParty[0].speciesId).toBe('cyndaquil');
    expect(h.storyFlags.has('starter_chosen')).toBe(true);

    const exitLab = await h.warpTo('new_bark_town');
    expect(exitLab).toBe(true);
    expect(h.storyFlags.has('EVENT_GOT_POTION_FROM_ELMS_AIDE')).toBe(true);
    note(`6. elms_lab -> new_bark_town (Aide Potion check): ${exitLab} aidePotion=${h.storyFlags.has('EVENT_GOT_POTION_FROM_ELMS_AIDE')}`);

    // 3. West to Route 29 -> Cherrygrove -> Route 30 -> Mr. Pokemon's House
    const r29 = await h.crossBorder('WEST', 'route_29');
    note(`7. new_bark_town -> route_29: ${r29}`);

    const cg = await h.crossBorder('WEST', 'cherrygrove_city');
    note(`8. route_29 -> cherrygrove_city: ${cg}`);

    const r30 = await h.crossBorder('NORTH', 'route_30');
    note(`9. cherrygrove_city -> route_30: ${r30}`);

    const mrp = await h.warpTo('mr_pokemons_house');
    note(`10. route_30 -> mr_pokemons_house: ${mrp}`);

    if (mrp) {
      const talkMrp = await h.talkToNpc('mr_pokemon_npc');
      note(`11. Talk to Mr. Pokemon: ${talkMrp} hasEgg=${h.storyFlags.has('HAS_MYSTERY_EGG')} hasDex=${h.storyFlags.has('HAS_POKEDEX')}`);
      await h.warpTo('route_30');
    }

    // 4. Return to Elm's Lab (Rival 1 in Cherrygrove)
    await h.crossBorder('SOUTH', 'cherrygrove_city');
    const cgBackR29 = await h.crossBorder('EAST', 'route_29');
    note(`12. Return cherrygrove -> route_29 (Rival 1): ${cgBackR29} rival1=${h.storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')}`);
    await h.crossBorder('EAST', 'new_bark_town');
    await h.warpTo('elms_lab');
    const police = await h.talkToNpc('lab_police_officer');
    note(`13a. Talk to Police Officer (name rival): ${police} rivalNamed=${h.storyFlags.has('EVENT_RIVAL_NAMED')}`);
    const elmEgg = await h.talkToNpc('elm_npc');
    note(`13b. Give Mystery Egg to Elm: ${elmEgg} gaveEgg=${h.storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')}`);
    await h.warpTo('new_bark_town');

    // 5. West to Violet City -> Sprout Tower -> Violet Gym (Falkner)
    await h.crossBorder('WEST', 'route_29');
    await h.crossBorder('WEST', 'cherrygrove_city');
    await h.crossBorder('NORTH', 'route_30');
    const r31 = await h.crossBorder('NORTH', 'route_31');
    note(`14. route_30 -> route_31: ${r31}`);
    const r31Gate = await h.warpTo('route_31_violet_gate');
    note(`15a. route_31 -> route_31_violet_gate: ${r31Gate}`);
    const violet = r31Gate ? await h.warpTo('violet_city') : false;
    note(`15b. route_31_violet_gate -> violet_city: ${violet}`);

    if (violet) {
      // Optional Violet City stop: Sprout Tower 1F -> 2F (6,4) -> 1F (17,3) -> 2F (2,6) -> 3F (10,14) -> Elder Li (HM05 Flash)
      const st1 = await h.warpTo('sprout_tower_1f');
      const st2a = st1 ? await h.warpTo('sprout_tower_2f', { x: 6, y: 4 }) : false;
      const st1b = st2a ? await h.warpTo('sprout_tower_1f', { x: 17, y: 3 }) : false;
      const st2b = st1b ? await h.warpTo('sprout_tower_2f', { x: 2, y: 6 }) : false;
      const st3 = st2b ? await h.warpTo('sprout_tower_3f', { x: 10, y: 14 }) : false;
      let liOk = false;
      if (st3) {
        liOk = await h.talkToNpc('elder_li');
        await h.warpTo('sprout_tower_2f', { x: 10, y: 14 });
        await h.warpTo('sprout_tower_1f', { x: 2, y: 6 });
        await h.warpTo('sprout_tower_2f', { x: 17, y: 3 });
        await h.warpTo('sprout_tower_1f', { x: 6, y: 4 });
        await h.warpTo('violet_city');
      }
      note(`15c. Sprout Tower 1F->2F->3F->Elder Li: ${st1 && st2a && st1b && st2b && st3 && liOk} hm05=${Boolean(h.inventory.tms?.includes('HM05'))}`);

      const gymEnter = await h.warpTo('violet_gym');
      if (!gymEnter) console.log('SPROUT/VIOLET LOG:', h.log.slice(-10).join('\n'), 'STATE:', h.mapManager.getCurrentMap()?.id, h.player.x, h.player.y);
      expect(gymEnter).toBe(true);
      note(`16. violet_city -> violet_gym: ${gymEnter}`);
      if (gymEnter) {
        const falkner = await h.talkToNpc('falkner');
        expect(falkner).toBe(true);
        expect(h.inventory.badges).toContain('zephyr');
        note(`17. Battle Falkner: ${falkner} badges=${JSON.stringify(h.inventory.badges)} falkner=${h.storyFlags.has('falkner_defeated')}`);
        await h.warpTo('violet_city');
      }

      // Check Elm's aide in Violet Poke Center for Togepi Egg
      const pc = await h.warpTo('violet_poke_center');
      expect(pc).toBe(true);
      note(`18. violet_city -> violet_poke_center: ${pc}`);
      if (pc) {
        const aide = await h.talkToNpc('elms_aide');
        expect(aide).toBe(true);
        expect(h.storyFlags.has('togepi_egg_received')).toBe(true);
        note(`19. Talk to Violet Elm Aide: ${aide} egg=${h.storyFlags.has('togepi_egg_received')}`);
        await h.warpTo('violet_city');
      }

      // Talk to Route 32 attendant to clear checkpoint
      const att = await h.talkToNpc('violet_r32_attendant_w');
      expect(att).toBe(true);
      expect(h.storyFlags.has('route32_attendant_cleared')).toBe(true);
      note(`20. Route 32 attendant: ${att} cleared=${h.storyFlags.has('route32_attendant_cleared')}`);
    }

    // 6. South: Route 32 -> Union Cave -> Route 33 -> Azalea Town
    const r32 = await h.crossBorder('SOUTH', 'route_32');
    note(`21. violet_city -> route_32: ${r32}`);
    if (r32) {
      const uc = await h.warpTo('union_cave_1f');
      note(`22. route_32 -> union_cave_1f: ${uc}`);
      if (uc) {
        const r33 = await h.warpTo('route_33');
        note(`23. union_cave_1f -> route_33: ${r33}`);
        if (r33) {
          const az = await h.crossBorder('WEST', 'azalea_town');
          note(`24. route_33 -> azalea_town: ${az}`);
        }
      }
    }

    if (h.mapManager.getCurrentMap()?.id === 'azalea_town') {
      // Check Azalea Gym locked before Slowpoke Well
      const gymLocked = await h.warpTo('azalea_gym');
      note(`25. azalea_gym locked check (expect false): ${gymLocked}`);

      const kurtHouse = await h.warpTo('kurts_house');
      note(`26. azalea_town -> kurts_house: ${kurtHouse}`);
      if (kurtHouse) {
        const kurt = await h.talkToNpc('kurt_house_kurt');
        note(`27. Talk to Kurt: ${kurt} leftForWell=${h.storyFlags.has('EVENT_KURT_LEFT_FOR_WELL')}`);
        await h.warpTo('azalea_town');
      }

      const well = await h.warpTo('slowpoke_well_b1f');
      note(`28. azalea_town -> slowpoke_well_b1f: ${well}`);
      if (well) {
        const proton = await h.talkToNpc('executive_proton');
        note(`29. Battle Proton: ${proton} cleared=${h.storyFlags.has('slowpoke_well_cleared')}`);
        await h.warpTo('azalea_town');
      }

      const azGym = await h.warpTo('azalea_gym');
      note(`30. azalea_town -> azalea_gym: ${azGym}`);
      if (azGym) {
        const bugsy = await h.talkToNpc('bugsy');
        note(`31. Battle Bugsy: ${bugsy} badges=${JSON.stringify(h.inventory.badges)}`);
        await h.warpTo('azalea_town');
      }

      // 7. Azalea Town -> ilex_forest_azalea_gate -> Ilex Forest -> Route 34 Gate -> Route 34 -> Goldenrod City
      const ilexGate = await h.warpTo('ilex_forest_azalea_gate');
      note(`32a. azalea_town -> ilex_forest_azalea_gate: ${ilexGate} rival2=${h.storyFlags.has('azalea_rival_defeated')}`);
      const ilex = ilexGate ? await h.warpTo('ilex_forest') : false;
      note(`32b. ilex_forest_azalea_gate -> ilex_forest: ${ilex}`);
      if (ilex) {
        for (let i = 0; i < 6 && !h.storyFlags.has('EVENT_HERDED_FARFETCHD') && !h.storyFlags.has('forest_farfetchd_herded'); i++) {
          await h.talkToNpc('forest_farfetchd');
        }
        note(`33a. Ilex Forest Farfetch'd herded=${h.storyFlags.has('EVENT_HERDED_FARFETCHD') || h.storyFlags.has('forest_farfetchd_herded')}`);
        const cutM = await h.talkToNpc('cut_master');
        note(`33b. Ilex Forest Charcoal Master (HM01 Cut): ${cutM} hm01=${h.storyFlags.has('has_hm01_cut') || h.inventory.tms?.includes('HM01')}`);

        // Cut the tree blocking Ilex Forest at (8, 25) using the real FieldObstacleDispatcher
        const ilexMap = h.mapManager.getCurrentMap()!;
        const adjCut = await h.walkTo((x, y) => Math.abs(x - 8) + Math.abs(y - 25) === 1, 'ilex_cut_tree');
        if (adjCut) {
          h.player.direction = h.player.x < 8 ? 'RIGHT' : h.player.x > 8 ? 'LEFT' : h.player.y < 25 ? 'DOWN' : 'UP';
          const cutHandled = FieldObstacleDispatcher.handleFieldAndBgInteraction(h.makeFieldCtx(), ilexMap, 8, 25);
          note(`33c. Cut tree at (8,25): handled=${cutHandled} tile=${ilexMap.collisionGrid[25 * ilexMap.width + 8]} flag=${h.storyFlags.has('ilex_tree_cut')}`);
        } else {
          note(`33c. Cut tree at (8,25): unreachable from (${h.player.x},${h.player.y})`);
        }

        const r34Gate = await h.warpTo('route_34_ilex_forest_gate');
        note(`33d. ilex_forest -> route_34_ilex_forest_gate: ${r34Gate}`);
        const r34 = r34Gate ? await h.warpTo('route_34') : false;
        note(`33e. route_34_ilex_forest_gate -> route_34: ${r34}`);
      }
    }

    if (h.mapManager.getCurrentMap()?.id === 'route_34') {
      const gr = await h.crossBorder('NORTH', 'goldenrod_city');
      note(`34. route_34 -> goldenrod_city: ${gr}`);
    }

    if (h.mapManager.getCurrentMap()?.id === 'goldenrod_city') {
      const gGym = await h.warpTo('goldenrod_gym');
      note(`35. goldenrod_city -> goldenrod_gym: ${gGym}`);
      if (gGym) {
        const whitney1 = await h.talkToNpc('whitney');
        note(`36a. Battle Whitney: ${whitney1} defeated=${h.storyFlags.has('whitney_defeated')} badges=${JSON.stringify(h.inventory.badges)}`);
        const whitney2 = await h.talkToNpc('whitney');
        note(`36b. Talk to crying Whitney (calm down): ${whitney2} calmed=${h.storyFlags.has('whitney_calmed')}`);
        const whitney3 = await h.talkToNpc('whitney');
        note(`36c. Receive Plain Badge from Whitney: ${whitney3} badges=${JSON.stringify(h.inventory.badges)} tms=${JSON.stringify(h.inventory.tms)}`);
        await h.warpTo('goldenrod_city');
      }

      const flower = await h.warpTo('goldenrod_flower_shop');
      note(`37. goldenrod_city -> goldenrod_flower_shop: ${flower}`);
      if (flower) {
        const fl = await h.talkToNpc('florist');
        note(`38. Talk to Flower Shop Lady: ${fl} squirtbottle=${h.storyFlags.has('has_squirtbottle')}`);
        await h.warpTo('goldenrod_city');
      }

      // North: route_35_goldenrod_gate -> Route 35 -> National Park -> Route 36 -> Route 37 -> Ecruteak
      const r35Gate = await h.warpTo('route_35_goldenrod_gate');
      note(`39a. goldenrod_city -> route_35_goldenrod_gate: ${r35Gate}`);
      const r35 = r35Gate ? await h.warpTo('route_35') : false;
      note(`39b. route_35_goldenrod_gate -> route_35: ${r35}`);
      if (r35) {
        const npGate = await h.warpTo('route_35_national_park_gate');
        note(`40. route_35 -> route_35_national_park_gate: ${npGate}`);
        if (npGate) {
          const np = await h.warpTo('national_park');
          note(`41. route_35_national_park_gate -> national_park: ${np}`);
          if (np) {
            const np36Gate = await h.warpTo('route_36_national_park_gate');
            note(`42. national_park -> route_36_national_park_gate: ${np36Gate}`);
            if (np36Gate) {
              const r36 = await h.warpTo('route_36');
              note(`43. route_36_national_park_gate -> route_36: ${r36}`);
            }
          }
        }
      }
    }

    if (h.mapManager.getCurrentMap()?.id === 'route_36') {
      const sudo = await h.talkToNpc('sudowoodo');
      note(`44. Route 36 Sudowoodo: ${sudo} cleared=${h.storyFlags.has('sudowoodo_cleared')}`);
      const r37 = await h.crossBorder('NORTH', 'route_37');
      note(`45. route_36 -> route_37: ${r37}`);
      if (r37) {
        const ecr = await h.crossBorder('NORTH', 'ecruteak_city');
        note(`46. route_37 -> ecruteak_city: ${ecr}`);
      }
    }

    if (h.mapManager.getCurrentMap()?.id === 'ecruteak_city') {
      const gymLocked = await h.warpTo('ecruteak_gym');
      note(`47. ecruteak_gym locked check (expect false): ${gymLocked}`);

      const bt1 = await h.warpTo('burned_tower_1f');
      note(`48. ecruteak_city -> burned_tower_1f: ${bt1}`);
      if (bt1) {
        // Walk onto canonical rival coord_event (11, 9) per maps__BurnedTower1F.asm
        await h.walkTo((x, y) => x === 11 && y === 9, 'burned_tower_rival');
        note(`49. Burned Tower rival: defeated=${h.storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')}`);

        // The floor gives way after the rival battle (maps/BurnedTower1F.asm), so the player is already on B1F.
        const btb1 = h.mapManager.getCurrentMap()?.id === 'burned_tower_b1f';
        note(`50. burned_tower_1f -> burned_tower_b1f: ${btb1}`);
        if (btb1) {
          await h.walkTo((x, y) => y <= 6 && x >= 7 && x <= 12, 'beasts_awakening');
          note(`51. Beasts awakened: ${h.storyFlags.has('beasts_awakened')}`);
          await h.warpTo('burned_tower_1f');
        }
        await h.warpTo('ecruteak_city');
      }

      const eg = await h.warpTo('ecruteak_gym');
      note(`52. ecruteak_city -> ecruteak_gym: ${eg}`);
      if (eg) {
        const morty = await h.talkToNpc('morty');
        note(`53. Battle Morty: ${morty} badges=${JSON.stringify(h.inventory.badges)}`);
      }
    }

    console.log('\n=== PLAYTHROUGH REPORT ===\n' + report.join('\n'));
    console.log('\n=== LAST LOG LINES ===\n' + h.log.slice(-20).join('\n'));
    console.log('\n=== FINAL STATE ===', JSON.stringify({
      mapId: h.mapManager.getCurrentMap()?.id,
      x: h.player.x,
      y: h.player.y,
      badges: h.inventory.badges,
      keyItems: h.inventory.keyItems,
      tms: h.inventory.tms,
      battles: h.battles.length,
    }));

    // Assert all key gates & all 4 badges were earned through real player paths
    expect(h.storyFlags.has('EVENT_GOT_POTION_FROM_ELMS_AIDE')).toBe(true);
    expect(h.storyFlags.has('HAS_MYSTERY_EGG')).toBe(true);
    expect(h.storyFlags.has('HAS_POKEDEX')).toBe(true);
    expect(h.storyFlags.has('EVENT_RIVAL_CHERRYGROVE_DEFEATED')).toBe(true);
    expect(h.storyFlags.has('EVENT_RIVAL_NAMED')).toBe(true);
    expect(h.storyFlags.has('EVENT_GAVE_MYSTERY_EGG_TO_ELM')).toBe(true);
    expect(h.storyFlags.has('falkner_defeated')).toBe(true);
    expect(h.storyFlags.has('togepi_egg_received')).toBe(true);
    expect(h.storyFlags.has('route32_attendant_cleared')).toBe(true);
    expect(h.storyFlags.has('EVENT_KURT_LEFT_FOR_WELL')).toBe(true);
    expect(h.storyFlags.has('slowpoke_well_cleared')).toBe(true);
    expect(h.storyFlags.has('bugsy_defeated')).toBe(true);
    expect(h.storyFlags.has('azalea_rival_defeated')).toBe(true);
    expect(h.storyFlags.has('has_hm01_cut')).toBe(true);
    expect(h.storyFlags.has('ilex_tree_cut')).toBe(true);
    expect(h.storyFlags.has('whitney_defeated')).toBe(true);
    expect(h.storyFlags.has('plain_badge_received')).toBe(true);
    expect(h.storyFlags.has('has_squirtbottle')).toBe(true);
    expect(h.storyFlags.has('sudowoodo_cleared')).toBe(true);
    expect(h.storyFlags.has('EVENT_BEAT_BURNED_TOWER_SILVER')).toBe(true);
    expect(h.storyFlags.has('beasts_awakened')).toBe(true);
    expect(h.storyFlags.has('morty_defeated')).toBe(true);
    expect(h.inventory.badges).toEqual(['zephyr', 'hive', 'plain', 'fog']);
    expect(h.inventory.tms).toEqual(expect.arrayContaining(['TM31', 'TM49', 'HM01', 'TM45', 'TM30']));
  });

  it('enforces progression gates when prerequisites are missing', async () => {
    const h = createHarness();
    const { evaluateWarpProgressionGuards } = await import('../../src/world/OverworldWarpProgressionGuards');
    const makeGuardCtx = () => ({
      storyFlags: h.storyFlags,
      player: h.player,
      setCutsceneLocked: () => {},
      overworldHUD: { openDialogue: () => {}, showToast: () => {} },
      inventory: h.inventory,
      triggerAzaleaRivalAmbush: () => {},
      getRivalName: () => 'SILVER',
    } as any);

    // 1. Azalea Gym & Slowpoke Well locked before Kurt / Slowpoke Well clear
    const azalea = h.mapManager.getMap('azalea_town')!;
    expect(evaluateWarpProgressionGuards(makeGuardCtx(), azalea, { x: 10, y: 15, targetMapId: 'azalea_gym', targetX: 4, targetY: 15 })).toBe(true);
    expect(evaluateWarpProgressionGuards(makeGuardCtx(), azalea, { x: 31, y: 7, targetMapId: 'slowpoke_well_b1f', targetX: 17, targetY: 15 })).toBe(true);

    // 2. Burned Tower B1F locked before defeating Rival Silver
    const bt1 = h.mapManager.getMap('burned_tower_1f')!;
    expect(evaluateWarpProgressionGuards(makeGuardCtx(), bt1, { x: 10, y: 9, targetMapId: 'burned_tower_b1f', targetX: 10, targetY: 9 })).toBe(true);

    // 3. Ecruteak Gym locked before awakening the Legendary Beasts
    const ecr = h.mapManager.getMap('ecruteak_city')!;
    expect(evaluateWarpProgressionGuards(makeGuardCtx(), ecr, { x: 6, y: 27, targetMapId: 'ecruteak_gym', targetX: 4, targetY: 17 })).toBe(true);

    // 4. Goldenrod Flower Shop refuses SquirtBottle without Plain Badge
    const shop = h.mapManager.getMap('goldenrod_flower_shop')!;
    const florist = h.getActiveMapNpcs('goldenrod_flower_shop').find((n) => n.id === 'florist')!;
    h.router.dispatch(florist, shop, h.makeNpcCtx());
    expect(h.storyFlags.has('has_squirtbottle')).toBe(false);

    // 5. Route 36 Sudowoodo does not clear without SquirtBottle
    const r36 = h.mapManager.getMap('route_36')!;
    const sudowoodo = h.getActiveMapNpcs('route_36').find((n) => n.id === 'sudowoodo')!;
    h.router.dispatch(sudowoodo, r36, h.makeNpcCtx());
    expect(h.storyFlags.has('sudowoodo_cleared')).toBe(false);
  });
});
