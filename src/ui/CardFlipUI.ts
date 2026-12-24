/**
 * @fileoverview Card flip screen: pay, choose a card, bet on the board, turn it up.
 * @module ui/CardFlipUI
 * @role Game Corner card flip overlay, keyboard and touch usable
 * @exports CardFlipUI, CardFlipCallbacks
 * @layer ui
 * @sections Texts | CardFlipUI: open and close | Round flow | Keys | Rendering
 */

import {
  betPayout, cardLevel, cardMon, moveBetCursor, CardFlipSession, CARD_FLIP_COST, CARD_MONS, ROUNDS_PER_DECK,
  type BetCursor, type BetDirection,
} from '../world/cardFlip';
import { addWinnings, type RandomByte } from '../world/slotMachine';
import { BattleAudio } from '../audio/BattleAudio';
import { trapDialogFocus, type DialogFocusTrap } from './dialogFocus';

export interface CardFlipCallbacks {
  getCoins: () => number;
  setCoins: (coins: number) => void;
  onClose: () => void;
  random?: RandomByte;
}

const CARD_SPRITES = ['pika', 'jigg', 'poli', 'odd'] as const;
const SPRITE_BASE = '/assets/sprites/card_flip';
const LIGHT_ON = `${SPRITE_BASE}/light_on.png`;
const LIGHT_OFF = `${SPRITE_BASE}/light_off.png`;
/** The original swaps the highlighted card every four frames. */
const FLICKER_MS = 67;
const ARROWS: Readonly<Record<string, BetDirection>> = {
  arrowleft: 'LEFT', arrowright: 'RIGHT', arrowup: 'UP', arrowdown: 'DOWN', w: 'UP', s: 'DOWN',
};

type Phase = 'ASK' | 'CHOOSE' | 'BET' | 'RESULT' | 'AGAIN' | 'SHUFFLED' | 'BROKE';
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

/** "PIKACHU or JIGGLYPUFF, pays 6", read out for a board cell. */
function betName({ x, y }: BetCursor): string {
  let on: string;
  if (y === 0) on = `${CARD_MONS[x - 2]} or ${CARD_MONS[x - 1]}`;
  else if (y === 1) on = CARD_MONS[x - 2];
  else if (x === 0) on = `number ${y - 1} or ${y}`;
  else if (x === 1) on = `number ${y - 1}`;
  else on = `${CARD_MONS[x - 2]} ${y - 1}`;
  // A card that wins this cell, so the label quotes the same payout the round pays.
  const card = y < 2 ? x - 2 : (y - 2) * 4 + Math.max(0, x - 2);
  return `${on}, pays ${betPayout({ x, y }, card)}`;
}

/** The pair bets are one button: this is the cell that stands for both halves. */
const cellOf = ({ x, y }: BetCursor): BetCursor => ({ x: y === 0 ? x & ~1 : x, y: x === 0 ? y & ~1 : y });

export class CardFlipUI {
  private callbacks: CardFlipCallbacks | null = null;
  private session: CardFlipSession | null = null;
  private overlay: HTMLElement | null = null;
  private dialog: HTMLElement | null = null;
  private focusTrap: DialogFocusTrap | null = null;
  private keyListener: ((e: KeyboardEvent) => void) | null = null;
  private attachTimer: ReturnType<typeof setTimeout> | null = null;
  private flickerTimer: ReturnType<typeof setInterval> | null = null;
  private buttons = new Map<Element, () => void>();
  private cardButtons: HTMLElement[] = [];
  private cardLights: HTMLImageElement[] = [];
  private phase: Phase = 'ASK';
  /** Highlighted choice of a YES/NO or NEXT row. */
  private selected = 0;
  private which: 0 | 1 = 0;
  private faceUp = -1;
  private payout = 0;
  private message = '';
  private reducedMotion = false;

  constructor(private containerId: string = 'modal-container') {}

  public isOpen(): boolean {
    return this.callbacks !== null;
  }

  public open(callbacks: CardFlipCallbacks): void {
    if (this.isOpen()) return;
    this.callbacks = callbacks;
    this.session = null;
    this.faceUp = -1;
    this.payout = 0;
    this.reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    this.overlay = el('div', 'card-flip-overlay',
      "position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:rgba(7,11,20,0.9);pointer-events:auto;font-family:'Space Mono',monospace;padding:env(safe-area-inset-top,12px) 12px env(safe-area-inset-bottom,12px);box-sizing:border-box;");
    this.dialog = el('div', 'card-flip-dialog',
      'width:min(420px,100%);max-height:100%;overflow-y:auto;background:#0D1322;border:2px solid #2A3A5E;box-shadow:0 8px 0 0 #070B14;border-radius:4px;padding:12px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;color:#F6F8F3;');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    this.dialog.setAttribute('aria-label', 'Card flip');
    this.dialog.setAttribute('tabindex', '-1');
    this.overlay.appendChild(this.dialog);
    (document.getElementById(this.containerId) || document.body).appendChild(this.overlay);

    this.show('ASK', 'Play with three coins?');
    this.focusTrap = trapDialogFocus(this.dialog);
    this.focusSelected();
    this.keyListener = (e) => this.handleKey(e);
    // Attached on the next tick so the press that closed the table's text does not answer.
    this.attachTimer = setTimeout(() => window.addEventListener('keydown', this.keyListener!), 0);
  }

