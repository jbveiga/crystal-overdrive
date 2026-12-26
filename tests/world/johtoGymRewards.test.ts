/**
 * Every Johto gym leader, beaten through the real router and NPC, gives the exact badge and TM
 * its maps__*Gym.asm (and maps__DragonShrine.asm for Rising Badge) gives, exactly once,
 * as shown by the TMs the Bag renders.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MockDocument, MockElement, resetDefaultContainers } from '../helpers/MockDomEnv';

const mockDoc = new MockDocument();
(globalThis as any).document = mockDoc;
(globalThis as any).window = { addEventListener: () => {}, removeEventListener: () => {} };

import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const ROOT = path.resolve(__dirname, '../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const asm = (gym: string) => read(`scripts/pokecrystal_raw/maps__${gym}.asm`);

const TM_CODES: Record<string, string> = {};
for (const m of read('tests/world/giveitemMapScriptParity.test.ts').matchAll(/^ {2}(TM_[A-Z_]+): 'tm(\d\d)'/gm)) {
  TM_CODES[m[1]] = `TM${m[2]}`;
}

const originalBadge = (asmName: string) => {
  const m = asm(asmName).match(/^\s+setflag\s+ENGINE_([A-Z]+)BADGE$/m);
  return m ? m[1].toLowerCase() : null;
};

const originalTms = (asmName: string) =>
  [...asm(asmName).matchAll(/^\s+(?:verbose)?giveitem\s+(TM_[A-Z_]+)/gm)].map((m) => TM_CODES[m[1]]);

const JOHTO_LEADERS = [
  { gym: 'VioletGym', map: 'violet_gym', npc: 'falkner', badgeAsm: 'VioletGym', preFlags: [] as string[], talksAfterWin: 0 },
  { gym: 'AzaleaGym', map: 'azalea_gym', npc: 'bugsy', badgeAsm: 'AzaleaGym', preFlags: [] as string[], talksAfterWin: 0 },
  { gym: 'GoldenrodGym', map: 'goldenrod_gym', npc: 'whitney', badgeAsm: 'GoldenrodGym', preFlags: [] as string[], talksAfterWin: 2 },
  { gym: 'EcruteakGym', map: 'ecruteak_gym', npc: 'morty', badgeAsm: 'EcruteakGym', preFlags: ['beasts_awakened'], talksAfterWin: 0 },
  { gym: 'CianwoodGym', map: 'cianwood_gym', npc: 'leader_chuck', badgeAsm: 'CianwoodGym', preFlags: [] as string[], talksAfterWin: 0 },
  { gym: 'OlivineGym', map: 'olivine_gym', npc: 'leader_jasmine', badgeAsm: 'OlivineGym', preFlags: ['amphy_cured'], talksAfterWin: 0 },
  { gym: 'MahoganyGym', map: 'mahogany_gym', npc: 'mahogany_gym_pryce_0', badgeAsm: 'MahoganyGym', preFlags: [] as string[], talksAfterWin: 0 },
  { gym: 'BlackthornGym1F', map: 'blackthorn_gym_1f', npc: 'blackthorn_gym_1f_clair_0', badgeAsm: 'DragonShrine', preFlags: [] as string[], talksAfterWin: 0 },
];

const router = createDefaultNpcInteractionRouter();
const npcsByMap = createNpcsByMap();

function makeCtx(inventory: BagInventory, storyFlags: Set<string>, after: string[], onBattle: () => void) {
  let won = false;
  return {
    player: { direction: 'UP', x: 0, y: 0 },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    playerParty: [],
    inventory,
    storyFlags,
    defeatedTrainers: new Set<string>(),
    mapManager: { getCurrentMap: () => undefined },
    missionManager: { markGoalComplete: vi.fn(), checkStoryFlags: vi.fn(), completeMission: vi.fn() },
    audioManager: { playSfx: vi.fn(), playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn() },
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      if (won) after.push(...pages);
      done?.();
    },
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    buildTrainerTeamInstances: () => [{}],
    triggerBattle: (_foe: unknown, opts: any) => {
      onBattle();
      won = true;
      opts.onVictory?.();
      opts.onBattleEnd?.({ winner: 'PLAYER' });
    },
  } as unknown as NpcInteractionContext;
}

/** Opens the Bag's TM pocket by clicking its tab and returns the TM numbers listed. */
async function bagTms(inventory: BagInventory): Promise<string[]> {
  resetDefaultContainers(mockDoc);
  new BagAndMartUI('modal-container', inventory, [], vi.fn()).open();
  (mockDoc.querySelector('#tab-tms') as MockElement).click();
  await new Promise((r) => setTimeout(r, 0));
  const content = mockDoc.querySelector('#bag-content') as MockElement;
  return [...new Set([...content.innerHTML.matchAll(/TM\d\d/g)].map((m) => m[0]))].sort();
}

describe('Johto gym rewards match the original gym scripts', () => {
  it('matches all 8 original Johto gym badges and TMs', () => {
    expect(JOHTO_LEADERS.map((l) => [originalBadge(l.badgeAsm), originalTms(l.gym)])).toEqual([
      ['zephyr', ['TM31']],
      ['hive', ['TM49']],
      ['plain', ['TM45']],
      ['fog', ['TM30']],
      ['storm', ['TM01']],
      ['mineral', ['TM23']],
      ['glacier', ['TM16']],
      ['rising', ['TM24']],
    ]);
  });

  it.each(JOHTO_LEADERS)('$gym grants its badge and TM exactly once through dialogue', async (leader) => {
    const inventory: BagInventory = { money: 0, badges: [], balls: {}, berries: {}, items: {}, keyItems: [], tms: [] };
    const storyFlags = new Set<string>(leader.preFlags);
    const after: string[] = [];
    let battles = 0;
    const ctx = makeCtx(inventory, storyFlags, after, () => {
      battles++;
    });

    const npc = npcsByMap[leader.map].find((n) => n.id === leader.npc)!;
    const map = JSON.parse(read(`public/assets/data/maps/${leader.map}.json`));

    router.dispatch(npc, map, ctx);
    for (let i = 0; i < leader.talksAfterWin; i++) {
      router.dispatch(npc, map, ctx);
    }

    if (leader.gym === 'BlackthornGym1F') {
      // Clair refuses in the gym; Rising Badge and TM24 come from the Dragon Shrine trial.
      const shrineMap = JSON.parse(read('public/assets/data/maps/dragon_shrine.json'));
      const elder = npcsByMap.dragon_shrine.find((n) => n.id === 'dragon_elder')!;
      router.dispatch(elder, shrineMap, ctx);
      const shrineClair = npcsByMap.dragon_shrine.find((n) => n.id === 'dragon_shrine_clair_3');
      if (shrineClair) router.dispatch(shrineClair, shrineMap, ctx);
    }

    const expectedBadge = originalBadge(leader.badgeAsm)!;
    const expectedTms = originalTms(leader.gym);

    expect(battles).toBe(1);
    expect(inventory.badges).toEqual([expectedBadge]);
    expect(inventory.tms).toEqual(expectedTms);
    for (const tm of expectedTms) {
      expect(after.join(' ')).toContain(tm);
    }
    expect(await bagTms(inventory)).toEqual([...expectedTms].sort());

    // Talking again must not duplicate the badge or TM or start a second battle.
    router.dispatch(npc, map, ctx);
    expect(battles).toBe(1);
    expect(inventory.badges).toEqual([expectedBadge]);
    expect(inventory.tms).toEqual(expectedTms);
  });
});
