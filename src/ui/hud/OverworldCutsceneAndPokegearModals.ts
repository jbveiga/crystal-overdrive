/**
 * @fileoverview OverworldCutsceneAndPokegearModals domain module implementation.
 * @module ui/hud/OverworldCutsceneAndPokegearModals
 * @role OverworldCutsceneAndPokegearModals Component
 * @exports CutsceneAndPokegearContext, OverworldCutsceneAndPokegearModals
 * @layer ui
 * @sections L1-15: Micro-Header & Imports | L16-215: Implementation | L216-431: Handlers & Exports
 */

import type { RoamerState } from '../../types/game';
import type { RadioContext, StationId } from '../../world/radio/radioStations';
import { PokegearRadioPanel } from './PokegearRadioPanel';
import { BattleAudio } from '../../audio/BattleAudio';
import { trapDialogFocus, type DialogFocusTrap } from '../dialogFocus';

export type HealMachinePlayer = (partyCount: number, onDone: () => void) => boolean;

/** Input hold when no renderer is attached. */
const HEAL_HOLD_MS = 2000;

export interface CutsceneAndPokegearContext {
  rootElement: HTMLElement;
  toastBanner: HTMLDivElement;
  onClearActiveDirection: () => void;
}

export class OverworldCutsceneAndPokegearModals {
  private ctx: CutsceneAndPokegearContext;
  private toastTimeout?: ReturnType<typeof setTimeout>;
  private starterFocusTrap: DialogFocusTrap | null = null;
  private pokegearFocusTrap: DialogFocusTrap | null = null;
  private pokegearOnClose: (() => void) | null = null;
  private healFocusTrap: DialogFocusTrap | null = null;
  private fieldRestFocusTrap: DialogFocusTrap | null = null;
  private tradeFocusTrap: DialogFocusTrap | null = null;

  private radio: PokegearRadioPanel | null = null;

  constructor(ctx: CutsceneAndPokegearContext) {
    this.ctx = ctx;
  }

  public setRadioContext(context: () => RadioContext): void {
    this.getRadio().setContext(context);
  }

  public getActiveRadioStation(): StationId | null {
    return this.radio?.getActiveStationId() ?? null;
  }

  private getRadio(): PokegearRadioPanel {
    return (this.radio ??= new PokegearRadioPanel(this.ctx.rootElement));
  }

  public isAnyModalOpen(): boolean {
    const starterModal = this.ctx.rootElement.querySelector('#starter-choice-modal') as HTMLElement | null;
    const starterOpen = starterModal ? starterModal.style.display === 'flex' : false;
    const healOverlay = this.ctx.rootElement.querySelector('#pokecenter-heal-overlay') as HTMLElement | null;
    const healOpen = healOverlay ? healOverlay.style.display === 'flex' : false;
    const fieldRestOverlay = this.ctx.rootElement.querySelector('#field-rest-overlay') as HTMLElement | null;
    const fieldRestOpen = fieldRestOverlay ? fieldRestOverlay.style.display === 'block' : false;
    const tradeOverlay = this.ctx.rootElement.querySelector('#pokemon-trade-overlay') as HTMLElement | null;
    const tradeOpen = tradeOverlay ? tradeOverlay.style.display === 'flex' : false;
    return starterOpen || healOpen || fieldRestOpen || tradeOpen;
  }

