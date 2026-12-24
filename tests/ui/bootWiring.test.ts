import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mountOverworldHud, bindOverworldKeys, createInteractHandler } from '../../src/ui/overworldHudBoot';
import { createGameSettingsControls } from '../../src/ui/gameSettingsControls';
import { OverworldModalRegistry } from '../../src/ui/OverworldModalRegistry';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI } from '../../src/ui/BagAndMartUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { MissionManager } from '../../src/world/MissionManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { FieldObstacleDispatcher } from '../../src/world/interactions';
import { GameClock } from '../../src/core/GameClock';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

/** The wiring main.ts takes from ui/overworldHudBoot and ui/gameSettingsControls, on the real HUD and modals. */
describe('boot wiring moved out of main.ts', () => {
  let doc: MockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });
  afterEach(() => {
    keyListeners.length = 0;
    vi.restoreAllMocks();
  });

  const press = (code: string, key = code) => {
    let prevented = false;
    const e = {
      code, key, repeat: false, shiftKey: false,
      get defaultPrevented() { return prevented; },
      preventDefault() { prevented = true; },
      stopPropagation() {},
    };
    for (const fn of [...keyListeners]) fn(e);
  };
  const click = (id: string) => (doc.querySelector(id) as any).click();

  function boot() {
    const state = { gameState: 'OVERWORLD' as 'TITLE' | 'OVERWORLD' | 'BATTLE', locked: false, muted: false };
    const { gameOptions, inventory } = SaveStateReconciler.createDefaultBootState();
    const gameClock = new GameClock();
    const save = vi.fn(async () => {});
    const party = [PokemonFactory.create('cyndaquil', 10)];
    const missionManager = new MissionManager();
    const audioManager: any = {
      isMuted: () => state.muted, toggleMute: () => (state.muted = !state.muted),
      setBgmVolume: vi.fn(), setSfxVolume: vi.fn(), setChiptuneMode: vi.fn(),
    };
    const display: any = { setCrtScanlines: vi.fn(), setPalette: vi.fn() };
    const bagUI = new BagAndMartUI('modal-container', inventory, party, save);
    const partyUI = new PartyManagementUI('modal-container', party, save);
    const missionLogUI = new MissionLogUI('modal-container', missionManager);
    let hud: ReturnType<typeof mountOverworldHud>['overworldHUD'];
    let registry: OverworldModalRegistry;
    const battleHUD: any = { setSpeedMultiplier: vi.fn(), setTextSpeed: vi.fn(), triggerSpeedToggle: vi.fn() };
    const battleRenderer: any = { setSpeedMultiplier: vi.fn() };
    const settings = createGameSettingsControls({
      gameClock, gameOptions, audioManager, displayThemeManager: display, bagUI, partyUI, saveCurrentGame: save,
      getStartMenuUI: () => registry.startMenuUI, getOverworldHUD: () => hud,
      getBattleHUD: () => battleHUD, getBattleRenderer: () => battleRenderer,
    });
    registry = new OverworldModalRegistry({
      dayCareManager: new DayCareManager(), bugContestManager: {}, stadiumArenaManager: {}, audioManager, gameClock,
      gameOptions, displayThemeManager: display, mapManager: { getCurrentMap: () => null }, missionManager,
      roamingManager: { getAllRoamers: () => [] }, inventory, playerParty: party, storyFlags: new Set<string>(),
      visitedMaps: new Set<string>(), seenSpecies: new Set<string>(), playerName: 'GOLD', initialMapId: 'new_bark_town',
      getCaughtSpeciesSet: () => new Set<string>(), getPlayTimeSeconds: () => 0, getOverworldHUD: () => hud,
      getPartyUI: () => partyUI, getBagUI: () => bagUI, getMissionLogUI: () => missionLogUI,
      getNamingModalUI: () => ({ isOpen: () => false }), saveCurrentGame: save, launchStadiumChallenge: vi.fn(),
      ...settings,
    } as any);
    const onInteract = vi.fn();
    const onRadarToggle = vi.fn(() => true);
    const isAnyModalOpen = () => registry.isAnyModalOpen(() => state.gameState);
    const mounted = mountOverworldHud({
      gameClock, gameOptions, audioManager, missionManager, roamingManager: { getAllRoamers: () => [] } as any,
      modalRegistry: registry, missionLogUI, partyUI, bagUI, initialMapName: 'NEW BARK TOWN',
      bootLoadRepairs: [], cyclePlayerSpeed: settings.cyclePlayerSpeed, saveCurrentGame: save,
      onInteract, onRadarToggle, isModalOpen: isAnyModalOpen,
    });
    hud = mounted.overworldHUD;
    hud.show();
    bindOverworldKeys({
      getGameState: () => state.gameState, isCutsceneLocked: () => state.locked, isAnyModalOpen,
      battleHUD, overworldHUD: hud, modalRegistry: registry, missionLogUI,
    });
    return {
      state, gameOptions, gameClock, save, audioManager, display, partyUI, bagUI, missionLogUI, registry, settings,
      battleHUD, battleRenderer, hud, onInteract, onRadarToggle,
    };
  }

  it('Shift cycles the speed; the radar button and the A key call through', () => {
    const g = boot();
    for (let i = 0; i < 4; i++) {
      const speed = (g.gameClock.playerSpeed % 4) + 1;
      press('ShiftLeft', 'Shift');
      expect([g.gameClock.playerSpeed, g.gameOptions.playerSpeedDefault]).toEqual([speed, speed]);
    }
    click('#radar-toggle-btn');
    expect(g.onRadarToggle).toHaveBeenCalledOnce();
    press('KeyZ', 'z');
    expect(g.onInteract).toHaveBeenCalledOnce();
  });

  const modals: Array<[string, string]> = [
    ['dayCareModalUI', 'close'], ['ruinsPuzzleModalUI', 'close'], ['boxManagementUI', 'close'], ['townMapUI', 'close'],
    ['deptStoreElevatorUI', 'close'], ['radioTowerQuizUI', 'close'], ['missionLogUI', 'hide'], ['partyUI', 'hide'],
    ['bagUI', 'hide'],
  ];
  it.each(modals)('menu button with %s open calls its %s and opens no Start Menu', (name, method) => {
    const g = boot();
    const modal: any = (g.registry as any)[name] ?? (g as any)[name];
    vi.spyOn(modal, 'isOpen').mockReturnValue(true);
    const close = vi.spyOn(modal, method).mockImplementation(() => {});
    click('#start-menu-btn');
    expect(close).toHaveBeenCalledOnce();
    expect(g.registry.startMenuUI.isOpen()).toBe(false);
  });

  it('menu button closes an open station screen and opens no Start Menu', () => {
    const g = boot();
    const close = vi.spyOn(g.registry, 'closeStationModal').mockReturnValue(true);
    click('#start-menu-btn');
    expect(close).toHaveBeenCalledOnce();
    expect(g.registry.startMenuUI.isOpen()).toBe(false);
  });

  it('menu button and keys: opens and closes the Start Menu, ignores keys in a cutscene', () => {
    const g = boot();
    click('#start-menu-btn');
    expect(g.registry.startMenuUI.isOpen()).toBe(true);
    press('Escape');
    expect(g.registry.startMenuUI.isOpen()).toBe(false);
    g.state.locked = true;
    press('Escape');
    expect(g.registry.startMenuUI.isOpen()).toBe(false);
    g.state.locked = false;
    press('Escape');
    expect(g.registry.startMenuUI.isOpen()).toBe(true);
    g.state.gameState = 'BATTLE';
    press('ShiftLeft', 'Shift');
    expect(g.battleHUD.triggerSpeedToggle).toHaveBeenCalledOnce();
  });

  it('battle and text speed cycles, and title-screen options', () => {
    const g = boot();
    for (const speed of [2, 3, 1]) {
      expect(g.settings.cycleBattleSpeed()).toBe(speed);
      expect(g.battleRenderer.setSpeedMultiplier).toHaveBeenLastCalledWith(speed);
      expect(g.battleHUD.setSpeedMultiplier).toHaveBeenLastCalledWith(speed);
    }
    for (const speed of ['FAST', 'INSTANT', 'SLOW', 'MID']) {
      expect(g.settings.cycleTextSpeed()).toBe(speed);
      expect(g.battleHUD.setTextSpeed).toHaveBeenLastCalledWith(speed);
    }
    g.save.mockClear();
    g.settings.applyOptions({
      ...g.gameOptions, bgmVolume: 0.2, soundVolume: 0.3, playerSpeedDefault: 3, battleSpeedMultiplier: 2,
      textSpeed: 'FAST', crtScanlines: true, gbcPalette: 'VIBRANT', chiptuneMode: true,
    });
    expect(g.audioManager.setBgmVolume).toHaveBeenCalledWith(0.2);
    expect(g.audioManager.setSfxVolume).toHaveBeenCalledWith(0.3);
    expect(g.audioManager.setChiptuneMode).toHaveBeenCalledWith(true);
    expect(g.display.setCrtScanlines).toHaveBeenCalledWith(true);
    expect(g.display.setPalette).toHaveBeenCalledWith('VIBRANT');
    expect([g.gameClock.playerSpeed, g.gameClock.battleSpeed]).toEqual([3, 2]);
    expect(g.save).toHaveBeenCalled();
  });

  it('A button handler: NPC ahead, across a counter, else the faced tile; nothing while busy', () => {
    const state = { gameState: 'OVERWORLD' as 'TITLE' | 'OVERWORLD' | 'BATTLE', locked: false, dialogue: false };
    const player: any = { x: 5, y: 5, direction: 'UP', isMoving: false };
    const openDialogue = vi.fn();
    let npcs: any[] = [];
    const field = vi.spyOn(FieldObstacleDispatcher, 'handleFieldAndBgInteraction').mockReturnValue(true);
    const map: any = { id: 'test_map' };
    const interact = createInteractHandler({
      getGameState: () => state.gameState, isCutsceneLocked: () => state.locked, player,
      mapManager: { getCurrentMap: () => map } as any, overworldHUD: { isDialogueOpen: () => state.dialogue } as any,
      populateWorldNpcs: () => npcs,
      getNpcInteractionContext: () => ({ openDialogue, player, storyFlags: new Set(), defeatedTrainers: new Set(),
        getOppositeDirection: () => 'DOWN' }) as any,
      getFieldObstacleContext: () => ({}) as any,
    });
    const npc = (y: number, extra: object = {}) => ({ id: 'test_npc', x: 5, y, direction: 'DOWN', pages: ['HI'], ...extra });

    for (const npcAt of [npc(4), npc(3, { talkAcrossCounter: true })]) {
      npcs = [npcAt];
      openDialogue.mockClear();
      interact();
      expect(openDialogue).toHaveBeenCalledOnce();
    }
    expect(field).not.toHaveBeenCalled();
    npcs = [npc(3)];
    interact();
    expect(field).toHaveBeenLastCalledWith({}, map, 5, 4);

    field.mockClear();
    for (const busy of [() => (state.gameState = 'BATTLE'), () => (state.locked = true), () => (player.isMoving = true), () => (state.dialogue = true)]) {
      Object.assign(state, { gameState: 'OVERWORLD', locked: false, dialogue: false });
      player.isMoving = false;
      busy();
      interact();
    }
    expect(field).not.toHaveBeenCalled();
  });
});
