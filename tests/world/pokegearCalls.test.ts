import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { pickPokegearCall, BOX_FULL_FLAG } from '../../src/world/PokegearCalls';
import { SWARM_CALLERS } from '../../src/world/swarms';
import { CAUGHT_POKERUS_FLAG } from '../../src/core/pokerus';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import {
  OverworldWarpAndMapTransitionController,
  type OverworldTransitionContext,
} from '../../src/world/OverworldWarpAndMapTransitionController';
import type { MapData, WarpEvent } from '../../src/types/game';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

const call = (flags: string[], activeBoxCount = 0) => pickPokegearCall({ storyFlags: new Set(flags), activeBoxCount });

describe('Pokégear story calls', () => {
  it('Elm calls after Falkner until the aide has delivered the egg', () => {
    expect(call([])).toBeNull();
    expect(call(['falkner_defeated'])?.flag).toBe('ELM_CALLED_EGG_AIDE');
    expect(call(['falkner_defeated', 'ELM_CALLED_EGG_AIDE'])).toBeNull();
    expect(call(['falkner_defeated', 'togepi_egg_received'])).toBeNull();
  });
  it('Elm warns about the Radio Tower after Pryce, but not once it is resolved (legacy-safe)', () => {
    const base = ['falkner_defeated', 'togepi_egg_received', 'pryce_defeated'];
    expect(call(base)?.flag).toBe('ELM_CALLED_RADIO_TOWER');
    expect(call([...base, 'ELM_CALLED_RADIO_TOWER'])).toBeNull();
    expect(call([...base, 'fake_director_defeated'])).toBeNull();
    expect(call([...base, 'radio_tower_liberated'])).toBeNull();
  });
  it('Bill calls only when registered and the active box is full, once per fill', () => {
    expect(call(['PHONE_BILL'], 19)).toBeNull();
    expect(call([], 20)).toBeNull();
    expect(call(['PHONE_BILL'], 20)?.flag).toBe(BOX_FULL_FLAG);
    expect(call(['PHONE_BILL', BOX_FULL_FLAG], 20)).toBeNull();
  });
});

