/**
 * @fileoverview In-game speed and option controls wired at boot (moved out of main.ts).
 * @module ui/gameSettingsControls
 * @role Settings Wiring
 * @exports createGameSettingsControls, GameSettingsDeps
 * @layer ui
 * @sections L1-20: Micro-Header & Imports | L22-35: Dependencies | L37-100: Controls
 */
import { eventBus } from '../core/EventBus';
import { BattleAudio } from '../audio/BattleAudio';
import type { AudioManager } from '../audio/AudioManager';
import type { GameClock } from '../core/GameClock';
import type { BattleRenderer } from '../render/BattleRenderer';
import type { BattleHUD } from './BattleHUD';
import type { OverworldHUD } from './OverworldHUD';
import type { BagAndMartUI } from './BagAndMartUI';
import type { PartyManagementUI } from './PartyManagementUI';
import type { StartMenuUI } from './StartMenuUI';
import type { DisplayThemeManager } from './DisplayThemeManager';
import type { GameOptions, SpeedMultiplier } from '../types/game';

/** The `get...` members are read at call time: those objects are created after these controls. */
export interface GameSettingsDeps {
  gameClock: GameClock;
  gameOptions: GameOptions;
  audioManager: AudioManager;
  displayThemeManager: DisplayThemeManager;
  bagUI: BagAndMartUI;
  partyUI: PartyManagementUI;
  getStartMenuUI: () => StartMenuUI;
  getOverworldHUD: () => OverworldHUD | undefined;
  getBattleHUD: () => BattleHUD | undefined;
  getBattleRenderer: () => BattleRenderer | undefined;
  saveCurrentGame: () => Promise<void>;
}

export function createGameSettingsControls(deps: GameSettingsDeps) {
  const { gameClock, gameOptions, audioManager, displayThemeManager, bagUI, partyUI, saveCurrentGame } = deps;

  const showPlayerSpeed = (speed: SpeedMultiplier): void => {
    bagUI.setSpeedMultiplier(speed);
    partyUI.setSpeedMultiplier(speed);
    deps.getStartMenuUI().setSpeedMultiplier(speed);
  };

  const setBattleSpeed = (speed: SpeedMultiplier): SpeedMultiplier => {
    gameClock.battleSpeed = speed;
    gameOptions.battleSpeedMultiplier = speed;
    deps.getBattleRenderer()?.setSpeedMultiplier(speed);
    deps.getBattleHUD()?.setSpeedMultiplier(speed);
    void saveCurrentGame();
    return speed;
  };

  const cycleBattleSpeed = (): SpeedMultiplier =>
    setBattleSpeed(gameClock.battleSpeed === 1 ? 2 : gameClock.battleSpeed === 2 ? 3 : 1);

  const setTextSpeed = (speed: GameOptions['textSpeed']): GameOptions['textSpeed'] => {
    gameOptions.textSpeed = speed;
    deps.getOverworldHUD()?.setTextSpeed(speed);
    deps.getBattleHUD()?.setTextSpeed(speed);
    void saveCurrentGame();
    return speed;
  };

  const cycleTextSpeed = (): GameOptions['textSpeed'] => {
    const speeds: Array<GameOptions['textSpeed']> = ['SLOW', 'MID', 'FAST', 'INSTANT'];
    return setTextSpeed(speeds[(speeds.indexOf(gameOptions.textSpeed ?? 'MID') + 1) % speeds.length]);
  };

  const cyclePlayerSpeed = (): SpeedMultiplier => {
    const newSpeed = gameClock.cyclePlayerSpeed();
    gameOptions.playerSpeedDefault = newSpeed;
    showPlayerSpeed(newSpeed);
    deps.getOverworldHUD()?.updateSpeedDisplay(newSpeed);
    eventBus.emit('player:speedChanged', { playerSpeed: newSpeed });
    void saveCurrentGame();
    return newSpeed;
  };

  /** Applies options chosen on the title screen (the caller has already merged them into gameOptions). */
  const applyOptions = (opts: GameOptions): void => {
    const hud = deps.getOverworldHUD()!;
    audioManager.setBgmVolume(opts.bgmVolume);
    audioManager.setSfxVolume(opts.soundVolume);
    gameClock.playerSpeed = opts.playerSpeedDefault;
    if (opts.battleSpeedMultiplier) setBattleSpeed(opts.battleSpeedMultiplier);
    if (opts.textSpeed) setTextSpeed(opts.textSpeed);
    if (opts.touchControlStyle) hud.setTouchControlStyle(opts.touchControlStyle);
    if (opts.crtScanlines !== undefined) displayThemeManager.setCrtScanlines(opts.crtScanlines);
    if (opts.gbcPalette) displayThemeManager.setPalette(opts.gbcPalette);
    if (opts.lowHpBeepEnabled !== undefined) BattleAudio.setLowHpBeepEnabled(opts.lowHpBeepEnabled);
    if (opts.chiptuneMode !== undefined) audioManager.setChiptuneMode(opts.chiptuneMode);
    hud.updateSpeedDisplay(gameClock.playerSpeed);
    showPlayerSpeed(gameClock.playerSpeed);
    void saveCurrentGame();
  };

  return { setBattleSpeed, cycleBattleSpeed, setTextSpeed, cycleTextSpeed, cyclePlayerSpeed, applyOptions };
}
