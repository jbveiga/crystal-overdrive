import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { mountOverworldHud, bindOverworldKeys } from '../../src/ui/overworldHudBoot';
import { createGameSettingsControls } from '../../src/ui/gameSettingsControls';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI } from '../../src/ui/BagAndMartUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { MissionManager } from '../../src/world/MissionManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { BoxManager } from '../../src/world/StorageManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { KurtCraftingManager } from '../../src/world/KurtCraftingManager';
import { BugContestManager } from '../../src/world/BugContestManager';
import { GameClock } from '../../src/core/GameClock';
import { SaveManager } from '../../src/core/SaveManager';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldWarpAndMapTransitionController as TC } from '../../src/world/OverworldWarpAndMapTransitionController';
import { MT_MOON_RIVAL_FLAG } from '../../src/world/MountMoonCutscenes';
import { BURNED_TOWER_EUSINE_MET_FLAG } from '../../src/world/BurnedTowerEusineCutscene';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { ActiveNpcCache } from '../../src/world/ActiveNpcCache';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

/** Real list of temporary `*_cutscene` NPC IDs extracted from `src/world/`. */
const CUTSCENE_NPC_LIST: Array<{ mapId: string; npcId: string }> = [
  { mapId: 'indigo_plateau_poke_center', npcId: 'indigo_plateau_rival_cutscene' },
  { mapId: 'mount_moon', npcId: 'mount_moon_rival_cutscene' },
  { mapId: 'mount_moon_square', npcId: 'mount_moon_square_fairy_1_cutscene' },
  { mapId: 'mount_moon_square', npcId: 'mount_moon_square_fairy_2_cutscene' },
  { mapId: 'azalea_town', npcId: 'azalea_rival_cutscene' },
  { mapId: 'cherrygrove_city', npcId: 'cherrygrove_rival_cutscene' },
  { mapId: 'olivine_city', npcId: 'olivine_rival_cutscene' },
  { mapId: 'cianwood_city', npcId: 'cianwood_suicune_cutscene' },
  { mapId: 'burned_tower_b1f', npcId: 'eusine_b1f_cutscene' },
  { mapId: 'route_36', npcId: 'route36_suicune_cutscene' },
  { mapId: 'route_42', npcId: 'route42_suicune_cutscene' },
  { mapId: 'vermilion_port', npcId: 'vermilion_port_suicune_cutscene' },
];

/** Real map-entry scene scripts that re-check on Continue. */
const MAP_ENTRY_SCENES = [
  { mapId: 'mount_moon', flag: MT_MOON_RIVAL_FLAG, hook: 'triggerMountMoonRival' as const },
  { mapId: 'burned_tower_1f', flag: BURNED_TOWER_EUSINE_MET_FLAG, hook: 'triggerBurnedTowerEusineIntro' as const },
];

