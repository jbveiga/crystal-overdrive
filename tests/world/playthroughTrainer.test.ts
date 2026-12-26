import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '../..');
const {
  LEVEL_BUFFER,
  POKECENTERS,
  BlackoutError,
  getTrainerMaxLevel,
  scoreMoveButton,
  selectBestMoveIndex,
  getLeadLevel,
  needsHealing,
  isBlackoutMap,
  findGrassPair,
  executeStageWithBlackoutRetry,
} = require(path.join(ROOT, 'scripts/playthrough-trainer.cjs'));

describe('playthrough-trainer helpers', () => {
  describe('getTrainerMaxLevel reads real trainer data files', () => {
    const TABLE = [
      { id: 'rival_cherrygrove', expected: 5 },
      { id: 'elder_li', expected: 10 },
      { id: 'falkner', expected: 9 },
      { id: 'executive_proton', expected: 14 },
      { id: 'bugsy', expected: 16 },
      { id: 'rival_azalea', expected: 16 },
      { id: 'whitney', expected: 20 },
    ];

    it.each(TABLE)('$id max level is $expected (target Lv. + buffer)', ({ id, expected }) => {
      const maxLevel = getTrainerMaxLevel(id, ROOT);
      expect(maxLevel).toBe(expected);
      expect(maxLevel + LEVEL_BUFFER).toBe(expected + 3);
    });

    it('matches Gym Leader top levels in scripts/pokecrystal_raw/data__trainers__parties.asm', () => {
      const asm = fs.readFileSync(
        path.join(ROOT, 'scripts/pokecrystal_raw/data__trainers__parties.asm'),
        'utf8'
      );
      const leaderMax = (groupLabel: string): number => {
        const start = asm.indexOf(`${groupLabel}:`);
        expect(start).toBeGreaterThan(-1);
        const end = asm.indexOf('db -1 ; end', start);
        const block = asm.slice(start, end);
        const levels = Array.from(block.matchAll(/^\s*db\s+(\d+),/gm)).map((m) => Number(m[1]));
        expect(levels.length).toBeGreaterThan(0);
        return Math.max(...levels);
      };

      expect(getTrainerMaxLevel('falkner', ROOT)).toBe(leaderMax('FalknerGroup'));
      expect(getTrainerMaxLevel('bugsy', ROOT)).toBe(leaderMax('BugsyGroup'));
      expect(getTrainerMaxLevel('whitney', ROOT)).toBe(leaderMax('WhitneyGroup'));
    });

    it('throws for an unknown trainer id', () => {
      expect(() => getTrainerMaxLevel('nonexistent_trainer_xyz', ROOT)).toThrow(/could not determine max level/);
    });
  });

  describe('scoreMoveButton & selectBestMoveIndex', () => {
    it('prefers 4x ULTRA over 2x SUPER, 1x NORMAL, 0.5x NOT VERY, 0.25x RESIST, STATUS, and 0x IMMUNE', () => {
      const s4x = scoreMoveButton({ text: 'Ember FIRE PP 25/25 PWR 40 ACC 100% 4x ULTRA' });
      const s2x = scoreMoveButton({ text: 'Ember FIRE PP 25/25 PWR 40 ACC 100% 2x SUPER' });
      const s1x = scoreMoveButton({ text: 'Tackle NORMAL PP 35/35 PWR 40 ACC 100% 1x NORMAL' });
      const sHalf = scoreMoveButton({ text: 'Tackle NORMAL PP 35/35 PWR 40 ACC 100% 0.5x NOT VERY' });
      const sQuarter = scoreMoveButton({ text: 'Tackle NORMAL PP 35/35 PWR 40 ACC 100% 0.25x RESIST' });
      const sStatus = scoreMoveButton({ text: 'Leer NORMAL PP 30/30 PWR — ACC 100% STATUS' });
      const sImmune = scoreMoveButton({ text: 'Tackle NORMAL PP 35/35 PWR 40 ACC 100% 0x IMMUNE' });

      expect(s4x).toBeGreaterThan(s2x);
      expect(s2x).toBeGreaterThan(s1x);
      expect(s1x).toBeGreaterThan(sHalf);
      expect(sHalf).toBeGreaterThan(sQuarter);
      expect(sQuarter).toBeGreaterThan(sStatus);
      expect(sStatus).toBeGreaterThan(sImmune);
    });

    it('never picks moves with 0 PP or aria-disabled=true when another move is usable', () => {
      const idx = selectBestMoveIndex([
        { text: 'Blast FIRE PP 0/5 PWR 120 ACC 100% 4x ULTRA', ariaDisabled: false },
        { text: 'Ember FIRE PP 20/25 PWR 40 ACC 100% 2x SUPER', ariaDisabled: true },
        { text: 'Tackle NORMAL PP 30/35 PWR 40 ACC 100% 1x NORMAL', ariaDisabled: false },
        { text: 'Leer NORMAL PP 30/30 PWR — ACC 100% STATUS', ariaDisabled: false },
      ]);
      expect(idx).toBe(2);
    });

    it('selects the highest expected damage (PWR * effectiveness * ACC)', () => {
      const idx = selectBestMoveIndex([
        { text: 'Tackle NORMAL PP 35/35 PWR 40 ACC 100% 1x NORMAL' }, // 40
        { text: 'Ember FIRE PP 25/25 PWR 40 ACC 100% 2x SUPER' },   // 80
        { text: 'Quick Attack NORMAL PP 30/30 PWR 40 ACC 100% 0.5x NOT VERY' }, // 20
        { text: 'Leer NORMAL PP 30/30 PWR — ACC 100% STATUS' },     // 0
      ]);
      expect(idx).toBe(1);
    });
  });

  describe('needsHealing & getLeadLevel', () => {
    it('ignores leading eggs and checks lead HP ratio and PP', () => {
      const healthy = {
        party: [
          { speciesId: 'togepi', level: 1, hp: 0, maxHp: 0, isEgg: true, totalPp: 0, totalMaxPp: 0 },
          { speciesId: 'cyndaquil', level: 12, hp: 30, maxHp: 35, isEgg: false, totalPp: 40, totalMaxPp: 60 },
        ],
      };
      expect(getLeadLevel(healthy)).toBe(12);
      expect(needsHealing(healthy)).toBe(false);

      const lowHp = {
        party: [{ speciesId: 'cyndaquil', level: 12, hp: 10, maxHp: 35, isEgg: false, totalPp: 40, totalMaxPp: 60 }],
      };
      expect(needsHealing(lowHp)).toBe(true);

      const lowPp = {
        party: [{ speciesId: 'cyndaquil', level: 12, hp: 35, maxHp: 35, isEgg: false, totalPp: 2, totalMaxPp: 60 }],
      };
      expect(needsHealing(lowPp)).toBe(true);

      const fainted = {
        party: [{ speciesId: 'cyndaquil', level: 12, hp: 0, maxHp: 35, isEgg: false, totalPp: 40, totalMaxPp: 60 }],
      };
      expect(needsHealing(fainted)).toBe(true);
    });
  });

  describe('POKECENTERS & grass training routes match real map JSON files', () => {
    it.each(Object.values(POKECENTERS) as Array<any>)('$townMapId door warp matches $centerMapId and nurse counter is walkable', (pc) => {
      const town = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${pc.townMapId}.json`), 'utf8'));
      const center = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${pc.centerMapId}.json`), 'utf8'));

      const warp = town.warps.find((w: any) => w.x === pc.doorX && w.y === pc.doorY && w.targetMapId === pc.centerMapId);
      expect(warp).toBeDefined();

      const counterCol = center.collisionGrid[pc.counterY * center.width + pc.counterX];
      expect(counterCol === 0 || counterCol === 2).toBe(true);

      for (const ex of pc.exitXs) {
        const exitWarp = center.warps.find((w: any) => w.x === ex && w.y === pc.exitY && w.targetMapId === pc.townMapId);
        expect(exitWarp).toBeDefined();
      }
    });

    it.each(['route_30', 'route_31', 'route_33', 'route_34'])('%s has an adjacent grass tile pair for grinding', (mapId) => {
      const map = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${mapId}.json`), 'utf8'));
      const pair = findGrassPair(map);
      expect(pair).not.toBeNull();
      expect(pair!.length).toBe(2);
      const [a, b] = pair!;
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
    });
  });

  describe('findGrassPair picks the pair nearest to the entrance', () => {
    // Entrances: where the player arrives from the town the stage trains next to.
    const ENTRANCES = [
      { mapId: 'route_30', x: 8, y: 53 },
      { mapId: 'route_31', x: 4, y: 6 },
      { mapId: 'route_33', x: 0, y: 8 },
      { mapId: 'route_34', x: 8, y: 0 },
    ];
    it.each(ENTRANCES)('$mapId: pair is at least as close as the reading-order pair and is grass', ({ mapId, x, y }) => {
      const map = JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${mapId}.json`), 'utf8'));
      const near = findGrassPair(map, { x, y })!;
      const first = findGrassPair(map)!;
      const d = (p: { x: number; y: number }) => Math.abs(p.x - x) + Math.abs(p.y - y);
      expect(d(near[0])).toBeLessThanOrEqual(d(first[0]));
      for (const t of near) expect(map.collisionGrid[t.y * map.width + t.x]).toBe(2);
    });
    it('route_30: from the south entrance it avoids the far north-west strip', () => {
      const map = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/data/maps/route_30.json'), 'utf8'));
      const near = findGrassPair(map, { x: 8, y: 53 })!;
      expect(near[0].y).toBeGreaterThan(40);
    });
  });

  describe('blackout detection & executeStageWithBlackoutRetry', () => {
    it('detects respawn towns as blackout maps when unexpected', () => {
      expect(isBlackoutMap('new_bark_town', 'cherrygrove_city', 'route_29')).toBe(true);
      expect(isBlackoutMap('violet_city', 'sprout_tower_3f', 'sprout_tower_2f')).toBe(true);
      expect(isBlackoutMap('route_29', 'cherrygrove_city', 'route_29')).toBe(false);
      expect(isBlackoutMap('cherrygrove_city', 'cherrygrove_city', 'route_29')).toBe(false);
    });

    it('recovers and retries once on a single blackout', async () => {
      let attempts = 0;
      let recovered = 0;
      const res = await executeStageWithBlackoutRetry({
        name: 'test stage',
        maxBlackouts: 1,
        runAttempt: async () => {
          attempts += 1;
          if (attempts === 1) throw new BlackoutError('sent to new_bark_town');
        },
        recover: async () => {
          recovered += 1;
        },
      });
      expect(res).toEqual({ ok: true, blackouts: 1 });
      expect(attempts).toBe(2);
      expect(recovered).toBe(1);
    });

    it('stops with a clear message on a second blackout', async () => {
      let attempts = 0;
      let recovered = 0;
      await expect(
        executeStageWithBlackoutRetry({
          name: 'Sprout Tower',
          maxBlackouts: 1,
          runAttempt: async () => {
            attempts += 1;
            throw new BlackoutError('sent to violet_city');
          },
          recover: async () => {
            recovered += 1;
          },
        })
      ).rejects.toThrow(/blacked out twice in "Sprout Tower"/);
      expect(attempts).toBe(2);
      expect(recovered).toBe(1);
    });

    it('does not retry on non-blackout errors', async () => {
      let recovered = 0;
      await expect(
        executeStageWithBlackoutRetry({
          name: 'timeout stage',
          maxBlackouts: 1,
          runAttempt: async () => {
            throw new Error('hard timeout');
          },
          recover: async () => {
            recovered += 1;
          },
        })
      ).rejects.toThrow(/hard timeout/);
      expect(recovered).toBe(0);
    });
  });
});
