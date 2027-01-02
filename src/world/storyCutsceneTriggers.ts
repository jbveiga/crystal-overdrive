/**
 * @fileoverview Zero-context wrappers over StoryCutscenes: each trigger closes over a lazy context getter.
 * @module storyCutsceneTriggers
 * @role Cutscene trigger binding
 * @exports createStoryCutsceneTriggers
 * @layer world
 */
import type { GridEntity } from './GridPhysics';
import { StoryCutscenes, type StoryCutsceneContext } from './StoryCutscenes';

export function createStoryCutsceneTriggers(getCtx: () => StoryCutsceneContext) {
  const SC = StoryCutscenes;
  return {
    triggerSlowpokeWellGruntIntercept: async (g: GridEntity) => SC.triggerSlowpokeWellGruntIntercept(g, getCtx()),
    triggerAzaleaRivalAmbush: () => SC.triggerAzaleaRivalAmbush(getCtx()),
    triggerCherrygroveRivalAmbush: () => SC.triggerCherrygroveRivalAmbush(getCtx()),
    triggerBurnedTowerRivalBattle: () => SC.triggerBurnedTowerRivalBattle(getCtx()),
    triggerBeastsAwakeningCutscene: () => SC.triggerBeastsAwakeningCutscene(getCtx()),
    triggerOlivineRivalConfrontation: () => SC.triggerOlivineRivalConfrontation(getCtx()),
    triggerCianwoodSuicuneAndEusine: () => SC.triggerCianwoodSuicuneAndEusine(getCtx()),
    triggerRoute42Suicune: () => SC.triggerRoute42Suicune(getCtx()),
    triggerRoute36Suicune: () => SC.triggerRoute36Suicune(getCtx()),
    triggerVermilionPortSuicune: () => SC.triggerVermilionPortSuicune(getCtx()),
    triggerMountMoonRival: () => SC.triggerMountMoonRival(getCtx()),
    triggerBurnedTowerEusineIntro: () => SC.triggerBurnedTowerEusineIntro(getCtx()),
    triggerIndigoPlateauRival: (coordX: number) => SC.triggerIndigoPlateauRival(getCtx(), coordX),
  };
}
