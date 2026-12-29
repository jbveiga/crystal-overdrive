import { Container, Graphics } from 'pixi.js';
import type { MapData } from '../types/map';
import type { GridEntity } from '../world/GridPhysics';
import { BattleAudio } from '../audio/BattleAudio';
import { prefersReducedMotion } from './reducedMotion';

/**
 * The Pokémon Center healing machine, drawn on the map as in the original
 * (engine/events/heal_machine_anim.asm): a ball per party member appears on the
 * machine, then the colors cycle while the healing jingle plays.
 */

/** Top-left map tile of the healing machine in the Pokémon Center tileset. */
const MACHINE_TILE = 'in_pokecenter_1c_1d_2c_2d';

/** gfx/overworld/heal_machine.png as palette indexes (0 is transparent). */
const MONITOR = ['00000000', '00000000', '00000000', '01111110', '01111110', '00000000', '00000000', '00000000'];
const BALL = ['00000000', '00000000', '00003300', '00032230', '00322223', '00312213', '00031130', '00003300'];

/** gfx/overworld/heal_machine.pal */
const PALETTE = [0xffffff, 0xff9c52, 0xff3a08, 0x000000];

/** Sprite positions in original pixels from the machine tile: [x, y, mirrored]. */
const MONITOR_PARTS: [number, number, boolean][] = [[10, 0, false], [14, 0, false]];
const BALL_SPOTS: [number, number, boolean][] = [
  [8, 6, false], [16, 6, true], [8, 11, false], [16, 11, true], [8, 16, false], [16, 16, true],
];

/** Original timings in 60 Hz frames. */
const TURN_FRAMES = 10;
const BALL_FRAMES = 30;
const FLASH_FRAMES = 10;
const FLASHES = 8;
const END_FRAMES = 30;
const FRAME_MS = 1000 / 60;
/** The game plays the animation at double speed: the original timing (about 5 s for a full party) felt slow (user, 2026-12-25). */
const GAME_SPEEDUP = 2;

export interface HealMachineSounds {
  ball: () => void;
  jingle: () => void;
}

export function findHealMachine(map: MapData): { x: number; y: number } | null {
  const index = map.tileMap?.indexOf(MACHINE_TILE) ?? -1;
  return index < 0 ? null : { x: index % map.width, y: Math.floor(index / map.width) };
}

function drawSprite(g: Graphics, rows: string[], x: number, y: number, mirrored: boolean, scale: number, shift: number): void {
  rows.forEach((row, py) => {
    for (let px = 0; px < 8; px++) {
      const index = Number(row[mirrored ? 7 - px : px]);
      if (index) g.rect((x + px) * scale, (y + py) * scale, scale, scale).fill(PALETTE[(index + shift) % 4]!);
    }
  });
}

/** Returns false, and draws nothing, when the map has no healing machine. */
export function playHealMachine(
  parent: Container,
  map: MapData,
  partyCount: number,
  sounds: HealMachineSounds,
  onDone: () => void,
  speedup = 1
): boolean {
  const tile = findHealMachine(map);
  if (!tile) return false;

  const reducedMotion = prefersReducedMotion();
  const count = Math.max(1, Math.min(6, partyCount || 1));
  const scale = map.tileSize / 16;
  const g = new Graphics();
  g.position.set(tile.x * map.tileSize, tile.y * map.tileSize);
  parent.addChild(g);

  const draw = (balls: number, shift: number): void => {
    g.clear();
    MONITOR_PARTS.forEach(([x, y, m]) => drawSprite(g, MONITOR, x, y, m, scale, shift));
    BALL_SPOTS.slice(0, balls).forEach(([x, y, m]) => drawSprite(g, BALL, x, y, m, scale, shift));
  };
  const at = (frames: number, run: () => void): void => {
    setTimeout(run, (frames * FRAME_MS) / speedup);
  };

  for (let i = 0; i < count; i++) {
    at(TURN_FRAMES + i * BALL_FRAMES, () => {
      if (g.destroyed) return;
      draw(i + 1, 0);
      sounds.ball();
    });
  }
  const jingleAt = TURN_FRAMES + count * BALL_FRAMES;
  at(jingleAt, () => sounds.jingle());
  if (!reducedMotion) {
    for (let i = 1; i <= FLASHES; i++) {
      at(jingleAt + (i - 1) * FLASH_FRAMES, () => {
        if (!g.destroyed) draw(count, i);
      });
    }
  }
  at(jingleAt + FLASHES * FLASH_FRAMES + END_FRAMES, () => {
    // A map change may already have destroyed it.
    if (!g.destroyed) g.destroy();
    onDone();
  });
  return true;
}

type HealMachinePlayer = (partyCount: number, onDone: () => void) => boolean;

export type HealMachineTargets = [
  hud: { setHealMachinePlayer: (player: HealMachinePlayer) => void },
  maps: { getCurrentMap: () => MapData | null | undefined },
  npcsByMap: Record<string, GridEntity[]>,
];

/** Gives the HUD's healing hook the current map's machine, with the nurse turned to it. */
export function attachHealMachine(layer: Container, ...[hud, maps, npcsByMap]: HealMachineTargets): void {
  const sounds: HealMachineSounds = {
    ball: () => BattleAudio.playOverworldSound('HEAL_BALL'),
    jingle: () => BattleAudio.playOverworldSound('HEAL_JINGLE'),
  };
  hud.setHealMachinePlayer((partyCount, onDone) => {
    const map = maps.getCurrentMap();
    if (!map) return false;
    const nurse = npcsByMap[map.id]?.find((npc) => npc.spriteType === 'nurse');
    const facing = nurse?.direction;
    const played = playHealMachine(layer, map, partyCount, sounds, () => {
      if (nurse && facing) nurse.direction = facing;
      onDone();
    }, GAME_SPEEDUP);
    if (played && nurse) nurse.direction = 'LEFT';
    return played;
  });
}
