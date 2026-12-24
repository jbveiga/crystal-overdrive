/**
 * @fileoverview MagikarpLengthRaterScript (maps/LakeOfRageMagikarpHouse.asm) and CheckMagikarpLength.
 * @module world/interactions/MagikarpGuruInteractions
 * @layer world
 */
import { BattleAudio } from '../../audio/BattleAudio';
import type { NpcInteractionHandler } from '../../types/worldContext';
import { formatLength, magikarpLengthOf, magikarpRecord, setMagikarpRecord } from '../magikarpLength';
import { pickPartyMon } from './partyPicker';

const SPEAKER = '🎣 FISHING GURU';
const ASKED = 'EVENT_LAKE_OF_RAGE_ASKED_FOR_MAGIKARP';
const EXPLAINED = 'EVENT_LAKE_OF_RAGE_EXPLAINED_WEIRD_MAGIKARP';

const HISTORY = [
  'LAKE OF RAGE is actually a crater made by rampaging GYARADOS.',
  'The crater filled up with rainwater and the LAKE was formed.',
  "That's the story passed on from my Grandpa's great-great-grandpa.",
  'It used to be that you could catch lively MAGIKARP there, but…',
  "I don't understand what's happening.",
];
const MEN_IN_BLACK = ["The LAKE hasn't been normal since those men wearing black arrived."];
const WORLDS_LARGEST = [
  'LAKE OF RAGE is back to normal. The MAGIKARP have returned.',
  "I may yet realize my dream of seeing the world's largest MAGIKARP.",
  'Do you have a ROD? Please help me if you do.',
];

// Lines the game had before the original script, kept where they still fit.
const EXTRA_WITH_KARP = [
  'FISHING GURU: Magnificent! You brought a MAGIKARP!',
  'Let me measure its length... Hmm! This is an impressive, healthy specimen!',
];
const EXTRA_KEEP_FISHING = 'Keep fishing! There are legends of truly titanic Magikarp swimming in Lake of Rage!';
const EXTRA_WITHOUT_KARP = [
  'FISHING GURU: Lake of Rage is famous for its monstrously huge MAGIKARP.',
  'If you catch a MAGIKARP with your ROD, bring it to me so I can rate its length!',
];

export const handleMagikarpLengthGuru: NpcInteractionHandler = (_npc, _map, ctx) => {
  const isKarp = (i: number) => !ctx.playerParty[i].isEgg && ctx.playerParty[i].speciesId.toLowerCase() === 'magikarp';
  const hasKarp = ctx.playerParty.some((_, i) => isKarp(i));
  const say = (pages: string[], done?: () => void) => ctx.openDialogue(pages, SPEAKER, done);
  const askForKarp = () => {
    ctx.storyFlags.add(ASKED);
    say(hasKarp ? WORLDS_LARGEST : [...WORLDS_LARGEST, ...EXTRA_WITHOUT_KARP]);
  };

  const measure = (index: number) => {
    if (!isKarp(index)) return say(["What? That's not a MAGIKARP!"]);
    const mon = ctx.playerParty[index];
    const inches = magikarpLengthOf(mon, ctx.playerTrainerId ?? 0);
    const isRecord = inches > magikarpRecord(ctx.storyFlags).inches;
    if (isRecord) {
      setMagikarpRecord(ctx.storyFlags, inches, mon.originalTrainer || ctx.playerName);
      ctx.saveCurrentGame();
    }
    say(['Let me measure that MAGIKARP.', `…Hm, it measures ${formatLength(inches)}.`], () => {
      if (!isRecord) {
        return say(["Wow! This one is outstanding! …I wish I could say that, but I've seen a bigger one before.", EXTRA_KEEP_FISHING]);
      }
      say(['Wow! This one is outstanding! I tip my hat to you!', 'Take this as a memento!'], () => {
        ctx.addOverworldItemToInventory('elixer');
        ctx.saveCurrentGame();
        BattleAudio.playOverworldSound('KEY_ITEM');
        say([`${ctx.playerName} received ELIXER.`, 'The record is the important thing. Think of that as a bonus!', EXTRA_KEEP_FISHING]);
      });
    });
  };

  const hideoutCleared =
    ctx.storyFlags.has('EVENT_CLEARED_ROCKET_HIDEOUT') || ctx.storyFlags.has('rocket_base_generator_cleared');

  if (ctx.storyFlags.has(ASKED)) {
    if (!hasKarp) return askForKarp(), true;
    say(["Ah, you have a MAGIKARP! Let's see how big that baby is.", ...EXTRA_WITH_KARP], () => {
      pickPartyMon(ctx, 'Which POKéMON should I measure?', SPEAKER, (index) =>
        index === null
          ? say(["Oh… So you didn't get one good enough to show me? Maybe next time."])
          : measure(index)
      );
    });
  } else if (hideoutCleared) {
    askForKarp();
  } else if (ctx.storyFlags.has(EXPLAINED)) {
    say(MEN_IN_BLACK);
  } else {
    ctx.storyFlags.add(EXPLAINED);
    say(HISTORY);
  }
  return true;
};
