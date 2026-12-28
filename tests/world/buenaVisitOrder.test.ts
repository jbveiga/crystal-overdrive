import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument, type MockElement } from '../helpers/MockDomEnv';

// Order of checks in `Buena:` of maps__RadioTower2F.asm: takeover, introduction, played already,
// before NITE_HOUR, password not heard (ENGINE_BUENAS_PASSWORD), no Blue Card, then the quiz.
const ROOT = path.resolve(__dirname, '../..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw/maps__RadioTower2F.asm'), 'utf8');
const MAP: MapData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/radio_tower_2f.json'), 'utf8'));

let doc: MockDocument;
beforeEach(() => {
  doc = installMockDomGlobals().doc;
  resetDefaultContainers(doc);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 23, 20, 0));
});
afterEach(() => vi.useRealTimers());

function visit(flags: string[], hour: number, keyItems: string[] = ['BLUE_CARD']) {
  const hud = new OverworldHUD('overworld-hud-container', {});
  const storyFlags = new Set(flags);
  const ctx = {
    player: { x: 0, y: 0, direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    inventory: { money: 0, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [...keyItems] },
    storyFlags,
    gameClock: { getSimulatedHour: () => hour },
    playerName: 'GOLD',
    saveCurrentGame: vi.fn(),
    showToast: vi.fn(),
    openDialogue: (p: string[], s?: string, c?: () => void) => hud.openDialogue(p, s, c),
    openChoiceDialogue: (...a: Parameters<OverworldHUD['openChoiceDialogue']>) => hud.openChoiceDialogue(...a),
    openMenuDialogue: (...a: Parameters<OverworldHUD['openMenuDialogue']>) => hud.openMenuDialogue(...a),
  } as unknown as NpcInteractionContext;
  const el = (id: string) => doc.getElementById(id) as MockElement | null;
  const spoken: string[] = [];
  const npc = createNpcsByMap().radio_tower_2f.find((n) => n.id === 'buena')!;
  expect(createDefaultNpcInteractionRouter().dispatch(npc, MAP, ctx)).toBe(true);
  for (let i = 0; i < 60 && hud.isDialogueOpen(); i++) {
    spoken.push(el('dialogue-text')?.innerText ?? '');
    if (el('dialogue-choice-box')?.style.display === 'flex' || el('dialogue-menu-box')?.style.display === 'flex') break;
    hud.advanceDialogue();
  }
  const quiz = el('dialogue-choice-box')?.style.display === 'flex';
  return { text: spoken.join('\n'), quiz, storyFlags, ctx };
}

const heard = `BUENA_PASSWORD_ON:${new Date(2026, 11, 23).toDateString()}`;
const MET = ['EVENT_MET_BUENA', 'HAS_BLUE_CARD'];
const TAKEOVER = ['pryce_defeated'];

describe('Buena follows the original order of checks', () => {
  it('reads the same order in the original script', () => {
    const order = ['ENGINE_ROCKETS_IN_RADIO_TOWER', 'EVENT_MET_BUENA', 'ENGINE_BUENAS_PASSWORD_2\n', 'VAR_HOUR', 'ENGINE_BUENAS_PASSWORD\n', 'checkitem BLUE_CARD'];
    const at = order.map((k) => SCRIPT.indexOf(k, SCRIPT.indexOf('\nBuena:')));
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(SCRIPT).toMatch(/ifless NITE_HOUR, \.TooEarly/);
  });

  const rows: Array<[string, string[], number, string[] | undefined, RegExp, boolean]> = [
    ['takeover beats everything', [...TAKEOVER, ...MET, heard], 20, undefined, /HELP, of course!/, false],
    ['takeover before meeting her', TAKEOVER, 20, [], /HELP, of course!/, false],
    ['first talk is the introduction, even at noon', [], 12, [], /I'm BUENA!/, false],
    ['played today beats too early', [...MET, `BUENA_PLAYED_ON:${new Date(2026, 11, 23).toDateString()}`], 9, undefined, /just one chance each day/, false],
    ['17:59 is too early (even after tuning in)', [...MET, heard], 17, undefined, /from six to midnight/, false],
    ['18:00 without tuning in', MET, 18, undefined, /Tune in to my PASSWORD SHOW/, false],
    ['18:00 with yesterday only', [...MET, 'BUENA_PASSWORD_ON:Tue Dec 22 2026'], 18, undefined, /Tune in to my PASSWORD SHOW/, false],
    ['tuned in but no Blue Card', ['EVENT_MET_BUENA', heard], 21, [], /forgot to bring your BLUE CARD/, false],
    ['18:00 tuned in with the card starts the quiz', [...MET, heard], 18, undefined, /Did you tune in to/, true],
    ['23:00 tuned in with the card starts the quiz', [...MET, heard], 23, undefined, /Did you tune in to/, true],
  ];
  it.each(rows)('%s', (_name, flags, hour, keyItems, expected, quiz) => {
    const r = visit(flags, hour, keyItems);
    expect(r.text).toMatch(expected);
    expect(r.quiz).toBe(quiz);
  });

  it('the introduction records the meeting and hands over the card', () => {
    const r = visit([], 12, []);
    expect(r.storyFlags.has('EVENT_MET_BUENA')).toBe(true);
    expect(r.ctx.inventory.keyItems).toContain('BLUE_CARD');
  });
});
