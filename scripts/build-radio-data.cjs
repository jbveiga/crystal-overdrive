// Builds src/world/radio/radioData.ts and radioDexData.ts from the original sources, and vendors
// the files it reads into scripts/pokecrystal_raw/ for the tests. Run: node scripts/build-radio-data.cjs
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const REF = path.join(ROOT, '.pokecrystal-ref');
const RAW = path.join(__dirname, 'pokecrystal_raw');
const OUT = path.join(ROOT, 'src/world/radio');

function read(rel) {
  const vendored = path.join(RAW, rel.replace(/\//g, '__'));
  const source = path.join(REF, rel);
  if (fs.existsSync(source) && !fs.existsSync(vendored)) fs.copyFileSync(source, vendored);
  return fs.readFileSync(vendored, 'utf8');
}

const clean = (s) => s.replace(/#MON/g, 'POKéMON').replace(/<PKMN>/g, 'PKMN').replace(/#/g, 'POKé').replace(/@/g, '');

/** `_Label::` text blocks as one string each; RAM strings become {name}. */
function texts(asm) {
  const out = {};
  let key;
  for (const line of asm.split('\n')) {
    const label = line.match(/^_(\w+)::/);
    if (label) {
      key = /^(OPT_|BenIntro|FernIntro|BenFern|LC_|PnP_|RocketRadio|BuenaRadio|BuenaOffTheAir)/.test(label[1]) ? label[1] : undefined;
      if (key) out[key] = '';
      continue;
    }
    if (!key) continue;
    const str = line.match(/^\t(?:text|line|cont)\s+"(.*)"/);
    const ram = line.match(/^\ttext_ram (\w+)/);
    if (str) out[key] += clean(str[1]);
    else if (ram) out[key] += `{${ram[1]}}`;
    else if (/^\ttext_today/.test(line)) out[key] += '{today}';
  }
  return out;
}

const constName = (s) => s.toLowerCase().replace(/_/g, '');

// Display names, keyed by constant name without underscores
const speciesNames = [...read('data/pokemon/names.asm').matchAll(/dname "([^"]+)"/g)].map((m) => m[1]);
const speciesKey = (name) => name.toLowerCase().replace('♀', 'f').replace('♂', 'm').replace(/[^a-z0-9]/g, '');
const speciesByKey = Object.fromEntries(speciesNames.map((n) => [speciesKey(n), n]));

function namesByConstant(constantsRel, namesRel) {
  const constants = [...read(constantsRel).matchAll(/^\tconst (\w+)/gm)].map((m) => m[1]);
  const names = [...read(namesRel).matchAll(/^\tli "([^"]*)"/gm)].map((m) => clean(m[1]));
  const offset = constants.findIndex((c) => c === 'NO_ITEM' || c === 'NO_MOVE') + 1;
  return (constant) => names[constants.indexOf(constant) - offset];
}
const itemName = namesByConstant('constants/item_constants.asm', 'data/items/names.asm');
const moveName = namesByConstant('constants/move_constants.asm', 'data/moves/names.asm');

function passwords() {
  const asm = read('data/radio/buenas_passwords.asm');
  return [...asm.matchAll(/^\.\w+:\s+db (BUENA_\w+),\s+\d+, (.*)$/gm)].map(([, type, rest]) =>
    rest.split(',').map((raw) => {
      const value = raw.trim();
      if (type === 'BUENA_STRING') return clean(value.slice(1, -1));
      if (type === 'BUENA_MON') return speciesByKey[constName(value)];
      return type === 'BUENA_ITEM' ? itemName(value) : moveName(value);
    })
  );
}

/** Oak's Talk: for each listed route, morn/day/nite slots 2-4 of its seven grass slots. */
function oakRoutes() {
  const routes = [...read('data/radio/oaks_pkmn_talk_routes.asm').matchAll(/map_id (\w+)/g)].map((m) => m[1]);
  const grass = read('data/wild/johto_grass.asm');
  return routes.map((route) => {
    const block = grass.split(`def_grass_wildmons ${route}\n`)[1].split('end_grass_wildmons')[0];
    const slots = [...block.matchAll(/^\tdb \d+, (\w+)/gm)].map((m) => speciesByKey[constName(m[1])]);
    const times = [0, 7, 14].map((start) => slots.slice(start + 2, start + 5));
    return { route: route.replace(/_/g, ' '), times };
  });
}

/** People & Places: class and first trainer name of each class, with who hides it. */
function pnpPeople() {
  const classes = [...read('constants/trainer_constants.asm').matchAll(/^\ttrainerclass (\w+)/gm)].map((m) => m[1]).slice(1);
  const classNames = [...read('data/trainers/class_names.asm').matchAll(/^\tli "([^"]*)"/gm)].map((m) => clean(m[1]));
  const parties = read('data/trainers/parties.asm');
  const pointers = [...read('data/trainers/party_pointers.asm').matchAll(/^\tdw (\w+)Group/gm)].map((m) => m[1]);
  const hidden = read('data/radio/pnp_hidden_people.asm');
  const list = (from) => hidden.split(`${from}:`)[1].split('db -1')[0];
  const names = (body) => [...body.matchAll(/^\tdb (\w+)/gm)].map((m) => m[1]);
  const always = names(list('PnP_HiddenPeople'));
  const e4 = names(list('PnP_HiddenPeople_BeatE4'));
  const kanto = names(list('PnP_HiddenPeople_BeatKanto'));
  return classes.flatMap((cls, i) => {
    if (cls === 'MYSTICALMAN') return [];
    const group = parties.split(`\n${pointers[i]}Group:`)[1];
    const name = clean(group.match(/db "([^"]*)@"/)[1]);
    // How long it stays hidden: 0 never, 1 until the Hall of Fame, 2 until all Kanto badges, 3 always
    const hiddenUntil = kanto.includes(cls) ? 3 : e4.includes(cls) ? 2 : always.includes(cls) ? 1 : 0;
    return [{ text: `${classNames[i]} ${name}`, hiddenUntil }];
  });
}

function pnpPlaces() {
  const landmarks = read('data/maps/landmarks.asm');
  const names = Object.fromEntries([...landmarks.matchAll(/^(\w+):\s+db "([^"]*)@"/gm)].map((m) => [m[1], m[2].replace(/¯|<BSP>|%/g, ' ')]));
  const order = [...landmarks.matchAll(/^\tlandmark\s+-?\d+,\s+-?\d+, (\w+)/gm)].map((m) => m[1]);
  const constants = [...read('constants/landmark_constants.asm').matchAll(/^\tconst (LANDMARK_\w+)/gm)].map((m) => m[1]);
  return [...read('data/radio/pnp_places.asm').matchAll(/map_id \w+\s+; (\w+)/g)].map((m) => clean(names[order[constants.indexOf(`LANDMARK_${m[1]}`)]]));
}

function dexEntries() {
  const out = {};
  const dir = path.join(REF, 'data/pokemon/dex_entries');
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir)
    : fs.readdirSync(RAW).filter((f) => f.startsWith('data__pokemon__dex_entries__')).map((f) => f.split('__')[3]);
  for (const file of files.sort()) {
    const asm = read(`data/pokemon/dex_entries/${file}`);
    const key = constName(file.replace('.asm', ''));
    out[key] = [speciesByKey[key], ...[...asm.matchAll(/^\t(?:db|next|page)\s+"([^"]*)"/gm)].slice(1).map((m) => clean(m[1]))];
  }
  return out;
}

/** Game map ids whose name differs from the original map's. */
const MAP_ALIASES = {
  battle_tower_lobby: 'BattleTower1F',
  cerulean_badge_house: 'CeruleanGymBadgeSpeechHouse',
  cerulean_trade_house: 'CeruleanTradeSpeechHouse',
  goldenrod_bill_house: 'BillsFamilysHouse',
  lavender_radio_tower_1f: 'LavRadioTower1F',
  mahogany_mart: 'MahoganyMart1F',
  pewter_nidoran_house: 'PewterNidoranSpeechHouse',
  pewter_snooze_house: 'PewterSnoozeSpeechHouse',
  route_5_underground_entrance: 'Route5UndergroundPathEntrance',
  route_6_underground_entrance: 'Route6UndergroundPathEntrance',
  vermilion_digletts_house: 'VermilionDiglettsCaveSpeechHouse',
  vermilion_fishing_house: 'VermilionFishingSpeechHouse',
  vermilion_magnet_train_house: 'VermilionMagnetTrainSpeechHouse',
  viridian_nickname_house: 'ViridianNicknameSpeechHouse',
};

/** The landmark of every game map (`data/maps/maps.asm`), reduced to what reception depends on. */
function reception() {
  const constants = [...read('constants/landmark_constants.asm').matchAll(/^\tconst (LANDMARK_\w+)/gm)].map((m) => m[1]);
  const kantoStart = constants.indexOf('LANDMARK_PALLET_TOWN');
  const fastShip = constants.indexOf('LANDMARK_FAST_SHIP');
  const plain = (s) => s.toLowerCase().replace(/_/g, '');
  const landmarkOf = {};
  for (const m of read('data/maps/maps.asm').matchAll(/^\tmap (\w+), *\w+, *\w+, *(LANDMARK_\w+)/gm)) landmarkOf[plain(m[1])] = m[2];
  const groups = { KANTO_MAPS: [], RUINS_MAPS: [], LAKE_SIGNAL_MAPS: [] };
  for (const file of fs.readdirSync(path.join(ROOT, 'public/assets/data/maps')).sort()) {
    const id = file.replace('.json', '');
    const name = MAP_ALIASES[id] ?? (id.endsWith('_poke_center') ? `${id.replace('_poke_center', '')}pokecenter1f` : id);
    const landmark = landmarkOf[plain(name)];
    if (!landmark) throw new Error(`No original map for ${id}`);
    const index = constants.indexOf(landmark);
    if (index >= kantoStart && index !== fastShip) groups.KANTO_MAPS.push(id);
    if (landmark === 'LANDMARK_RUINS_OF_ALPH') groups.RUINS_MAPS.push(id);
    if (['LANDMARK_MAHOGANY_TOWN', 'LANDMARK_ROUTE_43', 'LANDMARK_LAKE_OF_RAGE'].includes(landmark)) groups.LAKE_SIGNAL_MAPS.push(id);
  }
  return groups;
}

const HEADER = '/**\n * @fileoverview Radio data generated by scripts/build-radio-data.cjs from the original sources. Do not edit.\n * @layer world\n * @sections Show texts, passwords, Oak routes, People & Places\n */\n';
// One entry per line keeps the file within one read window
const emit = (name, value) => {
  const entries = Object.entries(value).map(([key, v]) => (Array.isArray(value) ? '' : `${JSON.stringify(key)}: `) + JSON.stringify(v));
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  return `export const ${name} = ${open}\n  ${entries.join(',\n  ')},\n${close} as const;\n`;
};

fs.mkdirSync(OUT, { recursive: true });
read('engine/pokegear/radio.asm');
read('engine/pokegear/pokegear.asm');
fs.writeFileSync(
  path.join(OUT, 'radioData.ts'),
  HEADER +
    emit('RADIO_TEXT', texts(read('data/text/common_1.asm'))) +
    emit('BUENA_PASSWORDS', passwords()) +
    emit('OAK_ROUTES', oakRoutes()) +
    emit('PNP_PEOPLE', pnpPeople()) +
    emit('PNP_PLACES', pnpPlaces())
);
fs.writeFileSync(
  path.join(OUT, 'radioReception.ts'),
  HEADER + Object.entries(reception()).map(([name, ids]) => `export const ${name}: ReadonlySet<string> = new Set(${JSON.stringify(ids)});\n`).join('')
);
fs.writeFileSync(path.join(OUT, 'radioDexData.ts'), HEADER + `export const DEX_RADIO: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(dexEntries())};\n`);