describe('Pokégear calls use the player name', () => {
  let doc: MockDocument;

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const elmCallCases = [
    {
      name: 'ELM_CALLED_EGG_AIDE',
      flags: ['falkner_defeated'],
      isOutdoors: true,
      prevMapId: 'violet_city',
      expectsName: true,
    },
    {
      name: 'ELM_CALLED_RADIO_TOWER',
      flags: ['falkner_defeated', 'togepi_egg_received', 'pryce_defeated'],
      isOutdoors: true,
      prevMapId: 'mahogany_town',
      expectsName: true,
    },
    {
      name: 'ELM_CALLED_POKERUS',
      flags: [CAUGHT_POKERUS_FLAG],
      isOutdoors: true,
      prevMapId: 'route_29',
      expectsName: true,
    },
    {
      name: 'ELM_CALLED_ABOUT_THEFT',
      flags: ['HAS_MYSTERY_EGG'],
      isOutdoors: true,
      prevMapId: 'mr_pokemons_house',
      expectsName: true,
    },
    {
      name: 'ELM_CALLED_MASTER_BALL',
      flags: ['has_rising_badge'],
      isOutdoors: true,
      prevMapId: 'blackthorn_city',
      expectsName: true,
    },
  ] as const;

  const makeHudAndTransition = (
    playerName: string,
    flags: string[],
    prevMapId: string,
    isOutdoors: boolean
  ) => {
    const hud = new OverworldHUD('overworld-hud-container', {});
    const storyFlags = new Set(flags);
    const currentMap: MapData = {
      id: prevMapId,
      name: prevMapId,
      width: 10,
      height: 10,
      collisionGrid: Array.from({ length: 10 }, () => Array(10).fill(0)),
      warps: [],
      bgEvents: [],
    } as unknown as MapData;
    const targetMap: MapData = {
      id: 'route_30',
      name: 'Route 30',
      width: 10,
      height: 10,
      collisionGrid: Array.from({ length: 10 }, () => Array(10).fill(0)),
      warps: [],
      bgEvents: [],
    } as unknown as MapData;
    const warp: WarpEvent = {
      x: 5,
      y: 5,
      targetMapId: targetMap.id,
      targetX: 5,
      targetY: 5,
    };

    let transitionDone: Promise<void> = Promise.resolve();
    const ctx = {
      mapManager: {
        getCurrentMap: () => currentMap,
        getMap: () => targetMap,
        setCurrentMap: () => targetMap,
        ensureZoneAndConnectionsLoaded: async () => targetMap,
        resolveWarpTransition: () => ({
          targetMapId: targetMap.id,
          landingX: 5,
          landingY: 5,
          soundCue: 'DOOR',
          fadeDurationMs: 0,
          direction: 'DOWN',
        }),
        evictDistantMaps: () => {},
        getProtectedMapIds: () => new Set([targetMap.id]),
        isCurrentMapOutdoor: () => isOutdoors,
      },
      overworldRenderer: {
        playDoorwayFade: (cb: () => Promise<void>) => {
          transitionDone = cb();
          return transitionDone;
        },
        ensureMapTilesLoaded: async () => {},
        renderMap: () => {},
        evictDistantTileTextures: () => {},
      },
      overworldItemManager: {
        syncMapItems: () => {},
        getActiveItemBalls: () => [],
        getFruitTreesForMap: () => [],
        getHarvestedTreeIds: () => [],
      },
      missionManager: { registerMapEntry: () => {} },
      storyFlags,
      defeatedTrainers: new Set<string>(),
      playerParty: [],
      player: { x: 5, y: 5, targetX: 5, targetY: 5, renderX: 5, renderY: 5, direction: 'DOWN', isMoving: false, progress: 0 },
      activeNpcCache: { evictMapsNotIn: () => {}, invalidate: () => {}, invalidateMap: () => {} },
      npcsByMap: {},
      roamingManager: { getActiveRoamerOnRoute: () => null },
      boxManager: { getCurrentBox: () => ({ pokemon: [] }) },
      overworldHUD: hud,
      isCutsceneLocked: () => false,
      visitedMaps: new Set<string>(),
      saveCurrentGame: () => {},
      detectChosenStarterSpecies: () => 'cyndaquil',
      getLastVisitedPokecenter: () => ({ mapId: 'new_bark_town', x: 13, y: 6 }),
      setLastVisitedPokecenter: () => {},
      lookupMap: () => targetMap,
      getActiveMapNpcs: () => [],
      eventBus: { emit: () => {} },
      triggerAzaleaRivalAmbush: () => {},
      playerName,
      inventory: { money: 0, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [] },
      audioManager: { playMapBgm: () => {} },
      setCutsceneLocked: () => {},
    } as unknown as OverworldTransitionContext;

    return { hud, storyFlags, ctx, warp, waitForTransition: () => transitionDone };
  };

  const readAllDialoguePages = (hud: OverworldHUD): { speaker: string; pages: string[] } => {
    const speakerEl = doc.getElementById('dialogue-speaker') as MockElement;
    const textEl = doc.getElementById('dialogue-text') as MockElement;
    const speaker = speakerEl?.innerText ?? '';
    const pages: string[] = [];
    for (let i = 0; i < 20 && hud.isDialogueOpen(); i++) {
      pages.push(textEl?.innerText ?? '');
      hud.advanceDialogue();
    }
    return { speaker, pages };
  };

  it.each(elmCallCases)('$name greets the player by name through the Pokégear dialogue', async (tc) => {
    const { hud, storyFlags, ctx, warp, waitForTransition } = makeHudAndTransition('LYRA', [...tc.flags], tc.prevMapId, tc.isOutdoors);
    OverworldWarpAndMapTransitionController.executeWarpTransition(ctx, warp);
    await waitForTransition();
    await Promise.resolve();

    expect(storyFlags.has(tc.name)).toBe(true);
    const { speaker, pages } = readAllDialoguePages(hud);
    expect(speaker).toContain('PROF. ELM');
    expect(pages.join('\n')).toContain('LYRA');
    expect(pages.join('\n')).not.toMatch(/\bGOLD\b/);
  });

  it('falls back to GOLD when playerName is empty or omitted', () => {
    const cases: string[][] = [
      ['falkner_defeated'],
      ['falkner_defeated', 'togepi_egg_received', 'pryce_defeated'],
      [CAUGHT_POKERUS_FLAG],
    ];
    for (const flags of cases) {
      const c = pickPokegearCall({ storyFlags: new Set(flags), isOutdoors: true, playerName: '' });
      expect(c).not.toBeNull();
      expect(c!.pages.join('\n')).toContain('GOLD');
    }
  });

  it.each(SWARM_CALLERS)('swarm caller $npcId uses the player name when ringing', (caller) => {
    const origIdx = SWARM_CALLERS.findIndex((s) => s.npcId === caller.npcId);
    const rolls = [0, (origIdx + 0.01) / SWARM_CALLERS.length, 0];
    const c = pickPokegearCall({
      storyFlags: new Set([caller.phoneFlag]),
      currentMapId: 'new_bark_town',
      playerName: 'KRIS',
      rng: () => rolls.shift() ?? 0,
      today: new Date(2026, 11, 25),
    });
    expect(c).not.toBeNull();
    expect(c!.speaker).toBe(caller.phoneSpeaker);
    if (caller.npcId !== 'bug_catcher_arnie') {
      expect(c!.pages.join('\n')).toContain('KRIS');
      expect(c!.pages.join('\n')).not.toMatch(/\bGOLD\b/);
    }
  });
});
