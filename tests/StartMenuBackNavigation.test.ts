import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MockDocument, MockElement } from './helpers/MockDomEnv';
import { OverworldModalRegistry } from '../src/ui/OverworldModalRegistry';
import { mountOverworldHud, bindOverworldKeys } from '../src/ui/overworldHudBoot';
import { PartyManagementUI } from '../src/ui/PartyManagementUI';
import { BagAndMartUI } from '../src/ui/BagAndMartUI';
import { MissionLogUI } from '../src/ui/MissionLogUI';
import { MissionManager } from '../src/world/MissionManager';
import type { PokemonInstance } from '../src/types/game';

function createSampleMon(): PokemonInstance {
  return {
    uid: 'mon-1',
    speciesId: 'cyndaquil',
    nickname: 'CYNDAQUIL',
    level: 10,
    currentHp: 30,
    stats: { hp: 30, atk: 18, def: 15, spAtk: 20, spDef: 16, speed: 20 },
    moves: [{ moveId: 'tackle', pp: 35, maxPp: 35 }],
    exp: 500,
    status: 'OK',
    ivs: { hp: 10, atk: 10, def: 10, spAtk: 10, spDef: 10, speed: 10 },
    evs: { hp: 0, atk: 0, def: 0, spAtk: 0, spDef: 0, speed: 0 },
    types: ['fire'],
    ability: 'blaze',
    gender: 'male',
    isShiny: false,
    happiness: 70,
  } as unknown as PokemonInstance;
}

