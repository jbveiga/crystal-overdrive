import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/game';
import { ScriptedWalk } from '../../src/world/ScriptedWalk';
import { StoryCutscenes, type StoryCutsceneContext } from '../../src/world/StoryCutscenes';
import { MapManager } from '../../src/world/MapManager';
import { TrackedStoryFlagSet } from '../../src/world/ActiveNpcCache';
import { createNpcsByMap } from '../../src/world/npcData';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');

function loadMap(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps', `${mapId}.json`), 'utf8'));
}

function readRawAsm(fileName: string): string {
  return fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', fileName), 'utf8');
}

function createScheduler() {
  const queue: Array<{ cb: () => void; delay: number }> = [];
  const recordedDelays: number[] = [];
  return {
    recordedDelays,
    schedule: (cb: () => void, delay: number) => {
      recordedDelays.push(delay);
      queue.push({ cb, delay });
      return queue.length;
    },
    flushAll: (max = 100) => {
      let n = 0;
      while (queue.length > 0 && n < max) {
        queue.shift()!.cb();
        n++;
      }
    },
  };
}

function clickDialogueUntilClosed(hud: OverworldHUD, doc: MockDocument, maxClicks = 25): void {
  const box = doc.getElementById('dialogue-box');
  expect(box).toBeTruthy();
  let clicks = 0;
  while (hud.isDialogueOpen() && clicks < maxClicks) {
    box!.click();
    clicks++;
  }
  expect(hud.isDialogueOpen()).toBe(false);
}

function makeSceneCtx(
  hud: OverworldHUD,
  mapId: string,
  playerX: number,
  playerY: number,
  speed = 1
) {
  const mapManager = new MapManager();
  mapManager.registerMap(loadMap(mapId));
  mapManager.setCurrentMap(mapId);

  const player: GridEntity = {
    id: 'player',
    x: playerX,
    y: playerY,
    gridX: playerX,
    gridY: playerY,
    targetX: playerX,
    targetY: playerY,
    renderX: playerX,
    renderY: playerY,
    direction: 'RIGHT',
    isMoving: false,
    progress: 0,
    isPlayer: true,
  };

  const npcsByMap = createNpcsByMap();
  const storyFlags = new TrackedStoryFlagSet();
  const sched = createScheduler();
  const battleCalls: Array<{ onVictory: () => void }> = [];

  const ctx: StoryCutsceneContext = {
    player,
    playerName: 'GOLD',
    rivalName: 'SILVER',
    playerParty: [],
    storyFlags,
    defeatedTrainers: new Set<string>(),
    npcsByMap,
    mapManager,
    gameClock: { playerSpeed: speed },
    audioManager: { playBattleBgm: vi.fn(), playMapBgm: vi.fn() },
    overworldHUD: hud,
    triggerBattle: (_mon, opts) => {
      battleCalls.push({ onVictory: opts.onVictory });
    },
    handleTrainerDefeatRewards: vi.fn(),
    saveCurrentGame: vi.fn(),
    setCutsceneLocked: vi.fn(),
    schedule: sched.schedule,
  };

  return { ctx, sched, battleCalls };
}

