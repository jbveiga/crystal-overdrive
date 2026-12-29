/**
 * @fileoverview People and trainers from the original maps (New Bark Town to Ecruteak City) that were missing.
 * Positions, movement, text and parties come from scripts/pokecrystal_raw/maps__*.asm and data/trainers/parties.asm.
 * Ids starting with "takeover_" are only present during the Radio Tower takeover (npcStoryVisibility).
 * @module world/npcs/originalEarlyJohtoNpcs
 * @layer world
 */

import type { GridEntity } from '../GridPhysics';
import { makeNpc } from './npcShared';

export function createOriginalEarlyJohtoNpcs(): Record<string, GridEntity[]> {
  return {
    azalea_mart: [
      makeNpc("azalea_mart_cooltrainer_m_2_5", 2, 5, "UP", "cooltrainer_m", "COOLTRAINER", ["There's no GREAT BALL here. POKé","BALLS will have to do.","I wish KURT would make me some of his custom BALLS."], {"movementType":"STILL"}), // AzaleaMartCooltrainerMScript
    ],
    azalea_poke_center: [
      makeNpc("azalea_poke_center_fisherman_6_1", 6, 1, "DOWN", "fisherman", "FISHING GURU", ["BILL's PC can store up to 20 POKéMON per BOX."], {"movementType":"STILL"}), // AzaleaPokecenter1FFishingGuruScript
      makeNpc("azalea_poke_center_pokefan_f_1_4", 1, 4, "DOWN", "pokefan_f", "POKEFAN", ["Do you know about APRICORNS?","Crack one open, hollow it out and","fit it with a special device.","Then you can catch POKéMON with it.","Before POKé BALLS were invented,","everyone used APRICORNS."], {"movementType":"WANDER"}), // AzaleaPokecenter1FPokefanFScript
    ],
    cherrygrove_evolution_speech_house: [
      makeNpc("cherrygrove_evolution_speech_house_youngster_2_5", 2, 5, "RIGHT", "youngster", "YOUNGSTER", ["POKéMON gain experience in battle","and change their form."], {"movementType":"STILL"}), // CherrygroveEvolutionSpeechHouseYoungsterScript
    ],
    cherrygrove_gym_speech_house: [
      makeNpc("cherrygrove_gym_speech_house_bug_catcher_5_5", 5, 5, "DOWN", "bug_catcher", "BUG CATCHER", ["When I get older, I'm going to be a GYM LEADER!","I make my POKéMON battle with my","friend's to make them tougher!"], {"movementType":"WALK_LEFT_RIGHT"}), // CherrygroveGymSpeechHouseBugCatcherScript
    ],
    dance_theater: [
      makeNpc("dance_theater_cooltrainer_m_10_10", 10, 10, "LEFT", "cooltrainer_m", "COOLTRAINER", ["That man's always with his RHYDON.","Says he wants a POKéMON that can SURF and dance.","Is he trying to make a synchronized swimming POKéMON?"], {"movementType":"STILL"}), // DanceTheaterCooltrainerMScript
      makeNpc("dance_theater_granny_3_6", 3, 6, "UP", "granny", "GRANNY", ["The KIMONO GIRLS are so beautiful…","But they have to go through rigorous training.","And they have to learn to follow","customs before appearing in public.","But if you love something, anything is possible."], {"movementType":"STILL"}), // DanceTheaterGrannyScript
    ],
    earls_pokemon_academy: [
      makeNpc("earls_pokemon_academy_boy_3_11", 3, 11, "DOWN", "boy", "GAMEBOY KID", ["I traded my best POKéMON to the guy beside me."], {"movementType":"STILL"}), // EarlsPokemonAcademyGameboyKid1Script
      makeNpc("earls_pokemon_academy_boy_4_11", 4, 11, "LEFT", "boy", "GAMEBOY KID", ["Huh? The POKéMON I just got is holding something!"], {"movementType":"STILL"}), // EarlsPokemonAcademyGameboyKid2Script
      makeNpc("earls_pokemon_academy_youngster_4_7", 4, 7, "UP", "youngster", "YOUNGSTER", ["A POKéMON holding a BERRY will heal itself in battle.","Many other items can be held by POKéMON…","It sure is tough taking notes…"], {"movementType":"STILL"}), // EarlsPokemonAcademyYoungster2Script
    ],
    ecruteak_city: [
      makeNpc("ecruteak_city_lass_21_29", 21, 29, "DOWN", "lass", "LASS", ["I'm going to practice at the DANCE","THEATER. Care to join me?"], {"movementType":"WALK_LEFT_RIGHT"}), // EcruteakCityLass1Script
      makeNpc("ecruteak_city_youngster_10_14", 10, 14, "DOWN", "youngster", "YOUNGSTER", ["I hear POKéMON are rampaging at the","LAKE OF RAGE. I'd like to see that."], {"movementType":"WANDER"}), // EcruteakCityYoungsterScript
    ],
    ecruteak_mart: [
      makeNpc("ecruteak_mart_super_nerd_5_2", 5, 2, "DOWN", "super_nerd", "SUPER NERD", ["My EEVEE evolved into an ESPEON.","But my friend's EEVEE turned into an UMBREON.","I wonder why? We both were raising","our EEVEE in the same way…"], {"movementType":"WALK_LEFT_RIGHT"}), // EcruteakMartSuperNerdScript
    ],
    ecruteak_poke_center: [
      makeNpc("ecruteak_poke_center_cooltrainer_f_1_4", 1, 4, "DOWN", "cooltrainer_f", "COOLTRAINER", ["MORTY, the GYM LEADER, is soooo cool.","His POKéMON are really tough too."], {"movementType":"SPINRANDOM"}), // EcruteakPokecenter1FCooltrainerFScript
      makeNpc("ecruteak_poke_center_fat_man_7_1", 7, 1, "DOWN", "fat_man", "GYM GUIDE", ["LAKE OF RAGE…","The appearance of a GYARADOS swarm…","I smell a conspiracy. I know it!"], {"movementType":"STILL"}), // EcruteakPokecenter1FGymGuideScript
    ],
    goldenrod_city: [
      makeNpc("takeover_goldenrod_city_rocket_grunt_m_28_20", 28, 20, "UP", "rocket_grunt_m", "ROCKET", ["Stay out of the way! Beat it!"], {"movementType":"STILL"}), // GoldenrodCityRocket1Script
      makeNpc("takeover_goldenrod_city_rocket_grunt_m_8_15", 8, 15, "DOWN", "rocket_grunt_m", "ROCKET", ["Take over the RADIO TOWER…","What? It's none of your business!"], {"movementType":"STILL"}), // GoldenrodCityRocket2Script
    ],
    goldenrod_dept_store_1f: [
      makeNpc("goldenrod_dept_store_1f_pokefan_f_5_4", 5, 4, "DOWN", "pokefan_f", "POKEFAN", ["I'm raring to shop again today!"], {"movementType":"STILL"}), // GoldenrodDeptStore1FPokefanFScript
      makeNpc("goldenrod_dept_store_1f_bug_catcher_5_5", 5, 5, "DOWN", "bug_catcher", "BUG CATCHER", ["Mom's good at bargain hunting.","She always buys stuff at lower prices."], {"movementType":"WALK_LEFT_RIGHT"}), // GoldenrodDeptStore1FBugCatcherScript
      makeNpc("goldenrod_dept_store_1f_gentleman_11_5", 11, 5, "DOWN", "gentleman", "GENTLEMAN", ["The DEPT.STORE has a decent selection.","But some items are only available","as GAME CORNER prizes."], {"movementType":"WANDER"}), // GoldenrodDeptStore1FGentlemanScript
    ],
    goldenrod_dept_store_2f: [
      makeNpc("goldenrod_dept_store_2f_youngster_9_6", 9, 6, "DOWN", "youngster", "YOUNGSTER", ["POKéGEAR can store up to ten phone numbers.","It's hard to decide which numbers to keep."], {"movementType":"WALK_UP_DOWN"}), // GoldenrodDeptStore2FYoungsterScript
      makeNpc("goldenrod_dept_store_2f_cooltrainer_f_6_2", 6, 2, "DOWN", "cooltrainer_f", "COOLTRAINER", ["I got my ABRA at the GAME CORNER.","Now it's my best partner."], {"movementType":"WALK_LEFT_RIGHT"}), // GoldenrodDeptStore2FCooltrainerFScript
      makeNpc("goldenrod_dept_store_2f_gentleman_2_6", 2, 6, "DOWN", "gentleman", "GENTLEMAN", ["This DEPT.STORE makes me realize","that GOLDENROD is a big city.","The selection here is unmatched anywhere else."], {"movementType":"SPINRANDOM"}), // GoldenrodDeptStore2FGentlemanScript
    ],
    goldenrod_dept_store_3f: [
      makeNpc("goldenrod_dept_store_3f_super_nerd_12_5", 12, 5, "DOWN", "super_nerd", "SUPER NERD", ["I, I, I'm really impatient!","I use X SPEED in battle to speed up my POKéMON."], {"movementType":"SPINRANDOM"}), // GoldenrodDeptStore3FSuperNerdScript
      makeNpc("goldenrod_dept_store_3f_boy_2_5", 2, 5, "DOWN", "boy", "ROCKER", ["Hey! When you battle, do you use X SPECIAL?","It's awesome. It really jacks up SPECIAL ATTACK!"], {"movementType":"WALK_UP_DOWN"}), // GoldenrodDeptStore3FRockerScript
    ],
    goldenrod_dept_store_4f: [
      makeNpc("goldenrod_dept_store_4f_cooltrainer_m_11_7", 11, 7, "RIGHT", "cooltrainer_m", "COOLTRAINER", ["Hey. I love strong POKéMON.","I feed them PROTEIN to crank up their ATTACK."], {"movementType":"STILL"}), // GoldenrodDeptStore4FCooltrainerMScript
      makeNpc("goldenrod_dept_store_4f_bug_catcher_7_2", 7, 2, "DOWN", "bug_catcher", "BUG CATCHER", ["IRON adds to your POKéMON's DEFENSE."], {"movementType":"WALK_LEFT_RIGHT"}), // GoldenrodDeptStore4FBugCatcherScript
      makeNpc("goldenrod_dept_store_4f_boy_5_1", 5, 1, "DOWN", "boy", "GAMEBOY KID", ["Some POKéMON evolve only by","being traded via a Game Link cable.","I know of four: MACHOKE, KADABRA,","HAUNTER and, um, GRAVELER.","I heard there are others too."], {"movementType":"STILL"}), // GoldenrodDeptStore4FGameboyKidScript
    ],
    goldenrod_dept_store_5f: [
      makeNpc("goldenrod_dept_store_5f_lass_3_6", 3, 6, "DOWN", "lass", "LASS", ["On Sundays, a lady comes to check out POKéMON.","She even gives away TMs!"], {"movementType":"WANDER"}), // GoldenrodDeptStore5FLassScript
      makeNpc("goldenrod_dept_store_5f_pokefan_m_13_5", 13, 5, "DOWN", "pokefan_m", "POKEFAN", ["You can't rename a POKéMON you get in a trade.","The name is a reflection of the","original trainer's feelings for it."], {"movementType":"WANDER"}), // GoldenrodDeptStore5FPokefanMScript
    ],
    goldenrod_dept_store_6f: [
      makeNpc("goldenrod_dept_store_6f_super_nerd_8_2", 8, 2, "UP", "super_nerd", "SUPER NERD", ["If you're tired, try the vending machine's drinks.","Your POKéMON will love them too."], {"movementType":"STILL"}), // GoldenrodDeptStore6FSuperNerdScript
    ],
    goldenrod_dept_store_roof: [
      makeNpc("goldenrod_dept_store_roof_pokefan_f_10_3", 10, 3, "DOWN", "pokefan_f", "POKEFAN", ["Whew, I'm tired.","I sometimes come up to the rooftop","to take a break from shopping."], {"movementType":"WALK_LEFT_RIGHT"}), // GoldenrodDeptStoreRoofPokefanFScript
      makeNpc("goldenrod_dept_store_roof_fisherman_2_1", 2, 1, "UP", "fisherman", "FISHER", ["Pardon? Who says an adult can't get into this?","I'm going to be back every day to","collect all the dolls!"], {"movementType":"STILL"}), // GoldenrodDeptStoreRoofFisherScript
    ],
    goldenrod_game_corner: [
      makeNpc("goldenrod_game_corner_pokefan_f_17_6", 17, 6, "RIGHT", "pokefan_f", "POKEFAN", ["Card flip…","Different from the other machines."], {"movementType":"STILL"}), // GoldenrodGameCornerPokefanFScript
      makeNpc("goldenrod_game_corner_cooltrainer_f_10_3", 10, 3, "DOWN", "cooltrainer_f", "COOLTRAINER", ["I won't quit until I win!"], {"movementType":"WANDER"}), // GoldenrodGameCornerCooltrainerFScript
      makeNpc("goldenrod_game_corner_gentleman_5_10", 5, 10, "RIGHT", "gentleman", "GENTLEMAN", ["I taught BLIZZARD to my POKéMON.","It was hard to get enough coins for","it, but it was worth it."], {"movementType":"STILL"}), // GoldenrodGameCornerGentlemanScript
    ],
    goldenrod_poke_center: [
      makeNpc("goldenrod_poke_center_boy_6_1", 6, 1, "DOWN", "boy", "GAMEBOY KID", ["The COLOSSEUM upstairs is for link battles.","Battle records are posted on the","wall, so I can't afford to lose."], {"movementType":"STILL"}), // GoldenrodPokecenter1FGameboyKidScript
    ],
    goldenrod_underground_switch_room_entrances: [
      makeNpc("takeover_burglar_duncan", 9, 12, "RIGHT", "super_nerd", "BURGLAR DUNCAN", ["Steal and sell! That's basic in crime, kid!"], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_burglar_duncan","trainerClass":"BURGLAR","trainerName":"Burglar Duncan","visionRange":2,"challengePages":["Fork over your goodies!"],"defeatPages":["Mercy!"],"trainerPokemon":{"speciesId":"koffing","level":23,"moves":["tackle","smog","selfdestruct","sludge"]},"trainerTeam":[{"speciesId":"koffing","level":23,"moves":["tackle","smog","selfdestruct","sludge"]},{"speciesId":"magmar","level":25,"moves":["leer","smog","firepunch","smokescreen"]},{"speciesId":"koffing","level":23,"moves":["tackle","smog","selfdestruct","sludge"]}]}), // TrainerBurglarDuncan
      makeNpc("takeover_burglar_eddie", 4, 8, "LEFT", "super_nerd", "BURGLAR EDDIE", ["UNDERGROUND WAREHOUSE?","What do you want to go there for?","There's nothing down there."], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_burglar_eddie","trainerClass":"BURGLAR","trainerName":"Burglar Eddie","visionRange":2,"challengePages":["They ditched this project before they finished.","I'm searching for leftover loot."],"defeatPages":["Over the top!"],"trainerPokemon":{"speciesId":"growlithe","level":26,"moves":["roar","ember","leer","takedown"]},"trainerTeam":[{"speciesId":"growlithe","level":26,"moves":["roar","ember","leer","takedown"]},{"speciesId":"koffing","level":24,"moves":["tackle","smog","sludge","smokescreen"]}]}), // TrainerBurglarEddie
      makeNpc("takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_13", 17, 2, "DOWN", "rocket_grunt_m", "ROCKET GRUNT", ["You must have ice in your veins to dis TEAM ROCKET."], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_13","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":3,"challengePages":["I don't care if you're lost.","You show up here, you're nothing but a victim!"],"defeatPages":["Urk! Yeah, think you're cool, huh?"],"trainerPokemon":{"speciesId":"rattata","level":27,"moves":["quickattack","hyperfang","focusenergy","pursuit"]},"trainerTeam":[{"speciesId":"rattata","level":27,"moves":["quickattack","hyperfang","focusenergy","pursuit"]}]}), // TrainerGruntM13
      makeNpc("takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_11", 11, 2, "DOWN", "rocket_grunt_m", "ROCKET GRUNT", ["I'm confused too… The switch on the","end is the one to press first, but…"], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_11","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":3,"challengePages":["Open one shutter, another closes.","Bet you can't get where you want!"],"defeatPages":["Drat! I was sunk by indecision!"],"trainerPokemon":{"speciesId":"muk","level":23,"moves":["poisongas","pound","harden","minimize"]},"trainerTeam":[{"speciesId":"muk","level":23,"moves":["poisongas","pound","harden","minimize"]},{"speciesId":"koffing","level":23,"moves":["tackle","smog","selfdestruct","sludge"]},{"speciesId":"rattata","level":25,"moves":["tailwhip","quickattack","hyperfang","focusenergy"]}]}), // TrainerGruntM11
      makeNpc("takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_25", 3, 2, "DOWN", "rocket_grunt_m", "ROCKET GRUNT", ["All right. A hint!","Change the order of switching.","That'll change the ways the shutters open and close."], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_25","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":3,"challengePages":["Kwahaha!","Confounded by the shutters, are we?","I'll let you in on a secret if you can beat me!"],"defeatPages":["Uwww… I blew it."],"trainerPokemon":{"speciesId":"koffing","level":24,"moves":["tackle","smog","selfdestruct","sludge"]},"trainerTeam":[{"speciesId":"koffing","level":24,"moves":["tackle","smog","selfdestruct","sludge"]},{"speciesId":"muk","level":24,"moves":["poisongas","pound","harden","minimize"]}]}), // TrainerGruntM25
      makeNpc("takeover_goldenrod_underground_switch_room_entrances_grunt_gruntf_3", 19, 12, "DOWN", "rocket_grunt_f", "ROCKET GRUNT", ["Go wherever you'd like! Get lost! See if I care!"], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_switch_room_entrances_grunt_gruntf_3","trainerClass":"GRUNTF","trainerName":"Rocket Grunt","visionRange":1,"challengePages":["Are you lost? No, you can't be.","You don't have that scared look.","I'll give you something to be scared about!"],"defeatPages":["How could you?"],"trainerPokemon":{"speciesId":"gloom","level":25,"moves":["poisonpowder","stunspore","sleeppowder","acid"]},"trainerTeam":[{"speciesId":"gloom","level":25,"moves":["poisonpowder","stunspore","sleeppowder","acid"]},{"speciesId":"gloom","level":25,"moves":["poisonpowder","stunspore","sleeppowder","acid"]}]}), // TrainerGruntF3
      makeNpc("goldenrod_underground_switch_room_entrances_teacher_3_27", 3, 27, "DOWN", "teacher", "TEACHER", ["There are some shops downstairs…","But there are also trainers.","I'm scared to go down there."], {"movementType":"STILL"}), // GoldenrodUndergroundSwitchRoomEntrancesTeacherScript
      makeNpc("goldenrod_underground_switch_room_entrances_super_nerd_19_27", 19, 27, "DOWN", "super_nerd", "SUPER NERD", ["I was challenged to a battle downstairs.","It's rough down there. You'd better be careful."], {"movementType":"STILL"}), // GoldenrodUndergroundSwitchRoomEntrancesSuperNerdScript
    ],
    goldenrod_underground_warehouse: [
      makeNpc("takeover_goldenrod_underground_warehouse_grunt_gruntm_24", 9, 8, "UP", "rocket_grunt_m", "ROCKET GRUNT", ["TEAM ROCKET will keep going, waiting for the return of GIOVANNI.","We'll do whatever it takes."], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_warehouse_grunt_gruntm_24","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":3,"challengePages":["How did you get this far?","I guess it can't be helped. I'll dispose of you."],"defeatPages":["I got disposed of…"],"trainerPokemon":{"speciesId":"koffing","level":25,"moves":["smog","selfdestruct","sludge","smokescreen"]},"trainerTeam":[{"speciesId":"koffing","level":25,"moves":["smog","selfdestruct","sludge","smokescreen"]},{"speciesId":"koffing","level":25,"moves":["smog","selfdestruct","sludge","smokescreen"]}]}), // TrainerGruntM24
      makeNpc("takeover_goldenrod_underground_warehouse_grunt_gruntm_14", 8, 15, "UP", "rocket_grunt_m", "ROCKET GRUNT", ["I lost…","Please forgive me, GIOVANNI!"], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_warehouse_grunt_gruntm_14","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":3,"challengePages":["You're not going any farther!","I don't show mercy to my enemies, not even brats!"],"defeatPages":["Blast it!"],"trainerPokemon":{"speciesId":"raticate","level":24,"moves":["tailwhip","quickattack","hyperfang","scaryface"]},"trainerTeam":[{"speciesId":"raticate","level":24,"moves":["tailwhip","quickattack","hyperfang","scaryface"]},{"speciesId":"golbat","level":24,"moves":["leechlife","supersonic","bite","confuseray"]}]}), // TrainerGruntM14
      makeNpc("takeover_goldenrod_underground_warehouse_grunt_gruntm_15", 14, 3, "RIGHT", "rocket_grunt_m", "ROCKET GRUNT", ["Hyuck-hyuck-hyuck! That was a blast! I'll remember you!"], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"takeover_goldenrod_underground_warehouse_grunt_gruntm_15","trainerClass":"GRUNTM","trainerName":"Rocket Grunt","visionRange":4,"challengePages":["Hyuck-hyuck-hyuck! I remember you!","You got me good at our hideout!"],"defeatPages":["Hyuck-hyuck-hyuck! So, that's how?"],"trainerPokemon":{"speciesId":"grimer","level":26,"moves":["harden","disable","sludge","minimize"]},"trainerTeam":[{"speciesId":"grimer","level":26,"moves":["harden","disable","sludge","minimize"]},{"speciesId":"weezing","level":23,"moves":["tackle","smog","selfdestruct","sludge"]}]}), // TrainerGruntM15
    ],
    national_park: [
      makeNpc("national_park_pokefan_f_14_4", 14, 4, "DOWN", "pokefan_f", "POKEFAN", ["This is MAIL I got from my daughter. It cheers me up."], {"movementType":"STILL"}), // NationalParkPokefanFScript
      makeNpc("national_park_youngster_11_41", 11, 41, "LEFT", "youngster", "YOUNGSTER", ["I'm playing with stickers I printed from my POKéDEX."], {"movementType":"STILL"}), // NationalParkYoungster1Script
      makeNpc("national_park_youngster_10_41", 10, 41, "DOWN", "youngster", "YOUNGSTER", ["I get the other guy's POKéDEX sticker if I win."], {"movementType":"STILL"}), // NationalParkYoungster2Script
      makeNpc("national_park_teacher_17_41", 17, 41, "DOWN", "teacher", "TEACHER", ["I take walks in the PARK, but I","never go into the grass.","Trainers always want to battle…"], {"movementType":"WANDER"}), // NationalParkTeacher2Script
    ],
    route_30: [
      makeNpc("route_30_cooltrainer_f_2_13", 2, 13, "DOWN", "cooltrainer_f", "COOLTRAINER", ["I'm not a trainer.","But if you look one in the eyes, prepare to battle."], {"movementType":"STILL"}), // Route30CooltrainerFScript
    ],
    route_31: [
      makeNpc("route_31_cooltrainer_m_33_8", 33, 8, "DOWN", "cooltrainer_m", "COOLTRAINER", ["DARK CAVE…","If POKéMON could light it up, I'd explore it."], {"movementType":"WANDER"}), // Route31CooltrainerMScript
    ],
    route_31_violet_gate: [
      makeNpc("route_31_violet_gate_cooltrainer_f_1_2", 1, 2, "DOWN", "cooltrainer_f", "COOLTRAINER", ["I came too far out. I'd better phone home!"], {"movementType":"SPINRANDOM"}), // Route31VioletGateCooltrainerFScript
    ],
    route_32: [
      makeNpc("fisher_henry", 6, 48, "LEFT", "fisherman", "FISHER HENRY", ["Freshly caught POKéMON are no","match for properly raised ones."], {"movementType":"STILL","action":"TRAINER_BATTLE","trainerId":"fisher_henry","trainerClass":"FISHER","trainerName":"Fisher Henry","visionRange":1,"challengePages":["My POKéMON? Freshly caught!"],"defeatPages":["SPLASH?"],"trainerPokemon":{"speciesId":"poliwag","level":8,"moves":["bubble","hypnosis"]},"trainerTeam":[{"speciesId":"poliwag","level":8,"moves":["bubble","hypnosis"]},{"speciesId":"poliwag","level":8,"moves":["bubble","hypnosis"]}]}), // TrainerFisherHenry
      makeNpc("youngster_gordon", 4, 63, "DOWN", "youngster", "YOUNGSTER GORDON", ["The grass is full of clingy things."], {"movementType":"SPINRANDOM","action":"TRAINER_BATTLE","trainerId":"youngster_gordon","trainerClass":"YOUNGSTER","trainerName":"Youngster Gordon","visionRange":3,"challengePages":["I found some good POKéMON in the grass!","I think they'll do it for me!"],"defeatPages":["Darn. I thought I could win."],"trainerPokemon":{"speciesId":"wooper","level":10,"moves":["watergun","tailwhip"]},"trainerTeam":[{"speciesId":"wooper","level":10,"moves":["watergun","tailwhip"]}]}), // TrainerYoungsterGordon
    ],
    route_32_poke_center: [
      makeNpc("route_32_poke_center_cooltrainer_f_6_2", 6, 2, "DOWN", "cooltrainer_f", "COOLTRAINER", ["What should I make my POKéMON hold?","Maybe an item that increases ATTACK power…"], {"movementType":"STILL"}), // Route32Pokecenter1FCooltrainerFScript
    ],
    route_32_ruins_of_alph_gate: [
      makeNpc("route_32_ruins_of_alph_gate_pokefan_m_8_2", 8, 2, "DOWN", "pokefan_m", "POKEFAN", ["You're studying the RUINS?","I see a scientist in the making."], {"movementType":"WALK_UP_DOWN"}), // Route32RuinsOfAlphGatePokefanMScript
    ],
    route_33: [
      makeNpc("route_33_lass_13_16", 13, 16, "DOWN", "lass", "LASS", ["Pant, pant…","I finally got through that cave.","It was much bigger than I'd expected.","I got too tired to explore the whole","thing, so I came outside."], {"movementType":"WANDER"}), // Route33LassScript
    ],
    route_35_goldenrod_gate: [
      makeNpc("route_35_goldenrod_gate_fisherman_3_2", 3, 2, "DOWN", "fisherman", "FISHER", ["I wonder how many kinds of POKéMON","there are in the world.","Three years ago, PROF.OAK said that","there were 150 different kinds."], {"movementType":"SPINRANDOM"}), // Route35GoldenrodGateFisherScript
    ],
    route_36_ruins_of_alph_gate: [
      makeNpc("route_36_ruins_of_alph_gate_gramps_7_5", 7, 5, "DOWN", "gramps", "GRAMPS", ["Did you see that strange tree in the road?","That may explain why fewer people","are visiting the RUINS OF ALPH."], {"movementType":"WANDER"}), // Route36RuinsOfAlphGateGrampsScript
    ],
    sprout_tower_1f: [
      makeNpc("sprout_tower_1f_sage_7_4", 7, 4, "DOWN", "sage", "SAGE", ["Only if you reach the top will you obtain an HM."], {"movementType":"STILL"}), // SproutTower1FSage1Script
      makeNpc("sprout_tower_1f_sage_6_7", 6, 7, "DOWN", "sage", "SAGE", ["SPROUT TOWER was built long ago","as a place for POKéMON training."], {"movementType":"WANDER"}), // SproutTower1FSage2Script
      makeNpc("sprout_tower_1f_granny_11_12", 11, 12, "LEFT", "granny", "GRANNY", ["A BELLSPROUT over 100 feet tall…","People say that it became the center pillar here."], {"movementType":"STILL"}), // SproutTower1FGrannyScript
      makeNpc("sprout_tower_1f_teacher_9_9", 9, 9, "UP", "teacher", "TEACHER", ["See the pillar shaking?","People are training upstairs."], {"movementType":"STILL"}), // SproutTower1FTeacherScript
    ],
    violet_city: [
      makeNpc("violet_city_super_nerd_24_14", 24, 14, "DOWN", "super_nerd", "SUPER NERD", ["Hey, you're a POKéMON trainer?","If you beat the GYM LEADER here,","you'll be ready for prime time!"], {"movementType":"WANDER"}), // VioletCitySuperNerdScript
      makeNpc("violet_city_gramps_17_20", 17, 20, "DOWN", "gramps", "GRAMPS", ["FALKNER, from the VIOLET POKéMON","GYM, is a fine trainer!","He inherited his father's gym and","has done a great job with it."], {"movementType":"WALK_LEFT_RIGHT"}), // VioletCityGrampsScript
      makeNpc("violet_city_youngster_5_18", 5, 18, "DOWN", "youngster", "YOUNGSTER", ["I saw a wiggly tree up ahead!","If you touch it, it squirms and dances! Cool!"], {"movementType":"SPINRANDOM"}), // VioletCityYoungsterScript
    ],
    violet_mart: [
      makeNpc("violet_mart_granny_7_6", 7, 6, "DOWN", "granny", "GRANNY", ["When you first catch a POKéMON, it may be weak.","But it will eventually grow to be strong.","It's important to treat POKéMON with love."], {"movementType":"WALK_LEFT_RIGHT"}), // VioletMartGrannyScript
      makeNpc("violet_mart_cooltrainer_m_5_2", 5, 2, "DOWN", "cooltrainer_m", "COOLTRAINER", ["POKéMON can hold items like POTION and ANTIDOTE.","But they don't appear to know how","to use manmade items."], {"movementType":"SPINRANDOM"}), // VioletMartCooltrainerMScript
    ],
    violet_nickname_speech_house: [
      makeNpc("violet_nickname_speech_house_lass_6_4", 6, 4, "UP", "lass", "LASS", ["I call my PIDGEY STRAWBERRY!"], {"movementType":"STILL"}), // VioletNicknameSpeechHouseLassScript
    ],
    violet_poke_center: [
      makeNpc("violet_poke_center_boy_7_6", 7, 6, "DOWN", "boy", "GAMEBOY KID", ["A guy named BILL made the POKéMON PC storage system."], {"movementType":"STILL"}), // VioletPokecenter1FGameboyKidScript
      makeNpc("violet_poke_center_youngster_8_1", 8, 1, "DOWN", "youngster", "YOUNGSTER", ["POKéMON are smart. They won't obey a","trainer they don't respect.","Without the right GYM BADGES, they","will just do as they please."], {"movementType":"STILL"}), // VioletPokecenter1FYoungsterScript
    ],
  };
}
