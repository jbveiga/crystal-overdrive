import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  HAIRCUT_TIERS,
  applyHaircutFriendship,
  rollHaircutTier,
  type HaircutBrother,
  type HaircutTier,
} from '../../src/core/friendship';
import { getGoldenrodUndergroundInteractions } from '../../src/world/interactions/GoldenrodUndergroundInteractions';
import type { NpcInteractionContext } from '../../src/types/gameContext';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');

function parsePercentExpr(expr: string): number {
  const trimmed = expr.trim();
  if (trimmed === '-1') return 255;
  const match = /^(\d+)\s+percent(?:\s*\+\s*(\d+))?$/.exec(trimmed);
  if (!match) throw new Error(`Unsupported percent expression: ${trimmed}`);
  const base = Math.floor((Number(match[1]) * 255) / 100);
  return base + (match[2] ? Number(match[2]) : 0);
}

function parseProbabilities(): Record<HaircutBrother, Array<{ threshold: number; scriptVar: number; label: string }>> {
  const asm = fs.readFileSync(path.join(RAW_DIR, 'data__events__happiness_probabilities.asm'), 'utf8');
  const parseBlock = (header: string) => {
    const start = asm.indexOf(header);
    if (start === -1) throw new Error(`Missing block ${header}`);
    const lines = asm.slice(start).split('\n').slice(1);
    const out: Array<{ threshold: number; scriptVar: number; label: string }> = [];
    for (const line of lines) {
      const m = /^\s*db\s+([^,]+),\s*(\d+),\s*(HAPPINESS_[A-Z0-9]+)/.exec(line);
      if (!m) break;
      out.push({ threshold: parsePercentExpr(m[1]), scriptVar: Number(m[2]), label: m[3] });
    }
    return out;
  };
  return {
    older: parseBlock('HappinessData_OlderHaircutBrother:'),
    younger: parseBlock('HappinessData_YoungerHaircutBrother:'),
  };
}

