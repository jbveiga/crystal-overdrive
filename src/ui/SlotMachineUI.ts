/**
 * @fileoverview Slot machine screen: bet, stop the three reels, get paid.
 * @module ui/SlotMachineUI
 * @role Game Corner slot machine overlay, keyboard and touch usable
 * @exports SlotMachineUI, SlotMachineCallbacks
 * @layer ui
 * @sections Symbols and timing | SlotMachineUI: open and close | Round flow | Keys | Rendering
 */

import { addWinnings, reelWindow, SlotMachineSession, REEL_SIZE, type RandomByte, type SlotBet } from '../world/slotMachine';
import { BattleAudio } from '../audio/BattleAudio';
import { trapDialogFocus, type DialogFocusTrap } from './dialogFocus';

export interface SlotMachineCallbacks {
  lucky: boolean;
  getCoins: () => number;
  setCoins: (coins: number) => void;
  onClose: () => void;
  random?: RandomByte;
}

const SYMBOLS: ReadonlyArray<{ src: string; name: string }> = [
  { src: '/assets/sprites/slots/seven.png', name: 'SEVEN' },
  { src: '/assets/sprites/slots/pokeball.png', name: 'POKé BALL' },
  { src: '/assets/sprites/slots/cherry.png', name: 'CHERRY' },
  { src: '/assets/sprites/slots/pikachu.png', name: 'PIKACHU' },
  { src: '/assets/sprites/slots/squirtle.png', name: 'SQUIRTLE' },
  { src: '/assets/sprites/slots/staryu.png', name: 'STARYU' },
];
const LINE_NAMES = ['PLACE A BET', 'PAYING: MIDDLE ROW', 'PAYING: ALL ROWS', 'PAYING: ALL ROWS + DIAGONALS'];
/** Four frames per symbol, and the 32-frame wait before the first reel can be stopped. */
const STEP_MS = 67;
const START_DELAY_MS = 536;
const BROKE_DELAY_MS = 1000;
const MOVE_KEYS: Readonly<Record<string, number>> = {
  arrowup: -1, arrowleft: -1, w: -1, arrowdown: 1, arrowright: 1, s: 1,
};

type Phase = 'BET' | 'SPIN' | 'RESULT' | 'AGAIN' | 'BROKE';
interface Choice {
  id: string;
  label: string;
  run: () => void;
}

function el(tag: string, id: string, css: string, text = ''): HTMLElement {
  const node = document.createElement(tag);
  if (id) node.id = id;
  node.style.cssText = css;
  if (text) node.textContent = text;
  return node;
}

export class SlotMachineUI {
  private callbacks: SlotMachineCallbacks | null = null;
  private session: SlotMachineSession | null = null;
  private overlay: HTMLElement | null = null;
  private dialog: HTMLElement | null = null;
  private focusTrap: DialogFocusTrap | null = null;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private spinTimer: ReturnType<typeof setInterval> | null = null;
  private phase: Phase = 'BET';
  private selected = 0;
  private message = '';
  private payout = 0;
  /** Bottom symbol each reel shows right now. */
  private shown: number[] = [14, 14, 14];
  /** The reel that is still moving after its STOP press, or -1. */
  private settling = -1;
  /** True during the short wait after a bet. */
  private starting = false;
  private reducedMotion = false;

  constructor(private containerId: string = 'modal-container') {}

  public isOpen(): boolean {
    return this.callbacks !== null;
  }

  public open(callbacks: SlotMachineCallbacks): void {
    if (this.isOpen()) return;
    this.callbacks = callbacks;
    this.session = new SlotMachineSession(callbacks.lucky, callbacks.random);
    this.reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
    this.shown = [...this.session.reels];
    this.payout = 0;
    this.settling = -1;

    this.overlay = el('div', 'slot-machine-overlay',
      "position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:rgba(7,11,20,0.9);pointer-events:auto;font-family:'Space Mono',monospace;padding:env(safe-area-inset-top,12px) 12px env(safe-area-inset-bottom,12px);box-sizing:border-box;");
    this.dialog = el('div', 'slot-machine-dialog',
      'width:min(420px,100%);max-height:100%;overflow-y:auto;background:#0D1322;border:2px solid #2A3A5E;box-shadow:0 8px 0 0 #070B14;border-radius:4px;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;color:#F6F8F3;');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'Slot machine');
    this.overlay.appendChild(this.dialog);
    (document.getElementById(this.containerId) || document.body).appendChild(this.overlay);