describe('World MISSING rows audit & rival big_step / Azalea approach parity', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;

  beforeEach(() => {
    const env = installMockDomGlobals();
    doc = env.doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container');
    hud.setTextSpeed('INSTANT');
    vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {});
  });

  it('ScriptedWalk fast mode runs at half the normal step duration (big_step)', async () => {
    const normalMs = ScriptedWalk.getStepDurationMs(1);
    const fastMs = Math.max(1, Math.round(normalMs / 2));

    const schedNormal = createScheduler();
    const schedFast = createScheduler();
    const mkEntity = (): GridEntity => ({
      id: 'actor',
      x: 5,
      y: 5,
      targetX: 5,
      targetY: 5,
      renderX: 5,
      renderY: 5,
      direction: 'LEFT',
      isMoving: false,
      progress: 0,
    });

    const p1 = ScriptedWalk.walkPath(mkEntity(), ['LEFT', 'LEFT'], { speed: 1, schedule: schedNormal.schedule });
    schedNormal.flushAll();
    await p1;

    const p2 = ScriptedWalk.walkPath(mkEntity(), ['LEFT', 'LEFT'], {
      speed: 1,
      fast: true,
      schedule: schedFast.schedule,
    });
    schedFast.flushAll();
    await p2;

    expect(schedNormal.recordedDelays).toEqual([normalMs, normalMs]);
    expect(schedFast.recordedDelays).toEqual([fastMs, fastMs]);
  });

  it('Cherrygrove rival exit uses big_step (fast) delays matching maps__CherrygroveCity.asm', () => {
    const asm = readRawAsm('maps__CherrygroveCity.asm');
    const exitBlock = asm.split('CherrygroveCity_RivalExitsStageLeft:')[1].split('step_end')[0];
    const bigStepLines = exitBlock.match(/big_step\s+(LEFT|RIGHT|UP|DOWN)/g) ?? [];
    expect(bigStepLines.length).toBe(8);

    const normalMs = ScriptedWalk.getStepDurationMs(1);
    const fastMs = Math.max(1, Math.round(normalMs / 2));

    const { ctx, sched, battleCalls } = makeSceneCtx(hud, 'cherrygrove_city', 33, 6, 1);
    StoryCutscenes.triggerCherrygroveRivalAmbush(ctx);
    sched.flushAll();
    const approachDelays = [...sched.recordedDelays];
    expect(approachDelays.every((d) => d === normalMs)).toBe(true);

    sched.recordedDelays.length = 0;
    clickDialogueUntilClosed(hud, doc);
    expect(battleCalls).toHaveLength(1);
    battleCalls[0].onVictory();
    clickDialogueUntilClosed(hud, doc);
    sched.flushAll();

    // Exit uses big_step (fast: true) for every tile.
    expect(sched.recordedDelays.length).toBeGreaterThan(0);
    expect(sched.recordedDelays.every((d) => d === fastMs)).toBe(true);
  });

  it.each([
    [5, 10],
    [5, 11],
  ])('Azalea rival spawns at canonical x=11 for coord_event (%i, %i) matching maps__AzaleaTown.asm', (px, py) => {
    const asm = readRawAsm('maps__AzaleaTown.asm');
    expect(asm).toMatch(new RegExp(`coord_event\\s+${px},\\s*${py},\\s*SCENE_AZALEATOWN_RIVAL_BATTLE`));
    expect(asm).toMatch(/object_event\s+11,\s*10,\s*SPRITE_AZALEA_ROCKET.*EVENT_RIVAL_AZALEA_TOWN/);

    const { ctx, sched } = makeSceneCtx(hud, 'azalea_town', px, py, 1);
    StoryCutscenes.triggerAzaleaRivalAmbush(ctx);
    // Step 1 executes synchronously in schedule mode (11 -> 10), so initial spawn was x=11.
    const rival = ctx.npcsByMap.azalea_town.find((n) => n.id === 'azalea_rival_cutscene')!;
    expect(rival.x).toBe(10);
    sched.flushAll();
    expect(rival.x).toBe(px + 1);
    // Canonical approach from x=11 to x=6 is 5 LEFT steps.
    expect(sched.recordedDelays).toHaveLength(5);
  });

  it('confirms already-fixed first-half World MISSING rows remain present', () => {
    const npcs = createNpcsByMap();
    // Copycat monster doll at (2,1)
    expect(npcs.copycats_house_2f.some((n) => n.id === 'copycats_monster_doll' && n.x === 2 && n.y === 1)).toBe(true);
    // Pass 3 5 Pokemon NPCs
    expect(npcs.blackthorn_dragon_speech_house.some((n) => n.id === 'dragon_speech_dratini')).toBe(true);
    expect(npcs.dance_theater.some((n) => n.id === 'dance_theater_rhydon')).toBe(true);
    expect(npcs.radio_tower_2f.some((n) => n.id === 'radio_2f_jigglypuff')).toBe(true);
    expect(npcs.radio_tower_4f.some((n) => n.id === 'radio_4f_meowth')).toBe(true);
    expect(npcs.violet_nickname_speech_house.some((n) => n.id === 'nickname_house_pidgey')).toBe(true);
  });
});
