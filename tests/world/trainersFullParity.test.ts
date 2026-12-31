import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap } from '../../src/world/npcData';
import { BattleController } from '../../src/battle/BattleController';
import { TRAINER_CLASS_ATTRIBUTES } from '../../src/battle/ai/trainerClassAttributes';
import { PHONE_CALLER_GIFTS } from '../../src/world/phoneCallerGifts';
import { SWARM_CALLERS } from '../../src/world/swarms';

const root = path.resolve(__dirname, '../..');
const rawDir = path.join(root, 'scripts/pokecrystal_raw');

interface CanonMon {
  species: string;
  level: number;
  heldItem?: string;
  moves?: string[];
}

interface CanonParty {
  group: string;
  name: string;
  key: string;
  index: number;
  type: string;
  party: CanonMon[];
}

interface CanonMapTrainer {
  rawMap: string;
  mapId: string;
  x: number;
  y: number;
  movement: string;
  dir?: string;
  sight: number;
  scriptLabel: string;
  trainerClass: string;
  trainerKey: string;
  eventFlag: string;
  party: CanonParty;
  baseReward: number;
}

const normAlphaNum = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const SPECIES_ALIASES: Record<string, string> = {
  farfetchd: 'farfetchd',
  mrmime: 'mrmime',
  hooh: 'hooh',
  nidoranf: 'nidoranf',
  nidoranm: 'nidoranm',
};

const MOVE_ALIASES: Record<string, string> = {
  psychicm: 'psychic',
  faintattack: 'feintattack',
  hijumpkick: 'highjumpkick',
};

const MOVEMENT_DIR: Record<string, string> = {
  SPRITEMOVEDATA_STANDING_DOWN: 'DOWN',
  SPRITEMOVEDATA_STANDING_UP: 'UP',
  SPRITEMOVEDATA_STANDING_LEFT: 'LEFT',
  SPRITEMOVEDATA_STANDING_RIGHT: 'RIGHT',
  SPRITEMOVEDATA_STILL: 'DOWN',
};

/**
 * Documented exceptions tracked in OPEN_ITEMS.md / tests/world/allTrainersLocationAndPartyParity.test.ts:
 * - Missing/replaced at new game (19):
 *   - 12 Radio Tower takeover grunts/scientists (hidden at new game; tests/world/originalMapEventsSkips.ts)
 *   - 3 Fast Ship alternate-voyage trainers sharing tiles with first-trip trainers
 *   - 2 Team Rocket Base B3F password grunts (custom action handlers without trainerTeam)
 *   - 2 overwritten tiles (route_32 salesman at 11,82; ruins_of_alph_outside alph_youngster at 4,20)
 */
const KNOWN_MISSING = new Set([
  'fast_ship_b1f@9,11:TEACHER:SHIRLEY',
  'fast_ship_cabins_nnw_nne_ne@1,5:POKEMANIAC:ETHAN',
  'fast_ship_cabins_se_sse_captains_cabin@5,5:POKEFANF:GEORGIA',
  'radio_tower_1f@14,1:GRUNTM:GRUNTM_3',
  'radio_tower_2f@1,4:GRUNTM:GRUNTM_4',
  'radio_tower_2f@8,4:GRUNTM:GRUNTM_5',
  'radio_tower_2f@4,1:GRUNTM:GRUNTM_6',
  'radio_tower_2f@10,5:GRUNTF:GRUNTF_2',
  'radio_tower_3f@5,1:GRUNTM:GRUNTM_7',
  'radio_tower_3f@6,2:GRUNTM:GRUNTM_8',
  'radio_tower_3f@16,6:GRUNTM:GRUNTM_9',
  'radio_tower_3f@9,6:SCIENTIST:MARC',
  'radio_tower_4f@5,6:GRUNTM:GRUNTM_10',
  'radio_tower_4f@12,4:GRUNTF:GRUNTF_4',
  'radio_tower_4f@4,2:SCIENTIST:RICH',
  'route_32@11,82:BIRD_KEEPER:PETER',
  'ruins_of_alph_outside@4,20:PSYCHIC_T:NATHAN',
  'team_rocket_base_b3f@21,7:GRUNTF:GRUNTF_5',
  'team_rocket_base_b3f@5,14:GRUNTM:GRUNTM_28',
]);