  /** Leaves the table. */
  public close(): void {
    if (!this.callbacks) return;
    const { onClose } = this.callbacks;
    this.callbacks = null;
    this.session = null;
    if (this.attachTimer !== null) clearTimeout(this.attachTimer);
    this.attachTimer = null;
    this.stopFlicker();
    if (this.keyListener) window.removeEventListener('keydown', this.keyListener);
    this.keyListener = null;
    this.focusTrap?.release();
    this.focusTrap = null;
    this.overlay?.remove();
    this.overlay = null;
    this.dialog = null;
    this.buttons.clear();
    this.cardButtons = [];
    this.cardLights = [];
    onClose();
  }

  /** The MENU button: not once a round is paid for, as the original has no way out there. */
  public requestClose(): void {
    if (this.phase !== 'CHOOSE' && this.phase !== 'BET') this.close();
  }

  private stopFlicker(): void {
    if (this.flickerTimer !== null) clearInterval(this.flickerTimer);
    this.flickerTimer = null;
  }

  private show(phase: Phase, message: string): void {
    this.phase = phase;
    this.message = message;
    this.selected = 0;
    this.render();
  }

  private sitDown(): void {
    this.session = new CardFlipSession(this.callbacks!.random);
    this.payRound();
  }

  /** Takes the three coins and lays two cards face down. */
  private payRound(): void {
    const { getCoins, setCoins } = this.callbacks!;
    if (getCoins() < CARD_FLIP_COST) {
      BattleAudio.playMenuSound('CANCEL');
      this.show('BROKE', 'Not enough coins…');
      return;
    }
    setCoins(getCoins() - CARD_FLIP_COST);
    BattleAudio.playMenuSound('CONFIRM');
    this.which = 0;
    this.faceUp = -1;
    this.payout = 0;
    this.show('CHOOSE', 'Choose a card.');
    if (!this.reducedMotion) {
      this.flickerTimer = setInterval(() => {
        this.which = this.which ? 0 : 1;
        this.paintCards();
      }, FLICKER_MS);
    }
  }

  private chooseCard(which: 0 | 1): void {
    if (this.phase !== 'CHOOSE') return;
    this.stopFlicker();
    this.which = which;
    BattleAudio.playMenuSound('CONFIRM');
    this.show('BET', 'Place your bet.');
  }

  private placeBet(cell: BetCursor): void {
    if (this.phase !== 'BET') return;
    const { getCoins, setCoins } = this.callbacks!;
    this.session!.cursor = { ...cell };
    const card = this.session!.reveal(this.which);
    this.faceUp = card;
    this.payout = betPayout(cell, card);
    setCoins(addWinnings(getCoins(), this.payout));
    if (this.payout) BattleAudio.playOverworldSound('KEY_ITEM');
    else BattleAudio.playMenuSound('CANCEL');
    this.show('RESULT', this.payout ? 'Yeah!' : 'Darn…');
  }

  private askAgain(): void {
    this.show('AGAIN', 'Want to play again?');
  }

  private playAgain(): void {
    this.faceUp = -1;
    this.payout = 0;
    if (this.session!.nextRound()) this.show('SHUFFLED', 'The cards have been shuffled.');
    else this.payRound();
  }

  /** The buttons under the message; the cards and the board have their own. */
  private choices(): Choice[] {
    const next = (run: () => void): Choice[] => [{ id: 'card-next', label: 'NEXT ▼', run }];
    const yesNo = (yes: () => void): Choice[] => [
      { id: 'card-yes', label: 'YES', run: yes },
      { id: 'card-no', label: 'NO', run: () => this.close() },
    ];
    switch (this.phase) {
      case 'ASK':
        return yesNo(() => this.sitDown());
      case 'AGAIN':
        return yesNo(() => this.playAgain());
      case 'RESULT':
        return next(() => this.askAgain());
      case 'SHUFFLED':
        return next(() => this.payRound());
      case 'BROKE':
        return next(() => this.close());
      default:
        return [];
    }
  }

