/**
 * @fileoverview BillsGrandpaInteractions: Bill's Grandpa show-a-Pokémon quest in Cerulean Cape.
 * Canonical source:
 * - scripts/pokecrystal_raw/maps__BillsHouse.asm
 * - .pokecrystal-ref/engine/events/haircut.asm (BillsGrandfather)
 * @sections Flags & Request Table, Dialogue Texts, Reward Helper, NPC Handler
 * @module world/interactions/BillsGrandpaInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import type {
  NpcInteractionContext,
  NpcInteractionHandler,
  NpcInteractionRegistration,
} from '../../types/worldContext';
import { pickPartyMon } from './partyPicker';

export const BILLS_GRANDPA_SPEAKER = "👴 BILL'S GRANDPA";

export const BILLS_GRANDPA_FLAGS = {
  met: 'EVENT_MET_BILLS_GRANDPA',
  justShowedTemp: 'EVENT_BILLS_GRANDPA_JUST_SHOWED_TEMP',
  showedLickitung: 'EVENT_SHOWED_LICKITUNG_TO_BILLS_GRANDPA',
  gotEverstone: 'EVENT_GOT_EVERSTONE_FROM_BILLS_GRANDPA',
  showedOddish: 'EVENT_SHOWED_ODDISH_TO_BILLS_GRANDPA',
  gotLeafStone: 'EVENT_GOT_LEAF_STONE_FROM_BILLS_GRANDPA',
  showedStaryu: 'EVENT_SHOWED_STARYU_TO_BILLS_GRANDPA',
  gotWaterStone: 'EVENT_GOT_WATER_STONE_FROM_BILLS_GRANDPA',
  showedGrowlitheVulpix: 'EVENT_SHOWED_GROWLITHE_VULPIX_TO_BILLS_GRANDPA',
  gotFireStone: 'EVENT_GOT_FIRE_STONE_FROM_BILLS_GRANDPA',
  showedPichu: 'EVENT_SHOWED_PICHU_TO_BILLS_GRANDPA',
  gotThunderstone: 'EVENT_GOT_THUNDERSTONE_FROM_BILLS_GRANDPA',
} as const;

export interface BillsGrandpaRequest {
  speciesId: string;
  speciesLabel: string;
  showedFlag: string;
  gotFlag: string;
  rewardItemId: string;
  rewardLabel: string;
  requestText: string[];
  isFinal?: boolean;
}

/** Exact Crystal request order from maps__BillsHouse.asm (checkver = 0 -> GROWLITHE). */
export const BILLS_GRANDPA_REQUESTS: readonly BillsGrandpaRequest[] = [
  {
    speciesId: 'lickitung',
    speciesLabel: 'LICKITUNG',
    showedFlag: BILLS_GRANDPA_FLAGS.showedLickitung,
    gotFlag: BILLS_GRANDPA_FLAGS.gotEverstone,
    rewardItemId: 'everstone',
    rewardLabel: 'EVERSTONE',
    requestText: ['My grandson BILL told me about a POKéMON that has a long tongue.'],
  },
  {
    speciesId: 'oddish',
    speciesLabel: 'ODDISH',
    showedFlag: BILLS_GRANDPA_FLAGS.showedOddish,
    gotFlag: BILLS_GRANDPA_FLAGS.gotLeafStone,
    rewardItemId: 'leaf-stone',
    rewardLabel: 'LEAF STONE',
    requestText: [
      'Ah, my grandson mentioned a round, green POKéMON that has leaves growing on its head.',
    ],
  },
  {
    speciesId: 'staryu',
    speciesLabel: 'STARYU',
    showedFlag: BILLS_GRANDPA_FLAGS.showedStaryu,
    gotFlag: BILLS_GRANDPA_FLAGS.gotWaterStone,
    rewardItemId: 'water-stone',
    rewardLabel: 'WATER STONE',
    requestText: [
      'Do you know of a sea POKéMON that has a red sphere in its body?',
      "You know, the one that's shaped like a star?",
      'I heard that it appears at night. I would surely like to see it.',
    ],
  },
  {
    speciesId: 'growlithe',
    speciesLabel: 'GROWLITHE',
    showedFlag: BILLS_GRANDPA_FLAGS.showedGrowlitheVulpix,
    gotFlag: BILLS_GRANDPA_FLAGS.gotFireStone,
    rewardItemId: 'fire-stone',
    rewardLabel: 'FIRE STONE',
    requestText: [
      'BILL told me about a POKéMON that is very loyal to its trainer.',
      "It's supposed to ROAR well.",
    ],
  },
  {
    speciesId: 'pichu',
    speciesLabel: 'PICHU',
    showedFlag: BILLS_GRANDPA_FLAGS.showedPichu,
    gotFlag: BILLS_GRANDPA_FLAGS.gotThunderstone,
    rewardItemId: 'thunder-stone',
    rewardLabel: 'THUNDERSTONE',
    requestText: [
      'Do you know that hugely popular POKéMON?',
      'The POKéMON that has a yellow body and red cheeks.',
      'I would love to see what it looks like before it evolves.',
    ],
    isFinal: true,
  },
];

