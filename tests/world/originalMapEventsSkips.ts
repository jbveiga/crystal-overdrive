/**
 * Original object_events / bg_events that the parity test does not expect in our data.
 * Only two kinds belong here: people shown only during a story event or at a certain time,
 * and objects that need hardware a browser does not have. Anything else stays in the baseline.
 * "Hidden at new game" means the flag is set by InitializeEventsScript (engine/events/std_scripts.asm).
 */
export interface SkippedEvent {
  mapId: string;
  keys: string[];
  reason: string;
}

const npc = (...at: string[]) => at.map((p) => `obj:npc@${p}`);

export const SKIPPED_EVENTS: SkippedEvent[] = [
  // Hardware
  { mapId: 'goldenrod_poke_center', keys: npc('16,8'), reason: 'Hardware: Link Cable / Mobile Adapter receptionist' },
  { mapId: 'goldenrod_dept_store_5f', keys: npc('9,1'), reason: 'Hardware: Carrie unlocks infrared Mystery Gift' },
  { mapId: 'ruins_of_alph_research_center', keys: ['bg:bg@7,1'], reason: 'Hardware: Game Boy Printer' },

  // Time of day / weekday
  { mapId: 'players_house_1f', keys: npc('0,2', '2,2'), reason: 'Time: Mom only in the morning or at night' },
  { mapId: 'goldenrod_dept_store_roof', keys: npc('1,4', '1,6', '5,3', '7,0'), reason: 'Time: only on rooftop sale days' },
  { mapId: 'route_35_national_park_gate', keys: npc('2,1'), reason: 'Time: Bug-Catching Contest days only' },

  // Story events
  { mapId: 'azalea_town', keys: npc('11,10'), reason: 'Event: Rival ambush cutscene object (hidden at new game)' },
  { mapId: 'azalea_town', keys: npc('6,5'), reason: 'Event: Kurt outside (hidden at new game)' },
  { mapId: 'burned_tower_b1f', keys: npc('10,12'), reason: 'Event: Eusine cutscene object (hidden at new game)' },
  { mapId: 'cherrygrove_city', keys: npc('39,6'), reason: 'Event: Rival ambush cutscene object (hidden at new game)' },
  { mapId: 'dragons_den_b1f', keys: npc('20,23'), reason: 'Event: Rival visit after Clair (hidden at new game)' },
  { mapId: 'goldenrod_city', keys: npc('12,22'), reason: 'Event: Move Tutor, post-game Wednesdays and Saturdays (hidden at new game)' },
  { mapId: 'goldenrod_city', keys: npc('16,23', '29,20', '29,7', '31,10'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'goldenrod_game_corner', keys: npc('17,10'), reason: 'Event: Move Tutor inside, shown by the map callback on post-game Wednesdays and Saturdays' },
  { mapId: 'goldenrod_underground_switch_room_entrances', keys: npc('23,3'), reason: 'Event: Rival cutscene object (hidden at new game)' },
  { mapId: 'ilex_forest', keys: npc('8,29'), reason: 'Event: Kurt after the GS Ball (hidden at new game)' },
  { mapId: 'indigo_plateau_poke_center', keys: npc('16,9'), reason: 'Event: Rival visit (hidden at new game)' },
  { mapId: 'kurts_house', keys: npc('11,4', '14,3'), reason: 'Event: Kurt and granddaughter while the GS Ball is examined (hidden at new game)' },
  { mapId: 'mahogany_mart', keys: npc('3,6'), reason: "Event: Lance's Dragonite cutscene (hidden at new game)" },
  { mapId: 'olivine_city', keys: npc('10,11'), reason: 'Event: Rival cutscene object (hidden at new game)' },
  { mapId: 'players_house_2f', keys: npc('0,1', '4,2', '4,4', '5,4'), reason: 'Event: room decorations the player has not received (hidden at new game)' },
  { mapId: 'radio_tower_1f', keys: npc('14,1'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'radio_tower_2f', keys: npc('1,4', '10,5', '4,1', '8,4'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'radio_tower_3f', keys: npc('16,6', '5,1', '6,2', '9,6'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'radio_tower_4f', keys: npc('12,4', '4,2', '5,6'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'radio_tower_5f', keys: npc('17,2'), reason: 'Event: Rocket takeover (hidden at new game)' },
  { mapId: 'route_34', keys: npc('14,18', '15,16', '17,19'), reason: 'Event: Day-Care Pokemon and Day-Care man only with a deposit or egg' },
  { mapId: 'route_34_ilex_forest_gate', keys: npc('5,7'), reason: 'Event: teacher in the walkway (hidden at new game)' },
  { mapId: 'route_36', keys: npc('21,6'), reason: 'Event: Suicune sighting (hidden at new game)' },
  { mapId: 'route_36', keys: npc('33,12'), reason: 'Event: Floria (hidden at new game)' },
  { mapId: 'route_36_national_park_gate', keys: npc('2,5', '2,6', '2,7', '3,6', '4,5', '4,7', '5,6', '6,5', '6,6', '6,7'), reason: 'Event: contestants during the Bug-Catching Contest (hidden at new game)' },
  { mapId: 'route_36_national_park_gate', keys: npc('0,3'), reason: 'Time: Bug-Catching Contest days only' },
  { mapId: 'ruins_of_alph_research_center', keys: npc('2,5'), reason: 'Event: third scientist (hidden at new game)' },
  { mapId: 'sprout_tower_3f', keys: npc('10,4'), reason: 'Event: Rival cutscene object' },
  { mapId: 'team_rocket_base_b1f', keys: npc('0,0'), reason: 'Event: security-camera grunt spawn object' },
  { mapId: 'team_rocket_base_b2f', keys: npc('9,13'), reason: "Event: Lance's Dragonite cutscene (hidden at new game)" },
  { mapId: 'team_rocket_base_b3f', keys: npc('4,5'), reason: 'Event: Rival cutscene object (hidden at new game)' },
  { mapId: 'violet_poke_center', keys: npc('4,3'), reason: "Event: Elm's aide with the egg (hidden at new game)" },

  { mapId: 'radio_tower_2f', keys: npc('0,1'), reason: 'Event: stair-blocking Black Belt (hidden at new game and never shown again)' },

  // Kanto
  { mapId: 'copycats_house_2f', keys: npc('6,1'), reason: 'Event: Clefairy doll, only after it is returned to Copycat (hidden at new game)' },
  { mapId: 'mount_moon', keys: npc('7,3'), reason: 'Event: Rival battle on first entry, then gone (the battle is not built)' },
  { mapId: 'mount_moon_square', keys: npc('6,6', '7,6'), reason: 'Time: Clefairy dance on Monday nights only (hidden at new game; not built)' },
  { mapId: 'victory_road', keys: npc('18,13'), reason: 'Event: Rival cutscene object (hidden at new game)' },
];
