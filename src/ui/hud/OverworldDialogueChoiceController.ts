/**
 * @fileoverview Manages YES/NO and vertical menu choice overlays inside OverworldHUD dialogue.
 * @module ui/hud/OverworldDialogueChoiceController
 * @role Dialogue Choice & Menu Controller
 * @exports OverworldDialogueChoiceController
 * @layer ui
 * @sections L1-8: Micro-Header | L9-61: Types & State | L62-145: Rendering | L146-225: Cursor & Actions
 */

import { BattleAudio } from '../../audio/BattleAudio';

export interface OverworldDialogueChoiceControllerOptions {
  dialogueChoiceBox: HTMLDivElement;
  dialogueMenuBox: HTMLDivElement;
  dialoguePrompt: HTMLDivElement;
  onFinalize: () => void;
}

export class OverworldDialogueChoiceController {
  private dialogueChoiceBox: HTMLDivElement;
  private dialogueMenuBox: HTMLDivElement;
  private dialoguePrompt: HTMLDivElement;
  private onFinalize: () => void;

  private choicePending: boolean = false;
  private choiceActive: boolean = false;
  private choiceIndex: 0 | 1 = 0;
  private choiceLabels: [string, string] = ['YES', 'NO'];
  private choiceOnSelect?: (choice: 'YES' | 'NO') => void;

  private menuChoicePending: boolean = false;
  private menuChoiceActive: boolean = false;
  private menuChoiceIndex: number = 0;
  private menuChoiceOptions: Array<{ label: string; value: string }> = [];
  private menuChoiceOnSelect?: (value: string | null) => void;

  constructor(options: OverworldDialogueChoiceControllerOptions) {
    this.dialogueChoiceBox = options.dialogueChoiceBox;
    this.dialogueMenuBox = options.dialogueMenuBox;
    this.dialoguePrompt = options.dialoguePrompt;
    this.onFinalize = options.onFinalize;
  }

