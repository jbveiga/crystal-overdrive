/**
 * @fileoverview Forest's in-game trade (maps/PowerPlant.asm, data/events/npc_trades.asm) and
 * Daisy's 3 p.m. grooming (maps/BluesHouse.asm, engine/events/haircut.asm).
 * @module world/interactions/DaisyAndForestInteractions
 * @layer world
 */
import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { npcTradeGender } from '../../core/fixedDvs';
import { gainGroomingFriendship } from '../../core/friendship';
import type { GridEntity } from '../GridPhysics';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/worldContext';
import { monName, pickPartyMon } from './partyPicker';
import { applyTradeIdentity, createTradeMon, runNpcTrade } from './npcTradeFlow';

const TRADED_FLAGS = ['traded_magneton_maggie', 'EVENT_TRADED_FOREST_MAGNETON'];

function createMaggie(level: number) {
  const mon = PokemonFactory.create('magneton', level);
  mon.gender = npcTradeGender('MAGGIE');
  return applyTradeIdentity(mon, 'MAGGIE');
}

export function handleForestTrade(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  return runNpcTrade('MAGGIE', npc, ctx, TRADED_FLAGS, createMaggie, {
    givenSpeciesId: 'dugtrio',
    givenName: 'DUGTRIO',
    receivedSpeciesId: 'magneton',
    receivedName: 'MAGNETON (MAGGIE)',
    traderName: 'FOREST',
  });
}

/** VAR_HOUR is the game clock; without a clock it is never 3 p.m. */
function hourNow(ctx: NpcInteractionContext): number | undefined {
  if (!ctx.gameClock) return undefined;
  return ctx.gameClock.getSimulatedHour?.() ?? new Date().getHours();
}

export function handleDaisyGrooming(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  const speaker = npc.speaker;
  const say = (pages: string[], done?: () => void) => ctx.openDialogue(pages, speaker, done);
  if (hourNow(ctx) !== 15) {
    say(npc.pages ?? []);
    return true;
  }
  const dailyFlag = `ENGINE_DAISYS_GROOMING:${new Date().toDateString()}`;
  if (ctx.storyFlags.has(dailyFlag)) {
    say(['DAISY: I always have tea around this time. Come join me.']);
    return true;
  }
  const refused = () => say(["DAISY: You don't want to have one groomed? OK, we'll just have tea."]);

  const groom = (index: number) => {
    const mon = ctx.playerParty[index];
    if (mon.isEgg) return say(["DAISY: Oh, sorry. I honestly can't groom an EGG."]);
    for (const flag of ctx.storyFlags) {
      if (flag.startsWith('ENGINE_DAISYS_GROOMING:')) ctx.storyFlags.delete(flag);
    }
    ctx.storyFlags.add(dailyFlag);
    // Original bug kept: one roll in 256 gives no happiness (docs/bugs_and_glitches.md).
    if (Math.floor(Math.random() * 256) !== 255) gainGroomingFriendship(mon);
    ctx.saveCurrentGame();
    say(["DAISY: OK, I'll get it looking nice in no time."], () => {
      BattleAudio.playMenuSound('HEAL');
      BattleAudio.playCry(mon.speciesId);
      say([
        `${monName(mon)} looks content.`,
        "DAISY: There you go! All done. See? Doesn't it look nice? It's such a cute POKéMON.",
      ]);
    });
  };

  ctx.openChoiceDialogue?.(
    [
      "DAISY: Hi! Good timing. I'm about to have some tea. Would you like to join me?",
      'Oh, your POKéMON are a bit dirty. Would you like me to groom one?',
    ],
    speaker,
    (choice) => {
      if (choice !== 'YES') return refused();
      pickPartyMon(ctx, 'DAISY: Which one should I groom?', speaker, (index) =>
        index === null ? refused() : groom(index)
      );
    }
  );
  return true;
}

export function getDaisyAndForestInteractions(): NpcInteractionRegistration[] {
  return [
    { npcIds: ['power_plant_forest'], handler: (npc, _map, ctx) => handleForestTrade(npc, ctx) },
    // Chris (Pewter POKéMON Center, Haunter for Xatu "PAUL") and Kim (Route 14, Chansey for Aerodactyl "AEROY").
    {
      npcIds: ['pewter_poke_center_pokefan_m_3'],
      handler: (npc, _map, ctx) =>
        runNpcTrade('PAUL', npc, ctx, ['traded_xatu_paul'], (level) => createTradeMon('PAUL', level)),
    },
    {
      npcIds: ['route_14_teacher_3'],
      handler: (npc, _map, ctx) =>
        runNpcTrade('AEROY', npc, ctx, ['traded_aerodactyl_aeroy'], (level) => createTradeMon('AEROY', level)),
    },
    { npcIds: ['blues_house_daisy_2_3'], handler: (npc, _map, ctx) => handleDaisyGrooming(npc, ctx) },
  ];
}
