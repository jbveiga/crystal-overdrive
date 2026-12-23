import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { Direction, MapData } from '../../src/types/game';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import { OverworldItemManager } from '../../src/world/OverworldItemManager';
import { OverworldTrainerSightAndTourController as Items } from '../../src/world/OverworldTrainerSightAndTourController';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

vi.mock('../../src/audio/BattleAudio', () => ({
  BattleAudio: new Proxy({}, { get: () => () => {} }),
}));

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../..', p), 'utf8');
const loadMap = (): MapData => JSON.parse(read('public/assets/data/maps/goldenrod_dept_store_b1f.json'));
const ASM = read('scripts/pokecrystal_raw/maps__GoldenrodDeptStoreB1F.asm');

/** The original's item ball object_events, with the item each script gives. */
const BALLS = [...ASM.matchAll(/object_event\s+(\d+),\s+(\d+),.*OBJECTTYPE_ITEMBALL, 0, (\w+), (EVENT_\w+)/g)].map((m) => ({
  x: Number(m[1]),
  y: Number(m[2]),
  itemId: new RegExp(`${m[3]}:\\s+itemball (\\w+)`).exec(ASM)![1].toLowerCase(),
  eventFlag: m[4],
}));
const NPC_CELLS = [...ASM.matchAll(/object_event\s+(\d+),\s+(\d+),.*OBJECTTYPE_SCRIPT/g)].map((m) => `${m[1]},${m[2]}`);

const BAG: Record<string, { pocket: 'items' | 'balls'; key: string; name: string; label: string }> = {
  ether: { pocket: 'items', key: 'ether', name: 'ETHER', label: 'ITEMS' },
  amulet_coin: { pocket: 'items', key: 'amulet-coin', name: 'AMULET COIN', label: 'ITEMS' },
  burn_heal: { pocket: 'items', key: 'burn-heal', name: 'BURN HEAL', label: 'ITEMS' },
  ultra_ball: { pocket: 'balls', key: 'ultra-ball', name: 'ULTRA BALL', label: 'BALLS' },
};

const SIDES: Array<[number, number, Direction]> = [[0, 1, 'UP'], [0, -1, 'DOWN'], [1, 0, 'LEFT'], [-1, 0, 'RIGHT']];

describe('Goldenrod Dept. Store B1F item balls', () => {
  let keyListeners: Function[];
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];

  beforeEach(() => {
    ({ doc, keyListeners } = installMockDomGlobals());
    resetDefaultContainers(doc);
  });

  it('has exactly the four original item balls', () => {
    expect(BALLS.map((b) => b.itemId)).toEqual(['ether', 'amulet_coin', 'burn_heal', 'ultra_ball']);
    const ours = new OverworldItemManager().getActiveItemBalls('goldenrod_dept_store_b1f');
    expect(ours.map(({ x, y, itemId, eventFlag }) => ({ x, y, itemId, eventFlag }))).toEqual(BALLS);
  });

  it('no game NPC stands on a ball, where the A key would talk to them instead', () => {
    const npcs = createNpcsByMap().goldenrod_dept_store_b1f;
    expect(npcs.length).toBeGreaterThan(0);
    expect(npcs.filter((n) => BALLS.some((b) => b.x === n.x && b.y === n.y))).toEqual([]);
    expect(npcs.filter((n) => n.talkAcrossCounter)).toEqual([]);
  });

  it.each(BALLS)('$itemId at ($x,$y) is picked up once with the A key', (ball) => {
    const map = loadMap();
    const [dx, dy, direction] = SIDES.find(([sx, sy]) => {
      const x = ball.x + sx;
      const y = ball.y + sy;
      return map.collisionGrid[y * map.width + x] === 0 && !NPC_CELLS.includes(`${x},${y}`);
    })!;
    const player = { x: ball.x + dx, y: ball.y + dy, direction, isMoving: false } as GridEntity;
    const mapManager = new MapManager();
    mapManager.registerMap(map);
    mapManager.setCurrentMap(map.id);
    const overworldItemManager = new OverworldItemManager();
    const inventory = { balls: {}, items: {}, keyItems: [], tms: [], berries: {} } as any;
    const storyFlags = new Set<string>();
    const shown: string[] = [];
    const removeItemBall = vi.fn();
    const saveCurrentGame = vi.fn();
    const hud: OverworldHUD = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedCycle: () => {},
      onInteract: () => {
        const d = GridPhysics.getDirectionDelta(player.direction);
        FieldObstacleDispatcher.handleFieldAndBgInteraction(
          {
            playerName: 'GOLD',
            player,
            playerParty: [],
            inventory,
            storyFlags,
            mapManager,
            overworldItemManager,
            addOverworldItemToInventory: (id: string) =>
              Items.addOverworldItemToInventory(id, inventory, storyFlags, { checkStoryFlags: vi.fn() } as any),
            openDialogue: (pages: string[], speaker?: string, onClose?: () => void) => {
              shown.push(...pages);
              hud.openDialogue(pages, speaker, onClose);
            },
            showToast: vi.fn(),
            removeItemBall,
            saveCurrentGame,
            isItemfinderActive: () => false,
          } as any,
          map,
          player.x + d.dx,
          player.y + d.dy
        );
      },
    } as any);
    hud.setTextSpeed('INSTANT');
    hud.show();
    const pressA = () => {
      for (const l of [...keyListeners]) l({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {}, stopPropagation: () => {} });
    };
    const close = () => {
      for (let i = 0; i < 10 && hud.isDialogueOpen(); i++) pressA();
      expect(hud.isDialogueOpen()).toBe(false);
    };
    const bag = BAG[ball.itemId];
    expect(overworldItemManager.isSolidObstacle(map.id, ball.x, ball.y)).toBe(true);

    pressA();
    close();

    expect(shown).toEqual([`GOLD found ${bag.name}!`, `GOLD put the ${bag.name} in the ${bag.label} POCKET.`]);
    expect(inventory[bag.pocket]).toEqual({ [bag.key]: 1 });
    expect(storyFlags.has(ball.eventFlag)).toBe(true);
    expect(removeItemBall).toHaveBeenCalledWith(ball.eventFlag);
    expect(saveCurrentGame).toHaveBeenCalled();
    expect(overworldItemManager.isSolidObstacle(map.id, ball.x, ball.y)).toBe(false);

    pressA();
    close();
    expect(inventory[bag.pocket]).toEqual({ [bag.key]: 1 });
  });
});