  private handleKey(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    const direction = ARROWS[key];
    const confirm = key === 'enter' || key === ' ' || key === 'z' || key === 'a';
    const back = key === 'escape' || key === 'x' || key === 'b';
    if (!direction && !confirm && !back) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (confirm) this.confirm();
    else if (direction) this.move(direction);
    else if (this.phase === 'ASK' || this.phase === 'AGAIN' || this.phase === 'BROKE') this.close();
    else if (this.phase === 'RESULT') this.askAgain();
    else if (this.phase === 'SHUFFLED') this.payRound();
  }

  private confirm(): void {
    // A button reached with Tab wins over the highlighted one.
    const focused = document.activeElement ? this.buttons.get(document.activeElement) : undefined;
    if (focused) focused();
    else if (this.phase === 'CHOOSE') this.chooseCard(this.which);
    else if (this.phase === 'BET') this.placeBet(cellOf(this.session!.cursor));
    else this.choices()[this.selected]?.run();
  }

  private move(direction: BetDirection): void {
    if (this.phase === 'CHOOSE') {
      // While the highlight swaps by itself the D-pad does nothing.
      if (!this.reducedMotion) return;
      this.which = this.which ? 0 : 1;
      this.paintCards();
    } else if (this.phase === 'BET') {
      this.session!.cursor = moveBetCursor(this.session!.cursor, direction);
      BattleAudio.playMenuSound('CURSOR');
      this.render();
    } else {
      const count = this.choices().length;
      if (count < 2) return;
      this.selected = (this.selected + 1) % count;
      BattleAudio.playMenuSound('CURSOR');
      this.render();
    }
  }

  private button(id: string, css: string, text: string, run: () => void): HTMLElement {
    const node = el('button', id, `cursor:pointer;touch-action:manipulation;font-family:'Space Mono',monospace;font-weight:700;border-radius:4px;min-width:0;${css}`, text);
    node.setAttribute('type', 'button');
    const act = () => {
      if (this.callbacks) run();
    };
    node.addEventListener('click', act);
    this.buttons.set(node, act);
    return node;
  }

  private paintCards(): void {
    this.cardButtons.forEach((card, which) => {
      const on = which === this.which && this.phase !== 'ASK' && this.phase !== 'AGAIN';
      card.style.borderColor = on ? '#FFD028' : '#2A3A5E';
      card.setAttribute('aria-current', String(on));
      const light = this.cardLights[which];
      if (light) light.src = on ? LIGHT_ON : LIGHT_OFF;
    });
  }

  private spriteImg(src: string, size: number, id = ''): HTMLImageElement {
    const img = document.createElement('img');
    if (id) img.id = id;
    img.src = src;
    img.alt = '';
    img.setAttribute('aria-hidden', 'true');
    img.style.cssText = `width:${size}px;height:${size}px;image-rendering:pixelated;display:block;pointer-events:none;flex-shrink:0;`;
    return img;
  }

