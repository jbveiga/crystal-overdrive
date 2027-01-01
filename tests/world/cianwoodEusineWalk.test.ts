import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { SuicuneAndBeastsCutscenes } from '../../src/world/SuicuneAndBeastsCutscenes';
import { createOlivineToIndigoNpcs } from '../../src/world/npcs/olivineToIndigoNpcs';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { GridEntity } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers, type MockDocument } from '../helpers/MockDomEnv';

// Original: scripts/pokecrystal_raw/maps__CianwoodCity.asm (ApproachMovement 4x UP, DepartMovement 4x DOWN)
const asm = fs.readFileSync(path.resolve(__dirname, '../../scripts/pokecrystal_raw/maps__CianwoodCity.asm'), 'utf8');
const steps = (label: string) => {
  const body = asm.split(`${label}:`)[1].split('step_end')[0];
  return [...body.matchAll(/step (\w+)/g)].map((m) => m[1]);
};

function clickAll(hud: OverworldHUD, doc: MockDocument): void {
  const box = doc.getElementById('dialogue-box')!;
  for (let i = 0; i < 25 && hud.isDialogueOpen(); i++) box.click();
}

describe('Cianwood Eusine walks the original steps', () => {
  let doc: MockDocument;
  let hud: OverworldHUD;
  const spies: Array<{ mockRestore: () => void }> = [];

  beforeEach(() => {
    vi.useFakeTimers();
    doc = installMockDomGlobals().doc;
    resetDefaultContainers(doc);
    hud = new OverworldHUD('overworld-hud-container');
    hud.setTextSpeed('INSTANT');
    spies.push(vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {}));
    spies.push(vi.spyOn(BattleAudio, 'playOverworldSound').mockImplementation(() => {}));
  });
  afterEach(() => {
    spies.splice(0).forEach((s) => s.mockRestore());
    vi.useRealTimers();
  });

  it('original movement lists are 4 UP and 4 DOWN', () => {
    expect(steps('CianwoodCityEusineApproachMovement')).toEqual(['UP', 'UP', 'UP', 'UP']);
    expect(steps('CianwoodCityEusineDepartMovement')).toEqual(['DOWN', 'DOWN', 'DOWN', 'DOWN']);
  });

  it('steps up tile by tile to the player, then walks 4 down and disappears', async () => {
    const npcs = createOlivineToIndigoNpcs().cianwood_city;
    const eusine = npcs.find((n) => n.id === 'cianwood_eusine')!;
    const startY = eusine.y;
    const player = { id: 'player', x: 11, y: startY - 5, direction: 'UP', isMoving: false, progress: 0 } as GridEntity;
    let locked = false;
    let battle: any = null;
    const ctx: any = {
      player,
      playerName: 'GOLD',
      storyFlags: new Set<string>(),
      defeatedTrainers: new Set(),
      playerParty: [],
      audioManager: { playBattleBgm: vi.fn(), restoreOverworldBgm: vi.fn() },
      overworldRenderer: { showEmotionBubble: vi.fn() },
      overworldHUD: hud,
      npcsByMap: { cianwood_city: npcs },
      gameClock: { playerSpeed: 1, battleSpeed: 1 },
      triggerBattle: (_e: unknown, o: unknown) => {
        battle = o;
      },
      saveCurrentGame: () => {},
      setCutsceneLocked: (l: boolean) => {
        locked = l;
      },
    };
    SuicuneAndBeastsCutscenes.triggerCianwoodSuicuneAndEusine(ctx);
    await vi.advanceTimersByTimeAsync(600 + 400 + 500); // Suicune hops and leaves
    // Walking is not a snap: right after Suicune leaves Eusine is still below the player's neighbour tile
    expect(eusine.y).toBeGreaterThan(player.y + 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect([eusine.x, eusine.y, eusine.direction]).toEqual([11, startY - 4, 'UP']);
    expect(eusine.y).toBe(player.y + 1);

    clickAll(hud, doc); // Suicune text, then Eusine's talk opens the battle
    expect(battle).toBeTruthy();
    battle.onVictory();
    clickAll(hud, doc);
    expect(locked).toBe(true); // still walking away
    const list = () => ctx.npcsByMap.cianwood_city as GridEntity[];
    expect(list().some((n) => n.id === 'cianwood_eusine_cutscene')).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(list().some((n) => n.id.startsWith('cianwood_eusine'))).toBe(false);
    expect(locked).toBe(false);
  });
});