/** Known HGSS/existing-test overrides preserved as-is and documented in OPEN_ITEMS.md. */
const KNOWN_CLASS_OVERRIDES = new Set([
  'slowpoke_well_b1f@5,2:GRUNTM:GRUNTM_1', // Executive Proton HGSS rename
]);

const KNOWN_PARTY_OVERRIDES = new Set([
  'radio_tower_4f@14,1:EXECUTIVEM:EXECUTIVEM_2', // Executive Proton Radio Tower team (Weezing Lv.33 vs Golbat Lv.36)
  'slowpoke_well_b1f@5,2:GRUNTM:GRUNTM_1', // Executive Proton HGSS team (Zubat Lv.9 + Koffing Lv.14 vs Koffing Lv.14)
  'route_37@7,12:TWINS:ANNANDANNE2', // Pinned to TWINS (2) by trainerPartiesCanon.test.ts:114
]);

/** Original trainer phone contacts not yet implemented (tracked in OPEN_ITEMS.md). */
const KNOWN_UNIMPLEMENTED_PHONE_CONTACTS = new Set([
  'SCHOOLBOY:JACK1',
  'SAILOR:HUEY1',
  'COOLTRAINERM:GAVEN3',
  'COOLTRAINERF:BETH1',
  'COOLTRAINERF:REENA1',
  'YOUNGSTER:JOEY1',
  'PICNICKER:LIZ1',
  'CAMPER:TODD1', // Registered on defeat (TODD_REGISTERED) but no periodic caller script
  'JUGGLER:IRWIN1',
  'SCHOOLBOY:CHAD1',
  'POKEMANIAC:BRENT1',
  'BIRD_KEEPER:VANCE1',
  'BLACKBELT_T:KENJI3',
  'HIKER:PARRY1',
  'PICNICKER:ERIN1',
]);

function getOrderedTrainerClasses(): string[] {
  const txt = fs.readFileSync(path.join(rawDir, 'constants__trainer_constants.asm'), 'utf8');
  const classes: string[] = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*trainerclass\s+([A-Z0-9_]+)/);
    if (m && m[1] !== 'TRAINER_NONE') classes.push(m[1]);
  }
  return classes;
}

function parseTrainerKeyByIndex(): Map<string, string> {
  const txt = fs.readFileSync(path.join(rawDir, 'constants__trainer_constants.asm'), 'utf8');
  const out = new Map<string, string>();
  let curGroup = '';
  let idx = 0;
  for (const line of txt.split('\n')) {
    const g = line.match(/^\s*trainerclass\s+([A-Z0-9_]+)/);
    if (g) { curGroup = g[1]; idx = 0; continue; }
    const c = line.match(/^\s*const\s+([A-Z0-9_]+)/);
    if (c && curGroup && curGroup !== 'TRAINER_NONE') {
      idx++;
      out.set(`${curGroup}:${idx}`, c[1]);
    }
  }
  return out;
}

function parseGroupToClass(): Map<string, string> {
  const classes = getOrderedTrainerClasses();
  const txt = fs.readFileSync(path.join(rawDir, 'data__trainers__party_pointers.asm'), 'utf8');
  const groups: string[] = [];
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*dw\s+([A-Za-z0-9_]+Group)/);
    if (m) groups.push(m[1]);
  }
  const out = new Map<string, string>();
  for (let i = 0; i < classes.length && i < groups.length; i++) {
    out.set(groups[i], classes[i]);
  }
  return out;
}

