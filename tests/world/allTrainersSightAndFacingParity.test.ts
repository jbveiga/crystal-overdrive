import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';
import { GridPhysics, type GridEntity } from '../../src/world/GridPhysics';
import type { Direction, MapData } from '../../src/types/game';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

/** Same alias table as tests/world/originalMapEventsParity.test.ts. */
const MAP_NAME_ALIASES: Record<string, string> = {
  BillsFamilysHouse: 'goldenrod_bill_house',
  CeruleanGymBadgeSpeechHouse: 'cerulean_badge_house',
  CeruleanTradeSpeechHouse: 'cerulean_trade_house',
  MahoganyMart1F: 'mahogany_mart',
  PewterNidoranSpeechHouse: 'pewter_nidoran_house',
  PewterSnoozeSpeechHouse: 'pewter_snooze_house',
  Route5UndergroundPathEntrance: 'route_5_underground_entrance',
  Route6UndergroundPathEntrance: 'route_6_underground_entrance',
  VermilionDiglettsCaveSpeechHouse: 'vermilion_digletts_house',
  VermilionFishingSpeechHouse: 'vermilion_fishing_house',
  VermilionMagnetTrainSpeechHouse: 'vermilion_magnet_train_house',
  ViridianNicknameSpeechHouse: 'viridian_nickname_house',
};

function asmNameToMapId(asmName: string): string {
  const aliased = MAP_NAME_ALIASES[asmName];
  if (aliased) return aliased;
  return asmName
    .replace(/Pokecenter1F$/g, 'PokeCenter')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/([a-zA-Z])(\d)/g, '$1_$2')
    .replace(/(\d)([A-Z][a-z])/g, '$1_$2')
    .replace(/_b_(\d)/gi, '_b$1')
    .toLowerCase();
}

const SPIN_MOVES = new Set([
  'SPINRANDOM_FAST',
  'SPINRANDOM_SLOW',
  'SPINCLOCKWISE',
  'SPINCOUNTERCLOCKWISE',
]);

const DELTA: Record<Direction, [number, number]> = {
  UP: [0, -1],
  DOWN: [0, 1],
  LEFT: [-1, 0],
  RIGHT: [1, 0],
};

interface OrigTrainer {
  mapId: string;
  x: number;
  y: number;
  move: string;
  sight: number;
  label: string;
}

function parseOriginalTrainers(): OrigTrainer[] {
  const files = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();
  const out: OrigTrainer[] = [];

  for (const file of files) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const mapId = asmNameToMapId(asmName);
    if (!fs.existsSync(path.join(MAPS_DIR, `${mapId}.json`))) continue;

    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!/^\s*object_event\b/.test(line) || !line.includes('OBJECTTYPE_TRAINER')) continue;
      const parts = line
        .replace(/;.*/, '')
        .replace(/^\s*object_event\s+/, '')
        .split(',')
        .map((s) => s.trim());
      out.push({
        mapId,
        x: Number(parts[0]),
        y: Number(parts[1]),
        move: parts[3].replace(/^SPRITEMOVEDATA_/, ''),
        sight: Number(parts[10]),
        label: parts[11],
      });
    }
  }
  return out;
}

/**
 * Known intentional/blocked differences where our map layout or an existing NPC/event occupies the
 * original coordinate (documented in OPEN_ITEMS.md).
 */
const KNOWN_MISSING = new Set([
  'burned_tower_1f@8,9:ObjectEvent', // Silver cutscene stands at (10,10) in our engine
  'radio_tower_1f@14,1:TrainerGruntM3', // takeover guard stands at (15,1)
  'radio_tower_2f@1,4:TrainerGruntM4', // Radio Tower takeover trainer not yet spawned at exact coord
  'radio_tower_2f@8,4:TrainerGruntM5',
  'radio_tower_2f@4,1:TrainerGruntM6',
  'radio_tower_2f@10,5:TrainerGruntF2',
  'radio_tower_3f@5,1:TrainerGruntM7',
  'radio_tower_3f@6,2:TrainerGruntM8',
  'radio_tower_3f@16,6:TrainerGruntM9',
  'radio_tower_3f@9,6:TrainerScientistMarc',
  'radio_tower_4f@5,6:TrainerGruntM10',
  'radio_tower_4f@12,4:TrainerGruntF4',
  'radio_tower_4f@4,2:TrainerScientistRich',
  'radio_tower_5f@17,2:TrainerExecutivef1',
  'route_30@2,28:TrainerYoungsterJoey', // Joey stands at (28,6) in our map
]);

