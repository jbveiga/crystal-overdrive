import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createNpcsByMap } from '../../src/world/npcData';
import type { GridEntity } from '../../src/world/GridPhysics';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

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

function norm(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const SPECIES_ALIASES: Record<string, string> = {
  nidoranf: 'nidoranf',
  nidoran_f: 'nidoranf',
  nidoranm: 'nidoranm',
  nidoran_m: 'nidoranm',
  farfetch_d: 'farfetchd',
  mr__mime: 'mrmime',
  ho_oh: 'hooh',
};

const MOVE_ALIASES: Record<string, string> = {
  psychicm: 'psychic',
  faintattack: 'feintattack',
  hijumpkick: 'highjumpkick',
};

const CLASS_ALIASES: Record<string, string> = {
  gruntm: 'rocketgrunt',
  gruntf: 'rocketgrunt',
  executivem: 'executive',
  executivef: 'executive',
  pokefanm: 'pokefan',
  pokefanf: 'pokefan',
  swimmerm: 'swimmer',
  swimmerf: 'swimmer',
  cooltrainerm: 'cooltrainer',
  cooltrainerf: 'cooltrainer',
  psychict: 'psychic',
  blackbeltt: 'blackbelt',
};

function normSpecies(raw: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return SPECIES_ALIASES[s] || s.replace(/_/g, '');
}

function normMove(raw: string): string {
  const n = norm(raw);
  return MOVE_ALIASES[n] || n;
}

interface PartyMon {
  level: number;
  species: string;
  item?: string;
  moves?: string[];
}

interface PartyDef {
  group: string;
  name: string;
  type: string;
  mons: PartyMon[];
}

interface OrigTrainerEvent {
  mapId: string;
  x: number;
  y: number;
  label: string;
  trainerClass: string;
  trainerConst: string;
  beatFlag: string;
  party: PartyDef | null;
}

function parseTrainerConstants(): Map<string, { classIndex: number; constIndex: number }> {
  const text = fs.readFileSync(path.join(RAW_DIR, 'constants__trainer_constants.asm'), 'utf8');
  const map = new Map<string, { classIndex: number; constIndex: number }>();
  let classIdx = -1;
  let constIdx = 0;
  let currentClass = '';

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/;.*/, '').trim();
    const tc = line.match(/^trainerclass\s+([A-Z0-9_]+)/);
    if (tc) {
      classIdx += 1;
      constIdx = 0;
      currentClass = tc[1];
      continue;
    }
    const c = line.match(/^const\s+([A-Z0-9_]+)/);
    if (c && classIdx > 0) {
      constIdx += 1;
      map.set(`${currentClass}:${c[1]}`, { classIndex: classIdx, constIndex: constIdx });
    }
  }
  return map;
}

function parsePartyPointers(): string[] {
  const text = fs.readFileSync(path.join(RAW_DIR, 'data__trainers__party_pointers.asm'), 'utf8');
  const groups: string[] = ['']; // 1-indexed matching trainerclass ids
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/;.*/, '').trim();
    const m = line.match(/^dw\s+([A-Za-z0-9_]+Group)$/);
    if (m) groups.push(m[1]);
  }
  return groups;
}

function parsePartiesByGroup(): Map<string, PartyDef[]> {
  const text = fs.readFileSync(path.join(RAW_DIR, 'data__trainers__parties.asm'), 'utf8');
  const byGroup = new Map<string, PartyDef[]>();
  let group = '';
  let current: PartyDef | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/;.*/, '').trim();
    if (!line || line.startsWith('INCLUDE ') || line === 'Trainers:') continue;
    const g = line.match(/^([A-Za-z0-9_]+Group):$/);
    if (g) {
      group = g[1];
      byGroup.set(group, []);
      continue;
    }
    const h = line.match(/^db\s+"([^"]+)@",\s*(TRAINERTYPE_[A-Z_]+)$/);
    if (h) {
      current = { group, name: h[1], type: h[2], mons: [] };
      continue;
    }
    if (line === 'db -1') {
      if (current) {
        byGroup.get(group)!.push(current);
        current = null;
      }
      continue;
    }
    const m = line.match(/^db\s+(.+)$/);
    if (m && current) {
      const parts = m[1].split(',').map((s) => s.trim());
      const level = Number(parts[0]);
      const species = normSpecies(parts[1]);
      if (current.type === 'TRAINERTYPE_NORMAL') {
        current.mons.push({ level, species });
      } else if (current.type === 'TRAINERTYPE_ITEM') {
        current.mons.push({ level, species, item: norm(parts[2]) });
      } else if (current.type === 'TRAINERTYPE_MOVES') {
        const moves = parts.slice(2, 6).filter((mv) => mv !== 'NO_MOVE').map(normMove);
        current.mons.push({ level, species, moves });
      } else if (current.type === 'TRAINERTYPE_ITEM_MOVES') {
        const moves = parts.slice(3, 7).filter((mv) => mv !== 'NO_MOVE').map(normMove);
        current.mons.push({ level, species, item: norm(parts[2]), moves });
      }
    }
  }
  return byGroup;
}