export const BILLS_GRANDPA_TEXTS = {
  intro: [
    "Hm? You know BILL? He's my grandson.",
    "He's in JOHTO. He does something with PCs, so I'm house-sitting.",
  ],
  askToSee: 'If you have that POKéMON, may I see it, please?',
  excitedToSee: ['You will show me? How good of you!'],
  youDontHaveIt: ["You don't have it? That's too bad…"],
  shownPokemon: (speciesLabel: string) => [
    `Ah, so that is ${speciesLabel}?`,
    "Isn't it cute! That's so kind of you.",
  ],
  tokenOfAppreciation: ['Thanks!', 'This is a token of my appreciation.'],
  comeAgain: ['Come visit again sometime.'],
  shownAll: [
    'Thanks for showing me so many cute POKéMON.',
    "I really enjoyed myself. I'm glad I've lived such a long life.",
  ],
  wrongPokemon: ["Hm? That's not the POKéMON that I was told about."],
} as const;

function awardGrandpaItem(
  ctx: NpcInteractionContext,
  req: BillsGrandpaRequest,
  speaker: string
): void {
  const items = (ctx.inventory.items ??= {});
  const cur = items[req.rewardItemId] ?? 0;
  if (cur >= 99) {
    ctx.openDialogue(['Oh! Your Pack is full! Make some room and come back!'], speaker);
    return;
  }
  items[req.rewardItemId] = cur + 1;
  ctx.storyFlags.add(req.gotFlag);
  if (!req.isFinal) {
    ctx.storyFlags.add(BILLS_GRANDPA_FLAGS.justShowedTemp);
  }
  BattleAudio.playOverworldSound('FANFARE');
  ctx.openDialogue(
    [
      ...BILLS_GRANDPA_TEXTS.tokenOfAppreciation,
      `${ctx.playerName} received ${req.rewardLabel}!`,
    ],
    speaker,
    () => {
      ctx.saveCurrentGame();
    }
  );
}

function getNextPendingRequest(storyFlags: ReadonlySet<string>): {
  req: BillsGrandpaRequest;
  alreadyShowed: boolean;
} | null {
  for (const req of BILLS_GRANDPA_REQUESTS) {
    if (!storyFlags.has(req.gotFlag)) {
      return { req, alreadyShowed: storyFlags.has(req.showedFlag) };
    }
  }
  return null;
}

export const handleBillsGrandpaNpc: NpcInteractionHandler = (_targetNpc, _map, ctx) => {
  const speaker = BILLS_GRANDPA_SPEAKER;

  if (ctx.storyFlags.has(BILLS_GRANDPA_FLAGS.justShowedTemp)) {
    ctx.openDialogue([...BILLS_GRANDPA_TEXTS.comeAgain], speaker);
    return true;
  }

  if (ctx.storyFlags.has(BILLS_GRANDPA_FLAGS.gotThunderstone)) {
    ctx.openDialogue([...BILLS_GRANDPA_TEXTS.shownAll], speaker);
    return true;
  }

  const next = getNextPendingRequest(ctx.storyFlags);
  if (!next) {
    ctx.openDialogue([...BILLS_GRANDPA_TEXTS.shownAll], speaker);
    return true;
  }

  const { req, alreadyShowed } = next;

  const runRequest = () => {
    // Player already showed this species earlier (e.g. bag was full): retry giving reward
    if (alreadyShowed) {
      awardGrandpaItem(ctx, req, speaker);
      return;
    }

    const promptPages = [...req.requestText, BILLS_GRANDPA_TEXTS.askToSee];
    if (!ctx.openChoiceDialogue) {
      ctx.openDialogue([...BILLS_GRANDPA_TEXTS.youDontHaveIt], speaker);
      return;
    }

    ctx.openChoiceDialogue(promptPages, speaker, (choice) => {
      if (choice === 'NO') {
        ctx.openDialogue([...BILLS_GRANDPA_TEXTS.youDontHaveIt], speaker);
        return;
      }

      ctx.openDialogue([...BILLS_GRANDPA_TEXTS.excitedToSee], speaker, () => {
        pickPartyMon(ctx, 'Select a POKéMON to show.', speaker, (index) => {
          if (index === null) {
            ctx.openDialogue([...BILLS_GRANDPA_TEXTS.youDontHaveIt], speaker);
            return;
          }
          const mon = ctx.playerParty[index];
          if (!mon || mon.isEgg || mon.speciesId.toLowerCase() !== req.speciesId) {
            ctx.openDialogue([...BILLS_GRANDPA_TEXTS.wrongPokemon], speaker);
            return;
          }
          ctx.storyFlags.add(req.showedFlag);
          ctx.openDialogue([...BILLS_GRANDPA_TEXTS.shownPokemon(req.speciesLabel)], speaker, () => {
            awardGrandpaItem(ctx, req, speaker);
          });
        });
      });
    });
  };

  if (!ctx.storyFlags.has(BILLS_GRANDPA_FLAGS.met)) {
    ctx.storyFlags.add(BILLS_GRANDPA_FLAGS.met);
    ctx.openDialogue([...BILLS_GRANDPA_TEXTS.intro], speaker, runRequest);
  } else {
    runRequest();
  }

  return true;
};

export function getBillsGrandpaInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['bills_house_gramps'],
      handler: handleBillsGrandpaNpc,
    },
  ];
}