  public bindYesNoButtons(rootElement: HTMLElement): void {
    const choiceYesBtn = rootElement.querySelector('#dialogue-choice-yes') as HTMLButtonElement | null;
    const choiceNoBtn = rootElement.querySelector('#dialogue-choice-no') as HTMLButtonElement | null;
    choiceYesBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.choiceActive) return;
      this.choiceIndex = 0;
      this.renderChoiceBoxCursor();
      this.confirm();
    });
    choiceNoBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.choiceActive) return;
      this.choiceIndex = 1;
      this.renderChoiceBoxCursor();
      this.confirm();
    });
  }

  public isOpen(): boolean {
    return this.choiceActive || this.menuChoiceActive;
  }

  public isPending(): boolean {
    return this.choicePending || this.menuChoicePending;
  }

  public clearAll(): void {
    this.clearYesNo();
    this.clearMenu();
  }

  private clearYesNo(): void {
    this.choicePending = false;
    this.choiceActive = false;
    this.choiceOnSelect = undefined;
    if (this.dialogueChoiceBox) this.dialogueChoiceBox.style.display = 'none';
  }

  private clearMenu(): void {
    this.menuChoicePending = false;
    this.menuChoiceActive = false;
    this.menuChoiceOnSelect = undefined;
    if (this.dialogueMenuBox) this.dialogueMenuBox.style.display = 'none';
  }

  public prepareMenuChoice(
    options: Array<{ label: string; value: string }>,
    onSelect: (value: string | null) => void
  ): void {
    this.clearYesNo();
    this.menuChoicePending = true;
    this.menuChoiceActive = false;
    this.menuChoiceIndex = 0;
    this.menuChoiceOptions = options;
    this.menuChoiceOnSelect = onSelect;
    if (this.dialogueMenuBox) this.dialogueMenuBox.style.display = 'none';
  }

  public prepareYesNoChoice(
    onSelect: (choice: 'YES' | 'NO') => void,
    options?: { yesLabel?: string; noLabel?: string; defaultChoice?: 'YES' | 'NO' }
  ): void {
    this.clearMenu();
    this.choicePending = true;
    this.choiceActive = false;
    this.choiceIndex = options?.defaultChoice === 'NO' ? 1 : 0;
    this.choiceLabels = [options?.yesLabel || 'YES', options?.noLabel || 'NO'];
    this.choiceOnSelect = onSelect;
    if (this.dialogueChoiceBox) this.dialogueChoiceBox.style.display = 'none';
  }

  public showPendingIfReady(): void {
    if (!this.choicePending && !this.menuChoicePending) return;
    if (this.menuChoicePending) {
      this.menuChoiceActive = true;
      this.renderMenuChoiceBox();
      if (this.dialogueMenuBox) this.dialogueMenuBox.style.display = 'flex';
      this.dialoguePrompt.innerHTML = '<span>▲/▼ Select • A/Enter Confirm</span>';
      this.dialoguePrompt.style.opacity = '1';
      return;
    }
    this.choiceActive = true;
    this.renderChoiceBoxCursor();
    if (this.dialogueChoiceBox) this.dialogueChoiceBox.style.display = 'flex';
    this.dialoguePrompt.innerHTML = '<span>▲/▼ Select • A/Enter Confirm</span>';
    this.dialoguePrompt.style.opacity = '1';
  }

  private renderMenuChoiceBox(): void {
    if (!this.dialogueMenuBox) return;
    this.dialogueMenuBox.innerHTML = '';
    this.menuChoiceOptions.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `dialogue-menu-option-${idx}`;
      btn.setAttribute('data-menu-value', opt.value);
      const isSelected = idx === this.menuChoiceIndex;
      btn.style.cssText = `display:flex;align-items:center;gap:8px;width:100%;background:${isSelected ? 'rgba(56, 189, 248, 0.2)' : 'transparent'};border:none;border-radius:5px;padding:6px 10px;color:#f8fafc;font-family:'Space Mono',ui-monospace,monospace;font-size:14px;font-weight:800;letter-spacing:0.4px;cursor:pointer;text-align:left;white-space:pre;pointer-events:auto;`;
      const cursor = document.createElement('span');
      cursor.style.cssText = 'color: #38bdf8; width: 14px; display: inline-block;';
      cursor.innerText = isSelected ? '▶' : '';
      const label = document.createElement('span');
      label.innerText = opt.label;
      btn.appendChild(cursor);
      btn.appendChild(label);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.menuChoiceActive) return;
        this.menuChoiceIndex = idx;
        this.renderMenuChoiceBox();
        this.confirm();
      });
      this.dialogueMenuBox.appendChild(btn);
      // Long lists scroll; keep the cursor in view
      if (isSelected) btn.scrollIntoView?.({ block: 'nearest' });
    });
  }

  private renderChoiceBoxCursor(): void {
    if (!this.dialogueChoiceBox) return;
    const cursor0 = this.dialogueChoiceBox.querySelector('#dialogue-choice-cursor-0') as HTMLElement | null;
    const cursor1 = this.dialogueChoiceBox.querySelector('#dialogue-choice-cursor-1') as HTMLElement | null;
    const btn0 = this.dialogueChoiceBox.querySelector('#dialogue-choice-yes') as HTMLElement | null;
    const btn1 = this.dialogueChoiceBox.querySelector('#dialogue-choice-no') as HTMLElement | null;
    const label0 = this.dialogueChoiceBox.querySelector('#dialogue-choice-label-0') as HTMLElement | null;
    const label1 = this.dialogueChoiceBox.querySelector('#dialogue-choice-label-1') as HTMLElement | null;

    if (label0) label0.innerText = this.choiceLabels[0];
    if (label1) label1.innerText = this.choiceLabels[1];
    if (cursor0) cursor0.innerText = this.choiceIndex === 0 ? '▶' : '';
    if (cursor1) cursor1.innerText = this.choiceIndex === 1 ? '▶' : '';
    if (btn0) btn0.style.background = this.choiceIndex === 0 ? 'rgba(56, 189, 248, 0.2)' : 'transparent';
    if (btn1) btn1.style.background = this.choiceIndex === 1 ? 'rgba(56, 189, 248, 0.2)' : 'transparent';
  }

  public moveCursor(delta: -1 | 1): void {
    if (this.menuChoiceActive && this.menuChoiceOptions.length > 0) {
      const len = this.menuChoiceOptions.length;
      this.menuChoiceIndex = (this.menuChoiceIndex + delta + len) % len;
      BattleAudio.playMenuSound('CURSOR');
      this.renderMenuChoiceBox();
      return;
    }
    if (!this.choiceActive) return;
    const next: 0 | 1 = delta < 0 ? 0 : 1;
    if (next !== this.choiceIndex) {
      this.choiceIndex = next;
      BattleAudio.playMenuSound('CURSOR');
      this.renderChoiceBoxCursor();
    }
  }

  public confirm(): void {
    if (this.menuChoiceActive) {
      const opt = this.menuChoiceOptions[this.menuChoiceIndex];
      const val = opt ? opt.value : null;
      BattleAudio.playMenuSound(!val || val === 'CANCEL' ? 'CANCEL' : 'CONFIRM');
      const cb = this.menuChoiceOnSelect;
      this.clearMenu();
      this.onFinalize();
      if (cb) cb(val);
      return;
    }
    if (!this.choiceActive) return;
    const selected: 'YES' | 'NO' = this.choiceIndex === 0 ? 'YES' : 'NO';
    BattleAudio.playMenuSound(selected === 'YES' ? 'CONFIRM' : 'CANCEL');
    const cb = this.choiceOnSelect;
    this.clearYesNo();
    this.onFinalize();
    if (cb) cb(selected);
  }

  public cancel(): void {
    if (this.menuChoiceActive) {
      BattleAudio.playMenuSound('CANCEL');
      const cb = this.menuChoiceOnSelect;
      this.clearMenu();
      this.onFinalize();
      if (cb) cb(null);
      return;
    }
    if (!this.choiceActive) return;
    this.choiceIndex = 1;
    this.renderChoiceBoxCursor();
    BattleAudio.playMenuSound('CANCEL');
    const cb = this.choiceOnSelect;
    this.clearYesNo();
    this.onFinalize();
    if (cb) cb('NO');
  }
}
