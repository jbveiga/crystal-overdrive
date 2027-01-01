import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';
import { createNpcsByMap } from '../../src/world/npcData';
import { OverworldItemfinderAndNpcStepper } from '../../src/world/OverworldItemfinderAndNpcStepper';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';

const root = path.resolve(__dirname, '../..');
const oaksLabAsm = fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw/maps__OaksLab.asm'), 'utf8');
const oaksLabMap: MapData = JSON.parse(
  fs.readFileSync(path.join(root, 'public/assets/data/maps/oaks_lab.json'), 'utf8')
);

const EXPECTED_ASSISTANTS = [
  {
    id: 'oaks_lab_scientist_0',
    x: 1,
    y: 8,
    movementType: 'WALK_LEFT_RIGHT',
    wanderRadius: 1,
    asmMove: 'SPRITEMOVEDATA_WALK_LEFT_RIGHT',
    asmScript: 'OaksAssistant1Script',
    pages: [
      "The PROF's POKéMON TALK radio program isn't aired here in KANTO.",
      "It's a shame--I'd like to hear it.",
    ],
  },
  {
    id: 'oaks_lab_scientist_1',
    x: 8,
    y: 9,
    movementType: 'WALK_UP_DOWN',
    wanderRadius: 1,
    asmMove: 'SPRITEMOVEDATA_WALK_UP_DOWN',
    asmScript: 'OaksAssistant2Script',
    pages: [
      "Thanks to your work on the POKéDEX, the PROF's research is coming along great.",
    ],
  },
  {
    id: 'oaks_lab_scientist_2',
    x: 1,
    y: 4,
    movementType: 'WANDER',
    wanderRadius: 1,
    asmMove: 'SPRITEMOVEDATA_WANDER',
    asmScript: 'OaksAssistant3Script',
    pages: [
      "Don't tell anyone, but PROF.OAK'S POKéMON TALK isn't a live broadcast.",
    ],
  },
] as const;

describe("Oak's Lab assistants parity (maps__OaksLab.asm)", () => {
  const npcs = createNpcsByMap().oaks_lab;

  it.each(EXPECTED_ASSISTANTS)(
    '$id matches original coordinates, movement type, and dialogue',
    (spec) => {
      const asmLine = new RegExp(
        `object_event\\s+${spec.x},\\s+${spec.y},\\s+SPRITE_SCIENTIST,\\s+${spec.asmMove},.*${spec.asmScript}`
      );
      expect(oaksLabAsm).toMatch(asmLine);

      const npc = npcs.find((n) => n.id === spec.id);
      expect(npc).toBeDefined();
      expect(npc!.x).toBe(spec.x);
      expect(npc!.y).toBe(spec.y);
      expect(npc!.movementType).toBe(spec.movementType);
      expect(npc!.wanderRadius).toBe(spec.wanderRadius);
      expect(npc!.wanders).toBe(true);
      expect(npc!.pages).toEqual([...spec.pages]);
    }
  );

  it('oaks_lab_scientist_0 paces horizontally so the (1,7) bookshelf becomes readable', () => {
    const assistant = npcs.find((n) => n.id === 'oaks_lab_scientist_0')!;
    const picked = new Set<string>();
    const origRandom = Math.random;
    try {
      for (const r of [0, 0.99]) {
        Math.random = () => r;
        const dir = OverworldItemfinderAndNpcStepper.pickNpcWanderDirection(assistant);
        expect(dir).not.toBeNull();
        picked.add(dir!);
      }
    } finally {
      Math.random = origRandom;
    }
    expect(picked).toEqual(new Set(['LEFT', 'RIGHT']));

    // Once the assistant steps one tile left to (0,8), (1,8) is free and reads bookshelf (1,7).
    expect(oaksLabMap.collisionGrid[8 * oaksLabMap.width + 0]).toBe(0);
    expect(oaksLabMap.collisionGrid[8 * oaksLabMap.width + 2]).toBe(0);
    assistant.x = 0;
    assistant.y = 8;

    let openedPages: string[] = [];
    const ok = FieldObstacleDispatcher.handleFieldAndBgInteraction(
      {
        player: { x: 1, y: 8, direction: 'UP' } as any,
        mapManager: {
          getCurrentMap: () => oaksLabMap,
          getTileType: (x: number, y: number) => oaksLabMap.collisionGrid[y * oaksLabMap.width + x],
          isWalkable: (x: number, y: number) => oaksLabMap.collisionGrid[y * oaksLabMap.width + x] === 0,
        } as any,
        activeNpcs: npcs,
        storyFlags: new Set<string>(),
        inventory: { bag: {}, badges: [], keyItems: [] } as any,
        party: [],
        overworldItemManager: { checkHiddenItemInteraction: () => null } as any,
        openDialogue: (_speaker: string, pages: string[]) => {
          openedPages = pages;
        },
        openChoiceDialogue: () => {},
        playerName: 'GOLD',
      } as any,
      oaksLabMap,
      1,
      7
    );
    expect(ok).toBe(true);
    expect(openedPages.length).toBeGreaterThan(0);
  });
});