  private renderCards(dialog: HTMLElement): void {
    const row = el('div', 'card-flip-cards', 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;');
    this.cardLights = [];
    this.cardButtons = ([0, 1] as const).map((which) => {
      const up = which === this.which && this.faceUp >= 0;
      // Once one card is chosen the other is taken off the table.
      const gone = which !== this.which && (this.phase === 'BET' || this.faceUp >= 0);
      const name = which === 0 ? 'Top card' : 'Bottom card';
      const monIdx = up ? cardMon(this.faceUp) : -1;
      const text = up ? `${cardLevel(this.faceUp)} ${CARD_MONS[monIdx]}` : gone ? '' : '?';
      const card = this.button(`card-flip-card-${which}`,
        `min-height:64px;border:3px solid #2A3A5E;font-size:15px;display:flex;align-items:center;justify-content:center;gap:8px;padding:6px;background:${gone ? 'transparent' : up ? '#F6F8F3' : '#1D4A32'};color:${up ? '#070B14' : '#F6F8F3'};`,
        '', () => this.chooseCard(which));
      const light = this.spriteImg(LIGHT_OFF, 16, `card-flip-light-${which}`);
      this.cardLights.push(light);
      card.appendChild(light);
      if (up) {
        card.appendChild(this.spriteImg(`${SPRITE_BASE}/${CARD_SPRITES[monIdx]}_card.png`, 40, `card-flip-portrait-${which}`));
        card.appendChild(el('span', '', 'font-size:18px;line-height:1;', `${cardLevel(this.faceUp)}`));
      } else if (!gone) {
        card.appendChild(el('span', '', 'font-size:20px;line-height:1;', '?'));
      }
      card.setAttribute('aria-label', up ? `${name}: ${text}` : gone ? `${name}: taken away` : `${name}, face down`);
      if (this.phase !== 'CHOOSE') card.setAttribute('disabled', 'true');
      row.appendChild(card);
      return card;
    });
    this.paintCards();
    dialog.appendChild(row);
  }

  private renderBoard(dialog: HTMLElement): void {
    const board = el('div', 'card-flip-board', 'display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:3px;');
    const cursor = this.session ? cellOf(this.session.cursor) : null;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 6; x++) {
        const cell = cellOf({ x, y });
        if ((y < 2 && x < 2) || cell.x !== x || cell.y !== y) continue;
        const card = y >= 2 && x >= 2 ? (y - 2) * 4 + (x - 2) : -1;
        const drawn = card >= 0 && Boolean(this.session?.discarded.has(card));
        const on = this.phase === 'BET' && cursor?.x === x && cursor.y === y;
        const node = this.button(`card-bet-${x}-${y}`,
          `grid-column:${x + 1}/span ${y === 0 ? 2 : 1};grid-row:${y + 1}/span ${x === 0 ? 2 : 1};min-height:44px;padding:0;font-size:11px;display:flex;align-items:center;justify-content:center;gap:2px;border:2px solid ${on ? '#FFD028' : '#2A3A5E'};background:${on ? '#FFD028' : card >= 0 ? '#141E33' : '#1D2B4A'};color:${on ? '#070B14' : drawn ? '#8A9DBF' : '#F6F8F3'};`,
          '', () => this.placeBet({ x, y }));
        if (y === 0) {
          node.appendChild(this.spriteImg(`${SPRITE_BASE}/${CARD_SPRITES[x - 2]}_icon.png`, 20));
          node.appendChild(this.spriteImg(`${SPRITE_BASE}/${CARD_SPRITES[x - 1]}_icon.png`, 20));
        } else if (y === 1) {
          node.appendChild(this.spriteImg(`${SPRITE_BASE}/${CARD_SPRITES[x - 2]}_icon.png`, 24));
        } else if (x === 0) {
          node.textContent = `${y - 1}·${y}`;
        } else if (x === 1) {
          node.textContent = `${y - 1}`;
        } else if (drawn) {
          node.textContent = '✕';
        } else {
          node.appendChild(el('span', '', 'font-size:11px;line-height:1;', `${y - 1}`));
          node.appendChild(this.spriteImg(`${SPRITE_BASE}/${CARD_SPRITES[x - 2]}_icon.png`, 16));
        }
        node.setAttribute('aria-label', `${betName({ x, y })}${drawn ? ', already drawn' : ''}`);
        node.setAttribute('aria-current', String(on));
        if (this.phase !== 'BET') node.setAttribute('disabled', 'true');
        board.appendChild(node);
      }
    }
    dialog.appendChild(board);
  }

  private render(): void {
    const dialog = this.dialog;
    if (!dialog || !this.callbacks) return;
    dialog.innerHTML = '';
    this.buttons.clear();
    dialog.appendChild(el('div', 'card-flip-title', 'font-weight:700;color:#FFD028;letter-spacing:0.08em;', 'CARD FLIP'));
    const totals = el('div', '', 'display:flex;justify-content:space-between;font-size:13px;');
    totals.appendChild(el('span', 'card-flip-coins', '', `COINS ${this.callbacks.getCoins()}`));
    totals.appendChild(el('span', 'card-flip-round', '', `ROUND ${(this.session?.played ?? 0) + 1}/${ROUNDS_PER_DECK}`));
    totals.appendChild(el('span', 'card-flip-payout', '', `PAYOUT ${this.payout}`));
    dialog.appendChild(totals);
    const message = el('div', 'card-flip-message', 'min-height:20px;font-size:14px;', this.message);
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    dialog.appendChild(message);
    const row = el('div', '', 'display:flex;gap:8px;min-height:48px;');
    this.choices().forEach((choice, i) => {
      const on = i === this.selected;
      const node = this.button(choice.id,
        `flex:1;min-height:48px;font-size:14px;border:2px solid ${on ? '#FFD028' : '#2A3A5E'};background:${on ? '#FFD028' : '#141E33'};color:${on ? '#070B14' : '#F6F8F3'};`,
        choice.label, choice.run);
      node.setAttribute('aria-current', String(on));
      row.appendChild(node);
    });
    dialog.appendChild(row);
    this.renderCards(dialog);
    this.renderBoard(dialog);
    this.focusSelected();
  }

  /** Every render replaces the buttons. No card is focused while the highlight swaps. */
  private focusSelected(): void {
    let target: HTMLElement | null | undefined = this.dialog;
    if (this.phase === 'BET') {
      const { x, y } = cellOf(this.session!.cursor);
      target = this.overlay?.querySelector(`#card-bet-${x}-${y}`) as HTMLElement | null;
    } else if (this.phase !== 'CHOOSE') {
      const id = this.choices()[this.selected]?.id;
      if (id) target = this.overlay?.querySelector(`#${id}`) as HTMLElement | null;
    }
    target?.focus?.();
  }
}
