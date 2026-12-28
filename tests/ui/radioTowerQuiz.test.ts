import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  RadioTowerQuizUI,
  RADIO_TOWER_QUIZ_QUESTIONS,
  RADIO_TOWER_QUIZ_TEXT,
} from '../../src/ui/RadioTowerQuizUI';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { getGoldenrodAndRoute34Interactions } from '../../src/world/interactions/GoldenrodAndRoute34Interactions';
import { installMockDomGlobals, MockElement } from '../helpers/MockDomEnv';

const RAW_SCRIPT_PATH = path.resolve(
  __dirname,
  '../../scripts/pokecrystal_raw/maps__RadioTower1F.asm'
);

/**
 * Parse canonical RadioTower1FRadioCardWomanScript questions and texts
 * directly from scripts/pokecrystal_raw/maps__RadioTower1F.asm.
 */
function parseOriginalQuizFromAsm(asm: string) {
  const scriptBlock = asm.slice(
    asm.indexOf('RadioTower1FRadioCardWomanScript:'),
    asm.indexOf('RadioTower1FLassScript:')
  );

  const answers: boolean[] = [];
  for (let i = 1; i <= 5; i++) {
    const qMatch = scriptBlock.match(
      new RegExp(`RadioTower1FRadioCardWomanQuestion${i}Text\\s*\\n\\s*yesorno\\s*\\n\\s*(iftrue|iffalse)\\s+\\.WrongAnswer`)
    );
    if (!qMatch) throw new Error(`Missing question ${i} jump in maps__RadioTower1F.asm`);
    // iffalse .WrongAnswer => YES is correct; iftrue .WrongAnswer => NO is correct
    answers.push(qMatch[1] === 'iffalse');
  }

  const readText = (label: string): string => {
    const start = asm.indexOf(`${label}:`);
    if (start === -1) throw new Error(`Missing text label ${label}`);
    const end = asm.indexOf('\tdone', start);
    const body = asm.slice(start, end);
    const lines = [...body.matchAll(/\t(?:text|line|cont|para)\s+"([^"]*)"/g)].map((m) => m[1]);
    return lines
      .join(' ')
      .replace(/-\s+/g, '')
      .replace(/#MON/g, 'POKéMON')
      .replace(/#GEAR/g, 'POKéGEAR')
      .replace(/<PLAYER>/g, 'GOLD')
      .replace(/\s+/g, ' ')
      .trim();
  };

  return {
    answers,
    offer: readText('RadioTower1FRadioCardWomanOfferQuizText'),
    notTakingQuiz: readText('RadioTower1FRadioCardWomanNotTakingQuizText'),
    wrongAnswer: readText('RadioTower1FRadioCardWomanWrongAnswerText'),
    youWin: readText('RadioTower1FRadioCardWomanYouWinText'),
    receivedCard: readText('RadioTower1FPokegearIsARadioText'),
    tuneIn: readText('RadioTower1FRadioCardWomanTuneInText'),
    questions: [1, 2, 3, 4, 5].map((i) => readText(`RadioTower1FRadioCardWomanQuestion${i}Text`)),
    sfxCorrectCount: (scriptBlock.match(/playsound SFX_ELEVATOR_END/g) || []).length,
    sfxWrongCount: (scriptBlock.match(/playsound SFX_WRONG/g) || []).length,
  };
}

function getAllText(el: MockElement | null | undefined): string {
  if (!el) return '';
  return [el.textContent, el.innerHTML].filter(Boolean).join(' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function dispatchKey(key: string): void {
  const evt = {
    key,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  };
  for (const listener of [...((globalThis as any).__windowListeners?.get('keydown') || [])]) {
    listener(evt);
  }
}

describe('RadioTowerQuizUI — canonical scripts/pokecrystal_raw/maps__RadioTower1F.asm parity', () => {
  let doc: ReturnType<typeof installMockDomGlobals>['doc'];
  let winListeners: Map<string, Set<(e: any) => void>>;
  let soundSpy: ReturnType<typeof vi.spyOn>;
  const original = parseOriginalQuizFromAsm(fs.readFileSync(RAW_SCRIPT_PATH, 'utf8'));

  beforeEach(() => {
    const installed = installMockDomGlobals(1280, 720);
    doc = installed.doc;
    winListeners = new Map();
    (globalThis as any).__windowListeners = winListeners;

    const origAdd = (globalThis as any).window.addEventListener;
    const origRemove = (globalThis as any).window.removeEventListener;
    (globalThis as any).window.addEventListener = (type: string, fn: (e: any) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
      origAdd?.(type, fn);
    };
    (globalThis as any).window.removeEventListener = (type: string, fn: (e: any) => void) => {
      winListeners.get(type)?.delete(fn);
      origRemove?.(type, fn);
    };

    const modalContainer = new MockElement('div');
    modalContainer.id = 'modal-container';
    doc.body.appendChild(modalContainer);

    soundSpy = vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  });

  it('matches all 5 questions, YES/NO answers, texts, and SFX counts from maps__RadioTower1F.asm', () => {
    expect(original.sfxCorrectCount).toBe(5);
    expect(original.sfxWrongCount).toBe(1);
    expect(RADIO_TOWER_QUIZ_QUESTIONS.map((q) => q.correctAnswer)).toEqual(original.answers);

    expect(RADIO_TOWER_QUIZ_TEXT.offer).toBe(original.offer);
    expect(RADIO_TOWER_QUIZ_TEXT.notTakingQuiz).toBe(original.notTakingQuiz);
    expect(RADIO_TOWER_QUIZ_TEXT.wrongAnswer).toBe(original.wrongAnswer);
    expect(RADIO_TOWER_QUIZ_TEXT.youWin).toBe(original.youWin);
    expect(RADIO_TOWER_QUIZ_TEXT.receivedCard('GOLD')).toBe(original.receivedCard);
    expect(RADIO_TOWER_QUIZ_TEXT.tuneIn).toBe(original.tuneIn);

    for (let i = 0; i < 5; i++) {
      const q = RADIO_TOWER_QUIZ_QUESTIONS[i];
      expect(`${q.leadIn} ${q.prompt}`).toBe(original.questions[i]);
    }
  });

  it('removes the invented frequency line from the rendered quiz header', () => {
    const ui = new RadioTowerQuizUI('modal-container');
    ui.open({ showOffer: true, playerName: 'GOLD', onComplete: vi.fn(), onClose: vi.fn() });

    const overlayText = getAllText(doc.getElementById('radio-tower-quiz-overlay'));
    expect(overlayText).not.toContain('100.5 MHz');
    expect(overlayText).not.toContain('102.3 MHz');
    expect(overlayText).not.toContain('105.7 MHz');
    expect(overlayText).not.toContain('OAK TALK');
    expect(overlayText).toContain(original.offer);

    ui.close();
  });

  it('declining the offer via real NO click shows original decline text and closes without reward', () => {
    const onComplete = vi.fn();
    const onClose = vi.fn();
    const ui = new RadioTowerQuizUI('modal-container');
    ui.open({ showOffer: true, playerName: 'GOLD', onComplete, onClose });

    const noBtn = doc.getElementById('radio-quiz-btn-no');
    expect(noBtn).not.toBeNull();
    noBtn!.click();

    const declinedCard = doc.getElementById('radio-quiz-declined-card');
    expect(declinedCard).not.toBeNull();
    expect(getAllText(declinedCard)).toContain(original.notTakingQuiz);

    const okBtn = doc.getElementById('radio-quiz-decline-ok-btn');
    expect(okBtn).not.toBeNull();
    okBtn!.click();

    expect(ui.isOpen()).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(soundSpy).not.toHaveBeenCalled();
  });

  it('declining the offer via keyboard (ArrowRight + Enter, then Enter) closes without reward', () => {
    const onComplete = vi.fn();
    const ui = new RadioTowerQuizUI('modal-container');
    ui.open({ showOffer: true, playerName: 'GOLD', onComplete, onClose: vi.fn() });

    dispatchKey('ArrowRight');
    dispatchKey('Enter');

    const declinedCard = doc.getElementById('radio-quiz-declined-card');
    expect(getAllText(declinedCard)).toContain(original.notTakingQuiz);

    dispatchKey('Enter');
    expect(ui.isOpen()).toBe(false);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('answering all 5 questions right via clicks plays SFX_ELEVATOR_END 5 times and awards Radio Card once', () => {
    const onComplete = vi.fn();
    const ui = new RadioTowerQuizUI('modal-container');
    ui.open({ showOffer: true, playerName: 'GOLD', onComplete, onClose: vi.fn() });

    // Accept offer
    doc.getElementById('radio-quiz-btn-yes')!.click();

    for (let i = 0; i < original.answers.length; i++) {
      const box = doc.getElementById('radio-quiz-question-box');
      expect(getAllText(box)).toContain(RADIO_TOWER_QUIZ_QUESTIONS[i].leadIn);
      expect(getAllText(box)).toContain(RADIO_TOWER_QUIZ_QUESTIONS[i].prompt);

      const btnId = original.answers[i] ? 'radio-quiz-btn-yes' : 'radio-quiz-btn-no';
      doc.getElementById(btnId)!.click();
    }

    expect(soundSpy.mock.calls.map((c) => c[0])).toEqual([
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
    ]);

    const victoryCard = doc.getElementById('radio-quiz-victory-card');
    expect(victoryCard).not.toBeNull();
    expect(getAllText(victoryCard)).toContain(original.youWin);
    expect(getAllText(victoryCard)).toContain(original.receivedCard);

    const claimBtn = doc.getElementById('radio-quiz-claim-btn')!;
    claimBtn.click();
    // Guard against double-award if finishQuiz is invoked again
    ui.finishQuiz();

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(ui.isOpen()).toBe(false);
  });

  it.each(original.answers.map((ans, idx) => ({ idx, right: ans, wrong: !ans })))(
    'wrong answer on question $idx ends the quiz with SFX_WRONG and original text',
    ({ idx, wrong }) => {
      const onComplete = vi.fn();
      const onClose = vi.fn();
      const ui = new RadioTowerQuizUI('modal-container');
      ui.open({ showOffer: true, playerName: 'GOLD', onComplete, onClose });

      // Accept offer
      doc.getElementById('radio-quiz-btn-yes')!.click();

      // Answer Q0..Q(idx-1) correctly
      for (let i = 0; i < idx; i++) {
        const rightBtn = original.answers[i] ? 'radio-quiz-btn-yes' : 'radio-quiz-btn-no';
        doc.getElementById(rightBtn)!.click();
      }

      // Answer Q(idx) wrongly
      const wrongBtn = wrong ? 'radio-quiz-btn-yes' : 'radio-quiz-btn-no';
      doc.getElementById(wrongBtn)!.click();

      const expectedSounds = [
        ...Array(idx).fill('ELEVATOR_END'),
        'WRONG',
      ];
      expect(soundSpy.mock.calls.map((c) => c[0])).toEqual(expectedSounds);

      const failCard = doc.getElementById('radio-quiz-fail-card');
      expect(failCard).not.toBeNull();
      expect(getAllText(failCard)).toContain(original.wrongAnswer);
      expect(doc.getElementById('radio-quiz-retry-btn')).toBeNull();

      // Press Enter or click OK ends the quiz (original: waitbutton; closetext; end)
      doc.getElementById('radio-quiz-fail-ok-btn')!.click();
      expect(ui.isOpen()).toBe(false);
      expect(onComplete).not.toHaveBeenCalled();
      expect(onClose).toHaveBeenCalledTimes(1);
    }
  );

  it('inline radio_rec handler uses canonical questions, sounds, and awards Radio Card once', () => {
    const reg = getGoldenrodAndRoute34Interactions().find((r) => r.npcIds?.includes('radio_rec'))!;
    expect(reg).toBeDefined();

    const storyFlags = new Set<string>();
    const keyItems: string[] = [];
    const asked: string[] = [];
    const dialogues: string[] = [];
    const queue: Array<'YES' | 'NO'> = ['YES', ...original.answers.map((a) => (a ? 'YES' : 'NO') as 'YES' | 'NO')];

    const ctx: any = {
      playerName: 'GOLD',
      storyFlags,
      inventory: { keyItems },
      openDialogue: (pages: string[], _speaker?: string, onDone?: () => void) => {
        dialogues.push(...pages);
        onDone?.();
      },
      openChoiceDialogue: (pages: string[], _speaker: string | undefined, onSelect: (c: 'YES' | 'NO') => void) => {
        asked.push(pages.join(' '));
        onSelect(queue.shift() || 'NO');
      },
      saveCurrentGame: vi.fn(),
      showToast: vi.fn(),
    };

    reg.handler({ id: 'radio_rec', speaker: '📻 QUIZ RECEPTIONIST' } as any, {} as any, ctx);

    expect(asked[0]).toBe(original.offer);
    for (let i = 0; i < 5; i++) {
      expect(asked[i + 1]).toBe(original.questions[i]);
    }
    expect(soundSpy.mock.calls.map((c) => c[0])).toEqual([
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
      'ELEVATOR_END',
      'KEY_ITEM',
    ]);
    expect(storyFlags.has('ENGINE_RADIO_CARD')).toBe(true);
    expect(keyItems).toEqual(['RADIO CARD']);

    // Talking again after getting the card says tune-in text and does not re-award
    dialogues.length = 0;
    reg.handler({ id: 'radio_rec', speaker: '📻 QUIZ RECEPTIONIST' } as any, {} as any, ctx);
    expect(dialogues).toEqual([original.tuneIn]);
    expect(keyItems).toEqual(['RADIO CARD']);
  });
});