  public playTradeAnimation(
    params: {
      givenSpeciesId: string;
      givenName: string;
      receivedSpeciesId: string;
      receivedName: string;
      traderName: string;
    },
    onComplete?: () => void
  ): void {
    this.ctx.onClearActiveDirection();
    let overlay = this.ctx.rootElement.querySelector('#pokemon-trade-overlay') as HTMLDivElement | null;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'pokemon-trade-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-labelledby', 'pokemon-trade-title');
      overlay.setAttribute('tabindex', '-1');
      overlay.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: radial-gradient(circle, rgba(56, 189, 248, 0.22) 0%, rgba(15, 23, 42, 0.88) 100%);
        display: none;
        align-items: center;
        justify-content: center;
        z-index: 68;
        pointer-events: auto;
      `;
      this.ctx.rootElement.appendChild(overlay);
    }

    const givenSprite = `./assets/sprites/pokemon/${params.givenSpeciesId.toLowerCase()}_front.png`;
    const receivedSprite = `./assets/sprites/pokemon/${params.receivedSpeciesId.toLowerCase()}_front.png`;

    overlay.innerHTML = `
      <div style="
        width: min(420px, 92vw);
        background: linear-gradient(180deg, rgba(15, 23, 42, 0.98) 0%, rgba(10, 15, 29, 0.99) 100%);
        border: 3px solid #38bdf8;
        outline: 3px solid #1e293b;
        box-shadow: 0 14px 40px rgba(0, 0, 0, 0.85), 0 0 28px rgba(56, 189, 248, 0.4);
        border-radius: 14px;
        padding: 20px 22px;
        color: #f8fafc;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
      ">
        <div id="pokemon-trade-title" style="font-size: 11px; font-weight: 800; color: #38bdf8; letter-spacing: 1.2px;">🔄 LINK CABLE POKéMON TRADE</div>
        <div style="
          position: relative;
          width: 100%;
          height: 120px;
          background: rgba(30, 41, 59, 0.85);
          border: 1.5px solid rgba(56, 189, 248, 0.4);
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        ">
          <div id="trade-cable-beam" style="
            position: absolute;
            width: 85%;
            height: 4px;
            background: linear-gradient(90deg, transparent, #38bdf8, #facc15, #38bdf8, transparent);
            box-shadow: 0 0 12px #38bdf8;
            opacity: 0.85;
          "></div>
          <div id="trade-sprite-stage" style="
            position: relative;
            z-index: 2;
            width: 92px;
            height: 92px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(56, 189, 248, 0.35) 0%, rgba(15, 23, 42, 0.95) 75%);
            border: 2px solid #38bdf8;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 0 18px rgba(56, 189, 248, 0.5);
            transition: transform 0.32s ease, border-color 0.32s ease, box-shadow 0.32s ease;
          ">
            <img id="trade-pokemon-img" src="${givenSprite}" alt="${params.givenName}" onerror="this.onerror=null;this.src='./assets/sprites/pokemon/marill_front.png';" style="width: 68px; height: 68px; image-rendering: pixelated; object-fit: contain; transition: transform 0.28s ease, opacity 0.28s ease;" />
          </div>
        </div>
        <div id="trade-status-caption" style="font-size: 14px; font-weight: 800; color: #e2e8f0; text-align: center; min-height: 22px;">
          Sending ${params.givenName} to ${params.traderName}…
        </div>
      </div>
    `;

    overlay.style.display = 'flex';
    this.tradeFocusTrap?.release({ restoreFocus: false });
    this.tradeFocusTrap = trapDialogFocus(overlay);
    BattleAudio.playCry(params.givenSpeciesId.toLowerCase());

    setTimeout(() => {
      const img = overlay?.querySelector('#trade-pokemon-img') as HTMLImageElement | null;
      const stage = overlay?.querySelector('#trade-sprite-stage') as HTMLDivElement | null;
      const caption = overlay?.querySelector('#trade-status-caption') as HTMLDivElement | null;
      if (img) {
        img.style.transform = 'scale(0.15) rotate(180deg)';
        img.style.opacity = '0';
      }
      if (stage) {
        stage.style.transform = 'scale(0.75)';
        stage.style.borderColor = '#facc15';
        stage.style.boxShadow = '0 0 24px rgba(250, 204, 21, 0.75)';
      }
      if (caption) {
        caption.style.color = '#facc15';
        caption.innerText = `⚡ Link Cable transfer in progress…`;
      }
      BattleAudio.playMenuSound('CONFIRM');
    }, 650);

    setTimeout(() => {
      const img = overlay?.querySelector('#trade-pokemon-img') as HTMLImageElement | null;
      const stage = overlay?.querySelector('#trade-sprite-stage') as HTMLDivElement | null;
      const caption = overlay?.querySelector('#trade-status-caption') as HTMLDivElement | null;
      if (img) {
        img.src = receivedSprite;
        img.alt = params.receivedName;
        img.style.transform = 'scale(1) rotate(0deg)';
        img.style.opacity = '1';
      }
      if (stage) {
        stage.style.transform = 'scale(1.08)';
        stage.style.borderColor = '#4ade80';
        stage.style.boxShadow = '0 0 24px rgba(74, 222, 128, 0.75)';
      }
      if (caption) {
        caption.style.color = '#4ade80';
        caption.innerText = `✨ Received ${params.receivedName} from ${params.traderName}!`;
      }
      BattleAudio.playCry(params.receivedSpeciesId.toLowerCase());
      BattleAudio.playOverworldSound('FANFARE');
    }, 1300);

    setTimeout(() => {
      if (overlay) overlay.style.display = 'none';
      this.tradeFocusTrap?.release();
      this.tradeFocusTrap = null;
      if (onComplete) onComplete();
    }, 2250);
  }

  public playFieldRestAnimation(onComplete?: () => void): void {
    this.ctx.onClearActiveDirection();
    let overlay = this.ctx.rootElement.querySelector('#field-rest-overlay') as HTMLDivElement | null;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'field-rest-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Resting and healing party');
      overlay.setAttribute('tabindex', '-1');
      overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: #ffffff;
        z-index: 60;
        opacity: 0;
        pointer-events: auto;
        display: none;
        transition: opacity 0.22s ease-in-out;
      `;
      this.ctx.rootElement.appendChild(overlay);
    } else {
      overlay.style.background = '#ffffff';
    }

    overlay.style.display = 'block';
    overlay.style.opacity = '1';
    this.fieldRestFocusTrap?.release({ restoreFocus: false });
    this.fieldRestFocusTrap = trapDialogFocus(overlay);
    BattleAudio.playOverworldSound('HEAL_JINGLE');

    setTimeout(() => {
      if (overlay) overlay.style.opacity = '0';
    }, 870);

    setTimeout(() => {
      if (overlay) overlay.style.display = 'none';
      this.fieldRestFocusTrap?.release();
      this.fieldRestFocusTrap = null;
      if (onComplete) onComplete();
    }, 1120);
  }

  private poisonFlashTimer: ReturnType<typeof setTimeout> | null = null;

  /** Flashes the lavender poison palette tint from Crystal's LoadPoisonBGPals (palred 28, palgreen 21, palblue 31). */
  public playPoisonFlash(): void {
    let overlay = this.ctx.rootElement.querySelector('#poison-step-flash-overlay') as HTMLDivElement | null;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'poison-step-flash-overlay';
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(224, 168, 248, 0.52);
        z-index: 55;
        opacity: 0;
        pointer-events: none;
        display: none;
      `;
      this.ctx.rootElement.appendChild(overlay);
    }
    if (this.poisonFlashTimer !== null) {
      clearTimeout(this.poisonFlashTimer);
      this.poisonFlashTimer = null;
    }
    overlay.style.display = 'block';
    overlay.style.opacity = '1';
    this.poisonFlashTimer = setTimeout(() => {
      this.poisonFlashTimer = null;
      if (overlay) {
        overlay.style.opacity = '0';
        overlay.style.display = 'none';
      }
    }, 120);
  }

  /** Draws the healing machine on the map; returns false when this map has none. */
  private healMachine: HealMachinePlayer | null = null;

  public setHealMachinePlayer(player: HealMachinePlayer): void {
    this.healMachine = player;
  }

  /**
   * The animation itself is drawn on the map. This only holds input with an
   * invisible dialog, which also tells screen readers what is happening.
   */
  public playHealingAnimation(partyCount: number, onComplete?: () => void): void {
    this.ctx.onClearActiveDirection();

    let overlay = this.ctx.rootElement.querySelector('#pokecenter-heal-overlay') as HTMLDivElement | null;
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'pokecenter-heal-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Healing your Pokémon');
      overlay.setAttribute('tabindex', '-1');
      overlay.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;display:none;z-index:65;pointer-events:auto;';
      this.ctx.rootElement.appendChild(overlay);
    }
    const blocker = overlay;

    const done = (): void => {
      blocker.style.display = 'none';
      this.healFocusTrap?.release();
      this.healFocusTrap = null;
      onComplete?.();
    };

    blocker.style.display = 'flex';
    this.healFocusTrap?.release({ restoreFocus: false });
    this.healFocusTrap = trapDialogFocus(blocker);

    if (!this.healMachine) {
      setTimeout(done, HEAL_HOLD_MS);
    } else if (!this.healMachine(partyCount, done)) {
      // Healed somewhere without a machine: the original only fades the screen.
      blocker.style.display = 'none';
      this.healFocusTrap?.release({ restoreFocus: false });
      this.healFocusTrap = null;
      this.playFieldRestAnimation(onComplete);
    }
  }

  public openStarterChoiceModal(
    speciesId: 'cyndaquil' | 'totodile' | 'chikorita',
    speciesLabel: string,
    typeLabel: string,
    onConfirm: () => void,
    onCancel?: () => void
  ): void {
    this.ctx.onClearActiveDirection();
    let modal = this.ctx.rootElement.querySelector('#starter-choice-modal') as HTMLDivElement | null;
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'starter-choice-modal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'starter-choice-title');
      modal.style.cssText = `
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        width: min(420px, 92vw);
        background: linear-gradient(180deg, rgba(15, 23, 42, 0.98) 0%, rgba(10, 15, 29, 0.99) 100%);
        border: 3px solid #f8fafc;
        outline: 3px solid #1e293b;
        box-shadow: 0 14px 40px rgba(0, 0, 0, 0.85), inset 0 0 0 2px #38bdf8;
        border-radius: 12px;
        padding: 18px 20px;
        color: #f8fafc;
        display: none;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        z-index: 60;
        pointer-events: auto;
      `;
      this.ctx.rootElement.appendChild(modal);
    }

    const accentColor =
      speciesId === 'cyndaquil' ? '#ef4444' : speciesId === 'totodile' ? '#38bdf8' : '#22c55e';

    modal.innerHTML = `
      <div id="starter-choice-title" style="font-size: 11px; font-weight: 800; color: ${accentColor}; letter-spacing: 1px;">🔴 PROF. ELM'S STARTER POKé BALL</div>
      <div style="
        width: 88px;
        height: 88px;
        background: rgba(30, 41, 59, 0.85);
        border: 2px solid ${accentColor};
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 18px ${accentColor}55;
      ">
        <img src="./assets/sprites/pokemon/${speciesId}_front.png" alt="${speciesLabel}" onerror="this.onerror=null;this.src='./assets/sprites/pokemon/marill_front.png';" style="width: 68px; height: 68px; image-rendering: pixelated; object-fit: contain;" />
      </div>
      <div style="font-size: 15px; font-weight: 700; text-align: center; line-height: 1.45;">
        It's <strong>${speciesLabel}</strong>, a <strong>${typeLabel}</strong> POKéMON!<br/>
        Do you want this POKéMON?
      </div>
      <div style="display: flex; gap: 12px; width: 100%; margin-top: 4px;">
        <button id="starter-confirm-yes" style="
          flex: 1;
          background: #16a34a;
          color: #ffffff;
          border: 2px solid #86efac;
          border-radius: 8px;
          padding: 10px;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
        ">YES</button>
        <button id="starter-confirm-no" style="
          flex: 1;
          background: #475569;
          color: #ffffff;
          border: 2px solid #94a3b8;
          border-radius: 8px;
          padding: 10px;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
        ">NO</button>
      </div>
    `;

    modal.style.display = 'flex';
    this.starterFocusTrap?.release({ restoreFocus: false });
    this.starterFocusTrap = trapDialogFocus(modal);

    const close = () => {
      if (modal) modal.style.display = 'none';
      window.removeEventListener('keydown', keyHandler);
      this.starterFocusTrap?.release();
      this.starterFocusTrap = null;
    };

    const keyHandler = (e: KeyboardEvent) => {
      if (!modal || modal.style.display !== 'flex') return;
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyZ') {
        e.preventDefault();
        close();
        onConfirm();
      } else if (e.code === 'Escape' || e.code === 'KeyX') {
        e.preventDefault();
        close();
        if (onCancel) onCancel();
      }
    };
    setTimeout(() => {
      if (modal && modal.style.display === 'flex') {
        window.addEventListener('keydown', keyHandler);
      }
    }, 0);

    modal.querySelector('#starter-confirm-yes')!.addEventListener('click', () => {
      close();
      onConfirm();
    });
    modal.querySelector('#starter-confirm-no')!.addEventListener('click', () => {
      close();
      if (onCancel) onCancel();
    });
  }

  public showToast(message: string, durationMs: number = 3200): void {
    if (!this.ctx.toastBanner) return;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.ctx.toastBanner.style.borderColor = '#38bdf8';
    this.ctx.toastBanner.innerText = message;
    this.ctx.toastBanner.style.display = 'block';
    this.toastTimeout = setTimeout(() => {
      this.ctx.toastBanner.style.display = 'none';
    }, durationMs);
  }

  public showMissionToast(
    title: string,
    subtitle: string,
    type: 'unlocked' | 'progress' | 'completed' = 'progress',
    durationMs: number = 3800
  ): void {
    if (!this.ctx.toastBanner) return;
    if (this.toastTimeout) clearTimeout(this.toastTimeout);

    const borderColor = type === 'completed' ? '#4ade80' : type === 'unlocked' ? '#facc15' : '#38bdf8';
    const headerIcon = type === 'completed' ? '🏆 MISSION COMPLETED' : type === 'unlocked' ? '✨ NEW MISSION' : '📜 MISSION PROGRESS';

    this.ctx.toastBanner.style.borderColor = borderColor;
    this.ctx.toastBanner.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 3px; text-align: center;">
        <span style="font-size: 11px; font-weight: 900; color: ${borderColor}; letter-spacing: 0.8px;">${headerIcon}: ${title}</span>
        <span style="font-size: 13px; font-weight: 700; color: #f8fafc;">${subtitle}</span>
      </div>
    `;
    this.ctx.toastBanner.style.display = 'block';
    this.toastTimeout = setTimeout(() => {
      this.ctx.toastBanner.style.display = 'none';
    }, durationMs);
  }

  public updatePokegear(roamers: RoamerState[], listElement?: HTMLDivElement): void {
    const list = listElement || (this.ctx.rootElement.querySelector('#roamer-status-list') as HTMLDivElement);
    if (!list) return;

    list.innerHTML = '';
    const anyAwakened = roamers.some((r) => r.isAwakened);

    if (!anyAwakened) {
      list.innerHTML = `
        <div style="background: rgba(15, 23, 42, 0.7); border: 1px solid rgba(148, 163, 184, 0.2); border-radius: 8px; padding: 14px; text-align: center; color: #94a3b8; font-size: 13px; line-height: 1.5;">
          📡 <strong>ROAMER RADAR:</strong> Inactive.<br/>No anomalous electromagnetic signatures detected across Johto.
        </div>
      `;
      return;
    }

    for (const r of roamers) {
      if (!r.isAwakened) continue;

      const card = document.createElement('div');
      card.style.cssText = `
        background: #1e293b;
        border-radius: 8px;
        padding: 12px 14px;
        display: flex;
        flex-direction: column;
        gap: 8px;
        border: 1px solid rgba(255, 255, 255, 0.08);
      `;

      const formattedName = r.speciesId.toUpperCase();
      const isRetired = r.isCaught || r.isDefeated || (r.pokemon?.currentHp ?? 1) <= 0;
      const formattedRoute =
        isRetired || !r.currentMapId
          ? 'No longer roaming'
          : r.currentMapId.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

      let statusBadge = `<span style="background: #2563eb; font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: 700;">ROAMING</span>`;
      if (r.isCaught) {
        statusBadge = `<span style="background: #16a34a; font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: 700;">CAUGHT</span>`;
      } else if (r.isDefeated || (r.pokemon?.currentHp ?? 1) <= 0) {
        statusBadge = `<span style="background: #dc2626; font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: 700;">DEFEATED</span>`;
      }

      const hpPct = Math.max(0, Math.min(100, (r.pokemon.currentHp / r.pokemon.stats.hp) * 100));
      const hpColor = hpPct > 50 ? '#22c55e' : hpPct > 20 ? '#eab308' : '#ef4444';
      const condBadge =
        r.pokemon.status && r.pokemon.status !== 'NONE'
          ? `<span style="background: #eab308; color: #0f172a; font-size: 10px; font-weight: 800; padding: 1px 5px; border-radius: 4px;">${r.pokemon.status}</span>`
          : '';

      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <div style="display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 14px; color: #f8fafc;">
              <span>⚡ ${formattedName} (Lv. ${r.pokemon.level})</span>
              ${condBadge}
            </div>
            <div style="font-size: 12px; color: #94a3b8; margin-top: 2px;">📍 ${formattedRoute}</div>
          </div>
          <div>${statusBadge}</div>
        </div>
        <div>
          <div style="display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; margin-bottom: 3px; font-weight: 600;">
            <span>PERSISTENT HP</span>
            <span>${r.pokemon.currentHp} / ${r.pokemon.stats.hp}</span>
          </div>
          <div style="width: 100%; height: 6px; background: #334155; border-radius: 3px; overflow: hidden;">
            <div style="width: ${hpPct}%; height: 100%; background: ${hpColor};"></div>
          </div>
        </div>
      `;

      list.appendChild(card);
    }
  }

  public openPokegear(options?: { onClose?: () => void }): void {
    const pokegearModal = this.ctx.rootElement.querySelector('#pokegear-modal') as HTMLDivElement;
    if (pokegearModal) {
      this.pokegearOnClose = options?.onClose ?? null;
      const closeBtn = this.ctx.rootElement.querySelector('#close-pokegear-btn') as HTMLButtonElement | null;
      if (closeBtn) {
        closeBtn.textContent = this.pokegearOnClose ? '← BACK TO MENU' : '✕ CLOSE';
      }
      pokegearModal.style.display = 'block';
      this.pokegearFocusTrap?.release({ restoreFocus: false });
      this.pokegearFocusTrap = trapDialogFocus(pokegearModal);
      this.getRadio().open();
    }
  }

  public closePokegear(): void {
    this.radio?.close();
    const pokegearModal = this.ctx.rootElement.querySelector('#pokegear-modal') as HTMLDivElement | null;
    if (pokegearModal) {
      pokegearModal.style.display = 'none';
    }
    this.pokegearFocusTrap?.release();
    this.pokegearFocusTrap = null;
    const cb = this.pokegearOnClose;
    this.pokegearOnClose = null;
    cb?.();
  }

  public isPokegearOpen(): boolean {
    const pokegearModal = this.ctx.rootElement.querySelector('#pokegear-modal') as HTMLDivElement | null;
    return pokegearModal?.style.display === 'block';
  }
}
