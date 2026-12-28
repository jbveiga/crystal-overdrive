import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createKantoCeruleanNpcs } from '../../src/world/npcs/kantoCeruleanNpcs';
import { walkOffThenRemove } from '../../src/world/CutsceneWalkOff';
import {
  handleRoute25MistyDateStep,
  MISTY_DATE_VARIANTS,
  ROUTE25_MISTY_ID,
  ROUTE25_BOYFRIEND_ID,
  MISTY_MET_FLAG,
} from '../../src/world/Route25MistyDate';
import type { GridEntity } from '../../src/world/GridPhysics';

/**
 * Table of cutscene actors that LEAVE in the original: they walk (applymovement) and only then
 * `disappear`. Each row is checked against the original movement data and against our scene.
 */
const ASM = readFileSync('scripts/pokecrystal_raw/maps__Route25.asm', 'utf8');
const GYM_ASM = readFileSync('scripts/pokecrystal_raw/maps__CeruleanGym.asm', 'utf8');

function movement(src: string, label: string): string[] {
  const block = src.split(`${label}:`)[1].split('step_end')[0];
  return [...block.matchAll(/^\s+(?:big_)?step (UP|DOWN|LEFT|RIGHT)/gm)].map((m) => m[1]);
}

const ROWS = [
  { name: 'Route 25 date 1', y: 6, boyfriend: 'Route25MistysDateLeavesMovement1', approach: 'Route25MistyApproachesPlayerMovement1', leaves: 'Route25MistyLeavesPlayerMovement1' },
  { name: 'Route 25 date 2', y: 7, boyfriend: 'Route25MistysDateLeavesMovement2', approach: 'Route25MistyApproachesPlayerMovement2', leaves: 'Route25MistyLeavesPlayerMovement2' },
];

function mkCtx() {
  const npcsByMap = { route_25: createKantoCeruleanNpcs().route_25.map((n) => ({ ...n })) } as Record<string, GridEntity[]>;
  const seen: Record<string, { x: number; y: number }[]> = {};
  const locks: boolean[] = [];
  let closeDialogue: (() => void) | undefined;
  let dialogueState: { misty?: GridEntity; mistyListed: boolean; boyfriendListed: boolean } | undefined;
  const player = { x: 42, y: 6, direction: 'LEFT', isMoving: false, progress: 0 } as unknown as GridEntity;
  const ctx = {
    npcsByMap,
    storyFlags: new Set<string>(),
    player,
    schedule: (cb: () => void) => {
      for (const n of npcsByMap.route_25) (seen[n.id] ??= []).push({ x: n.x, y: n.y });
      cb();
    },
    setCutsceneLocked: (l: boolean) => locks.push(l),
    overworldHUD: {
      openDialogue: (_p: string[], _s: string, onClose: () => void) => {
        const list = npcsByMap.route_25;
        dialogueState = {
          misty: list.find((n) => n.id === ROUTE25_MISTY_ID),
          mistyListed: list.some((n) => n.id === ROUTE25_MISTY_ID),
          boyfriendListed: list.some((n) => n.id === ROUTE25_BOYFRIEND_ID),
        };
        closeDialogue = onClose;
      },
    },
    saveCurrentGame: () => undefined,
  };
  return { ctx, npcsByMap, seen, locks, player, getDialogue: () => dialogueState, close: () => closeDialogue?.() };
}

const tick = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const route25 = { id: 'route_25' } as never;

describe('Kanto cutscene actors walk before they disappear', () => {
  for (const row of ROWS) {
    describe(row.name, () => {
      it('table matches the original movement data', () => {
        const v = MISTY_DATE_VARIANTS.find((x) => x.y === row.y)!;
        expect(v.boyfriendLeaves).toEqual(movement(ASM, row.boyfriend));
        expect(v.mistyApproaches).toEqual(movement(ASM, row.approach));
        expect(v.mistyLeaves).toEqual([...movement(ASM, row.leaves), ...movement(ASM, 'Route25MistyLeavesMovement')]);
      });

      it('boyfriend runs off, Misty is on the map when she speaks, then she walks LEFT x5 before leaving', async () => {
        const v = MISTY_DATE_VARIANTS.find((x) => x.y === row.y)!;
        const t = mkCtx();
        t.player.y = row.y;
        expect(handleRoute25MistyDateStep({ x: 42, y: row.y }, route25, t.ctx)).toBe(true);
        await tick();
        // Speaker is on the map, next to the player, boyfriend already gone after walking his big_steps.
        const d = t.getDialogue()!;
        expect(d.mistyListed).toBe(true);
        expect(d.misty!.x).toBe(43);
        expect(d.misty!.y).toBe(row.y);
        expect(d.boyfriendListed).toBe(false);
        const bf = t.seen[`${ROUTE25_BOYFRIEND_ID}_cutscene`];
        expect(bf.some((p) => p.x === 46 && p.y === 10 + v.boyfriendLeaves.length)).toBe(true);

        t.close();
        await tick();
        const mistyPath = t.seen[`${ROUTE25_MISTY_ID}_cutscene`];
        const last = mistyPath[mistyPath.length - 1];
        // Original: 2 tiles (up/down + left) then 5 tiles LEFT = 7 tiles from (43, y).
        expect(last.x).toBe(43 - 6);
        expect(t.npcsByMap.route_25.some((n) => n.id.startsWith('route_25_misty'))).toBe(false);
        expect(t.ctx.storyFlags.has(MISTY_MET_FLAG)).toBe(true);
        expect(t.locks[t.locks.length - 1]).toBe(false);
      });
    });
  }

  it('Cerulean Gym grunt runs RIGHT then DOWN (original CeruleanGymGruntRunsOutMovement) before disappearing', async () => {
    expect(movement(GYM_ASM, 'CeruleanGymGruntRunsOutMovement')).toEqual(['RIGHT', 'DOWN']);
    const grunt = createKantoCeruleanNpcs().cerulean_gym.find((n) => n.id === 'cerulean_gym_rocket_grunt')!;
    const npcsByMap = { cerulean_gym: [{ ...grunt }] } as Record<string, GridEntity[]>;
    const walked = await walkOffThenRemove(
      { npcsByMap, storyFlags: new Set(), schedule: (cb) => cb() },
      'cerulean_gym',
      [{ npc: npcsByMap.cerulean_gym[0], steps: ['RIGHT', 'DOWN'] }],
    );
    expect(walked).toEqual([2]);
    expect(npcsByMap.cerulean_gym).toHaveLength(0);
  });
});