function parseOriginalTrainerEvents(): OrigTrainerEvent[] {
  const consts = parseTrainerConstants();
  const pointers = parsePartyPointers();
  const partiesByGroup = parsePartiesByGroup();

  const files = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();
  const out: OrigTrainerEvent[] = [];

  for (const file of files) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const mapId = asmNameToMapId(asmName);
    if (!fs.existsSync(path.join(MAPS_DIR, `${mapId}.json`))) continue;

    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split(/\r?\n/);

    const labelToTrainer = new Map<string, { cls: string; id: string; flag: string }>();
    let activeLabel = '';
    for (const rawLine of lines) {
      const line = rawLine.replace(/;.*/, '').trim();
      const lm = line.match(/^([A-Za-z0-9_]+):$/);
      if (lm) {
        activeLabel = lm[1];
        continue;
      }
      const tm = line.match(/^trainer\s+([A-Z0-9_]+),\s*([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
      if (tm && activeLabel) {
        labelToTrainer.set(activeLabel, { cls: tm[1], id: tm[2], flag: tm[3] });
      }
    }

    for (const rawLine of lines) {
      if (!/^\s*object_event\b/.test(rawLine) || !rawLine.includes('OBJECTTYPE_TRAINER')) continue;
      const parts = rawLine
        .replace(/;.*/, '')
        .replace(/^\s*object_event\s+/, '')
        .split(',')
        .map((s) => s.trim());
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const label = parts[11];
      const t = labelToTrainer.get(label);
      const cls = t?.cls ?? 'UNKNOWN';
      const id = t?.id ?? 'UNKNOWN';
      const beatFlag = t?.flag ?? 'UNKNOWN';
      let party: PartyDef | null = null;
      const ref = consts.get(`${cls}:${id}`);
      if (ref) {
        const groupName = pointers[ref.classIndex];
        const list = partiesByGroup.get(groupName);
        if (list && list[ref.constIndex - 1]) {
          party = list[ref.constIndex - 1];
        }
      }
      out.push({ mapId, x, y, label, trainerClass: cls, trainerConst: id, beatFlag, party });
    }
  }
  return out;
}

function getOurTeam(npc: GridEntity): Array<{ speciesId: string; level: number; moves?: string[] }> {
  if (npc.trainerTeam && npc.trainerTeam.length > 0) return npc.trainerTeam;
  if (npc.trainerPokemon) return [npc.trainerPokemon];
  return [];
}

function compareTeam(
  ourTeam: Array<{ speciesId: string; level: number; moves?: string[] }>,
  party: PartyDef | null,
): string[] {
  if (!party) return ['no asm party resolved'];
  if (ourTeam.length !== party.mons.length) {
    return [`len ours=${ourTeam.length} orig=${party.mons.length}`];
  }
  const diffs: string[] = [];
  for (let i = 0; i < party.mons.length; i++) {
    const om = ourTeam[i];
    const am = party.mons[i];
    if (norm(om.speciesId) !== norm(am.species)) {
      diffs.push(`#${i} species ours=${om.speciesId} orig=${am.species}`);
    }
    if (om.level !== am.level) {
      diffs.push(`#${i} lv ours=${om.level} orig=${am.level}`);
    }
    if (am.moves && am.moves.length > 0) {
      const os = [...(om.moves || []).map(normMove).filter(Boolean)].sort().join(',');
      const as = [...am.moves.map(normMove).filter(Boolean)].sort().join(',');
      if (os !== as) {
        diffs.push(`#${i} moves ours=[${os}] orig=[${as}]`);
      }
    }
  }
  return diffs;
}

/**
 * Documented open/intentional differences where the original OBJECTTYPE_TRAINER
 * shares a tile conditionally (Fast Ship voyages), is replaced by a story NPC,
 * or is tracked in OPEN_ITEMS.md (Radio Tower / Team Rocket Base B3F).
 */
const KNOWN_MISSING_OR_REPLACED = new Set([
  'burned_tower_1f@8,9:ObjectEvent',
  'route_32@11,82:TrainerBirdKeeperPeter',
  'ruins_of_alph_outside@4,20:TrainerPsychicNathan',
  'radio_tower_1f@14,1:TrainerGruntM3',
  'radio_tower_2f@1,4:TrainerGruntM4',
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
  'team_rocket_base_b3f@21,7:SlowpokeTailGrunt',
  'team_rocket_base_b3f@5,14:RaticateTailGrunt',
  // Two original voyage-exclusive trainers share one tile
  'fast_ship_b1f@9,11:TrainerTeacherShirley',
  'fast_ship_cabins_nnw_nne_ne@1,5:TrainerPokemaniacEthan',
  'fast_ship_cabins_se_sse_captains_cabin@5,5:TrainerPokefanfGeorgia',
]);

/** Known HGSS renames/upgrades preserved for existing story tests (tracked in OPEN_ITEMS.md). */
const KNOWN_TEAM_OR_CLASS_OVERRIDES = new Set([
  'slowpoke_well_b1f@5,2:TrainerGruntM1', // Executive Proton HGSS rename + Zubat/Koffing
  'radio_tower_4f@14,1:TrainerExecutivem2', // Executive Proton Radio Tower team
  'azalea_gym@4,10:TrainerTwinsAmyandmay1', // split display name "Twin Amy"
  'azalea_gym@5,10:TrainerTwinsAmyandmay2', // split display name "Twin May"
  'route_37@7,12:TrainerTwinsAnnandanne2', // trainerPartiesCanon.test.ts pins twins_ann_anne to TWINS (2) / ANNANDANNE1
]);

describe('Dataset-wide trainer location, class, party, and flag parity (all maps)', () => {
  const orig = parseOriginalTrainerEvents();
  const npcsByMap = createNpcsByMap() as Record<string, GridEntity[]>;

  it('matches all 333 original OBJECTTYPE_TRAINER events on map, tile, class, and party', () => {
    expect(orig.length).toBe(333);

    const missing: string[] = [];
    const wrongTeam: string[] = [];
    const wrongClass: string[] = [];

    for (const o of orig) {
      const key = `${o.mapId}@${o.x},${o.y}:${o.label}`;
      if (KNOWN_MISSING_OR_REPLACED.has(key)) continue;

      const list = npcsByMap[o.mapId] ?? [];
      const exact = list.filter(
        (n) => n.x === o.x && n.y === o.y && (n.action === 'TRAINER_BATTLE' || n.trainerId || n.trainerTeam)
      );
      if (exact.length === 0) {
        missing.push(`${key} (${o.trainerClass} ${o.trainerConst} / ${o.beatFlag})`);
        continue;
      }

      if (KNOWN_TEAM_OR_CLASS_OVERRIDES.has(key)) continue;

      const npc = exact[0];
      const teamDiff = compareTeam(getOurTeam(npc), o.party);
      if (teamDiff.length > 0) {
        wrongTeam.push(`${key} ${npc.id} (${o.trainerClass} ${o.trainerConst}): ${teamDiff.join('; ')}`);
      }

      const ourName = norm(npc.trainerName || npc.speaker || npc.id);
      const origCls = norm(o.trainerClass);
      const origClsAlias = CLASS_ALIASES[origCls] || origCls;
      const origTrainerName = o.party ? norm(o.party.name) : '';
      if (
        origCls !== 'unknown' &&
        !ourName.includes(origCls) &&
        !ourName.includes(origClsAlias) &&
        !ourName.includes(origTrainerName)
      ) {
        wrongClass.push(`${key} ${npc.id} name="${npc.trainerName || npc.speaker}" vs ${o.trainerClass}`);
      }
    }

    expect({ missing, wrongTeam, wrongClass }).toEqual({
      missing: [],
      wrongTeam: [],
      wrongClass: [],
    });
  });

  it('places Youngster Joey on Route 30 at (2, 28) facing RIGHT with Rattata Lv 4', () => {
    const r29Joey = (npcsByMap.route_29 ?? []).find((n) => n.id === 'youngster_joey');
    const r30Joey = (npcsByMap.route_30 ?? []).find((n) => n.id === 'youngster_joey');
    expect(r29Joey).toBeUndefined();
    expect(r30Joey).toBeDefined();
    expect(r30Joey?.x).toBe(2);
    expect(r30Joey?.y).toBe(28);
    expect(r30Joey?.direction).toBe('RIGHT');
    expect(r30Joey?.visionRange).toBe(3);
    expect(r30Joey?.trainerTeam?.[0]?.speciesId).toBe('rattata');
    expect(r30Joey?.trainerTeam?.[0]?.level).toBe(4);
  });

  it('places Ecruteak Gym trainers on their canonical tiles', () => {
    const gym = npcsByMap.ecruteak_gym ?? [];
    expect(gym.find((n) => n.id === 'sage_jeffrey')).toMatchObject({ x: 2, y: 7, direction: 'RIGHT', visionRange: 1 });
    expect(gym.find((n) => n.id === 'sage_ping')).toMatchObject({ x: 3, y: 13, direction: 'RIGHT', visionRange: 3 });
    expect(gym.find((n) => n.id === 'medium_martha')).toMatchObject({ x: 7, y: 5, direction: 'LEFT', visionRange: 1 });
    expect(gym.find((n) => n.id === 'medium_grace')).toMatchObject({ x: 7, y: 9, direction: 'LEFT', visionRange: 1 });
  });

  it('places Vermilion Gym trainers on their canonical tiles', () => {
    const gym = npcsByMap.vermilion_gym ?? [];
    expect(gym.find((n) => n.id === 'vermilion_gym_gentleman_gregory')).toMatchObject({ x: 8, y: 8, direction: 'LEFT', visionRange: 4 });
    expect(gym.find((n) => n.id === 'vermilion_gym_guitarist_vincent')).toMatchObject({ x: 4, y: 7, direction: 'DOWN', visionRange: 3 });
    expect(gym.find((n) => n.id === 'vermilion_gym_juggler_horton')).toMatchObject({ x: 0, y: 10, direction: 'RIGHT', visionRange: 4 });
  });
});
