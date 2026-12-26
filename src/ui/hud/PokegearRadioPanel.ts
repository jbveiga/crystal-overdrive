/**
 * @fileoverview The Pokégear's radio card: the dial, the station name and the show's scrolling text.
 * @layer ui
 */

import { playShow, type RadioLine } from '../../world/radio/radioShows';
import { isPersistentRadioMusic } from '../../world/radio/radioEffects';
import { frequencyOf, hasRadioCard, KNOB_MAX, KNOB_STEP, stationAt, type RadioContext, type StationId } from '../../world/radio/radioStations';

/** The original moves the text on every 100 frames. */
export const RADIO_LINE_MS = 1670;

export class PokegearRadioPanel {
  /** Where the dial was left; the original starts it at the bottom. */
  private knob = 0;
  private context: (() => RadioContext) | null = null;
  private show: Generator<RadioLine, void, undefined> | null = null;
  private activeStationId: StationId | null = null;
  private lines: string[] = [];
  private name = '';
  private timer?: ReturnType<typeof setInterval>;
  private listening = false;

  constructor(private readonly root: HTMLElement) {
    this.root.querySelector('#pokegear-radio-down')?.addEventListener('click', () => this.turn(-KNOB_STEP));
    this.root.querySelector('#pokegear-radio-up')?.addEventListener('click', () => this.turn(KNOB_STEP));
  }

  public setContext(context: () => RadioContext): void {
    this.context = context;
  }

  /** The currently tuned station (music stations stay active after closing the Pokégear). */
  public getActiveStationId(): StationId | null {
    return this.activeStationId;
  }

  /** Shows the radio if the player owns the Radio Card, tuned where it was left. */
  public open(): void {
    this.close();
    const section = this.root.querySelector('#pokegear-radio') as HTMLElement | null;
    if (!section) return;
    const owned = this.context ? hasRadioCard(this.context().flags) : false;
    section.style.display = owned ? 'block' : 'none';
    if (!owned) return;
    window.addEventListener('keydown', this.onKey);
    this.listening = true;
    this.tune();
  }

  public close(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.show = null;
    if (!isPersistentRadioMusic(this.activeStationId)) {
      this.activeStationId = null;
    }
    if (this.listening) window.removeEventListener('keydown', this.onKey);
    this.listening = false;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    const step = e.code === 'ArrowUp' || e.code === 'KeyW' ? KNOB_STEP : e.code === 'ArrowDown' || e.code === 'KeyS' ? -KNOB_STEP : 0;
    if (!step) return;
    e.preventDefault();
    this.turn(step);
  };

  private turn(step: number): void {
    const knob = Math.max(0, Math.min(KNOB_MAX, this.knob + step));
    if (knob === this.knob) return;
    this.knob = knob;
    this.tune();
  }

  private tune(): void {
    if (!this.context) return;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    const ctx = this.context();
    const station = stationAt(this.knob, ctx);
    this.activeStationId = station?.id ?? null;
    this.show = station ? playShow(station.id, this.context) : null;
    this.name = station?.name ?? '';
    this.lines = [];
    this.advance();
    if (this.show) this.timer = setInterval(() => this.advance(), RADIO_LINE_MS);
    ctx.onTune?.(this.activeStationId);
  }

  private advance(): void {
    const next = this.show?.next().value;
    if (next) {
      this.lines = [...this.lines, next.text].slice(-2);
      this.name = next.name ?? this.name;
    }
    this.setText('#pokegear-radio-frequency', `${frequencyOf(this.knob)} MHz`);
    this.setText('#pokegear-radio-name', this.name);
    this.setText('#pokegear-radio-line-1', this.lines[0] ?? '');
    this.setText('#pokegear-radio-line-2', this.lines[1] ?? '');
  }

  private setText(selector: string, text: string): void {
    const element = this.root.querySelector(selector) as HTMLElement | null;
    if (element) element.innerText = text;
  }
}