function parseAttributes(): Map<string, number> {
  const classes = getOrderedTrainerClasses();
  const txt = fs.readFileSync(path.join(rawDir, 'data__trainers__attributes.asm'), 'utf8');
  const out = new Map<string, number>();
  let curClass: string | null = null;
  let idx = -1;
  let expectingReward = false;
  for (const rawLine of txt.split('\n')) {
    const line = rawLine.trim();
    if (/^db\s+[A-Z0-9_]+,\s*[A-Z0-9_]+.*items/i.test(line)) {
      idx++;
      curClass = classes[idx] ?? null;
      expectingReward = true;
      continue;
    }
    if (expectingReward && curClass) {
      const m = line.match(/^db\s+(\d+)\s*;\s*base reward/i);
      if (m) {
        out.set(curClass, Number(m[1]));
        expectingReward = false;
      }
    }
  }
  return out;
}

function parseParties(): Map<string, CanonParty> {
  const groupToClass = parseGroupToClass();
  const keyByIdx = parseTrainerKeyByIndex();
  const txt = fs.readFileSync(path.join(rawDir, 'data__trainers__parties.asm'), 'utf8');
  const out = new Map<string, CanonParty>();

  let curClass = '';
  let idxInGroup = 0;
  let cur: CanonParty | null = null;
  for (const rawLine of txt.split('\n')) {
    const line = rawLine.split(';')[0].trim();
    if (!line) continue;
    const gm = line.match(/^([A-Za-z0-9_]+Group):$/);
    if (gm) {
      curClass = groupToClass.get(gm[1]) || gm[1];
      idxInGroup = 0;
      cur = null;
      continue;
    }
    const nm = line.match(/^db\s+"([^@]+)@",\s*([A-Z0-9_]+)/);
    if (nm && curClass) {
      idxInGroup++;
      const key = keyByIdx.get(`${curClass}:${idxInGroup}`) || `#${idxInGroup}`;
      cur = { group: curClass, name: nm[1], key, index: idxInGroup, type: nm[2], party: [] };
      out.set(`${curClass}:${key}`, cur);
      continue;
    }
    if (!cur) continue;
    if (line === 'db -1') { cur = null; continue; }
    const mm = line.match(/^db\s+(\d+),\s*([A-Z0-9_]+)(.*)$/);
    if (!mm) continue;
    const level = Number(mm[1]);
    const sp = normAlphaNum(mm[2]);
    const species = SPECIES_ALIASES[sp] || sp;
    const rest = mm[3].split(',').map((s) => s.trim()).filter(Boolean);
    const mon: CanonMon = { species, level };
    if (cur.type === 'TRAINERTYPE_ITEM' && rest[0] && rest[0] !== 'NO_ITEM') {
      mon.heldItem = normAlphaNum(rest[0]);
    } else if (cur.type === 'TRAINERTYPE_MOVES') {
      const moves = rest.filter((mv) => mv !== 'NO_MOVE').map((mv) => {
        const n = normAlphaNum(mv);
        return MOVE_ALIASES[n] || n;
      });
      if (moves.length > 0) mon.moves = moves;
    } else if (cur.type === 'TRAINERTYPE_ITEM_MOVES') {
      if (rest[0] && rest[0] !== 'NO_ITEM') mon.heldItem = normAlphaNum(rest[0]);
      const moves = rest.slice(1).filter((mv) => mv !== 'NO_MOVE').map((mv) => {
        const n = normAlphaNum(mv);
        return MOVE_ALIASES[n] || n;
      });
      if (moves.length > 0) mon.moves = moves;
    }
    cur.party.push(mon);
  }
  return out;
}

function parseMapIdLookup(): Map<string, string> {
  const files = fs.readdirSync(path.join(root, 'public/assets/data/maps')).filter((f) => f.endsWith('.json'));
  const byCompact = new Map<string, string>();
  for (const f of files) {
    const id = f.replace(/\.json$/, '');
    byCompact.set(id.replace(/_/g, ''), id);
  }
  byCompact.set('indigoplateaupokecenter1f', 'indigo_plateau_poke_center');
  return byCompact;
}

