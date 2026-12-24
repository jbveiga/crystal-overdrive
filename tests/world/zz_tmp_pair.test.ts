import { it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { npcsByMap } from '../../src/world/npcData';

const MOVES = `lake_of_rage lake_of_rage_cooltrainer_f_1 25,29
olivine_gym olivine_gym_guide 7,13
route_39 pokefan_derek 10,22
poke_seers_house poke_seer 2,3
route_32_ruins_of_alph_gate alph_gate_youngster 1,6
fast_ship_1f fast_ship_1f_sailor_0 25,2
azalea_mart azalea_mart_bug_catcher 7,2
azalea_town azalea_gramps 21,9
azalea_town azalea_kurt 6,5
goldenrod_flower_shop florist 2,4
goldenrod_name_rater name_rater 2,4
goldenrod_magnet_train_station train_passenger 11,14
route_35_goldenrod_gate officer_randy 0,4
route_36_ruins_of_alph_gate alph_gate_guard 0,4
route_40_battle_tower_gate route_40_gate_officer 3,3
route_39_farmhouse farmer_wife 5,4
olivine_punishment_speech_house punishment_dad 1,2
olivine_punishment_speech_house punishment_daughter 5,5
olivine_cafe cafe_sailor 4,3
olivine_cafe cafe_chef 7,3
route_30 bug_catcher_don 1,7
route_30 youngster_mikey 5,23
route_31 bug_catcher_wade 21,13
route_33 hiker_anthony 6,13
route_37 sunny_of_sunday 16,8
route_37 twins_ann_anne 7,12
ruins_of_alph_outside alph_youngster 4,20
ruins_of_alph_research_center research_scientist1 4,5
sprout_tower_1f sage_chow 3,5
sprout_tower_2f sage_nico 12,3
sprout_tower_2f sage_edmond 9,14
sprout_tower_3f sage_jin 8,13
sprout_tower_3f sage_troy 8,8
sprout_tower_3f elder_li 10,2
union_cave_b1f pokemaniac_andrew 5,32
union_cave_b1f hiker_phillip 9,4
union_cave_b2f ace_trainer_nick 15,19
union_cave_b2f ace_trainer_gwen 5,13
dance_theater kimono_naoko 0,2
dance_theater kimono_sayo 2,1
dance_theater kimono_zuki 6,2
dance_theater kimono_kuni 9,1
dance_theater kimono_miki 11,2
dance_theater surf_gentleman 7,10
ecruteak_gym morty 5,1
ecruteak_gym ecruteak_gym_guide 7,15
ecruteak_gym medium_grace 3,13
goldenrod_gym whitney 8,3
goldenrod_gym beauty_victoria 0,2
goldenrod_gym beauty_samantha 19,5
goldenrod_gym goldenrod_gym_guide 5,15
cianwood_gym leader_chuck 4,1
mahogany_gym mahogany_gym_pryce_0 5,3
mahogany_gym mahogany_gym_rocker_2 0,17
mahogany_gym mahogany_gym_rocker_5 2,4
mahogany_gym mahogany_gym_beauty_1 4,6
mahogany_gym mahogany_gym_rocker_4 5,9
mahogany_gym mahogany_gym_beauty_3 9,17
brunos_room e4_bruno 5,7
karens_room e4_karen 5,7
kogas_room e4_koga 5,7
wills_room e4_will 5,7
lances_room champion_lance 5,3
radio_tower_4f dj_mary 14,6
radio_tower_5f liberated_director_radio_5f 3,6`;

it('check', () => {
  const tests: [string, string][] = [];
  const walk = (d: string) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(p) && !p.includes('zz_tmp')) tests.push([p, fs.readFileSync(p, 'utf8')]);
  });
  walk('tests');
  walk('src');
  let out = '';
  for (const line of MOVES.split('\n')) {
    const [m, id, pos] = line.split(' ');
    const [x, y] = pos.split(',').map(Number);
    const mp = JSON.parse(fs.readFileSync(`public/assets/data/maps/${m}.json`, 'utf8'));
    const n = npcsByMap[m]?.find((n) => n.id === id);
    const tile = mp.collisionGrid[y * mp.width + x];
    const occ = npcsByMap[m]?.find((o) => o.x === x && o.y === y && o !== n);
    const refs = tests.filter(([, s]) => s.includes(id) && new RegExp(`['"\`]${id}['"\`]`).test(s)).map(([p]) => p.replace('.test.ts', ''));
    out += `${m} ${id} ${n ? `${n.x},${n.y}` : 'NOTFOUND'}->${pos} t${tile}${occ ? ' OCC:' + occ.id : ''}${mp.warps.some((w: any) => w.x === x && w.y === y) ? ' WARP' : ''} | ${refs.join(' ')}\n`;
  }
  fs.writeFileSync('/tmp/me176b.txt', out);
});
