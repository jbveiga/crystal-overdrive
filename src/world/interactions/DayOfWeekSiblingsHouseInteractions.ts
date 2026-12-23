/**
 * @fileoverview Day-of-Week Siblings' House interaction handlers.
 * @module world/interactions/DayOfWeekSiblingsHouseInteractions
 * @role Handles the canonical 2-step yes/no notebook script in Day-of-Week Siblings' House
 * @exports handleDayOfWeekSiblingsNotebook
 * @layer world
 */

import type { FieldObstacleContext } from '../../types/gameContext';

const NOTEBOOK_PROMPT_PAGE = "There's something written here.\nRead it?";

const NOTEBOOK_LETTER_PAGES = [
  'To my brothers and sisters:',
  'We take pride in serving POKéMON trainers.',
  'When trainers talk to you, give them something useful.',
  'Love, MONICA\nKeep reading?',
];

const NOTEBOOK_ROSTER_PAGES = [
  'Monday, MONICA\nROUTE 40',
  'Tuesday, TUSCANY\nROUTE 29',
  'Wednesday, WESLEY\nLAKE OF RAGE',
  'Thursday, ARTHUR\nROUTE 36',
  'Friday, FRIEDA\nROUTE 32',
  'Saturday, SANTOS\nBLACKTHORN CITY',
  'Sunday, SUNNY\nROUTE 37',
];

/**
 * Runs DayOfWeekSiblingsHousePokedexScript from maps/DayOfWeekSiblingsHouse.asm:
 * two yes/no prompts followed by the 7-sibling location roster.
 */
export function handleDayOfWeekSiblingsNotebook(
  bgEvent: { speaker?: string; pages: string[] },
  ctx: FieldObstacleContext
): boolean {
  const speaker = bgEvent.speaker || '📖 NOTEBOOK';
  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue([NOTEBOOK_PROMPT_PAGE], speaker, (choice1) => {
      if (choice1 !== 'YES') return;
      ctx.openChoiceDialogue!(NOTEBOOK_LETTER_PAGES, speaker, (choice2) => {
        if (choice2 !== 'YES') return;
        ctx.openDialogue(NOTEBOOK_ROSTER_PAGES, speaker);
      });
    });
  } else {
    ctx.openDialogue(bgEvent.pages, speaker);
  }
  return true;
}