function parseAllMapTrainers(): CanonMapTrainer[] {
  const parties = parseParties();
  const attrs = parseAttributes();
  const mapIds = parseMapIdLookup();
  const files = fs.readdirSync(rawDir).filter((f) => /^maps__.*\.asm$/.test(f)).sort();
  const out: CanonMapTrainer[] = [];

  for (const f of files) {
    const rawMap = f.replace(/^maps__/, '').replace(/\.asm$/, '');
    const mapId = mapIds.get(rawMap.toLowerCase().replace(/_/g, '')) || rawMap.toLowerCase();
    const lines = fs.readFileSync(path.join(rawDir, f), 'utf8').split('\n');

    const trainerDefs = new Map<string, { cls: string; key: string; flag: string }>();
    let curLabel = '';
    for (const rawLine of lines) {
      const lm = rawLine.match(/^([A-Za-z0-9_]+):/);
      if (lm) curLabel = lm[1];
      const tm = rawLine.match(/^\s*trainer\s+([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
      if (tm && curLabel) trainerDefs.set(curLabel, { cls: tm[1], key: tm[2], flag: tm[3] });
    }

    for (const rawLine of lines) {
      const om = rawLine.match(
        /^\s*object_event\s+(\d+),\s*(\d+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*([^,]+),\s*OBJECTTYPE_TRAINER,\s*([^,]+),\s*([^,]+),\s*([^;\s]+)/
      );
      if (!om) continue;
      const td = trainerDefs.get(om[11].trim());
      if (!td) continue;
      const party = parties.get(`${td.cls}:${td.key}`);
      const baseReward = attrs.get(td.cls);
      if (!party || baseReward === undefined) continue;
      const movement = om[4].trim();
      out.push({
        rawMap,
        mapId,
        x: Number(om[1]),
        y: Number(om[2]),
        movement,
        dir: MOVEMENT_DIR[movement],
        sight: Number(om[10].trim()),
        scriptLabel: om[11].trim(),
        trainerClass: td.cls,
        trainerKey: td.key,
        eventFlag: td.flag,
        party,
        baseReward,
      });
    }
  }
  return out;
}

describe('Dataset-wide trainer parity audit (positions, facing, sight, class, moves, held items, rewards, phone)', () => {
  const canon = parseAllMapTrainers();
  const npcsByMap = createNpcsByMap();

  it('matches every original OBJECTTYPE_TRAINER on position, facing, sight, class, party, moves, and held items', () => {
    const moved: string[] = [];
    const wrongDir: string[] = [];
    const wrongSight: string[] = [];
    const wrongClass: string[] = [];
    const wrongParty: string[] = [];
    const wrongMoves: string[] = [];
    const wrongItems: string[] = [];
    const unexpectedMissing: string[] = [];

    for (const ct of canon) {
      const idKey = `${ct.mapId}@${ct.x},${ct.y}:${ct.trainerClass}:${ct.trainerKey}`;
      if (KNOWN_MISSING.has(idKey)) continue;

      const list = (npcsByMap[ct.mapId] || []).filter(
        (n) => n.action === 'TRAINER_BATTLE' || (n.trainerTeam && n.trainerTeam.length > 0) || Boolean(n.trainerPokemon)
      );
      const match = list.find((o) => o.x === ct.x && o.y === ct.y);
      if (!match) {
        unexpectedMissing.push(idKey);
        continue;
      }

      if (match.x !== ct.x || match.y !== ct.y) moved.push(idKey);
      if (ct.dir && match.direction !== ct.dir) {
        wrongDir.push(`${idKey}: ours=${match.direction} canon=${ct.dir}`);
      }
      if ((match.visionRange ?? 0) !== ct.sight) {
        wrongSight.push(`${idKey}: ours=${match.visionRange ?? 0} canon=${ct.sight}`);
      }
      if (!KNOWN_CLASS_OVERRIDES.has(idKey)) {
        const ourCls = match.trainerClass ? normAlphaNum(match.trainerClass) : 'MISSING';
        if (ourCls !== normAlphaNum(ct.trainerClass)) {
          wrongClass.push(`${idKey}: ours=${match.trainerClass ?? 'MISSING'} canon=${ct.trainerClass}`);
        }
      }

      if (KNOWN_PARTY_OVERRIDES.has(idKey)) continue;

      const ourTeam = match.trainerTeam || (match.trainerPokemon ? [match.trainerPokemon] : []);
      const cTeam = ct.party.party;
      const ourSig = JSON.stringify(ourTeam.map((p) => [normAlphaNum(p.speciesId), p.level]));
      const cSig = JSON.stringify(cTeam.map((p) => [p.species, p.level]));
      if (ourSig !== cSig) {
        wrongParty.push(`${idKey}: ours=${ourSig} canon=${cSig}`);
        continue;
      }

      const built = BattleController.buildTrainerTeamInstances(match);
      for (let i = 0; i < cTeam.length; i++) {
        const cm = cTeam[i];
        const om = ourTeam[i];
        if (cm.moves) {
          const gotMoves = (om.moves || []).map((mv) => {
            const n = normAlphaNum(mv);
            return MOVE_ALIASES[n] || n;
          });
          if (JSON.stringify(gotMoves) !== JSON.stringify(cm.moves)) {
            wrongMoves.push(`${idKey} #${i + 1} ${cm.species}: ours=${JSON.stringify(gotMoves)} canon=${JSON.stringify(cm.moves)}`);
          }
        }
        const gotItem = built[i]?.heldItem ? normAlphaNum(built[i].heldItem!) : undefined;
        if (cm.heldItem !== gotItem) {
          wrongItems.push(`${idKey} #${i + 1} ${cm.species}: ours=${gotItem ?? 'none'} canon=${cm.heldItem ?? 'none'}`);
        }
      }
    }

    expect(canon.length).toBe(332);
    expect(unexpectedMissing).toEqual([]);
    expect(moved).toEqual([]);
    expect(wrongDir).toEqual([]);
    expect(wrongSight).toEqual([]);
    expect(wrongClass).toEqual([]);
    expect(wrongParty).toEqual([]);
    expect(wrongMoves).toEqual([]);
    expect(wrongItems).toEqual([]);
  });

  it('matches all 67 trainer class baseReward values in data__trainers__attributes.asm', () => {
    const attrs = parseAttributes();
    expect(attrs.size).toBe(67);
    const mismatches: string[] = [];
    for (const [cls, reward] of attrs.entries()) {
      const ours = TRAINER_CLASS_ATTRIBUTES[cls as keyof typeof TRAINER_CLASS_ATTRIBUTES]?.baseReward;
      if (ours !== reward) mismatches.push(`${cls}: ours=${ours} canon=${reward}`);
    }
    expect(mismatches).toEqual([]);
  });

  it('maps every implemented trainer phone contact to an original entry in data__phone__phone_contacts.asm', () => {
    const raw = fs.readFileSync(path.join(rawDir, 'data__phone__phone_contacts.asm'), 'utf8');
    const origContacts = new Set<string>();
    const origByFirstName = new Set<string>();
    for (const line of raw.split('\n')) {
      const m = line.match(/^\s*phone\s+([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
      if (m && m[1] !== 'TRAINER_NONE') {
        origContacts.add(`${m[1]}:${m[2]}`);
        origByFirstName.add(m[2].replace(/\d+$/, '').toLowerCase());
      }
    }
    expect(origContacts.size).toBe(28);

    const implementedIds = new Set([
      ...PHONE_CALLER_GIFTS.map((c) => c.id.toLowerCase()),
      ...SWARM_CALLERS.map((c) => c.phoneFlag.split('_').pop()!.toLowerCase()),
    ]);
    for (const id of implementedIds) {
      expect(origByFirstName.has(id)).toBe(true);
    }

    const unimplemented: string[] = [];
    for (const key of origContacts) {
      const firstName = key.split(':')[1].replace(/\d+$/, '').toLowerCase();
      if (!implementedIds.has(firstName)) unimplemented.push(key);
    }
    expect(new Set(unimplemented)).toEqual(KNOWN_UNIMPLEMENTED_PHONE_CONTACTS);
  });
});