function parseHappinessChanges(): Record<string, [number, number, number]> {
  const asm = fs.readFileSync(path.join(RAW_DIR, 'data__events__happiness_changes.asm'), 'utf8');
  const labelByComment: Record<string, string> = {
    'Haircut (older brother) 1': 'HAPPINESS_OLDERCUT1',
    'Haircut (older brother) 2': 'HAPPINESS_OLDERCUT2',
    'Haircut (older brother) 3': 'HAPPINESS_OLDERCUT3',
    'Haircut (younger brother) 1': 'HAPPINESS_YOUNGCUT1',
    'Haircut (younger brother) 2': 'HAPPINESS_YOUNGCUT2',
    'Haircut (younger brother) 3': 'HAPPINESS_YOUNGCUT3',
  };
  const out: Record<string, [number, number, number]> = {};
  for (const line of asm.split('\n')) {
    const m = /^\s*db\s+([+-]?\d+),\s*([+-]?\d+),\s*([+-]?\d+)\s*;\s*(.+)$/.exec(line);
    if (!m) continue;
    const key = labelByComment[m[4].trim()];
    if (key) out[key] = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  return out;
}

const EXPECTED_TEXTS: Record<
  HaircutBrother,
  {
    price: number;
    openDays: number[];
    refused: string;
    noMoney: string;
    done: string[];
    ask: string;
    working: string;
    allDone: string;
    offerFirst: string;
  }
> = {
  older: {
    price: 500,
    openDays: [2, 4, 6],
    refused: "Is that right? That's a shame!",
    noMoney: "You'll need more money than that.",
    done: ["I do only one haircut a day. I'm done for today."],
    ask: 'Which POKéMON should I work on?',
    working: 'OK! Watch it become beautiful!',
    allDone: 'There! All done!',
    offerFirst: 'Welcome!',
  },
  younger: {
    price: 300,
    openDays: [0, 3, 5],
    refused: 'No? How disappointing!',
    noMoney: "You're a little short on funds.",
    done: ['I can do only one haircut a day.', "Sorry, but I'm all done for today."],
    ask: 'OK, which POKéMON should I do?',
    working: "OK! I'll make it look cool!",
    allDone: 'There we go! All done!',
    offerFirst: 'Welcome to the POKéMON SALON!',
  },
};

function tierResultText(name: string, tier: HaircutTier): string {
  if (tier === 1) return `${name} looks a little happier.`;
  if (tier === 2) return `${name} looks happy.`;
  return `${name} looks delighted!`;
}

/** Picks an rng float in [0, 1) whose floor(rng * 256) hits the given tier. */
function rngForTier(brother: HaircutBrother, tier: HaircutTier): number {
  const entries = HAIRCUT_TIERS[brother];
  let byte = 0;
  if (tier === 2) byte = entries[0].threshold;
  if (tier === 3) byte = entries[0].threshold + entries[1].threshold;
  return (byte + 0.5) / 256;
}

function makeHarness(options: {
  day: number;
  money: number;
  party: ReturnType<typeof PokemonFactory.create>[];
  choice?: 'YES' | 'NO';
  menuPick?: string | null;
  flags?: string[];
}) {
  const dialogueLog: string[][] = [];
  const choiceLog: string[][] = [];
  const menuLog: { pages: string[]; options: Array<{ label: string; value: string }> }[] = [];
  const saved = vi.fn();

  const ctx = {
    playerName: 'Gold',
    playerParty: options.party,
    inventory: { money: options.money, badges: [], items: {}, balls: {}, tms: [], keyItems: [] },
    storyFlags: new Set<string>(options.flags ?? []),
    gameClock: { getDayOfWeek: () => options.day, getTimeOfDay: () => 'DAY' },
    openDialogue: (pages: string[], _speaker?: string, onComplete?: () => void) => {
      dialogueLog.push(pages);
      onComplete?.();
    },
    openChoiceDialogue: (
      pages: string[],
      _speaker: string | undefined,
      onSelect: (choice: 'YES' | 'NO') => void
    ) => {
      choiceLog.push(pages);
      onSelect(options.choice ?? 'YES');
    },
    openMenuDialogue: (
      pages: string[],
      _speaker: string | undefined,
      menuOptions: Array<{ label: string; value: string }>,
      onSelect: (value: string | null) => void
    ) => {
      menuLog.push({ pages, options: menuOptions });
      onSelect(options.menuPick ?? '0');
    },
    showToast: vi.fn(),
    saveCurrentGame: saved,
  } as unknown as NpcInteractionContext;

  return { ctx, dialogueLog, choiceLog, menuLog, saved };
}

function getHandler(brother: HaircutBrother) {
  const action = brother === 'older' ? 'OLDER_HAIRCUT_BROTHER' : 'YOUNGER_HAIRCUT_BROTHER';
  const reg = getGoldenrodUndergroundInteractions().find((r) => r.actions?.includes(action));
  if (!reg) throw new Error(`Missing handler for ${action}`);
  const npc = {
    id: brother === 'older' ? 'older_haircut_brother' : 'younger_haircut_brother',
    speaker: brother === 'older' ? 'OLDER HAIRCUT BROTHER' : 'YOUNGER HAIRCUT BROTHER',
  } as any;
  return (ctx: NpcInteractionContext) => reg.handler(npc, {} as any, ctx);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Goldenrod Underground Haircut Brothers parity', () => {
  it('matches vendored happiness_probabilities.asm and happiness_changes.asm across all 256 random bytes', () => {
    const probs = parseProbabilities();
    const changes = parseHappinessChanges();

    for (const brother of ['older', 'younger'] as const) {
      const asmEntries = probs[brother];
      expect(asmEntries).toHaveLength(3);
      for (let i = 0; i < 3; i++) {
        expect(HAIRCUT_TIERS[brother][i].threshold).toBe(asmEntries[i].threshold);
        expect(HAIRCUT_TIERS[brother][i].scriptVar).toBe(asmEntries[i].scriptVar);
        expect(HAIRCUT_TIERS[brother][i].change).toEqual(changes[asmEntries[i].label]);
      }

      // Check every single byte 0..255 matches `sub [hl] / jr c, .ok` from engine__events__haircut.asm
      for (let byte = 0; byte < 256; byte++) {
        let rem = byte;
        let expectedScriptVar = asmEntries[asmEntries.length - 1].scriptVar;
        for (const entry of asmEntries) {
          if (rem < entry.threshold) {
            expectedScriptVar = entry.scriptVar;
            break;
          }
          rem -= entry.threshold;
        }
        const rolled = rollHaircutTier(brother, () => (byte + 0.1) / 256);
        expect(rolled.scriptVar).toBe(expectedScriptVar);
      }
    }
  });

  it('matches every brother × tier × friendship bracket via applyHaircutFriendship', () => {
    const changes = parseHappinessChanges();
    const brackets = [
      { label: '<100', value: 70, idx: 0 },
      { label: '99', value: 99, idx: 0 },
      { label: '100', value: 100, idx: 1 },
      { label: '199', value: 199, idx: 1 },
      { label: '200', value: 200, idx: 2 },
      { label: '250', value: 250, idx: 2 },
    ];

    for (const brother of ['older', 'younger'] as const) {
      const prefix = brother === 'older' ? 'HAPPINESS_OLDERCUT' : 'HAPPINESS_YOUNGCUT';
      for (const tier of [1, 2, 3] as const) {
        for (const bracket of brackets) {
          const mon = PokemonFactory.create('pikachu', 15);
          mon.friendship = bracket.value;
          const rolled = applyHaircutFriendship(mon, brother, () => rngForTier(brother, tier));
          expect(rolled?.tier).toBe(tier);
          const expectedDelta = changes[`${prefix}${tier}`][bracket.idx];
          expect(mon.friendship).toBe(Math.min(255, bracket.value + expectedDelta));
        }
      }
    }

    const egg = PokemonFactory.create('togepi', 5);
    egg.isEgg = true;
    egg.friendship = 70;
    expect(applyHaircutFriendship(egg, 'older', () => 0.99)).toBeNull();
    expect(egg.friendship).toBe(70);
  });

  it('runs the full interaction flow for every brother × tier × friendship bracket', () => {
    const changes = parseHappinessChanges();
    const brackets = [
      { value: 70, idx: 0 },
      { value: 150, idx: 1 },
      { value: 220, idx: 2 },
    ];

    for (const brother of ['older', 'younger'] as const) {
      const spec = EXPECTED_TEXTS[brother];
      const prefix = brother === 'older' ? 'HAPPINESS_OLDERCUT' : 'HAPPINESS_YOUNGCUT';
      const handle = getHandler(brother);

      for (const tier of [1, 2, 3] as const) {
        for (const bracket of brackets) {
          const lead = PokemonFactory.create('pikachu', 15);
          lead.nickname = 'SPARKY';
          lead.friendship = bracket.value;
          const second = PokemonFactory.create('eevee', 15);
          second.nickname = 'VEE';
          second.friendship = bracket.value;

          const { ctx, dialogueLog, choiceLog, menuLog, saved } = makeHarness({
            day: spec.openDays[0],
            money: 1000,
            party: [lead, second],
            choice: 'YES',
            menuPick: '1',
          });

          const rng = vi.spyOn(Math, 'random').mockReturnValue(rngForTier(brother, tier));
          try {
            handle(ctx);
          } finally {
            rng.mockRestore();
          }

          expect(choiceLog).toHaveLength(1);
          expect(choiceLog[0][0]).toBe(spec.offerFirst);
          expect(menuLog).toHaveLength(1);
          expect(menuLog[0].pages).toEqual([spec.ask]);
          expect(ctx.inventory.money).toBe(1000 - spec.price);
          expect(lead.friendship).toBe(bracket.value);
          expect(second.friendship).toBe(bracket.value + changes[`${prefix}${tier}`][bracket.idx]);
          expect(ctx.storyFlags.has('ENGINE_GOLDENROD_UNDERGROUND_GOT_HAIRCUT')).toBe(true);
          expect(ctx.storyFlags.has('HAIRCUT_TODAY')).toBe(true);
          expect(saved).toHaveBeenCalledTimes(1);
          expect(dialogueLog[0]).toEqual([spec.working]);
          expect(dialogueLog[1]).toEqual([spec.allDone, tierResultText('VEE', tier)]);
        }
      }
    }
  });

  it('handles day schedule, already done, NO refusal, CANCEL, Egg, and not enough money for both brothers', () => {
    for (const brother of ['older', 'younger'] as const) {
      const spec = EXPECTED_TEXTS[brother];
      const handle = getHandler(brother);

      // Every day of week 0..6
      for (let day = 0; day < 7; day++) {
        const mon = PokemonFactory.create('pikachu', 15);
        mon.friendship = 70;
        const { ctx, dialogueLog, choiceLog } = makeHarness({ day, money: 1000, party: [mon], choice: 'NO' });
        handle(ctx);
        if (spec.openDays.includes(day)) {
          expect(choiceLog).toHaveLength(1);
          expect(dialogueLog[0]).toEqual([spec.refused]);
        } else {
          expect(choiceLog).toHaveLength(0);
          expect(dialogueLog[0]).toEqual(["We're not open today."]);
        }
      }

      // Already done today
      {
        const mon = PokemonFactory.create('pikachu', 15);
        const { ctx, dialogueLog, choiceLog } = makeHarness({
          day: spec.openDays[0],
          money: 1000,
          party: [mon],
          flags: ['ENGINE_GOLDENROD_UNDERGROUND_GOT_HAIRCUT'],
        });
        handle(ctx);
        expect(choiceLog).toHaveLength(0);
        expect(dialogueLog[0]).toEqual(spec.done);
      }

      // Refused at YES/NO
      {
        const mon = PokemonFactory.create('pikachu', 15);
        mon.friendship = 70;
        const { ctx, dialogueLog, menuLog } = makeHarness({
          day: spec.openDays[0],
          money: 1000,
          party: [mon],
          choice: 'NO',
        });
        handle(ctx);
        expect(menuLog).toHaveLength(0);
        expect(ctx.inventory.money).toBe(1000);
        expect(mon.friendship).toBe(70);
        expect(ctx.storyFlags.size).toBe(0);
        expect(dialogueLog[0]).toEqual([spec.refused]);
      }

      // Not enough money (after saying YES, before party picker)
      {
        const mon = PokemonFactory.create('pikachu', 15);
        const { ctx, dialogueLog, choiceLog, menuLog } = makeHarness({
          day: spec.openDays[0],
          money: spec.price - 1,
          party: [mon],
          choice: 'YES',
        });
        handle(ctx);
        expect(choiceLog).toHaveLength(1);
        expect(menuLog).toHaveLength(0);
        expect(ctx.inventory.money).toBe(spec.price - 1);
        expect(ctx.storyFlags.size).toBe(0);
        expect(dialogueLog[0]).toEqual([spec.noMoney]);
      }

      // Cancelled party picker
      {
        const mon = PokemonFactory.create('pikachu', 15);
        mon.friendship = 70;
        const { ctx, dialogueLog, menuLog } = makeHarness({
          day: spec.openDays[0],
          money: 1000,
          party: [mon],
          choice: 'YES',
          menuPick: 'CANCEL',
        });
        handle(ctx);
        expect(menuLog).toHaveLength(1);
        expect(ctx.inventory.money).toBe(1000);
        expect(mon.friendship).toBe(70);
        expect(ctx.storyFlags.size).toBe(0);
        expect(dialogueLog[0]).toEqual([spec.refused]);
      }

      // Egg selected in party picker
      {
        const egg = PokemonFactory.create('togepi', 5);
        egg.isEgg = true;
        egg.friendship = 70;
        const { ctx, dialogueLog, menuLog } = makeHarness({
          day: spec.openDays[0],
          money: 1000,
          party: [egg],
          choice: 'YES',
          menuPick: '0',
        });
        handle(ctx);
        expect(menuLog).toHaveLength(1);
        expect(ctx.inventory.money).toBe(1000);
        expect(egg.friendship).toBe(70);
        expect(ctx.storyFlags.size).toBe(0);
        expect(dialogueLog[0]).toEqual([spec.refused]);
      }
    }
  });
});
