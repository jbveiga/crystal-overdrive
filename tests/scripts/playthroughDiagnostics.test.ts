import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createRequire } from 'module';
import { createNpcsByMap } from '../../src/world/npcData';
import { RADIO_TOWER_QUIZ_QUESTIONS, RADIO_TOWER_QUIZ_TEXT } from '../../src/world/radio/radioQuizData';

const require = createRequire(import.meta.url);
const diag = require('../../scripts/playthrough-diagnostics.cjs');

const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');
const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');

const DIRS: Record<string, [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};

function loadMap(id: string) {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));
}

function bfsReachable(m: any, sx: number, sy: number, blocked: Set<string>): Set<string> {
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: Array<[number, number]> = [[sx, sy]];
  while (q.length > 0) {
    const [x, y] = q.shift()!;
    for (const [dx, dy] of Object.values(DIRS)) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
      if (seen.has(key) || blocked.has(key)) continue;
      const col = m.collisionGrid[ny * m.width + nx];
      if (col !== 0 && col !== 2) continue;
      seen.add(key);
      q.push([nx, ny]);
    }
  }
  return seen;
}

describe('playthrough-diagnostics helpers', () => {
  it('tracks only the most recent keys up to the limit and resets cleanly', () => {
    const tracker = diag.createKeyTracker(3);
    tracker.record('ArrowUp');
    tracker.record('ArrowDown');
    tracker.record('Enter');
    tracker.record('f');
    expect(tracker.getRecent()).toEqual(['ArrowDown', 'Enter', 'f']);
    tracker.reset();
    expect(tracker.getRecent()).toEqual([]);
  });

  it('finds nearest NPCs by Manhattan distance and formats diagnostics', () => {
    const dbg = {
      gameState: 'OVERWORLD',
      mapId: 'sprout_tower_3f',
      x: 10,
      y: 10,
      direction: 'UP',
      isAnyModalOpen: false,
      isCutsceneLocked: false,
      isMoving: false,
      partyCount: 1,
      storyFlags: ['HAS_MYSTERY_EGG'],
      npcs: [
        { id: 'elder_li', x: 10, y: 2 },
        { id: 'sage_neal', x: 11, y: 11 },
        { id: 'sage_troy', x: 8, y: 8 },
        { id: 'sage_jin', x: 8, y: 13 },
      ],
    };
    const nearest = diag.findNearestNpcs(dbg, 2);
    expect(nearest.map((n: any) => n.id)).toEqual(['sage_neal', 'sage_troy']);
    expect(nearest[0].dist).toBe(2);

    const text = diag.formatDiagnostics(dbg, ['ArrowUp', 'Enter']);
    expect(text).toContain('state=OVERWORLD');
    expect(text).toContain('map=sprout_tower_3f');
    expect(text).toContain('pos=(10,10)');
    expect(text).toContain('lastKeys=[ArrowUp,Enter]');
    expect(text).toContain('nearestNpcs=[sage_neal@(11,11):d2,sage_troy@(8,8):d4');

    const battleText = diag.formatDiagnostics(
      { ...dbg, gameState: 'BATTLE', battle: { active: true, turn: 1, awaiting: 'renderer.animateAttack(Normal/Physical)', lastError: null, lastMessages: ['Cyndaquil used Tackle!'] } },
      ['f', '1', 'Enter']
    );
    expect(battleText).toContain('awaiting:renderer.animateAttack(Normal/Physical)');
  });

  it('checkDeadline throws only after deadline passes', () => {
    expect(() => diag.checkDeadline(Date.now() + 5000, 'future')).not.toThrow();
    expect(() => diag.checkDeadline(Date.now() - 1, 'expired')).toThrow(/hard timeout/);
  });

  it('runWithHardTimeout rejects cleanly when body hangs', async () => {
    await expect(
      diag.runWithHardTimeout('hung stage', () => new Promise(() => {}), 30)
    ).rejects.toThrow(/timed out/);
  });

  it('wouldTriggerDisallowedWarp blocks stepping onto or exiting through disallowed warps', () => {
    const bt = loadMap('burned_tower_1f');
    const goal = (x: number, y: number) => x === 11 && y === 9;
    // Standing on the entrance warp (9,15): DOWN leaves the tower; UP/LEFT are safe.
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 15, 'DOWN', goal)).toBe(true);
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 15, 'UP', goal)).toBe(false);
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 15, 'LEFT', goal)).toBe(false);
    // Stepping back onto (9,15) from (9,14) or onto hole (10,9) from (11,9) is blocked.
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 14, 'DOWN', goal)).toBe(true);
    expect(diag.wouldTriggerDisallowedWarp(bt, 11, 9, 'LEFT', (x: number, y: number) => x === 15 && y === 4)).toBe(true);
    // Allowed when goalFn or allowWarpKeys permits it.
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 14, 'DOWN', (x: number, y: number) => x === 9 && y === 15)).toBe(false);
    expect(diag.wouldTriggerDisallowedWarp(bt, 9, 14, 'DOWN', goal, new Set(['9,15']))).toBe(false);

    // Path from arrival (9,15) or (9,14) to rival trigger (11,9) never starts with DOWN or crosses any warp.
    const blocked = new Set(['15,4', '12,12', '14,14', '8,9']);
    const warpKeys = new Set(bt.warps.map((w: any) => `${w.x},${w.y}`));
    for (const [sx, sy] of [[9, 15], [9, 14]]) {
      const p = diag.findPath(bt, sx, sy, goal, blocked);
      expect(p).not.toBeNull();
      expect(p![0]).not.toBe('DOWN');
      let cx = sx;
      let cy = sy;
      for (const dir of p!) {
        const [dx, dy] = DIRS[dir];
        cx += dx;
        cy += dy;
        expect(warpKeys.has(`${cx},${cy}`)).toBe(false);
      }
      expect([cx, cy]).toEqual([11, 9]);
    }
  });

  it('loadRadioQuizQuestions and resolveRadioQuizChoice match every canonical question by prompt text', () => {
    const loaded = diag.loadRadioQuizQuestions();
    expect(loaded.offer).toBe(RADIO_TOWER_QUIZ_TEXT.offer);
    expect(loaded.questions).toEqual(RADIO_TOWER_QUIZ_QUESTIONS);

    expect(diag.resolveRadioQuizChoice(RADIO_TOWER_QUIZ_TEXT.offer, loaded)).toBe('#dialogue-choice-yes');
    for (const q of RADIO_TOWER_QUIZ_QUESTIONS) {
      const expected = q.correctAnswer ? '#dialogue-choice-yes' : '#dialogue-choice-no';
      expect(diag.resolveRadioQuizChoice(`${q.leadIn} ${q.prompt}`, loaded)).toBe(expected);
      expect(diag.resolveRadioQuizChoice(`Arbitrary lead-in: ${q.prompt}`, loaded)).toBe(expected);
      expect(diag.resolveRadioQuizChoice(q.prompt, loaded)).toBe(expected);
    }
    expect(() => diag.resolveRadioQuizChoice('Do you want to buy a bike?', loaded)).toThrow(/Unrecognized Radio Tower quiz prompt/);
  });
});

