import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Dex } from '@pkmn/dex';
import { createNpcsByMap } from '../../src/world/npcData';

export interface AsmMon {
  level: number;
  species: string;
  item?: string;
  moves?: string[];
}

export interface AsmTrainerParty {
  group: string;
  label: string;
  name: string;
  type: 'TRAINERTYPE_NORMAL' | 'TRAINERTYPE_ITEM' | 'TRAINERTYPE_MOVES' | 'TRAINERTYPE_ITEM_MOVES';
  mons: AsmMon[];
  line: number;
}

/**
 * Class-group alias table mapping pokecrystal asm `*Group` names (normalized)
 * to the class prefixes used in our NPC `trainerName` / `speaker` fields.
 */
const GROUP_ALIASES: Record<string, string> = {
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

/**
 * Explicit NPC-id/trainer-name alias notes for cases where Crystal Overdrive
 * uses a different display title, HGSS name, or dynamic party builder:
 * - `sage li` -> `elder_li` (`SAGE` "LI")
 * - `cooltrainer_m_*` / `cooltrainer_f_*` -> `ace_trainer_*` (`COOLTRAINERM/F`)
 * - `twins_amy` / `twins_may` -> split from `TWINS` "AMY & MAY"
 * - `rocket_grunt_*` / `route_24_rocket_grunt` -> generic `GRUNTM` (31 entries in asm)
 * - `executive_proton`, `executive_ariana_radio_3f`, `archer_radio_3f`,
 *   `executive_proton_radio_4f`, `petrel_radio_5f` -> unnamed `EXECUTIVEM/F` in Gen 2 asm
 * - `rival_radio_2f`, `victory_road_rival` -> `RIVAL1` (`?@` in asm, built by `src/battle/RivalTeams.ts`)
 * - `route_6_rex`, `route_6_allan` -> accented `Pokéfan` maps to `POKEFANM` "REX" / "ALLAN"
 * - `fast_ship_cabins_se_sse_captains_cabin_super_nerd_6` -> `PSYCHIC_T` "RODNEY"
 * - `route_44_youngster_2` -> `PSYCHIC_T` "PHIL"
 * - `fast_ship_b1f_black_belt_7` -> `BLACKBELT_T` "WAI"
 * - `route_11_youngster_2` / `_3` -> `PSYCHIC_T` "HERMAN" / "FIDEL"
 */
const TRAINER_NAME_ALIASES: Record<string, string> = {
  pokfanrex: 'pokefanrex',
  pokfanallan: 'pokefanallan',
  psychictrodney: 'psychicrodney',
  psychictphil: 'psychicphil',
  blackbelttwai: 'blackbeltwai',
  psychictherman: 'psychicherman',
  psychictfidel: 'psychicfidel',
};

const SPECIES_ALIASES: Record<string, string> = {
  nidoranf: 'nidoranf',
  nidoran_f: 'nidoranf',
  nidoranm: 'nidoranm',
  nidoran_m: 'nidoranm',
  farfetch_d: 'farfetchd',
  mr__mime: 'mrmime',
  ho_oh: 'hooh',
};

/** Move name differences between pokecrystal asm constants and @pkmn/dex IDs. */
const MOVE_ALIASES: Record<string, string> = {
  psychicm: 'psychic',
  faintattack: 'feintattack',
  hijumpkick: 'highjumpkick',
};

const LEADERS_AND_E4 = new Set([
  'falkner', 'whitney', 'bugsy', 'morty', 'chuck', 'jasmine', 'pryce', 'clair',
  'brock', 'misty', 'ltsurge', 'erika', 'janine', 'sabrina', 'blaine', 'blue',
  'will', 'koga', 'bruno', 'karen', 'champion', 'red',
]);

/**
 * Known remaining mismatches tracked in OPEN_ITEMS.md (35 trainers).
 * Two of these (`falkner`, `route_42_fisher_tully`) are also pinned by
 * existing tests that contradict `data__trainers__parties.asm`.
 */
const KNOWN_PENDING_MISMATCHES = new Set([
  'youngster_mikey',
  'bug_catcher_don',
  'falkner', // pinned by tests/MapData.test.ts:629
  'fisher_justin',
  'firebreather_ray',
  'hiker_phillip',
  'pokemaniac_andrew',
  'ace_trainer_nick',
  'ace_trainer_gwen',
  'twins_amy',
  'twins_may',
  'bird_keeper_theo',
  'sailor_terrell',
  'bird_keeper_denis',
  'route_42_fisher_tully', // pinned by tests/world/route42AndMountMortar.test.ts:106
  'mount_mortar_1f_inside_markus',
  'mount_mortar_2f_inside_hugh',
  'lake_of_rage_raymond',
  'lake_of_rage_aaron',
  'route_45_blackbelt_kenji',
  'vermilion_gym_juggler_horton',
  'vermilion_gym_guitarist_vincent',
  'vermilion_gym_surge',
  'route_6_jerry',
  'saffron_gym_sabrina',
  'route_8_dwayne',
  'route_8_zeke',
  'route_8_tom',
  'celadon_gym_erika',
  'cerulean_gym_misty',
  'fuchsia_gym_janine',
  'fuchsia_gym_alice',
  'route_17_biker_glenn',
  'route_17_biker_charles',
  'route_18_bird_keeper_boris',
]);

/**
 * The 30 trainers aligned to `scripts/pokecrystal_raw/data__trainers__parties.asm`
 * in this task.
 */
const FIXED_30_TRAINERS: Array<{ mapId: string; id: string; label: string }> = [
  { mapId: 'azalea_gym', id: 'bugsy', label: 'BUGSY (1)' },
  { mapId: 'azalea_gym', id: 'bug_catcher_benny', label: 'BUG_CATCHER (5)' },
  { mapId: 'azalea_gym', id: 'bug_catcher_al', label: 'BUG_CATCHER (6)' },
  { mapId: 'ilex_forest', id: 'bug_catcher_wayne', label: 'BUG_CATCHER (19)' },
  { mapId: 'goldenrod_gym', id: 'lass_carrie', label: 'LASS (1)' },
  { mapId: 'goldenrod_gym', id: 'beauty_samantha', label: 'BEAUTY (2)' },
  { mapId: 'goldenrod_underground', id: 'pokemaniac_donald', label: 'POKEMANIAC (12)' },
  { mapId: 'goldenrod_underground', id: 'super_nerd_eric', label: 'SUPER_NERD (2)' },
  { mapId: 'route_35', id: 'picnicker_brooke', label: 'PICNICKER (3)' },
  { mapId: 'route_36', id: 'psychic_mark', label: 'PSYCHIC_T (7)' },
  { mapId: 'route_37', id: 'twins_ann_anne', label: 'TWINS (2)' },
  { mapId: 'route_37', id: 'psychic_greg', label: 'PSYCHIC_T (5)' },
  { mapId: 'ecruteak_gym', id: 'morty', label: 'MORTY (1)' },
  { mapId: 'burned_tower_1f', id: 'firebreather_ned', label: 'FIREBREATHER (3)' },
  { mapId: 'route_38', id: 'lass_dana', label: 'LASS (10)' },
  { mapId: 'route_38', id: 'beauty_valerie', label: 'BEAUTY (16)' },
  { mapId: 'route_39', id: 'pokefan_derek', label: 'POKEFANM (2)' },
  { mapId: 'wills_room', id: 'e4_will', label: 'WILL (1)' },
  { mapId: 'kogas_room', id: 'e4_koga', label: 'KOGA (1)' },
  { mapId: 'brunos_room', id: 'e4_bruno', label: 'BRUNO (1)' },
  { mapId: 'karens_room', id: 'e4_karen', label: 'KAREN (1)' },
  { mapId: 'lances_room', id: 'champion_lance', label: 'CHAMPION (1)' },
  { mapId: 'route_45', id: 'route_45_hiker_timothy', label: 'HIKER (10)' },
  { mapId: 'route_45', id: 'route_45_cooltrainer_m_ryan', label: 'COOLTRAINERM (8)' },
  { mapId: 'route_27', id: 'cooltrainer_m_blake', label: 'COOLTRAINERM (11)' },
  { mapId: 'route_27', id: 'cooltrainer_f_megan', label: 'COOLTRAINERF (11)' },
  { mapId: 'route_26', id: 'cooltrainer_m_jake', label: 'COOLTRAINERM (9)' },
  { mapId: 'route_26', id: 'cooltrainer_m_gaven', label: 'COOLTRAINERM (10)' },
  { mapId: 'route_26', id: 'cooltrainer_f_joyce', label: 'COOLTRAINERF (8)' },
  { mapId: 'route_26', id: 'cooltrainer_f_beth', label: 'COOLTRAINERF (9)' },
];

function norm(s: string): string {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normSpecies(raw: string): string {
  const s = raw.toLowerCase().replace(/[^a-z0-9_]/g, '');
  return SPECIES_ALIASES[s] || s.replace(/_/g, '');
}

function normMove(raw: string): string {
  const n = norm(raw);
  return MOVE_ALIASES[n] || n;
}

export function parseAsmTrainerParties(asmText: string): AsmTrainerParty[] {
  const lines = asmText.split(/\r?\n/);
  let group = '';
  let label = '';
  let current: AsmTrainerParty | null = null;
  const parties: AsmTrainerParty[] = [];

  for (let i = 0; i < lines.length; i++) {
    const commentMatch = lines[i].match(/;(.*)$/);
    const raw = lines[i].replace(/;.*$/, '').trim();
    const comment = commentMatch ? commentMatch[1].trim() : '';

    if (!raw) {
      if (/^[A-Z0-9_]+\s*\(\d+\)/.test(comment)) {
        label = comment;
      }
      continue;
    }
    if (raw.startsWith('INCLUDE ') || raw === 'Trainers:') continue;
    const g = raw.match(/^([A-Za-z0-9_]+)Group:$/);
    if (g) {
      group = g[1];
      continue;
    }
    const h = raw.match(/^db\s+"([^"]+)@",\s*(TRAINERTYPE_[A-Z_]+)$/);
    if (h) {
      current = {
        group,
        label: label || `${group}(${h[1]})`,
        name: h[1],
        type: h[2] as AsmTrainerParty['type'],
        mons: [],
        line: i + 1,
      };
      continue;
    }
    if (raw === 'db -1') {
      if (current) {
        parties.push(current);
        current = null;
        label = '';
      }
      continue;
    }
    const m = raw.match(/^db\s+(.+)$/);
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
  return parties;
}

function buildAsmIndex(parties: AsmTrainerParty[]): Map<string, AsmTrainerParty[]> {
  const index = new Map<string, AsmTrainerParty[]>();
  for (const p of parties) {
    const gNorm = norm(p.group);
    const gAlias = GROUP_ALIASES[gNorm] || gNorm;
    const nNorm = norm(p.name);
    const keys = new Set([gNorm + nNorm, gAlias + nNorm]);
    if (gNorm === nNorm) keys.add(nNorm);
    if (LEADERS_AND_E4.has(gNorm)) {
      keys.add('leader' + nNorm);
      keys.add('elitefour' + nNorm);
      keys.add(nNorm);
    }
    if (gNorm === 'sage' && nNorm === 'li') keys.add('elderli');
    if (gNorm === 'cooltrainerm' || gNorm === 'cooltrainerf') keys.add('acetrainer' + nNorm);
    if (gNorm === 'twins') {
      for (const part of p.name.split('&')) keys.add('twin' + norm(part));
    }
    for (const k of keys) {
      if (!index.has(k)) index.set(k, []);
      index.get(k)!.push(p);
    }
  }
  return index;
}

function compareTeam(
  ourTeam: Array<{ speciesId: string; level: number; moves?: string[] }>,
  asmParty: AsmTrainerParty,
): string[] {
  const reasons: string[] = [];
  if (asmParty.mons.length !== ourTeam.length) {
    return [`team length ours=${ourTeam.length} asm=${asmParty.mons.length}`];
  }
  for (let i = 0; i < asmParty.mons.length; i++) {
    const om = ourTeam[i];
    const am = asmParty.mons[i];
    if (norm(om.speciesId) !== norm(am.species)) {
      reasons.push(`#${i} species ours=${om.speciesId} asm=${am.species}`);
    }
    if (om.level !== am.level) {
      reasons.push(`#${i} level ours=${om.level} asm=${am.level}`);
    }
    if (am.moves && am.moves.length > 0) {
      const os = [...(om.moves || []).map(normMove).filter(Boolean)].sort().join(',');
      const as = [...am.moves.map(normMove).filter(Boolean)].sort().join(',');
      if (os !== as) {
        reasons.push(`#${i} moves ours=[${os}] asm=[${as}]`);
      }
    }
  }
  return reasons;
}

describe('Trainer parties vs pokecrystal asm', () => {
  const asmPath = path.resolve(process.cwd(), 'scripts/pokecrystal_raw/data__trainers__parties.asm');
  const asmParties = parseAsmTrainerParties(fs.readFileSync(asmPath, 'utf8'));
  const asmIndex = buildAsmIndex(asmParties);
  const npcsByMap = createNpcsByMap();

  it('parses all 541 canonical trainer parties from data__trainers__parties.asm', () => {
    expect(asmParties.length).toBe(541);
  });

  it('matches all 30 fixed trainers 100% on species, level, moves, and valid @pkmn/dex IDs', () => {
    const byLabel = new Map(asmParties.map((p) => [p.label, p]));
    const failures: string[] = [];

    for (const entry of FIXED_30_TRAINERS) {
      const npc = npcsByMap[entry.mapId]?.find((n) => n.id === entry.id);
      if (!npc) {
        failures.push(`${entry.mapId}/${entry.id}: NPC not found`);
        continue;
      }
      const team = npc.trainerTeam && npc.trainerTeam.length > 0
        ? npc.trainerTeam
        : npc.trainerPokemon
        ? [npc.trainerPokemon]
        : [];
      const asmParty = byLabel.get(entry.label);
      if (!asmParty) {
        failures.push(`${entry.mapId}/${entry.id}: asm label ${entry.label} not found`);
        continue;
      }
      const reasons = compareTeam(team, asmParty);
      if (reasons.length > 0) {
        failures.push(`${entry.mapId}/${entry.id} (${entry.label}): ${reasons.join('; ')}`);
      }
      for (const mon of team) {
        if (!Dex.species.get(mon.speciesId).exists) {
          failures.push(`${entry.mapId}/${entry.id}: invalid speciesId "${mon.speciesId}"`);
        }
        for (const mv of mon.moves || []) {
          if (!Dex.moves.get(mv).exists) {
            failures.push(`${entry.mapId}/${entry.id}: invalid move "${mv}"`);
          }
        }
      }
    }

    expect(failures).toEqual([]);
  });

  it('reports full table counts and catches any new trainer regression across all maps', () => {
    let matched = 0;
    let exact = 0;
    let diff = 0;
    let missing = 0;
    let noTeam = 0;
    const unexpectedDiffs: string[] = [];

    for (const [mapId, npcs] of Object.entries(npcsByMap)) {
      for (const n of npcs) {
        if (!n.trainerId && !n.trainerTeam && !n.trainerPokemon && n.action !== 'TRAINER_BATTLE') continue;
        const team = n.trainerTeam && n.trainerTeam.length > 0
          ? n.trainerTeam
          : n.trainerPokemon
          ? [n.trainerPokemon]
          : [];
        if (team.length === 0) {
          noTeam++;
          continue;
        }
        const rawKey = norm((n.trainerName || n.speaker.replace(/^[^\w]+/, '')).trim());
        const kName = TRAINER_NAME_ALIASES[rawKey] || rawKey;
        const kId = norm(n.trainerId || n.id);
        const candidates = asmIndex.get(kName) || asmIndex.get(kId);
        if (!candidates) {
          missing++;
          continue;
        }
        matched++;
        let foundExact = false;
        let bestReasons: string[] = [];
        for (const p of candidates) {
          const reasons = compareTeam(team, p);
          if (reasons.length === 0) {
            foundExact = true;
            break;
          }
          if (bestReasons.length === 0 || reasons.length < bestReasons.length) {
            bestReasons = reasons;
          }
        }
        if (foundExact) {
          exact++;
        } else {
          diff++;
          if (!KNOWN_PENDING_MISMATCHES.has(n.id)) {
            unexpectedDiffs.push(`${mapId}/${n.id}: ${bestReasons.join('; ')}`);
          }
        }
      }
    }

    console.log(
      `[trainerPartiesCanon] matched=${matched} exact=${exact} diff=${diff} missing/unmatched=${missing} noTeam=${noTeam}`,
    );
    expect(unexpectedDiffs).toEqual([]);
  });
});