describe('StartMenu Back Navigation — every real entry returns to Start Menu with Escape, X, Backspace & back button', () => {
  let doc: MockDocument;
  let windowListeners: Map<string, Set<Function>>;
  let dispatchWindowKey: (key: string, code: string) => void;

  const setupGameUi = (storyFlagList: string[] = ['has_map_card', 'has_radio_card']) => {
    windowListeners = new Map();
    const mockWindow = {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: (event: string, fn: Function) => {
        if (!windowListeners.has(event)) windowListeners.set(event, new Set());
        windowListeners.get(event)!.add(fn);
      },
      removeEventListener: (event: string, fn: Function) => {
        windowListeners.get(event)?.delete(fn);
      },
      dispatchEvent: () => true,
    };
    (global as any).window = mockWindow;

    dispatchWindowKey = (key: string, code: string) => {
      const evt = {
        key,
        code,
        shiftKey: false,
        repeat: false,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {},
      };
      const fns = Array.from(windowListeners.get('keydown') || []);
      for (const fn of fns) {
        fn(evt);
      }
    };

    doc = new MockDocument();
    const origCreateElement = doc.createElement.bind(doc);
    doc.createElement = (tag: string) => {
      const el = origCreateElement(tag) as any;
      if (!el.dataset) el.dataset = {};
      return el;
    };
    (global as any).document = doc;

    const modalContainer = new MockElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);
    doc.register(modalContainer);

    const hudContainer = new MockElement('div');
    hudContainer.id = 'overworld-hud-container';
    doc.body.appendChild(hudContainer);
    doc.register(hudContainer);

    const party = [createSampleMon()];
    const inventory = {
      money: 5000,
      badges: ['zephyr'],
      items: { potion: 3 },
      balls: { pokeball: 5 },
      tms: ['tm01'],
      berries: {},
      keyItems: ['pokegear'],
    };
    const storyFlags = new Set(storyFlagList);
    const missionManager = new MissionManager();
    const saveCurrentGame = vi.fn().mockResolvedValue(undefined);

    const partyUI = new PartyManagementUI('modal-container', party, vi.fn(), inventory);
    const bagUI = new BagAndMartUI('modal-container', inventory, party, vi.fn());
    const missionLogUI = new MissionLogUI('modal-container', missionManager);

    let overworldHUD: any;
    const modalRegistry = new OverworldModalRegistry({
      containerId: 'modal-container',
      dayCareManager: {},
      bugContestManager: {
        getTopLeaderboard: () => [],
        getPersonalBestRecord: () => null,
      },
      stadiumArenaManager: {},
      audioManager: {
        isMuted: () => false,
        getBgmVolume: () => 0.8,
        getSfxVolume: () => 0.8,
        isChiptuneMode: () => false,
        toggleMute: () => false,
        setBgmVolume: vi.fn(),
        setSfxVolume: vi.fn(),
        setChiptuneMode: vi.fn(),
      },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      gameOptions: { textSpeed: 'MID', touchControlStyle: 'DPAD', expShare: 'CAPPED', autoHm: true },
      displayThemeManager: {
        isCrtEnabled: () => false,
        getPalette: () => 'CLASSIC',
        toggleCrtScanlines: () => false,
        setPalette: (p: string) => p,
      },
      mapManager: {
        getCurrentMap: () => ({ id: 'new_bark_town', name: 'New Bark Town' }),
        getEncounterRateMode: () => 'NORMAL',
        setEncounterRateMode: vi.fn(),
        setSurfEnabled: vi.fn(),
      },
      missionManager,
      roamingManager: { getAllRoamers: () => [] },
      inventory,
      playerParty: party,
      storyFlags,
      visitedMaps: new Set(['new_bark_town']),
      seenSpecies: new Set(['cyndaquil']),
      playerName: 'GOLD',
      initialMapId: 'new_bark_town',
      getCaughtSpeciesSet: () => new Set(['cyndaquil']),
      getPlayTimeSeconds: () => 120,
      getOverworldHUD: () => overworldHUD,
      getPartyUI: () => partyUI,
      getBagUI: () => bagUI,
      getMissionLogUI: () => missionLogUI,
      getNamingModalUI: () => null,
      saveCurrentGame,
      launchStadiumChallenge: vi.fn(),
      cyclePlayerSpeed: () => 1,
      cycleBattleSpeed: () => 1,
      setBattleSpeed: vi.fn(),
      cycleTextSpeed: () => 'MID',
      setTextSpeed: vi.fn(),
    });

    const hud = mountOverworldHud({
      gameClock: { playerSpeed: 1, battleSpeed: 1 } as any,
      gameOptions: { textSpeed: 'MID', touchControlStyle: 'DPAD' } as any,
      audioManager: { isMuted: () => false, toggleMute: () => false } as any,
      missionManager,
      roamingManager: { getAllRoamers: () => [] } as any,
      modalRegistry,
      missionLogUI,
      partyUI,
      bagUI,
      initialMapName: 'New Bark Town',
      bootLoadRepairs: [],
      cyclePlayerSpeed: () => 1,
      saveCurrentGame,
      onInteract: vi.fn(),
      onRadarToggle: () => false,
      isModalOpen: () => modalRegistry.isAnyModalOpen(() => 'OVERWORLD'),
    });
    overworldHUD = hud.overworldHUD;
    overworldHUD.setRadioContext(() => ({
      mapId: 'new_bark_town',
      hour: 12,
      weekday: 1,
      date: new Date('2026-12-28T12:00:00Z'),
      flags: storyFlags,
      badgeCount: inventory.badges.length,
      caughtSpecies: new Set(['cyndaquil']),
      save: () => void saveCurrentGame(),
    }));
    overworldHUD.show();

    bindOverworldKeys({
      getGameState: () => 'OVERWORLD',
      isCutsceneLocked: () => false,
      isAnyModalOpen: () => modalRegistry.isAnyModalOpen(() => 'OVERWORLD'),
      battleHUD: { triggerSpeedToggle: vi.fn() } as any,
      overworldHUD,
      modalRegistry,
      missionLogUI,
    });

    return { doc, modalRegistry, startMenuUI: modalRegistry.startMenuUI, partyUI, bagUI, missionLogUI, overworldHUD, townMapUI: modalRegistry.townMapUI, saveCurrentGame, windowListeners };
  };

  afterEach(() => {
    delete (global as any).window;
    delete (global as any).document;
  });

  const BACK_BUTTON_BY_ENTRY: Record<string, { selector: string; expectedLabel: string }> = {
    'start-opt-pokedex': { selector: '#close-pokedex-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-pokemon': { selector: '#close-party-modal-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-bag': { selector: '#close-bag-modal-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-pokegear': { selector: '#town-map-close-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-missions': { selector: '#close-mission-log-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-trainer': { selector: '#close-trainer-card-btn', expectedLabel: 'BACK TO MENU' },
    'start-opt-save': { selector: '#confirm-save-no-btn', expectedLabel: 'NO' },
    'start-opt-settings': { selector: '#close-settings-btn', expectedLabel: 'BACK TO MENU' },
  };

  const CLOSE_METHODS = [
    { name: 'Escape', run: () => dispatchWindowKey('Escape', 'Escape') },
    { name: 'X', run: () => dispatchWindowKey('x', 'KeyX') },
    { name: 'Backspace', run: () => dispatchWindowKey('Backspace', 'Backspace') },
    {
      name: 'back button',
      run: (selector: string) => {
        const btn = doc.querySelector(selector);
        expect(btn, `Expected back button ${selector} to exist`).not.toBeNull();
        btn!.click();
      },
    },
  ];

  // Probe the real entry list from StartMenuUI
  const probeSetup = setupGameUi();
  const realEntryIds = probeSetup.startMenuUI.getMenuItemIds();

  it('covers every real start-menu entry in the back-button table', () => {
    const subScreenIds = realEntryIds.filter((id) => id !== 'start-opt-cancel');
    expect(subScreenIds.length).toBeGreaterThanOrEqual(8);
    expect(subScreenIds.sort()).toEqual(Object.keys(BACK_BUTTON_BY_ENTRY).sort());
  });

  for (const entryId of realEntryIds.filter((id) => id !== 'start-opt-cancel')) {
    const meta = BACK_BUTTON_BY_ENTRY[entryId];
    for (const method of CLOSE_METHODS) {
      it(`${entryId} returns to Start Menu with same cursor via ${method.name}`, () => {
        const { startMenuUI, partyUI, bagUI, missionLogUI, townMapUI, overworldHUD } = setupGameUi();
        startMenuUI.open();
        const entryIdx = startMenuUI.getMenuItemIds().indexOf(entryId);
        expect(entryIdx).toBeGreaterThanOrEqual(0);

        const entryBtn = doc.getElementById(entryId);
        expect(entryBtn).not.toBeNull();
        entryBtn!.click();

        const menuPanel = doc.getElementById('start-menu-panel')!;
        expect(menuPanel.style.display).toBe('none');

        const backBtn = doc.querySelector(meta.selector);
        expect(backBtn, `Back button ${meta.selector} missing for ${entryId}`).not.toBeNull();
        expect(backBtn!.textContent).toContain(meta.expectedLabel);

        method.run(meta.selector);

        // Sub-screens must all be closed
        expect(partyUI.isOpen()).toBe(false);
        expect(bagUI.isOpen()).toBe(false);
        expect(missionLogUI.isOpen()).toBe(false);
        expect(townMapUI.isOpen()).toBe(false);
        expect(overworldHUD.isPokegearOpen()).toBe(false);

        // Start Menu must be reopened with the exact same cursor selected
        expect(menuPanel.style.display).toBe('flex');
        expect(startMenuUI.getCursorIndex()).toBe(entryIdx);
      });
    }
  }

  const POKEGEAR_VARIANTS = [
    {
      name: 'Map Card only (Map panel)',
      flags: ['has_map_card'],
      switchToRadio: null as null | 'button' | 'key',
      expectPanel: 'map' as const,
      backSelector: '#town-map-close-btn',
    },
    {
      name: 'Radio Card only (no Map Card, Radio panel)',
      flags: ['has_radio_card'],
      switchToRadio: null as null | 'button' | 'key',
      expectPanel: 'radio' as const,
      backSelector: '#close-pokegear-btn',
    },
    {
      name: 'Map + Radio Card (Map panel)',
      flags: ['has_map_card', 'has_radio_card'],
      switchToRadio: null as null | 'button' | 'key',
      expectPanel: 'map' as const,
      backSelector: '#town-map-close-btn',
    },
    {
      name: 'Map + Radio Card (switched to Radio via button)',
      flags: ['has_map_card', 'has_radio_card'],
      switchToRadio: 'button' as const,
      expectPanel: 'radio' as const,
      backSelector: '#close-pokegear-btn',
    },
    {
      name: 'Map + Radio Card (switched to Radio via KeyT)',
      flags: ['has_map_card', 'has_radio_card'],
      switchToRadio: 'key' as const,
      expectPanel: 'radio' as const,
      backSelector: '#close-pokegear-btn',
    },
  ];

  for (const variant of POKEGEAR_VARIANTS) {
    for (const method of CLOSE_METHODS) {
      it(`start-opt-pokegear [${variant.name}] returns to Start Menu with same cursor via ${method.name}`, () => {
        const { startMenuUI, overworldHUD, townMapUI, windowListeners } = setupGameUi(variant.flags);
        const baselineKeydownCount = windowListeners.get('keydown')?.size ?? 0;

        startMenuUI.open();
        const entryIdx = startMenuUI.getMenuItemIds().indexOf('start-opt-pokegear');

        doc.getElementById('start-opt-pokegear')!.click();

        if (variant.switchToRadio === 'button') {
          const radioBtn = doc.querySelector('#town-map-radio-btn');
          expect(radioBtn, 'Expected #town-map-radio-btn on Map panel when Radio Card owned').not.toBeNull();
          radioBtn!.click();
        } else if (variant.switchToRadio === 'key') {
          dispatchWindowKey('t', 'KeyT');
        }

        if (variant.expectPanel === 'radio') {
          expect(townMapUI.isOpen()).toBe(false);
          expect(overworldHUD.isPokegearOpen()).toBe(true);
          const radioSection = doc.querySelector('#pokegear-radio');
          expect(radioSection).not.toBeNull();
          expect(radioSection!.style.display).toBe('block');
        } else {
          expect(townMapUI.isOpen()).toBe(true);
          expect(overworldHUD.isPokegearOpen()).toBe(false);
          if (!variant.flags.includes('has_radio_card')) {
            expect(doc.querySelector('#town-map-radio-btn')).toBeNull();
          }
        }

        const backBtn = doc.querySelector(variant.backSelector);
        expect(backBtn).not.toBeNull();
        expect(backBtn!.textContent).toContain('BACK TO MENU');

        method.run(variant.backSelector);

        expect(townMapUI.isOpen()).toBe(false);
        expect(overworldHUD.isPokegearOpen()).toBe(false);
        expect(doc.getElementById('start-menu-panel')!.style.display).toBe('flex');
        expect(startMenuUI.getCursorIndex()).toBe(entryIdx);
        // Radio/Map keydown listeners must be cleaned up on close.
        expect(windowListeners.get('keydown')?.size ?? 0).toBe(baselineKeydownCount);
      });
    }
  }

  it('clicking HUD #start-menu-btn while Pokegear radio panel is open returns to Start Menu with Pokegear selected', () => {
    const { startMenuUI, overworldHUD } = setupGameUi(['has_radio_card']);
    startMenuUI.open();
    const entryIdx = startMenuUI.getMenuItemIds().indexOf('start-opt-pokegear');

    doc.getElementById('start-opt-pokegear')!.click();
    expect(overworldHUD.isPokegearOpen()).toBe(true);

    const hudMenuBtn = doc.querySelector('#start-menu-btn');
    expect(hudMenuBtn).not.toBeNull();
    hudMenuBtn!.click();

    expect(overworldHUD.isPokegearOpen()).toBe(false);
    expect(doc.getElementById('start-menu-panel')!.style.display).toBe('flex');
    expect(startMenuUI.getCursorIndex()).toBe(entryIdx);
  });

  for (const method of CLOSE_METHODS) {
    it(`start-opt-save returns to Start Menu with Save selected without saving via ${method.name}`, () => {
      const { startMenuUI, saveCurrentGame } = setupGameUi();
      startMenuUI.open();
      const entryIdx = startMenuUI.getMenuItemIds().indexOf('start-opt-save');

      doc.getElementById('start-opt-save')!.click();
      const saveModal = doc.getElementById('save-confirm-modal')!;
      expect(saveModal.style.display).toBe('flex');

      const noBtn = doc.querySelector('#confirm-save-no-btn');
      expect(noBtn).not.toBeNull();
      expect(noBtn!.getAttribute('type')).toBe('button');
      expect(noBtn!.getAttribute('aria-label') || '').toMatch(/cancel|back/i);

      method.run('#confirm-save-no-btn');

      expect(saveModal.style.display).toBe('none');
      expect(doc.getElementById('start-menu-panel')!.style.display).toBe('flex');
      expect(startMenuUI.getCursorIndex()).toBe(entryIdx);
      expect(saveCurrentGame).not.toHaveBeenCalled();
    });
  }

  it('CANCEL entry and Escape/X/Backspace on the Start Menu drawer exit to overworld', () => {
    const { startMenuUI } = setupGameUi();
    startMenuUI.open();
    doc.getElementById('start-opt-cancel')!.click();
    expect(startMenuUI.isOpen()).toBe(false);

    for (const [key, code] of [
      ['Escape', 'Escape'],
      ['x', 'KeyX'],
      ['Backspace', 'Backspace'],
    ] as const) {
      startMenuUI.open();
      expect(startMenuUI.isOpen()).toBe(true);
      dispatchWindowKey(key, code);
      expect(startMenuUI.isOpen()).toBe(false);
    }
  });

  it('screens opened outside the Start Menu show CLOSE (not BACK TO MENU) and return to overworld', () => {
    const { startMenuUI, partyUI, bagUI, missionLogUI, townMapUI, overworldHUD } = setupGameUi();

    const cases = [
      {
        name: 'PartyManagementUI',
        open: () => partyUI.open(),
        isOpen: () => partyUI.isOpen(),
        btn: '#close-party-modal-btn',
      },
      {
        name: 'BagAndMartUI (ITEMS)',
        open: () => bagUI.open('ITEMS'),
        isOpen: () => bagUI.isOpen(),
        btn: '#close-bag-modal-btn',
      },
      {
        name: 'BagAndMartUI (MART)',
        open: () => bagUI.openMart('violet_mart'),
        isOpen: () => bagUI.isOpen(),
        btn: '#close-bag-modal-btn',
      },
      {
        name: 'MissionLogUI',
        open: () => missionLogUI.open(),
        isOpen: () => missionLogUI.isOpen(),
        btn: '#close-mission-log-btn',
      },
      {
        name: 'TownMapUI',
        open: () => townMapUI.open('new_bark_town', ['new_bark_town'], []),
        isOpen: () => townMapUI.isOpen(),
        btn: '#town-map-close-btn',
      },
      {
        name: 'OverworldHUD Pokegear',
        open: () => overworldHUD.openPokegear(),
        isOpen: () => overworldHUD.isPokegearOpen(),
        btn: '#close-pokegear-btn',
      },
    ];

    for (const c of cases) {
      expect(startMenuUI.isOpen(), `${c.name}: start menu should be closed before opening`).toBe(false);
      c.open();
      expect(c.isOpen(), `${c.name}: should be open`).toBe(true);
      const backBtn = doc.querySelector(c.btn);
      expect(backBtn, `${c.name}: back button ${c.btn} missing`).not.toBeNull();
      expect(backBtn!.textContent, `${c.name}: should say CLOSE, not BACK TO MENU`).toContain('CLOSE');
      expect(backBtn!.textContent).not.toContain('BACK TO MENU');
      backBtn!.click();
      expect(c.isOpen(), `${c.name}: should close on back button`).toBe(false);
      expect(startMenuUI.isOpen(), `${c.name}: should NOT open Start Menu`).toBe(false);
    }
  });

  it('keeps Backspace and X working as text input inside Pokedex search while Escape exits to menu', () => {
    const { startMenuUI } = setupGameUi();
    startMenuUI.open();
    const entryIdx = startMenuUI.getMenuItemIds().indexOf('start-opt-pokedex');
    doc.getElementById('start-opt-pokedex')!.click();

    const dexModal = doc.getElementById('pokedex-modal')!;
    const searchInput = doc.querySelector('#dex-search-input');
    expect(searchInput).not.toBeNull();
    (doc as any).activeElement = searchInput;

    dispatchWindowKey('x', 'KeyX');
    expect(dexModal.style.display).toBe('flex');
    dispatchWindowKey('Backspace', 'Backspace');
    expect(dexModal.style.display).toBe('flex');

    dispatchWindowKey('Escape', 'Escape');
    expect(dexModal.style.display).toBe('none');
    expect(doc.getElementById('start-menu-panel')!.style.display).toBe('flex');
    expect(startMenuUI.getCursorIndex()).toBe(entryIdx);
  });
});
