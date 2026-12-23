/**
 * @fileoverview Route 29 Catching Tutorial NPC interaction and coordinate step triggers.
 * Canonical source: scripts/pokecrystal_raw/maps__Route29.asm
 * @module world/interactions/Route29TutorialInteractions
 * @role Route 29 Catching Tutorial Handler
 * @exports getRoute29TutorialInteractions, handleRoute29TutorialStep
 * @layer world
 */

import type { MapData } from '../../types/game';
import type { NpcInteractionRegistration, OverworldTickerContext } from '../../types/gameContext';
import type { GridEntity } from '../GridPhysics';
import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';

export const ROUTE29_TUTORIAL_SPEAKER = '🧢 CATCHING DUDE';

export const ROUTE29_TUTORIAL_FLAGS = {
  eggDelivered: 'EVENT_GAVE_MYSTERY_EGG_TO_ELM',
  dudeTalkedToYou: 'EVENT_DUDE_TALKED_TO_YOU',
  learnedToCatch: 'EVENT_LEARNED_TO_CATCH_POKEMON',
} as const;

export const ROUTE29_TUTORIAL_TEXTS = {
  boxFull: ["POKéMON hide in the grass. Who knows when they'll pop out…"],
  intro: [
    "I've seen you a couple times. How many POKéMON have you caught?",
    'Would you like me to show you how to catch POKéMON?',
  ],
  repeat: ['Huh? You want me to show you how to catch POKéMON?'],
  debrief: [
    "That's how you do it.",
    'If you weaken them first, POKéMON are easier to catch.',
  ],
  declined: [
    'Oh. Fine, then.',
    'Anyway, if you want to catch POKéMON, you have to walk a lot.',
  ],
} as const;

const DUDE_HOME_X = 50;
const DUDE_HOME_Y = 12;

function moveDudeEntity(dude: GridEntity | undefined, x: number, y: number, direction: GridEntity['direction']): void {
  if (!dude) return;
  dude.x = x;
  dude.y = y;
  dude.gridX = x;
  dude.gridY = y;
  dude.targetX = x;
  dude.targetY = y;
  dude.renderX = x;
  dude.renderY = y;
  dude.isMoving = false;
  dude.progress = 0;
  dude.direction = direction;
}

function startCatchingTutorialBattle(
  storyFlags: Set<string>,
  triggerBattle: OverworldTickerContext['triggerBattle'],
  openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => void,
  saveCurrentGame: () => void | Promise<void>
): void {
  if (!triggerBattle) return;
  const tutorialRattata = PokemonFactory.create('rattata', 5);
  void triggerBattle(tutorialRattata, {
    isTutorial: true,
    onBattleEnd: () => {
      openDialogue([...ROUTE29_TUTORIAL_TEXTS.debrief], ROUTE29_TUTORIAL_SPEAKER, () => {
        storyFlags.add(ROUTE29_TUTORIAL_FLAGS.learnedToCatch);
        void saveCurrentGame();
      });
    },
  });
}

/**
 * Direct talk interaction for CatchingTutorialDudeScript (r29_dude at 50, 12).
 */
export function getRoute29TutorialInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['r29_dude'],
      handler: (_targetNpc, _map, ctx) => {
        if (
          ctx.storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch) ||
          !ctx.storyFlags.has(ROUTE29_TUTORIAL_FLAGS.eggDelivered)
        ) {
          ctx.openDialogue([...ROUTE29_TUTORIAL_TEXTS.boxFull], ROUTE29_TUTORIAL_SPEAKER);
          return true;
        }

        const handleChoice = (choice: 'YES' | 'NO') => {
          if (choice === 'NO') {
            ctx.openDialogue([...ROUTE29_TUTORIAL_TEXTS.declined], ROUTE29_TUTORIAL_SPEAKER);
            return;
          }
          startCatchingTutorialBattle(
            ctx.storyFlags,
            ctx.triggerBattle,
            ctx.openDialogue,
            ctx.saveCurrentGame
          );
        };

        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue(
            [...ROUTE29_TUTORIAL_TEXTS.repeat],
            ROUTE29_TUTORIAL_SPEAKER,
            handleChoice,
            { defaultChoice: 'YES' }
          );
        } else {
          ctx.openDialogue([...ROUTE29_TUTORIAL_TEXTS.repeat], ROUTE29_TUTORIAL_SPEAKER, () =>
            handleChoice('YES')
          );
        }
        return true;
      },
    },
  ];
}

/**
 * Coordinate step triggers Route29Tutorial1 (53, 8) & Route29Tutorial2 (53, 9)
 * on SCENE_ROUTE29_CATCH_TUTORIAL (active after EVENT_GAVE_MYSTERY_EGG_TO_ELM).
 */
export function handleRoute29TutorialStep(
  coord: { x: number; y: number },
  currentMap: MapData | null,
  ctx: OverworldTickerContext
): boolean {
  if (currentMap?.id !== 'route_29') return false;
  if (coord.x !== 53 || (coord.y !== 8 && coord.y !== 9)) return false;
  if (!ctx.storyFlags.has(ROUTE29_TUTORIAL_FLAGS.eggDelivered)) return false;
  if (ctx.storyFlags.has(ROUTE29_TUTORIAL_FLAGS.dudeTalkedToYou)) return false;
  if (ctx.storyFlags.has(ROUTE29_TUTORIAL_FLAGS.learnedToCatch)) return false;

  ctx.player.isMoving = false;
  ctx.player.progress = 0;
  ctx.player.direction = 'LEFT';
  ctx.storyFlags.add(ROUTE29_TUTORIAL_FLAGS.dudeTalkedToYou);

  const routeNpcs = ctx.npcsByMap?.route_29 ?? ctx.getActiveMapNpcs('route_29');
  const dude = routeNpcs.find((n) => n.id === 'r29_dude');
  moveDudeEntity(dude, 52, coord.y, 'RIGHT');

  BattleAudio.playOverworldSound('EXCLAMATION');

  const handleChoice = (choice: 'YES' | 'NO') => {
    moveDudeEntity(dude, DUDE_HOME_X, DUDE_HOME_Y, choice === 'YES' ? 'UP' : 'DOWN');
    if (choice === 'NO') {
      ctx.overworldHUD.openDialogue(
        [...ROUTE29_TUTORIAL_TEXTS.declined],
        ROUTE29_TUTORIAL_SPEAKER,
        () => {
          void ctx.saveCurrentGame();
        }
      );
      return;
    }
    startCatchingTutorialBattle(
      ctx.storyFlags,
      ctx.triggerBattle,
      (pages, speaker, onComplete) => ctx.overworldHUD.openDialogue(pages, speaker, onComplete),
      ctx.saveCurrentGame
    );
  };

  if (ctx.overworldHUD.openChoiceDialogue) {
    ctx.overworldHUD.openChoiceDialogue(
      [...ROUTE29_TUTORIAL_TEXTS.intro],
      ROUTE29_TUTORIAL_SPEAKER,
      handleChoice,
      { defaultChoice: 'YES' }
    );
  } else {
    ctx.overworldHUD.openDialogue(
      [...ROUTE29_TUTORIAL_TEXTS.intro],
      ROUTE29_TUTORIAL_SPEAKER,
      () => handleChoice('YES')
    );
  }

  return true;
}
