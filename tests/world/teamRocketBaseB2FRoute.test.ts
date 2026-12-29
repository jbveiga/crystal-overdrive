import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import type { MapData } from '../../src/types/game';

const ROOT = process.cwd();
const B2F_MAP_PATH = path.join(ROOT, 'public/assets/data/maps/team_rocket_base_b2f.json');
const B2F_ASM_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/maps__TeamRocketBaseB2F.asm');
const STD_SCRIPTS_PATH = path.join(ROOT, 'scripts/pokecrystal_raw/engine__events__std_scripts.asm');

function loadB2F(): MapData {
  return JSON.parse(fs.readFileSync(B2F_MAP_PATH, 'utf8'));
}

function bfsReachable(
  map: MapData,
  sx: number,
  sy: number,
  blocked: Set<string>,
  overrideWalkable?: Set<string>
): Set<string> {
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: Array<[number, number]> = [[sx, sy]];
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height || seen.has(key)) continue;
      if (blocked.has(key)) continue;
      const col = map.collisionGrid[ny * map.width + nx];
      if (col !== 0 && col !== 2 && !overrideWalkable?.has(key)) continue;
      seen.add(key);
      q.push([nx, ny]);
    }
  }
  return seen;
}

describe('Team Rocket Base B2F real-path route and chokepoint audit', () => {
  const map = loadB2F();
  const npcs = createNpcsByMap().team_rocket_base_b2f;

  it('all B2F warps match scripts/pokecrystal_raw/maps__TeamRocketBaseB2F.asm', () => {
    const asm = fs.readFileSync(B2F_ASM_PATH, 'utf8');
    const warpMatches = [...asm.matchAll(/^\s*warp_event\s+(\d+),\s*(\d+),\s*TEAM_ROCKET_BASE_(B[13]F),\s*(\d+)/gm)];
    expect(warpMatches.length).toBe(5);
    for (const [, xStr, yStr, floor] of warpMatches) {
      const x = Number(xStr);
      const y = Number(yStr);
      const targetMapId = `team_rocket_base_${floor.toLowerCase()}`;
      expect(
        map.warps.some((w) => w.x === x && w.y === y && w.targetMapId === targetMapId),
        `missing warp (${x},${y}) -> ${targetMapId}`
      ).toBe(true);
    }
  });

  it('(20,16) is the sole 1-tile corridor chokepoint between (3,14) and (27,14)', () => {
    const openNoNpcs = bfsReachable(map, 3, 14, new Set());
    expect(openNoNpcs.has('27,14')).toBe(true);

    const blockedChokepoint = bfsReachable(map, 3, 14, new Set(['20,16']));
    expect(blockedChokepoint.has('27,14')).toBe(false);
  });

  it('confirms Ariana at (20,16) blocks (3,14)->(27,14) until defeated, while rocket_0 stays hidden per original', () => {
    const stdScripts = fs.readFileSync(STD_SCRIPTS_PATH, 'utf8');
    expect(stdScripts).toContain('setevent EVENT_TEAM_ROCKET_BASE_B2F_GRUNT_WITH_EXECUTIVE');
    expect(stdScripts).toContain('setevent EVENT_TEAM_ROCKET_BASE_B2F_EXECUTIVE');

    const preFightFlags = new Set([
      'EVENT_DECIDED_TO_HELP_LANCE',
      'EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART',
      'EVENT_SECURITY_CAMERA_DISABLED',
    ]);
    expect(isNpcActiveForStoryFlags('team_rocket_base_b2f_rocket_0', preFightFlags)).toBe(false);

    const preFightBlocked = new Set(
      npcs
        .filter((n) => isNpcActiveForStoryFlags(n.id, preFightFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    expect(preFightBlocked.has('20,16')).toBe(true);
    expect(bfsReachable(map, 3, 14, preFightBlocked).has('27,14')).toBe(false);

    const postArianaFlags = new Set([...preFightFlags, 'EVENT_BEAT_ROCKET_EXECUTIVEF_2']);
    const postArianaBlocked = new Set(
      npcs
        .filter((n) => isNpcActiveForStoryFlags(n.id, postArianaFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    expect(postArianaBlocked.has('20,16')).toBe(false);
    expect(bfsReachable(map, 3, 14, postArianaBlocked).has('27,14')).toBe(true);
  });

  it('opens a walkable path from the south corridor through transmitter door (14,12)/(15,12) to all 3 electrodes', () => {
    const postDoorFlags = new Set([
      'EVENT_DECIDED_TO_HELP_LANCE',
      'EVENT_UNCOVERED_STAIRCASE_IN_MAHOGANY_MART',
      'EVENT_SECURITY_CAMERA_DISABLED',
      'EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER',
      'EVENT_BEAT_ROCKET_EXECUTIVEF_2',
    ]);
    const blocked = new Set(
      npcs
        .filter((n) => isNpcActiveForStoryFlags(n.id, postDoorFlags))
        .map((n) => `${n.x},${n.y}`)
    );
    // Door tiles (14,12) and (15,12) are opened by handleTransmitterDoor
    const doorOpen = new Set(['14,12', '15,12']);
    const reach = bfsReachable(map, 3, 14, blocked, doorOpen);
    for (const [ex, ey] of [[7, 5], [7, 7], [7, 9]]) {
      const adjacentReachable = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) =>
        reach.has(`${ex + dx},${ey + dy}`)
      );
      expect(adjacentReachable, `electrode (${ex},${ey}) should be reachable`).toBe(true);
    }
  });
});
