/**
 * Every Kanto gym leader, beaten through the real router and NPC, gives exactly the TM its
 * maps__*Gym.asm gives (or none), as shown by the TMs the Bag renders.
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
const originalTms = (gym: string) =>
  [...asm(gym).matchAll(/^\s+(?:verbose)?giveitem\s+(TM_[A-Z_]+)/gm)].map((m) => TM_CODES[m[1]]);

/** The pages of an asm text block as one line each. */
function originalPages(gym: string, label: string): string[] {
  const block = asm(gym).split(`\n${label}:\n`)[1].split(/\bdone\b\n/)[0];
  const pages: string[] = [];
  for (const [, cmd, text] of block.matchAll(/^\s+(text|line|cont|para) "(.*)"$/gm)) {
    if (cmd === 'text' || cmd === 'para') pages.push(text);
    else {
      const last = pages[pages.length - 1].trimEnd();
      // A trailing single hyphen splits a word across two lines; "--" is a dash.
      if (last.endsWith('--')) pages[pages.length - 1] = last + text;
      else pages[pages.length - 1] = last.endsWith('-') ? last.slice(0, -1) + text : `${last} ${text}`;
    }
  }
  return pages.map((p) =>
    p.trim().replace(/#-?MON/g, 'POKéMON').replace(/#/g, 'POKé').replace(/<PLAY_G>|<PLAYER>/g, 'GOLD')
  );
}

const LEADERS = [
  { gym: 'PewterGym', map: 'pewter_gym', npc: 'pewter_gym_brock_0', badge: 'boulder',
    after: ['BrockWinLossText', 'ReceivedBoulderBadgeText', 'BrockBoulderBadgeText'] },
  { gym: 'CeruleanGym', map: 'cerulean_gym', npc: 'cerulean_gym_misty', badge: 'cascade' },
  { gym: 'VermilionGym', map: 'vermilion_gym', npc: 'vermilion_gym_surge', badge: 'thunder',
    after: ['LtSurgeWinLossText', 'ReceivedThunderBadgeText', 'LtSurgeThunderBadgeText'] },
  { gym: 'CeladonGym', map: 'celadon_gym', npc: 'celadon_gym_erika', badge: 'rainbow' },
  { gym: 'FuchsiaGym', map: 'fuchsia_gym', npc: 'fuchsia_gym_janine', badge: 'soul' },
  { gym: 'SaffronGym', map: 'saffron_gym', npc: 'saffron_gym_sabrina', badge: 'marsh' },
  { gym: 'SeafoamGym', map: 'seafoam_gym', npc: 'seafoam_gym_boy_0', badge: 'volcano',
    after: ['BlaineWinLossText', 'ReceivedVolcanoBadgeText', 'BlaineAfterBattleText'] },
  { gym: 'ViridianGym', map: 'viridian_gym', npc: 'viridian_gym_blue_0', badge: 'earth',
    after: ['LeaderBlueWinText', 'Text_ReceivedEarthBadge', 'LeaderBlueAfterText'] },
];

const router = createDefaultNpcInteractionRouter();
const npcsByMap = createNpcsByMap();

/** Talks to the leader twice, winning any battle, and returns the pages shown after the win. */
function beatTwice(leader: (typeof LEADERS)[number], tms: string[]) {
  const inventory: BagInventory = { money: 0, badges: [], balls: {}, berries: {}, items: {}, keyItems: [], tms };
  let battles = 0;
  let won = false;
  const after: string[] = [];
  const ctx = {
    player: { direction: 'UP', x: 0, y: 0 },
    getOppositeDirection: () => 'DOWN',
    playerName: 'GOLD',
    playerParty: [],
    inventory,
    storyFlags: new Set<string>(),
    defeatedTrainers: new Set<string>(),
    mapManager: { getCurrentMap: () => undefined },
    missionManager: { markGoalComplete: vi.fn(), checkStoryFlags: vi.fn() },
    audioManager: { playSfx: vi.fn(), playBattleBgm: vi.fn() },
    openDialogue: (pages: string[], _speaker?: string, done?: () => void) => {
      if (won) after.push(...pages);
      done?.();
    },
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
    buildTrainerTeamInstances: () => [{}],
    triggerBattle: (_foe: unknown, opts: any) => {
      battles++;
      won = true;
      opts.onVictory?.();
      opts.onBattleEnd?.({ winner: 'PLAYER' });
    },
  } as unknown as NpcInteractionContext;
  const npc = npcsByMap[leader.map].find((n) => n.id === leader.npc)!;
  const map = JSON.parse(read(`public/assets/data/maps/${leader.map}.json`));
  router.dispatch(npc, map, ctx);
  const victory = [...after];
  router.dispatch(npc, map, ctx);
  return { inventory, victory, battles };
}

/** Opens the Bag's TM pocket by clicking its tab and returns the TM numbers listed. */
async function bagTms(inventory: BagInventory): Promise<string[]> {
  resetDefaultContainers(mockDoc);
  new BagAndMartUI('modal-container', inventory, [], vi.fn()).open();
  (mockDoc.querySelector('#tab-tms') as MockElement).click();
  await new Promise((r) => setTimeout(r, 0)); // the TM tab renders after its catalog loads
  const content = mockDoc.querySelector('#bag-content') as MockElement;
  return [...new Set([...content.innerHTML.matchAll(/TM\d\d/g)].map((m) => m[0]))].sort();
}

describe('Kanto gym rewards match the original gym scripts', () => {
  it('has TM19 from Erika, TM06 from Janine and nothing else in the original', () => {
    expect(LEADERS.map((l) => originalTms(l.gym))).toEqual([[], [], [], ['TM19'], ['TM06'], [], [], []]);
  });

  it.each(LEADERS)('$gym', async (leader) => {
    const { inventory, victory, battles } = beatTwice(leader, []);
    expect(battles).toBe(1);
    expect(inventory.badges).toEqual([leader.badge]);
    expect(inventory.tms).toEqual(originalTms(leader.gym));
    expect(await bagTms(inventory)).toEqual(originalTms(leader.gym));
    // Compared as running text: our wider dialogue box groups the original pages differently.
    if (leader.after) {
      expect(victory.join(' ')).toBe(leader.after.flatMap((label) => originalPages(leader.gym, label)).join(' '));
    }
  });

  it.each(LEADERS)('$gym keeps the TMs an old save already owns', async (leader) => {
    const owned = ['TM03', 'TM25', 'TM26', 'TM29', 'TM34', 'TM38'];
    const { inventory } = beatTwice(leader, [...owned]);
    const expected = [...owned, ...originalTms(leader.gym)];
    expect(inventory.tms).toEqual(expected);
    expect(await bagTms(inventory)).toEqual([...expected].sort());
  });
});