const KNOWN_SHARED_OR_REPLACED = new Set([
  // Two original object_events share (5,5): eastbound Rodney (s=5 LEFT) and westbound Georgia (s=1 RIGHT)
  'fast_ship_cabins_se_sse_captains_cabin@5,5:TrainerPokefanfGeorgia',
  // Non-trainer SlowpokeTail salesman occupies (11,82) where original has Bird Keeper Peter
  'route_32@11,82:TrainerBirdKeeperPeter',
  // Non-trainer lore NPC occupies (4,20) where original has Psychic Nathan
  'ruins_of_alph_outside@4,20:TrainerPsychicNathan',
]);

const KNOWN_TEMPORARY_CORRIDOR_BLOCKS = new Set([
  // In the original game, Pokefanm Joshua stands at (32,8) facing LEFT (sight 3) in a 1-tile corridor.
  // Spotting the player at (30,8) walks him to (31,8), temporarily blocking the eastbound exit until map reload.
  // The player can still exit west through (29,8) -> (29,9) -> (29,10).
  'route_13:route_13_fat_man_2',
]);

describe('Dataset-wide trainer sight range and facing parity (all maps)', () => {
  const npcsByMap = createNpcsByMap() as Record<string, GridEntity[]>;
  const origTrainers = parseOriginalTrainers();

  it('matches original pokecrystal sight range and facing for every OBJECTTYPE_TRAINER', () => {
    expect(origTrainers.length).toBeGreaterThan(300);

    const missing: string[] = [];
    const mismatches: string[] = [];

    for (const o of origTrainers) {
      const exactKey = `${o.mapId}@${o.x},${o.y}:${o.label}`;
      if (KNOWN_MISSING.has(exactKey) || KNOWN_SHARED_OR_REPLACED.has(exactKey)) continue;

      const list = npcsByMap[o.mapId] ?? [];
      const npc = list.find((n) => n.x === o.x && n.y === o.y);
      if (!npc) {
        missing.push(exactKey);
        continue;
      }

      const ourSight = npc.visionRange ?? 0;
      const issues: string[] = [];

      if (ourSight !== o.sight) {
        issues.push(`sight ours=${ourSight} orig=${o.sight}`);
      }

      if (o.move.startsWith('STANDING_')) {
        const expectedDir = o.move.replace('STANDING_', '');
        if (npc.direction !== expectedDir) {
          issues.push(`dir ours=${npc.direction} orig=${expectedDir}`);
        }
      } else if (!SPIN_MOVES.has(o.move)) {
        issues.push(`unmapped move=${o.move}`);
      }

      if (issues.length > 0) {
        mismatches.push(
          `${o.mapId} ${npc.trainerId || npc.id} (${o.x},${o.y}) [${o.move}]: ${issues.join(', ')}`
        );
      }
    }

    expect({ missing, mismatches }).toEqual({ missing: [], mismatches: [] });
  });

  it('reports every map where a trainer approach path can seal a corridor or doorway (trap check)', () => {
    const emptySet = new Set<string>();
    const traps: string[] = [];

    for (const [mapId, npcs] of Object.entries(npcsByMap)) {
      const trainers = npcs.filter((n) => n.trainerId && (n.visionRange ?? 0) > 0);
      if (trainers.length === 0) continue;

      const file = path.join(MAPS_DIR, `${mapId}.json`);
      if (!fs.existsSync(file)) continue;
      const m = JSON.parse(fs.readFileSync(file, 'utf8')) as MapData;
      const { width: w, height: h, collisionGrid: c } = m;

      const getTileType = (x: number, y: number): number =>
        x >= 0 && y >= 0 && x < w && y < h ? c[y * w + x] : 1;
      const isWalk = (x: number, y: number): boolean => {
        const t = getTileType(x, y);
        return t === 0 || t === 2;
      };

      const exits: { id: string; test: (x: number, y: number) => boolean }[] = [];
      for (const wp of m.warps ?? []) {
        if (isWalk(wp.x, wp.y)) {
          exits.push({ id: `warp(${wp.x},${wp.y})`, test: (x, y) => x === wp.x && y === wp.y });
        }
      }
      for (const dir of Object.keys(m.connections ?? {})) {
        exits.push({
          id: `edge(${dir})`,
          test: (x, y) =>
            dir === 'NORTH' ? y === 0 : dir === 'SOUTH' ? y === h - 1 : dir === 'WEST' ? x === 0 : x === w - 1,
        });
      }
      if (exits.length === 0) continue;

      const reachableExits = (sx: number, sy: number, blocked: Set<number>): string[] => {
        const seen = new Uint8Array(w * h);
        const startIdx = sy * w + sx;
        const queue: number[] = [startIdx];
        seen[startIdx] = 1;
        let head = 0;
        while (head < queue.length) {
          const idx = queue[head++];
          const cx = idx % w;
          const cy = (idx - cx) / w;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const tile = getTileType(nx, ny);
            // Support one-way ledge hops: tile 4=DOWN, 5=UP, 6=LEFT, 7=RIGHT
            let lx = nx;
            let ly = ny;
            if (tile === 4 && dy === 1) ly = ny + 1;
            else if (tile === 5 && dy === -1) ly = ny - 1;
            else if (tile === 6 && dx === -1) lx = nx - 1;
            else if (tile === 7 && dx === 1) lx = nx + 1;
            else if (tile !== 0 && tile !== 2) continue;

            if (lx < 0 || ly < 0 || lx >= w || ly >= h) continue;
            const targetIdx = ly * w + lx;
            if (seen[targetIdx] || blocked.has(targetIdx) || !isWalk(lx, ly)) continue;
            seen[targetIdx] = 1;
            queue.push(targetIdx);
          }
        }
        const hit: string[] = [];
        for (const e of exits) {
          for (let y = 0; y < h; y++) {
            let found = false;
            for (let x = 0; x < w; x++) {
              if (seen[y * w + x] && e.test(x, y)) {
                hit.push(e.id);
                found = true;
                break;
              }
            }
            if (found) break;
          }
        }
        return hit;
      };

      const npcStaticBlocked = new Set<number>();
      for (const n of npcs) {
        if (n.x >= 0 && n.y >= 0 && n.x < w && n.y < h) npcStaticBlocked.add(n.y * w + n.x);
      }

      for (const t of trainers) {
        const ox = t.x;
        const oy = t.y;
        const [dx, dy] = DELTA[t.direction];
        const vr = t.visionRange ?? 0;

        for (let dist = 1; dist <= vr; dist++) {
          const px = ox + dx * dist;
          const py = oy + dy * dist;
          if (!isWalk(px, py)) break;
          if (npcStaticBlocked.has(py * w + px)) break;

          const probe = { x: px, y: py } as GridEntity;
          if (GridPhysics.checkTrainerLineOfSight(probe, [t], emptySet, getTileType) !== t) continue;

          // Compute trainer's final resting tile after walking up (stops 1 tile from player)
          let fx = ox;
          let fy = oy;
          for (let s = 0; s < dist - 1; s++) {
            const nx = fx + dx;
            const ny = fy + dy;
            if (!isWalk(nx, ny)) break;
            fx = nx;
            fy = ny;
          }
          if (fx === ox && fy === oy) continue;

          const before = reachableExits(px, py, npcStaticBlocked);
          const afterBlocked = new Set(npcStaticBlocked);
          afterBlocked.delete(oy * w + ox);
          afterBlocked.add(fy * w + fx);
          const after = reachableExits(px, py, afterBlocked);

          const lost = before.filter((id) => !after.includes(id));
          if (lost.length > 0 && !KNOWN_TEMPORARY_CORRIDOR_BLOCKS.has(`${mapId}:${t.trainerId}`)) {
            traps.push(
              `${mapId}: ${t.trainerId} (${ox},${oy}) ${t.direction} v=${vr} spots (${px},${py}) -> stops (${fx},${fy}) loses ${lost.join(', ')}`
            );
          }
        }
      }
    }

    if (traps.length > 0) {
      console.log(`\n=== TRAPS FOUND (${traps.length}) ===\n` + traps.join('\n'));
    }

    expect(traps).toEqual([]);
  });
});
