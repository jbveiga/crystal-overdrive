import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '../..');
const {
  STARTER_EVOS,
  CHECKPOINT_LEVELS,
  computeBoostedStats,
  pickStrongestIndex,
  boostPartyToLevel,
  isWildBattle,
  needsCheckpointBoost,
} = require(path.join(ROOT, 'scripts/playthrough-workarounds.cjs'));

describe('playthrough-workarounds helpers', () => {
  describe('starter base stats match scripts/pokecrystal_raw', () => {
    const line = STARTER_EVOS.cyndaquil;
    const rawDir = path.join(ROOT, 'scripts/pokecrystal_raw');

    it.each(line)('$speciesId base stats match original base_stats asm', (entry) => {
      const asmPath = path.join(rawDir, `data__pokemon__base_stats__${entry.speciesId}.asm`);
      expect(fs.existsSync(asmPath)).toBe(true);
      const asm = fs.readFileSync(asmPath, 'utf8');
      // Line format: db  hp, atk, def, spd, sat, sdf
      const m = asm.match(/^\s*db\s+(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)/m);
      expect(m).toBeTruthy();
      const [, hp, atk, def, spd, sat, sdf] = m!.map(Number);
      expect(entry.baseStats).toEqual({
        hp,
        attack: atk,
        defense: def,
        speed: spd,
        spAttack: sat,
        spDefense: sdf,
      });
    });
  });

  describe('boostPartyToLevel', () => {
    const makeSave = (level = 5, speciesId = 'cyndaquil') => ({
      version: 1,
      timestamp: 1000,
      player: { name: 'ASH', mapId: 'elms_lab', x: 6, y: 4, direction: 'UP', speedMultiplier: 3, badges: [], money: 3000 },
      party: [
        {
          uid: 'starter-1',
          speciesId,
          nickname: 'Cyndaquil',
          level,
          types: ['Fire'],
          baseStats: { hp: 39, attack: 52, defense: 43, spAttack: 60, spDefense: 50, speed: 65 },
          stats: { hp: 20, attack: 11, defense: 10, spAttack: 12, spDefense: 11, speed: 13 },
          currentHp: 10,
          status: 'PSN',
          isTrapped: true,
          moves: [{ moveId: 'tackle', currentPp: 3, maxPp: 35 }],
          catchRate: 45,
        },
        {
          uid: 'egg-1',
          speciesId: 'togepi',
          nickname: 'EGG',
          level: 1,
          isEgg: true,
          currentHp: 0,
          moves: [],
        },
      ],
      inventory: { balls: {}, items: {}, tms: [] },
      options: { battleSpeedMultiplier: 1, playerSpeedDefault: 3, textSpeed: 'MID', battleAnimations: true },
    });

    it('boosts to Lv.20 (Quilava), heals, keeps eggs untouched, sets fast options, and bumps timestamp', () => {
      const orig = makeSave(5);
      const next = boostPartyToLevel(orig, 20);
      expect(next.timestamp).toBeGreaterThan(orig.timestamp);
      expect(next.options.battleSpeedMultiplier).toBe(4);
      expect(next.options.playerSpeedDefault).toBe(4);
      expect(next.options.textSpeed).toBe('INSTANT');
      expect(next.options.encounterRateMode).toBe('RELAXED');

      const lead = next.party[0];
      expect(lead.level).toBe(20);
      expect(lead.speciesId).toBe('quilava');
      expect(lead.currentHp).toBe(lead.stats.hp);
      expect(lead.stats.hp).toBeGreaterThan(50);
      expect(lead.status).toBe('NONE');
      expect(lead.isTrapped).toBe(false);
      expect(lead.moves.every((m: { currentPp: number; maxPp: number }) => m.currentPp === m.maxPp)).toBe(true);
      expect(lead.moves.some((m: { moveId: string }) => m.moveId === 'flamewheel')).toBe(true);

      // Egg stays untouched
      expect(next.party[1].isEgg).toBe(true);
      expect(next.party[1].level).toBe(1);
    });

    it('evolves to Typhlosion at Lv.36+ with strong moves and never lowers level', () => {
      const orig = makeSave(45, 'quilava');
      const next = boostPartyToLevel(orig, 20);
      expect(next.party[0].level).toBe(45);
      expect(next.party[0].speciesId).toBe('typhlosion');
      expect(next.party[0].moves.map((m: { moveId: string }) => m.moveId)).toContain('flamethrower');
      expect(next.party[0].stats).toEqual(computeBoostedStats(next.party[0].baseStats, 45));
    });

    it('defines monotonically increasing checkpoint levels up to Red (Lv.100)', () => {
      expect(CHECKPOINT_LEVELS.post_starter).toBeLessThan(CHECKPOINT_LEVELS.zephyr_badge);
      expect(CHECKPOINT_LEVELS.zephyr_badge).toBeLessThan(CHECKPOINT_LEVELS.hive_badge);
      expect(CHECKPOINT_LEVELS.hive_badge).toBeLessThan(CHECKPOINT_LEVELS.plain_badge);
      expect(CHECKPOINT_LEVELS.plain_badge).toBeLessThan(CHECKPOINT_LEVELS.rising_badge);
      expect(CHECKPOINT_LEVELS.rising_badge).toBeLessThan(CHECKPOINT_LEVELS.elite_four);
      expect(CHECKPOINT_LEVELS.elite_four).toBeLessThanOrEqual(CHECKPOINT_LEVELS.red);
      expect(CHECKPOINT_LEVELS.red).toBe(100);
    });
  });

  describe('isWildBattle & needsCheckpointBoost', () => {
    it('detects wild battles and rejects trainer battles or failed run messages', () => {
      expect(isWildBattle({ battle: { lastMessages: ['Wild Pidgey appeared!'] } })).toBe(true);
      expect(isWildBattle({ battle: { lastMessages: ['⚡ Legendary Beast Raikou appeared!'] } })).toBe(true);
      expect(isWildBattle({ battle: { lastMessages: ['Wild Pidgey appeared!', "No! There's no running from a Trainer battle!"] } })).toBe(false);
      expect(isWildBattle({ battle: { lastMessages: ['Youngster Joey wants to battle!'] } })).toBe(false);
      expect(isWildBattle({ battle: { lastMessages: [] } })).toBe(false);
      expect(isWildBattle(null)).toBe(false);
    });

    it('triggers checkpoint boost when lead is underleveled, low HP, or low PP', () => {
      expect(needsCheckpointBoost({ party: [{ level: 10, hp: 30, maxHp: 30, totalPp: 40, isEgg: false }] }, 20)).toBe(true);
      expect(needsCheckpointBoost({ party: [{ level: 20, hp: 10, maxHp: 50, totalPp: 40, isEgg: false }] }, 20)).toBe(true);
      expect(needsCheckpointBoost({ party: [{ level: 20, hp: 50, maxHp: 50, totalPp: 2, isEgg: false }] }, 20)).toBe(true);
      expect(needsCheckpointBoost({ party: [{ level: 20, hp: 50, maxHp: 50, totalPp: 40, isEgg: false }] }, 20)).toBe(false);
    });

    it('detects underleveled/hurt party members and non-leading strongest starter when boss checkpoint flags are set', () => {
      const partyWithDratiniLead = {
        party: [
          { speciesId: 'dratini', level: 80, hp: 200, maxHp: 200, totalPp: 40, totalMaxPp: 40, isEgg: false },
          { speciesId: 'typhlosion', level: 80, hp: 256, maxHp: 256, totalPp: 50, totalMaxPp: 50, isEgg: false },
        ],
      };
      expect(pickStrongestIndex(partyWithDratiniLead.party)).toBe(1);
      expect(needsCheckpointBoost(partyWithDratiniLead, 80, { checkAll: true, fullHeal: true, leadStrongest: true })).toBe(true);

      const partyUnderleveledSecond = {
        party: [
          { speciesId: 'typhlosion', level: 80, hp: 256, maxHp: 256, totalPp: 50, totalMaxPp: 50, isEgg: false },
          { speciesId: 'dratini', level: 15, hp: 39, maxHp: 39, totalPp: 40, totalMaxPp: 40, isEgg: false },
        ],
      };
      expect(needsCheckpointBoost(partyUnderleveledSecond, 80)).toBe(false);
      expect(needsCheckpointBoost(partyUnderleveledSecond, 80, { checkAll: true, fullHeal: true, leadStrongest: true })).toBe(true);

      const partyNeedsHeal = {
        party: [
          { speciesId: 'typhlosion', level: 80, hp: 230, maxHp: 256, totalPp: 45, totalMaxPp: 50, isEgg: false },
          { speciesId: 'dratini', level: 80, hp: 200, maxHp: 200, totalPp: 40, totalMaxPp: 40, isEgg: false },
        ],
      };
      expect(needsCheckpointBoost(partyNeedsHeal, 80, { checkAll: true, fullHeal: true, leadStrongest: true })).toBe(true);

      const partyReady = {
        party: [
          { speciesId: 'typhlosion', level: 80, hp: 256, maxHp: 256, totalPp: 50, totalMaxPp: 50, isEgg: false },
          { speciesId: 'dratini', level: 80, hp: 200, maxHp: 200, totalPp: 40, totalMaxPp: 40, isEgg: false },
        ],
      };
      expect(needsCheckpointBoost(partyReady, 80, { checkAll: true, fullHeal: true, leadStrongest: true })).toBe(false);
    });

    it('reorders strongest checkpoint-boosted starter to slot 0 and boosts whole party when leadStrongest is true', () => {
      const save = {
        version: 1,
        timestamp: 1000,
        player: { name: 'ASH', mapId: 'victory_road', x: 13, y: 12, direction: 'UP', speedMultiplier: 4, badges: [], money: 3000 },
        party: [
          {
            uid: 'dratini-1',
            speciesId: 'dratini',
            nickname: 'Dratini',
            level: 15,
            types: ['Dragon'],
            baseStats: { hp: 41, attack: 64, defense: 45, spAttack: 50, spDefense: 50, speed: 50 },
            stats: { hp: 39, attack: 25, defense: 20, spAttack: 21, spDefense: 21, speed: 21 },
            currentHp: 10,
            status: 'PAR',
            moves: [{ moveId: 'extremespeed', currentPp: 2, maxPp: 5 }],
          },
          {
            uid: 'starter-1',
            speciesId: 'typhlosion',
            nickname: 'Typhlosion',
            level: 80,
            types: ['Fire'],
            baseStats: { hp: 78, attack: 84, defense: 78, spAttack: 109, spDefense: 85, speed: 100 },
            stats: { hp: 256, attack: 190, defense: 180, spAttack: 230, spDefense: 192, speed: 216 },
            currentHp: 200,
            status: 'NONE',
            moves: [{ moveId: 'flamethrower', currentPp: 10, maxPp: 15 }],
          },
        ],
        inventory: { balls: {}, items: {}, tms: [] },
        options: {},
      };

      const next = boostPartyToLevel(save, 80, { leadStrongest: true, fullHeal: true, evolve: true, strongMoves: true });
      expect(next.party[0].speciesId).toBe('typhlosion');
      expect(next.party[0].level).toBe(80);
      expect(next.party[0].currentHp).toBe(next.party[0].stats.hp);
      expect(next.party[1].speciesId).toBe('dratini');
      expect(next.party[1].level).toBe(80);
      expect(next.party[1].currentHp).toBe(next.party[1].stats.hp);
      expect(next.party[1].status).toBe('NONE');
      expect(next.party[1].moves[0].currentPp).toBe(next.party[1].moves[0].maxPp);
    });
  });
});