describe('Sprout Tower layout & trainer sightlines vs pokecrystal_raw', () => {
  const floors = [
    { id: 'sprout_tower_1f', raw: 'maps__SproutTower1F.asm' },
    { id: 'sprout_tower_2f', raw: 'maps__SproutTower2F.asm' },
    { id: 'sprout_tower_3f', raw: 'maps__SproutTower3F.asm' },
  ];

  it.each(floors)('$id warps match original asm and have zero trainer-sight traps', ({ id, raw }) => {
    const map = loadMap(id);
    const asm = fs.readFileSync(path.join(RAW_DIR, raw), 'utf8');
    const asmWarps = [...asm.matchAll(/^\s*warp_event\s+(\d+),\s*(\d+),\s*([A-Z0-9_]+),\s*(\d+)/gm)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));

    expect(map.warps.length).toBe(asmWarps.length);
    for (const aw of asmWarps) {
      expect(map.warps.some((w: any) => w.x === aw.x && w.y === aw.y)).toBe(true);
      const col = map.collisionGrid[aw.y * map.width + aw.x];
      expect(col === 0 || col === 2).toBe(true);
    }

    const allNpcs = createNpcsByMap();
    const npcs = allNpcs[id] ?? [];
    for (const t of npcs.filter((n: any) => n.action === 'TRAINER_BATTLE' && (n.visionRange ?? 0) > 0)) {
      const [dx, dy] = DIRS[t.direction];
      for (let d = 1; d <= (t.visionRange ?? 0); d++) {
        const sx = t.x + dx * d;
        const sy = t.y + dy * d;
        if (sx < 0 || sy < 0 || sx >= map.width || sy >= map.height) break;
        const col = map.collisionGrid[sy * map.width + sx];
        if (col !== 0 && col !== 2) break;
        const blocked = new Set<string>(npcs.filter((o: any) => o.id !== t.id).map((o: any) => `${o.x},${o.y}`));
        blocked.add(`${sx - dx},${sy - dy}`);
        const reach = bfsReachable(map, sx, sy, blocked);
        const reachableWarps = map.warps.filter((w: any) => reach.has(`${w.x},${w.y}`));
        expect(reachableWarps.length, `${id} ${t.id} spotting at (${sx},${sy})`).toBeGreaterThan(0);
      }
    }
  });
});
