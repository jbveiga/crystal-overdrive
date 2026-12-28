import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import type { Direction } from '../../src/types/game';
import type { GridEntity } from '../../src/world/GridPhysics';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import {
  getJohtoTownServiceInteractions,
  JASMINE_LIGHTHOUSE_LEAVE_STEPS,
} from '../../src/world/interactions/JohtoTownServiceInteractions';
import { StoryCutscenes, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';

function readAsm(name: string): string {
  return readFileSync(`scripts/pokecrystal_raw/${name}`, 'utf8');
}

function extractMovementSteps(asm: string, label: string): Direction[] {
  const after = asm.split(`${label}:`)[1];
  if (!after) throw new Error(`Missing movement label: ${label}`);
  const block = after.split('step_end')[0];
  return [...block.matchAll(/^\s+(?:slow_|big_|fast_jump_)?step (UP|DOWN|LEFT|RIGHT)/gm)].map(
    (m) => m[1] as Direction
  );
}

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

describe('Mid-Johto cutscene actors stay visible while speaking and walk before disappearing', () => {
  describe('Olivine Lighthouse 6F — Jasmine leaves after curing Amphy (maps__OlivineLighthouse6F.asm)', () => {
    const asm = readAsm('maps__OlivineLighthouse6F.asm');

    const variants: Array<{ facing: Direction; label: string; expectedTiles: number }> = [
      { facing: 'UP', label: 'OlivineLighthouseJasmineLeavesUpMovement', expectedTiles: 5 },
      { facing: 'LEFT', label: 'OlivineLighthouseJasmineLeavesUpMovement', expectedTiles: 5 },
      { facing: 'RIGHT', label: 'OlivineLighthouseJasmineLeavesRightMovement', expectedTiles: 6 },
      { facing: 'DOWN', label: 'OlivineLighthouseJasmineLeavesDownMovement', expectedTiles: 8 },
    ];

    it.each(variants)('matches original movement steps for VAR_FACING=$facing', ({ facing, label, expectedTiles }) => {
      const original = extractMovementSteps(asm, label);
      expect(original).toHaveLength(expectedTiles);
      expect(JASMINE_LIGHTHOUSE_LEAVE_STEPS[facing]).toEqual(original);
    });

    it.each(variants)(
      'keeps Jasmine visible during dialogue, then walks $expectedTiles tiles before removal (facing $facing)',
      async ({ facing, expectedTiles }) => {
        const allNpcs = createNpcsByMap();
        const npcsByMap: Record<string, GridEntity[]> = {
          olivine_lighthouse_6f: allNpcs.olivine_lighthouse_6f.map((n) => ({ ...n })),
        };
        const jasmineStart = {
          x: npcsByMap.olivine_lighthouse_6f.find((n) => n.id === 'lighthouse_jasmine')!.x,
          y: npcsByMap.olivine_lighthouse_6f.find((n) => n.id === 'lighthouse_jasmine')!.y,
        };

        const seenPositions: Array<{ x: number; y: number }> = [];
        const locks: boolean[] = [];
        const storyFlags = new Set<string>(['has_secret_potion']);
        let closeDialogue: (() => void) | undefined;
        let jasmineVisibleAtDialogue = false;
        let amphyCuredAtDialogue = false;

        const handler = getJohtoTownServiceInteractions().find((r) =>
          r.actions?.includes('AMPHY_EVENT')
        )!.handler;

        const ctx: any = {
          playerName: 'GOLD',
          player: { x: 8, y: 9, direction: facing, isMoving: false, progress: 0 },
          storyFlags,
          inventory: { keyItems: ['SecretPotion'], items: { secretpotion: 1 } },
          npcsByMap,
          gameClock: { playerSpeed: 1 },
          audioManager: { playSfx: () => {} },
          setCutsceneLocked: (locked: boolean) => locks.push(locked),
          schedule: (cb: () => void) => {
            const walker = npcsByMap.olivine_lighthouse_6f.find(
              (n) => n.id === 'lighthouse_jasmine_cutscene'
            );
            if (walker) seenPositions.push({ x: walker.x, y: walker.y });
            cb();
          },
          openDialogue: (_pages: string[], _speaker: string, onClose?: () => void) => {
            const listed = npcsByMap.olivine_lighthouse_6f.some(
              (n) => n.id === 'lighthouse_jasmine'
            );
            jasmineVisibleAtDialogue = listed && isNpcActiveForStoryFlags('lighthouse_jasmine', storyFlags);
            amphyCuredAtDialogue = storyFlags.has('amphy_cured');
            closeDialogue = onClose;
          },
          saveCurrentGame: () => {},
          showToast: () => {},
        };

        const jasmineNpc = npcsByMap.olivine_lighthouse_6f.find(
          (n) => n.id === 'lighthouse_jasmine'
        )!;
        expect(handler(jasmineNpc, { id: 'olivine_lighthouse_6f' } as any, ctx)).toBe(true);

        // Speaker is present and visible during the entire curing dialogue.
        expect(jasmineVisibleAtDialogue).toBe(true);
        expect(amphyCuredAtDialogue).toBe(false);

        // Closing dialogue sets flags, walks Jasmine's exact original path, then removes her.
        closeDialogue?.();
        await flush();

        expect(storyFlags.has('amphy_cured')).toBe(true);
        expect(storyFlags.has('EVENT_JASMINE_RETURNED_TO_GYM')).toBe(true);
        expect(seenPositions).toHaveLength(expectedTiles);

        const last = seenPositions[seenPositions.length - 1];
        const steps = JASMINE_LIGHTHOUSE_LEAVE_STEPS[facing];
        const dx = steps.filter((d) => d === 'RIGHT').length - steps.filter((d) => d === 'LEFT').length;
        const dy = steps.filter((d) => d === 'DOWN').length - steps.filter((d) => d === 'UP').length;
        expect(last).toEqual({ x: jasmineStart.x + dx, y: jasmineStart.y + dy });

        expect(
          npcsByMap.olivine_lighthouse_6f.some((n) => n.id.startsWith('lighthouse_jasmine'))
        ).toBe(false);
        expect(locks[locks.length - 1]).toBe(false);
      }
    );
  });

  describe('Olivine City — Rival Silver approach & exit (maps__OlivineCity.asm)', () => {
    const asm = readAsm('maps__OlivineCity.asm');

    const variants = [
      {
        name: 'Top (y=12)',
        playerY: 12,
        approachLabel: 'OlivineCityRivalApproachesTopMovement',
        leaveLabel: 'OlivineCityRivalLeavesTopMovement',
      },
      {
        name: 'Bottom (y=13)',
        playerY: 13,
        approachLabel: 'OlivineCityRivalApproachesBottomMovement',
        leaveLabel: 'OlivineCityRivalLeavesBottomMovement',
      },
    ];

    it.each(variants)(
      '$name: Rival walks in, stays visible during dialogue, then walks original exit steps before removal',
      async ({ playerY, approachLabel, leaveLabel }) => {
        const expectedApproach = extractMovementSteps(asm, approachLabel);
        const expectedLeave = extractMovementSteps(asm, leaveLabel);

        const npcsByMap: Record<string, GridEntity[]> = { olivine_city: [] };
        const storyFlags = new Set<string>();
        const path: Array<{ x: number; y: number }> = [];
        let closeDialogue: (() => void) | undefined;
        let visibleDuringDialogue = false;
        let rivalAtDialogue: { x: number; y: number } | undefined;

        const ctx = {
          player: { x: 13, y: playerY, direction: 'DOWN', isMoving: false, progress: 0 },
          storyFlags,
          defeatedTrainers: new Set<string>(),
          playerParty: [],
          npcsByMap,
          gameClock: { playerSpeed: 1, battleSpeed: 1 },
          audioManager: { playBattleBgm: () => {}, restoreOverworldBgm: () => {} },
          overworldRenderer: { showEmotionBubble: () => {} },
          overworldHUD: {
            openDialogue: (_pages: string[], _speaker: string, onClose?: () => void) => {
              const rival = npcsByMap.olivine_city.find((n) => n.id === 'olivine_rival_cutscene');
              visibleDuringDialogue = Boolean(rival);
              if (rival) rivalAtDialogue = { x: rival.x, y: rival.y };
              closeDialogue = onClose;
            },
            showToast: () => {},
          },
          mapManager: {},
          roamingManager: {},
          triggerBattle: () => {},
          buildTrainerTeamInstances: () => [],
          handleTrainerDefeatRewards: () => {},
          saveCurrentGame: () => {},
          setCutsceneLocked: () => {},
          schedule: (cb: () => void) => {
            const rival = npcsByMap.olivine_city.find((n) => n.id === 'olivine_rival_cutscene');
            if (rival) path.push({ x: rival.x, y: rival.y });
            cb();
          },
        } as unknown as StoryCutsceneContext;

        StoryCutscenes.triggerOlivineRivalConfrontation(ctx);
        await flush();

        expect(visibleDuringDialogue).toBe(true);
        expect(path).toHaveLength(expectedApproach.length);
        const startX = 10;
        const startY = 11;
        const approachDx =
          expectedApproach.filter((d) => d === 'RIGHT').length -
          expectedApproach.filter((d) => d === 'LEFT').length;
        const approachDy =
          expectedApproach.filter((d) => d === 'DOWN').length -
          expectedApproach.filter((d) => d === 'UP').length;
        expect(rivalAtDialogue).toEqual({ x: startX + approachDx, y: startY + approachDy });

        closeDialogue?.();
        await flush();

        const leavePath = path.slice(expectedApproach.length);
        expect(leavePath).toHaveLength(expectedLeave.length);
        const leaveDx =
          expectedLeave.filter((d) => d === 'RIGHT').length -
          expectedLeave.filter((d) => d === 'LEFT').length;
        const leaveDy =
          expectedLeave.filter((d) => d === 'DOWN').length -
          expectedLeave.filter((d) => d === 'UP').length;
        expect(leavePath[leavePath.length - 1]).toEqual({
          x: rivalAtDialogue!.x + leaveDx,
          y: rivalAtDialogue!.y + leaveDy,
        });
        expect(npcsByMap.olivine_city.some((n) => n.id === 'olivine_rival_cutscene')).toBe(false);
        expect(storyFlags.has('EVENT_RIVAL_OLIVINE_CITY')).toBe(true);
      }
    );
  });
});
