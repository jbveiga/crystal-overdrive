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
import { Dex } from '@pkmn/dex';
import type { GridEntity } from '../GridPhysics';
import type { NpcInteractionContext, NpcInteractionRegistration } from '../../types/worldContext';
import { EvolutionManager } from '../EvolutionManager';
import { monName, pickPartyMon } from './partyPicker';

const TRADED_FLAG = 'traded_magneton_maggie';
/** $96 $66 (attack 9, defense 6, speed 6, special 6, HP 8) as IVs: our formula takes twice the DV. */
const MAGGIE_IVS = { hp: 16, attack: 18, defense: 12, speed: 12, spAttack: 12, spDefense: 12 };

function createMaggie(level: number) {
  const mon = PokemonFactory.create('magneton', level);
  const base = Dex.species.get('magneton').baseStats;
  mon.ivs = { ...MAGGIE_IVS };
  mon.stats = EvolutionManager.calculateStats(
    { hp: base.hp, attack: base.atk, defense: base.def, spAttack: base.spa, spDefense: base.spd, speed: base.spe },
    level,
    mon.ivs
  );
  mon.currentHp = mon.stats.hp;
  mon.nickname = 'MAGGIE';
  mon.gender = npcTradeGender('MAGGIE');
  mon.heldItem = 'metal-coat';
  mon.originalTrainer = 'FOREST';
  mon.otId = '50082';
  return mon;
}

export function handleForestTrade(npc: GridEntity, ctx: NpcInteractionContext): boolean {
  const speaker = npc.speaker;
  const say = (line: string, done?: () => void) => ctx.openDialogue([line], speaker, done);
  if (ctx.storyFlags.has(TRADED_FLAG)) {
    say("Hi, how's my old MAGNETON doing?");
    return true;
  }
  const cancel = () => say("You don't want to trade? Aww…");

  const trade = (index: number) => {
    const given = ctx.playerParty[index];
    if (given.isEgg || given.speciesId.toLowerCase() !== 'dugtrio') {
      say("Huh? That's not DUGTRIO. What a letdown…");
      return;
    }
    ctx.storyFlags.add(TRADED_FLAG);
    ctx.storyFlags.add('EVENT_TRADED_FOREST_MAGNETON');
    ctx.playerParty.splice(index, 1);
    ctx.playerParty.push(createMaggie(given.level));
    ctx.seenSpecies?.add('magneton');
    ctx.caughtSpecies?.add('magneton');
    ctx.saveCurrentGame();

    const finish = () => {
      BattleAudio.playOverworldSound('KEY_ITEM');
      ctx.openDialogue(
        [`${ctx.playerName} traded DUGTRIO for MAGNETON.`, 'Yay! I got myself DUGTRIO! Thanks!'],
        speaker
      );
    };
    ctx.openDialogue(['OK, connect the Game Link Cable.'], speaker, () => {
      if (!ctx.playTradeAnimation) return finish();
      ctx.playTradeAnimation(
        {
          givenSpeciesId: 'dugtrio',
          givenName: 'DUGTRIO',
          receivedSpeciesId: 'magneton',
          receivedName: 'MAGNETON (MAGGIE)',
          traderName: 'FOREST',
        },
        finish
      );
    });
  };

  // The NPC's own lines are the original intro.
  ctx.openChoiceDialogue?.(npc.pages ?? [], speaker, (choice) => {
    if (choice !== 'YES') return cancel();
    pickPartyMon(ctx, 'Which POKéMON will you trade?', speaker, (index) =>
      index === null ? cancel() : trade(index)
    );
  });
  return true;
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
    { npcIds: ['blues_house_daisy_2_3'], handler: (npc, _map, ctx) => handleDaisyGrooming(npc, ctx) },
  ];
}