describe('saving and loading around scripted scenes, battles, and modals', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let storageData: Map<string, string>;

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
    storageData = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => storageData.get(k) ?? null,
      setItem: (k: string, v: string) => { storageData.set(k, String(v)); },
      removeItem: (k: string) => { storageData.delete(k); },
      clear: () => { storageData.clear(); },
      get length() { return storageData.size; },
      key: (i: number) => Array.from(storageData.keys())[i] ?? null,
    });
  });

  afterEach(() => {
    keyListeners.length = 0;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const press = (code: string, key = code) => {
    let prevented = false;
    const e = {
      code,
      key,
      repeat: false,
      shiftKey: false,
      get defaultPrevented() { return prevented; },
      preventDefault() { prevented = true; },
      stopPropagation() {},
    };
    for (const fn of [...keyListeners]) fn(e);
  };

  function bootHarness() {
    const state = {
      gameState: 'OVERWORLD' as 'TITLE' | 'OVERWORLD' | 'BATTLE',
      locked: false,
    };
    const { gameOptions, inventory } = SaveStateReconciler.createDefaultBootState();
    const gameClock = new GameClock();
    const saveManager = new SaveManager();
    const saveCalls: string[] = [];
    const party = [PokemonFactory.create('cyndaquil', 12)];
    const storyFlags = new Set<string>();
    const visitedMaps = new Set<string>(['new_bark_town']);
    const defeatedTrainers = new Set<string>();
    const seenSpecies = new Set<string>(['cyndaquil']);
    const caughtSpecies = new Set<string>(['cyndaquil']);
    const missionManager = new MissionManager();
    const dayCareManager = new DayCareManager();
    const overworldItemManager = new OverworldItemManager();
    const boxManager = new BoxManager();
    const roamingManager = new RoamingManager();
    const kurtCraftingManager = new KurtCraftingManager();
    const bugContestManager = new BugContestManager();

    const saveCurrentGame = vi.fn(async () => {
      saveCalls.push(`${state.gameState}:locked=${state.locked}`);
      const snapshot = SaveManager.createSaveSnapshot({
        playTimeSeconds: 120,
        playerName: 'GOLD',
        playerGender: 'BOY',
        playerTrainerId: 12345,
        rivalName: 'SILVER',
        player: { x: 13, y: 6, direction: 'DOWN' },
        mapId: 'new_bark_town',
        gameClock,
        inventory,
        playerParty: party,
        boxManager,
        roamingManager,
        defeatedTrainers,
        visitedMaps,
        storyFlags,
        seenSpecies,
        caughtSpecies,
        overworldItemManager,
        gameOptions,
        missionManager,
        dayCareManager,
        kurtCraftingManager,
        bugContestManager,
        lastVisitedPokecenter: { mapId: 'new_bark_town', x: 13, y: 6 },
      });
      await saveManager.saveGame(snapshot);
    });

    const audioManager: any = {
      isMuted: () => false,
      toggleMute: () => false,
      setBgmVolume: vi.fn(),
      setSfxVolume: vi.fn(),
      setChiptuneMode: vi.fn(),
      getBgmVolume: () => 0.6,
      getSfxVolume: () => 0.8,
      isChiptuneMode: () => false,
    };
    const display: any = {
      setCrtScanlines: vi.fn(),
      setPalette: vi.fn(),
      isCrtEnabled: () => false,
      getPalette: () => 'VIBRANT',
    };
    const bagUI = new BagAndMartUI('modal-container', inventory, party, saveCurrentGame);
    const partyUI = new PartyManagementUI('modal-container', party, saveCurrentGame);
    const missionLogUI = new MissionLogUI('modal-container', missionManager);
    let hud!: ReturnType<typeof mountOverworldHud>['overworldHUD'];
    let registry!: OverworldModalRegistry;
    const battleHUD: any = { setSpeedMultiplier: vi.fn(), setTextSpeed: vi.fn(), triggerSpeedToggle: vi.fn() };
    const battleRenderer: any = { setSpeedMultiplier: vi.fn() };
    const settings = createGameSettingsControls({
      gameClock, gameOptions, audioManager, displayThemeManager: display, bagUI, partyUI, saveCurrentGame,
      getStartMenuUI: () => registry.startMenuUI,
      getOverworldHUD: () => hud,
      getBattleHUD: () => battleHUD,
      getBattleRenderer: () => battleRenderer,
    });
    const canSaveGame = () =>
      state.gameState === 'OVERWORLD' && !state.locked && !hud?.isDialogueOpen();

    registry = new OverworldModalRegistry({
      dayCareManager,
      bugContestManager: { getTopLeaderboard: () => [], getPersonalBestRecord: () => null },
      stadiumArenaManager: {},
      audioManager,
      gameClock,
      gameOptions,
      displayThemeManager: display,
      mapManager: { getCurrentMap: () => ({ id: 'new_bark_town', name: 'New Bark Town' }), getEncounterRateMode: () => 'NORMAL' },
      missionManager,
      roamingManager: { getAllRoamers: () => [] },
      inventory,
      playerParty: party,
      storyFlags,
      visitedMaps,
      seenSpecies,
      playerName: 'GOLD',
      initialMapId: 'new_bark_town',
      getCaughtSpeciesSet: () => caughtSpecies,
      getPlayTimeSeconds: () => 120,
      getOverworldHUD: () => hud,
      getPartyUI: () => partyUI,
      getBagUI: () => bagUI,
      getMissionLogUI: () => missionLogUI,
      getNamingModalUI: () => ({ isOpen: () => false }),
      canSaveGame,
      saveCurrentGame,
      saveManager,
      launchStadiumChallenge: vi.fn(),
      ...settings,
    } as any);

    const isAnyModalOpen = () => registry.isAnyModalOpen(() => state.gameState);
    const mounted = mountOverworldHud({
      gameClock,
      gameOptions,
      audioManager,
      missionManager,
      roamingManager: { getAllRoamers: () => [] } as any,
      modalRegistry: registry,
      missionLogUI,
      partyUI,
      bagUI,
      initialMapName: 'NEW BARK TOWN',
      bootLoadRepairs: [],
      cyclePlayerSpeed: settings.cyclePlayerSpeed,
      saveCurrentGame,
      onInteract: vi.fn(),
      onRadarToggle: vi.fn(() => true),
      isModalOpen: isAnyModalOpen,
      getGameState: () => state.gameState,
      isCutsceneLocked: () => state.locked,
    });
    hud = mounted.overworldHUD;
    hud.show();
    bindOverworldKeys({
      getGameState: () => state.gameState,
      isCutsceneLocked: () => state.locked,
      isAnyModalOpen,
      battleHUD,
      overworldHUD: hud,
      modalRegistry: registry,
      missionLogUI,
    });

    return { state, hud, registry, saveManager, saveCurrentGame, saveCalls };
  }

  describe('manual menu & save gating (real DOM clicks and keys)', () => {
    const blockedStates: Array<{
      label: string;
      apply: (h: ReturnType<typeof bootHarness>) => void;
    }> = [
      { label: 'cutscene locked', apply: (h) => { h.state.locked = true; } },
      { label: 'battle active', apply: (h) => { h.state.gameState = 'BATTLE'; } },
      { label: 'title screen active', apply: (h) => { h.state.gameState = 'TITLE'; } },
      { label: 'dialogue open', apply: (h) => { h.hud.openDialogue(['Wait a second!'], 'ELM'); } },
    ];

    it.each(blockedStates)('blocks opening Start Menu via HUD button and keys when $label', ({ apply }) => {
      const h = bootHarness();
      apply(h);

      const menuBtn = doc.querySelector('#start-menu-btn') as any;
      menuBtn.click();
      expect(h.registry.startMenuUI.isOpen()).toBe(false);

      press('Escape', 'Escape');
      press('KeyM', 'm');
      press('KeyS', 's');
      expect(h.registry.startMenuUI.isOpen()).toBe(false);
      expect(h.saveCurrentGame).not.toHaveBeenCalled();
    });

    it('closes an already-open Start Menu cleanly even if a cutscene starts underneath it', () => {
      const h = bootHarness();
      (doc.querySelector('#start-menu-btn') as any).click();
      expect(h.registry.startMenuUI.isOpen()).toBe(true);

      h.state.locked = true;
      (doc.querySelector('#start-menu-btn') as any).click();
      expect(h.registry.startMenuUI.isOpen()).toBe(false);
    });

    it.each(blockedStates)('blocks confirming Save when $label starts while Save dialog is open', async ({ apply }) => {
      const h = bootHarness();
      h.registry.startMenuUI.open();
      h.registry.startMenuUI.openSaveConfirm();
      apply(h);

      const yesBtn = doc.querySelector('#confirm-save-yes-btn') as any;
      await yesBtn.click();

      expect(h.saveCurrentGame).not.toHaveBeenCalled();
      const status = doc.querySelector('#save-confirm-status') as any;
      expect(status.innerText).toContain('Cannot save right now');
      const noBtn = doc.querySelector('#confirm-save-no-btn') as any;
      expect(noBtn).toBeTruthy();
      noBtn.click();
      expect(h.registry.startMenuUI.isOpen()).toBe(true);
    });

    it('allows opening Start Menu and saving via real SaveManager round-trip in free overworld', async () => {
      const h = bootHarness();
      (doc.querySelector('#start-menu-btn') as any).click();
      expect(h.registry.startMenuUI.isOpen()).toBe(true);

      h.registry.startMenuUI.openSaveConfirm();
      const yesBtn = doc.querySelector('#confirm-save-yes-btn') as any;
      await yesBtn.click();
      await vi.waitFor(() => {
        expect(h.saveCurrentGame).toHaveBeenCalledTimes(1);
      });
      await new Promise((r) => setTimeout(r, 20));

      const loaded = await h.saveManager.loadGame();
      expect(loaded).not.toBeNull();
      expect(loaded?.player.mapId).toBe('new_bark_town');
      expect(loaded?.player.name).toBe('GOLD');
    });

    it('blocks Start Menu keyboard shortcuts while blocking modals are open', () => {
      const h = bootHarness();

      h.registry.unownWordsModalUI.open('A');
      press('Escape', 'Escape');
      expect(h.registry.startMenuUI.isOpen()).toBe(false);
      h.registry.unownWordsModalUI.close();

      h.registry.diplomaModalUI.open({
        playerName: 'GOLD',
        trainerId: 12345,
        playTimeSeconds: 120,
        caughtCount: 151,
        onClose: () => {},
      });
      press('Escape', 'Escape');
      expect(h.registry.startMenuUI.isOpen()).toBe(false);
      h.registry.diplomaModalUI.close();

      for (const overlayId of ['evolution-scene-modal', 'move-replacement-modal']) {
        const el = doc.createElement('div');
        el.id = overlayId;
        doc.body.appendChild(el);
        expect(h.registry.isAnyModalOpen(() => h.state.gameState)).toBe(true);
        press('Escape', 'Escape');
        expect(h.registry.startMenuUI.isOpen()).toBe(false);
        el.remove();
      }
    });
  });

  describe('reload / Continue safety across the real cutscene list', () => {
    it('strips every temporary *_cutscene NPC on map load/reload', () => {
      const npcsByMap: Record<string, any[]> = {};
      for (const { mapId, npcId } of CUTSCENE_NPC_LIST) {
        npcsByMap[mapId] = npcsByMap[mapId] || [];
        npcsByMap[mapId].push({ id: npcId, x: 5, y: 5, direction: 'DOWN' });
        npcsByMap[mapId].push({ id: `${npcId}_keeper`, x: 1, y: 1, direction: 'DOWN' });
      }
      const ctx: any = {
        npcsByMap,
        storyFlags: new Set<string>(),
        defeatedTrainers: new Set<string>(),
        activeNpcCache: new ActiveNpcCache(),
      };
      const uniqueMaps = Array.from(new Set(CUTSCENE_NPC_LIST.map((e) => e.mapId)));
      for (const mapId of uniqueMaps) {
        TC.resetMapNpcsToOrigin(ctx, mapId);
        const remainingIds = (ctx.npcsByMap[mapId] || []).map((n: any) => n.id);
        for (const entry of CUTSCENE_NPC_LIST.filter((e) => e.mapId === mapId)) {
          expect(remainingIds).not.toContain(entry.npcId);
          expect(remainingIds).toContain(`${entry.npcId}_keeper`);
        }
      }
    });

    it.each(MAP_ENTRY_SCENES)('re-runs $mapId map entry script on Continue only until $flag is set', ({ mapId, flag, hook }) => {
      const spy = vi.fn();
      const pendingCtx: any = { storyFlags: new Set<string>(), [hook]: spy };
      expect(TC.runMapEntryScripts(pendingCtx, mapId)).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);

      spy.mockClear();
      const doneCtx: any = { storyFlags: new Set<string>([flag]), [hook]: spy };
      expect(TC.runMapEntryScripts(doneCtx, mapId)).toBe(false);
      expect(spy).not.toHaveBeenCalled();
    });

    it('resolves Continue to a valid walkable tile on real map data and returns Hall of Fame saves home', () => {
      const newBarkPath = path.resolve(process.cwd(), 'public/assets/data/maps/new_bark_town.json');
      const newBark = JSON.parse(fs.readFileSync(newBarkPath, 'utf8'));
      const maps: Record<string, any> = { new_bark_town: newBark };
      const mapManager = {
        current: null as any,
        getMap: (id: string) => maps[id] ?? null,
        setCurrentMap(id: string) { this.current = maps[id]; return this.current; },
        isWalkable(x: number, y: number) {
          const m = this.current;
          if (!m || x < 0 || y < 0 || x >= m.width || y >= m.height) return false;
          const cell = m.collisionGrid[y * m.width + x];
          return cell === 0 || cell === 2;
        },
      };
      const player = { x: 0, y: 0, targetX: 0, targetY: 0, renderX: 0, renderY: 0 };
      const repairs: any[] = [];
      const hofFlags = new Set<string>(['hall_of_fame_inducted']);
      const res = SaveStateReconciler.resolveBootInitialMap(
        mapManager,
        player,
        'hall_of_fame',
        5,
        5,
        repairs,
        hofFlags
      );
      expect(res.initialMapId).toBe('new_bark_town');
      expect(mapManager.isWalkable(res.initialPlayerX, res.initialPlayerY)).toBe(true);
      expect(repairs).not.toContain('unknown_map_fallback');
    });
  });
});
