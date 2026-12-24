import type { GridEntity } from '../../types/map';
import type { NpcInteractionContext } from '../../types/worldContext';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';

/**
 * Handles Power Plant NPC Forest in-game trade (DUGTRIO for MAGNETON "MAGGIE").
 * Canonical source: maps/PowerPlant.asm:189-195 & data/events/npc_trades.asm:20.
 */
export function handleForestTrade(
  targetNpc: GridEntity,
  ctx: NpcInteractionContext
): boolean {
  const speaker = targetNpc?.speaker || 'FOREST';
  if (
    ctx.storyFlags.has('traded_magneton_maggie') ||
    ctx.storyFlags.has('EVENT_TRADED_FOREST_MAGNETON')
  ) {
    ctx.openDialogue(
      ['FOREST: How is my MAGNETON doing? MAGGIE loves the POWER PLANT!'],
      speaker
    );
    return true;
  }

  const executeForestTrade = () => {
    const dugtrioIdx = ctx.playerParty.findIndex(
      (p) => p.speciesId?.toLowerCase() === 'dugtrio'
    );
    if (dugtrioIdx === -1) {
      BattleAudio.playMenuSound('CANCEL');
      ctx.openDialogue(
        ["FOREST: Oh, you don't have a DUGTRIO? Too bad!"],
        speaker
      );
      return;
    }

    const tradeLevel = ctx.playerParty[dugtrioIdx].level;
    const maggie = PokemonFactory.create('magneton', tradeLevel);
    maggie.nickname = 'MAGGIE';
    maggie.heldItem = 'metal-coat';
    maggie.originalTrainer = 'FOREST';

    ctx.playerParty[dugtrioIdx] = maggie;
    ctx.storyFlags.add('traded_magneton_maggie');
    ctx.storyFlags.add('EVENT_TRADED_FOREST_MAGNETON');

    const finishTradeDialogue = () => {
      BattleAudio.playOverworldSound('FANFARE');
      ctx.openDialogue(
        [
          'FOREST: Yay! I got myself a DUGTRIO! Thanks!',
          `${ctx.playerName} traded DUGTRIO for FOREST's MAGNETON (MAGGIE)!`,
          'FOREST: Take good care of MAGGIE! It is holding a METAL COAT!',
        ],
        speaker,
        () => {
          ctx.saveCurrentGame();
          ctx.showToast('⚡ Traded DUGTRIO for FOREST’s MAGNETON (MAGGIE)!');
        }
      );
    };

    if (ctx.playTradeAnimation) {
      ctx.playTradeAnimation(
        {
          givenSpeciesId: 'dugtrio',
          givenName: 'DUGTRIO',
          receivedSpeciesId: 'magneton',
          receivedName: 'MAGNETON (MAGGIE)',
          traderName: 'FOREST',
        },
        finishTradeDialogue
      );
    } else {
      finishTradeDialogue();
    }
  };

  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue(
      [
        'I collect POKéMON. Do you have DUGTRIO?',
        'Want to trade it for my MAGNETON?',
      ],
      speaker,
      (choice) => {
        if (choice === 'YES') {
          executeForestTrade();
        } else {
          BattleAudio.playMenuSound('CANCEL');
          ctx.openDialogue(["FOREST: Oh, you don't want to trade? That's okay."], speaker);
        }
      }
    );
    return true;
  }

  executeForestTrade();
  return true;
}

/**
 * Handles Pallet Town Blue's House Daisy grooming event (3:00 PM - 3:59 PM daily).
 * Canonical source: maps/BluesHouse.asm:9-157 & engine/events/haircut.asm:23-48.
 */
export function handleDaisyGrooming(
  targetNpc: GridEntity,
  ctx: NpcInteractionContext
): boolean {
  const speaker = targetNpc?.speaker || 'DAISY';
  const now = new Date();
  if (now.getHours() !== 15) {
    ctx.openDialogue(
      [
        'DAISY: Hi! My kid brother is the GYM LEADER in VIRIDIAN CITY.',
        'But he goes out of town so often, it causes problems for the trainers.',
      ],
      speaker
    );
    return true;
  }

  const dailyFlag = `daisy_groomed_${now.toISOString().slice(0, 10)}`;
  if (ctx.storyFlags.has(dailyFlag)) {
    ctx.openDialogue(
      ['DAISY: I always have tea around this time. Come join me.'],
      speaker
    );
    return true;
  }

  const performGrooming = () => {
    const mon = ctx.playerParty?.[0];
    if (!mon) {
      ctx.openDialogue(
        ["DAISY: You don't want to have one groomed? OK, we'll just have tea."],
        speaker
      );
      return;
    }
    if ((mon as any).isEgg) {
      ctx.openDialogue(
        ["DAISY: Oh, sorry. I honestly can't groom an EGG."],
        speaker
      );
      return;
    }

    const currentFriendship = mon.friendship ?? 70;
    const boost = currentFriendship < 100 ? 10 : currentFriendship < 200 ? 5 : 2;
    mon.friendship = Math.min(255, currentFriendship + boost);
    ctx.storyFlags.add(dailyFlag);
    BattleAudio.playOverworldSound('HEAL');
    const monName = mon.nickname || mon.speciesId.toUpperCase();
    ctx.openDialogue(
      [
        "DAISY: OK, I'll get it looking nice in no time.",
        `${monName} looks content.`,
        "DAISY: There you go! All done. See? Doesn't it look nice? It's such a cute POKéMON.",
      ],
      speaker,
      () => {
        ctx.saveCurrentGame();
        ctx.showToast(`✨ ${monName} was groomed by Daisy! (+${boost} Friendship)`);
      }
    );
  };

  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue(
      [
        "DAISY: Hi! Good timing. I'm about to have some tea. Would you like to join me?",
        'Oh, your POKéMON are a bit dirty. Would you like me to groom one?',
      ],
      speaker,
      (choice) => {
        if (choice === 'YES') {
          performGrooming();
        } else {
          ctx.openDialogue(
            ["DAISY: You don't want to have one groomed? OK, we'll just have tea."],
            speaker
          );
        }
      }
    );
    return true;
  }

  performGrooming();
  return true;
}