    this.askBet();
    this.focusTrap = trapDialogFocus(this.dialog);
    this.focusSelected();
    this.keyListener = (e) => this.handleKey(e);
    // Attached on the next tick so the press that closed the machine's text does not place a bet.
    this.later(() => window.addEventListener('keydown', this.keyListener!), 0);
  }

  /** Leaves the machine. */
  public close(): void {
    if (!this.callbacks) return;
    const { onClose } = this.callbacks;
    this.callbacks = null;
    this.session = null;
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    this.stopSpinTimer();
    if (this.keyListener) window.removeEventListener('keydown', this.keyListener);
    this.keyListener = null;
    this.focusTrap?.release();
    this.focusTrap = null;
    this.overlay?.remove();
    this.overlay = null;
    this.dialog = null;
    onClose();
  }

  /** The MENU button: leaves only between spins, so a bet is never thrown away. */
  public requestClose(): void {
    if (this.phase !== 'SPIN') this.close();
  }

  private later(fn: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      fn();
    }, ms);
    this.timers.add(timer);
  }

  private stopSpinTimer(): void {
    if (this.spinTimer !== null) clearInterval(this.spinTimer);
    this.spinTimer = null;
  }

  private show(phase: Phase, message: string): void {
    this.phase = phase;
    this.selected = 0;
    this.message = message;
    this.render();
  }

  private askBet(): void {
    this.show('BET', 'Bet how many coins?');
  }

  private choices(): Choice[] {
    switch (this.phase) {
      case 'BET':
        return [
          ...([3, 2, 1] as SlotBet[]).map((bet) => ({ id: `slot-bet-${bet}`, label: `BET ${bet}`, run: () => this.placeBet(bet) })),
          { id: 'slot-quit', label: 'QUIT', run: () => this.close() },
        ];
      case 'SPIN':
        return [{ id: 'slot-stop', label: 'STOP', run: () => this.stopReel() }];
      case 'RESULT':
        return [{ id: 'slot-next', label: 'NEXT ▼', run: () => this.askPlayAgain() }];
      case 'AGAIN':
        return [
          { id: 'slot-yes', label: 'YES', run: () => this.askBet() },
          { id: 'slot-no', label: 'NO', run: () => this.close() },
        ];
      default:
        return [];
    }
  }

  private placeBet(bet: SlotBet): void {
    const { getCoins, setCoins } = this.callbacks!;
    if (getCoins() < bet) {
      BattleAudio.playMenuSound('CANCEL');
      this.message = 'Not enough coins.';
      this.render();
      return;
    }
    setCoins(getCoins() - bet);
    this.session!.startRound(bet);
    this.payout = 0;
    BattleAudio.playMenuSound('CONFIRM');
    if (!this.reducedMotion) {
      this.starting = true;
      this.later(() => (this.starting = false), START_DELAY_MS);
      this.spinTimer = setInterval(() => {
        for (let reel = this.session!.stopped; reel < 3; reel++) this.shown[reel] = (this.shown[reel] + 1) % REEL_SIZE;
        this.renderReels();
      }, STEP_MS);
    }
    this.show('SPIN', 'Start!');
  }

  private stopReel(): void {
    if (this.phase !== 'SPIN' || this.starting || this.settling >= 0) return;
    const session = this.session!;
    const reel = session.stopped;
    // With reduced motion nothing scrolls, so the press lands on a random symbol.
    const from = this.reducedMotion ? Math.floor(Math.random() * REEL_SIZE) : this.shown[reel];
    const stop = session.stopNextReel(from);
    BattleAudio.playMenuSound('CURSOR');
    if (stop.mode === 'GOLEM') this.message = 'GOLEM!';
    if (stop.mode === 'CHANSEY') this.message = 'CHANSEY!';
    if (this.reducedMotion || stop.steps === 0) {
      this.settle(reel, stop.index);
      return;
    }
    this.settling = reel;
    this.render();
    let remaining = stop.steps;
    // The special stops creep, except for Chansey's long runs.
    const stepMs = stop.mode === 'SLOW_ADVANCE' || stop.mode === 'GOLEM' ? STEP_MS * 3 : STEP_MS;
    const step = (): void => {
      this.shown[reel] = (this.shown[reel] + 1) % REEL_SIZE;
      this.renderReels();
      if (--remaining > 0) this.later(step, stepMs);
      else this.settle(reel, stop.index);
    };
    this.later(step, stepMs);
  }

  private settle(reel: number, index: number): void {
    this.shown[reel] = index;
    this.settling = -1;
    if (reel < 2) {
      this.render();
      return;
    }
    this.stopSpinTimer();
    const { symbol, payout } = this.session!.finishRound();
    const { getCoins, setCoins } = this.callbacks!;
    this.payout = payout;
    setCoins(addWinnings(getCoins(), payout));
    if (symbol !== null) BattleAudio.playOverworldSound('KEY_ITEM');
    this.show('RESULT', symbol === null ? 'Darn!' : `${SYMBOLS[symbol].name} lined up! Won ${payout} coins!`);
  }

  private askPlayAgain(): void {
    if (this.callbacks!.getCoins() > 0) {
      this.show('AGAIN', 'Play again?');
      return;
    }
    this.show('BROKE', 'Darn… Ran out of coins…');
    this.later(() => this.close(), BROKE_DELAY_MS);
  }

  private handleKey(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    const move = MOVE_KEYS[key];
    const confirm = key === 'enter' || key === ' ' || key === 'z' || key === 'a';
    const back = key === 'escape' || key === 'x' || key === 'b';
    if (move === undefined && !confirm && !back) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    const choices = this.choices();
    if (move !== undefined) {
      if (choices.length < 2) return;
      this.selected = (this.selected + move + choices.length) % choices.length;
      BattleAudio.playMenuSound('CURSOR');
      this.render();
    } else if (confirm) {
      choices[this.selected]?.run();
    } else if (this.phase === 'BET' || this.phase === 'AGAIN') {
      this.close();
    } else if (this.phase === 'RESULT') {
      this.askPlayAgain();
    }
  }

  private renderReels(): void {
    const reels = this.overlay?.querySelector('#slot-reels') as HTMLElement | null;
    if (!reels || !this.session) return;
    reels.innerHTML = '';
    for (let reel = 0; reel < 3; reel++) {
      const hidden = this.reducedMotion && this.phase === 'SPIN' && reel >= this.session.stopped;
      const column = el('div', `slot-reel-${reel}`, 'background:#F6F8F3;color:#070B14;border:2px solid #070B14;border-radius:4px;');
      // Top row first on screen.
      for (const symbol of reelWindow(reel, this.shown[reel]).reverse()) {
        const name = hidden ? 'SPINNING' : SYMBOLS[symbol].name;
        const cell = el('div', '', 'height:56px;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;border-bottom:1px solid #2A3A5E;', hidden ? '?' : '');
        cell.setAttribute('role', 'img');
        cell.setAttribute('aria-label', name);
        if (!hidden) {
          const img = el('img', '', 'width:48px;height:48px;image-rendering:pixelated;image-rendering:crisp-edges;display:block;pointer-events:none;');
          img.setAttribute('src', SYMBOLS[symbol].src);
          img.setAttribute('alt', '');
          img.setAttribute('draggable', 'false');
          cell.appendChild(img);
        }
        column.appendChild(cell);
      }
      reels.appendChild(column);
    }
  }

  private render(): void {
    const dialog = this.dialog;
    if (!dialog || !this.callbacks) return;
    dialog.innerHTML = '';
    dialog.appendChild(el('div', 'slot-machine-title', 'font-weight:700;color:#FFD028;letter-spacing:0.08em;', 'SLOT MACHINE'));
    const totals = el('div', '', 'display:flex;justify-content:space-between;font-size:13px;');
    totals.appendChild(el('span', 'slot-coins', '', `COINS ${this.callbacks.getCoins()}`));
    totals.appendChild(el('span', 'slot-payout', '', `PAYOUT ${this.payout}`));
    dialog.appendChild(totals);
    dialog.appendChild(el('div', 'slot-reels', 'display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;'));
    const lines = this.phase === 'BET' ? 0 : this.session!.bet;
    dialog.appendChild(el('div', 'slot-lines', 'font-size:11px;color:#8A9DBF;', LINE_NAMES[lines]));
    const message = el('div', 'slot-message', 'min-height:40px;font-size:14px;', this.message);
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    dialog.appendChild(message);
    const row = el('div', '', 'display:flex;gap:8px;flex-wrap:wrap;');
    this.choices().forEach((choice, i) => {
      const on = i === this.selected;
      const button = el('button', choice.id,
        `flex:1;min-width:72px;min-height:48px;cursor:pointer;touch-action:manipulation;font-family:'Space Mono',monospace;font-size:14px;font-weight:700;border-radius:4px;border:2px solid ${on ? '#FFD028' : '#2A3A5E'};background:${on ? '#FFD028' : '#141E33'};color:${on ? '#070B14' : '#F6F8F3'};`,
        choice.label);
      button.setAttribute('type', 'button');
      button.setAttribute('aria-current', String(on));
      button.addEventListener('click', () => {
        if (this.callbacks) choice.run();
      });
      row.appendChild(button);
    });
    dialog.appendChild(row);
    this.renderReels();
    this.focusSelected();
  }

  /** Every render replaces the buttons, so focus moves to the selected one again. */
  private focusSelected(): void {
    const id = this.choices()[this.selected]?.id;
    if (id) (this.overlay?.querySelector(`#${id}`) as HTMLElement | null)?.focus?.();
  }
}
