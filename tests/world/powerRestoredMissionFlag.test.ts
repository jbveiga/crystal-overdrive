import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/game';
import { MissionManager } from '../../src/world/MissionManager';
import { createDefaultMissions } from '../../src/world/missionData';
import { createKantoCeruleanNpcs } from '../../src/world/npcs/kantoCeruleanNpcs';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions/defaultInteractionRouter';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { SaveStateReconciler } from '../../src/core/SaveStateReconciler';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { RoamingManager } from '../../src/world/RoamingManager';
import { BoxManager } from '../../src/world/StorageManager';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import {
  MockDocument,
  createMockContainer,
  installMockDomGlobals,
} from '../helpers/MockDomEnv';

const POWER_PLANT_PATH = path.resolve(__dirname, '../../public/assets/data/maps/power_plant.json');

function loadPowerPlantMap(): MapData {
  return JSON.parse(fs.readFileSync(POWER_PLANT_PATH, 'utf8')) as MapData;
}

describe('power_restored_to_kanto mission flag & backfill', () => {
  let mockDoc: MockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    const installed = installMockDomGlobals();
    mockDoc = installed.doc;
    keyListeners = installed.keyListeners;
  });

  const dispatchKeyDown = (code: string, key: string) => {
    const ev = { code, key, preventDefault: () => {}, stopPropagation: () => {} };
    for (const fn of [...keyListeners]) fn(ev);
  };

  const referencingMissions = createDefaultMissions().filter(
    (m) =>
      m.unlockedAtStoryFlag === 'power_restored_to_kanto' ||
      m.completedAtStoryFlag === 'power_restored_to_kanto' ||
      m.steps.some((s) => s.storyFlag === 'power_restored_to_kanto')
  );

  it('returns the Machine Part via real KeyZ input on power_plant.json and updates MissionLogUI', () => {
    const powerPlant = loadPowerPlantMap();
    const npcsByMap = createKantoCeruleanNpcs();
    const manager = npcsByMap.power_plant.find((n) => n.id === 'power_plant_manager')!;
    expect(manager).toBeDefined();

    // Stand directly south of the manager facing UP, using real map coordinates.
    const player = {
      id: 'player',
      isPlayer: true,
      x: manager.x,
      y: manager.y + 1,
      targetX: manager.x,
      targetY: manager.y + 1,
      renderX: manager.x,
      renderY: manager.y + 1,
      direction: 'UP' as const,
      isMoving: false,
      progress: 0,
      turnDelayTimer: 0,
    };
    expect(powerPlant.collisionGrid[player.y * powerPlant.width + player.x]).toBe(0);

    const storyFlags = new Set<string>(['champion_defeated', 'EVENT_FOUND_MACHINE_PART']);
    const defeatedTrainers = new Set<string>();
    const inventory: any = {
      balls: {},
      items: {},
      berries: {},
      keyItems: ['machine-part'],
      tms: [],
      money: 5000,
      badges: [],
    };
    const missionManager = new MissionManager();
    missionManager.checkStoryFlags(storyFlags);
    expect(missionManager.getMission('M14')?.status).toBe('ACTIVE');
    expect(missionManager.getMission('S20')?.status).toBe('LOCKED');
    expect(missionManager.getMission('S21')?.status).toBe('LOCKED');

    const router = createDefaultNpcInteractionRouter();
    let pendingOnComplete: (() => void) | undefined;
    const ctx: any = {
      playerName: 'GOLD',
      player,
      playerParty: [],
      storyFlags,
      defeatedTrainers,
      inventory,
      missionManager,
      mapManager: { getCurrentMap: () => powerPlant },
      getOppositeDirection: (d: string) =>
        d === 'UP' ? 'DOWN' : d === 'DOWN' ? 'UP' : d === 'LEFT' ? 'RIGHT' : 'LEFT',
      npcsByMap,
      openDialogue: (_pages: string[], _speaker?: string, onComplete?: () => void) => {
        pendingOnComplete = onComplete;
      },
      triggerBattle: () => {},
      saveCurrentGame: () => {},
      showToast: () => {},
      renderMap: () => {},
      syncMapOverworldItems: () => {},
    };

    const hudRoot = createMockContainer('overworld-hud-container', mockDoc);
    const controller = new OverworldTouchAndKeyController({
      rootElement: hudRoot as unknown as HTMLElement,
      isVisible: () => true,
      isDialogueOpen: () => Boolean(pendingOnComplete),
      advanceDialogue: () => {
        const cb = pendingOnComplete;
        pendingOnComplete = undefined;
        cb?.();
      },
      onInteract: () => {
        router.dispatch(manager, powerPlant, ctx);
      },
      getPlayerDirection: () => player.direction,
    });
    controller.initDOM();

    // First KeyZ talks to the Power Plant Manager; second KeyZ finishes his dialogue.
    dispatchKeyDown('KeyZ', 'z');
    expect(pendingOnComplete).toBeTypeOf('function');
    dispatchKeyDown('KeyZ', 'z');

    expect(storyFlags.has('EVENT_RESTORED_POWER_TO_KANTO')).toBe(true);
    expect(storyFlags.has('power_plant_restored')).toBe(true);
    expect(storyFlags.has('power_restored_to_kanto')).toBe(true);
    expect(inventory.keyItems).not.toContain('machine-part');
    expect(inventory.tms).toContain('TM07');

    // Every mission referencing power_restored_to_kanto reacts immediately.
    expect(referencingMissions.map((m) => m.id).sort()).toEqual(['M14', 'S20', 'S21']);
    for (const ref of referencingMissions) {
      const live = missionManager.getMission(ref.id)!;
      if (ref.completedAtStoryFlag === 'power_restored_to_kanto') {
        expect(live.status).toBe('COMPLETED');
        expect(live.steps.every((s) => s.completed)).toBe(true);
      }
      if (ref.unlockedAtStoryFlag === 'power_restored_to_kanto') {
        expect(live.status).toBe('ACTIVE');
      }
    }

    // Verify the real rendered MissionLogUI shows M14 in Completed and S20/S21 in Side.
    createMockContainer('modal-container', mockDoc);
    const logUi = new MissionLogUI('modal-container', missionManager);
    logUi.open('ALL');

    const completedTab = mockDoc.getElementById('mission-tab-completed')!;
    completedTab.click();
    const listPane = mockDoc.getElementById('mission-list-pane')!;
    expect(listPane.innerHTML).toContain('Current Affairs');

    const sideTab = mockDoc.getElementById('mission-tab-side')!;
    sideTab.click();
    expect(listPane.innerHTML).toContain('The Roadblock Snorlax');
    expect(listPane.innerHTML).toContain("The Mimic's Lost Treasure");
    const s20Item = listPane.children.find((c) => c.innerHTML.includes('The Roadblock Snorlax'));
    const s21Item = listPane.children.find((c) => c.innerHTML.includes("The Mimic's Lost Treasure"));
    expect(s20Item?.innerHTML).toContain('ACTIVE');
    expect(s21Item?.innerHTML).toContain('ACTIVE');
    logUi.hide();
  });

  const backfillCases: Array<{
    name: string;
    legacyFlags: string[];
    expectRestored: boolean;
  }> = [
    { name: 'EVENT_RESTORED_POWER_TO_KANTO only', legacyFlags: ['EVENT_RESTORED_POWER_TO_KANTO'], expectRestored: true },
    { name: 'power_plant_restored only', legacyFlags: ['power_plant_restored'], expectRestored: true },
    {
      name: 'both legacy flags',
      legacyFlags: ['EVENT_RESTORED_POWER_TO_KANTO', 'power_plant_restored'],
      expectRestored: true,
    },
    { name: 'neither legacy flag (control)', legacyFlags: [], expectRestored: false },
  ];

  it.each(backfillCases)(
    'backfills power_restored_to_kanto on older save load: $name',
    ({ legacyFlags, expectRestored }) => {
      const oldMissions = new MissionManager();
      oldMissions.checkStoryFlags(new Set(['champion_defeated']));
      const serializedOld = oldMissions.serialize();
      expect(serializedOld.M14.status).toBe('ACTIVE');
      expect(serializedOld.S20.status).toBe('LOCKED');
      expect(serializedOld.S21.status).toBe('LOCKED');

      const missionManager = new MissionManager();
      const storyFlags = new Set<string>();
      SaveStateReconciler.hydrateGameState(
        {
          version: 1,
          timestamp: Date.now(),
          playTimeSeconds: 1000,
          player: {
            name: 'GOLD',
            gender: 'BOY',
            mapId: 'power_plant',
            x: 14,
            y: 11,
            direction: 'UP',
            badges: [],
            money: 1000,
            rivalName: 'SILVER',
          },
          rivalName: 'SILVER',
          party: [],
          inventory: { balls: {}, items: {}, berries: {}, keyItems: [], tms: ['TM07'] },
          defeatedTrainers: [],
          storyFlags: ['champion_defeated', ...legacyFlags],
          seenSpecies: [],
          missions: serializedOld,
        } as any,
        {
          playTimeSeconds: { val: 0 },
          playerName: { val: 'GOLD' },
          playerGender: { val: 'BOY' },
          rivalName: { val: 'SILVER' },
          playerParty: [],
          boxManager: new BoxManager(),
          gameOptions: SaveStateReconciler.createDefaultBootState().gameOptions,
          inventory: SaveStateReconciler.createEmptyBag(),
          defeatedTrainers: new Set<string>(),
          storyFlags,
          seenSpecies: new Set<string>(),
          overworldItemManager: new OverworldItemManager(),
          missionManager,
          gameClock: { playerSpeed: 1, battleSpeed: 1 },
          roamingManager: new RoamingManager(),
        }
      );

      expect(storyFlags.has('power_restored_to_kanto')).toBe(expectRestored);
      expect(missionManager.getMission('M14')?.status).toBe(expectRestored ? 'COMPLETED' : 'ACTIVE');
      expect(missionManager.getMission('S20')?.status).toBe(expectRestored ? 'ACTIVE' : 'LOCKED');
      expect(missionManager.getMission('S21')?.status).toBe(expectRestored ? 'ACTIVE' : 'LOCKED');
    }
  );
});
