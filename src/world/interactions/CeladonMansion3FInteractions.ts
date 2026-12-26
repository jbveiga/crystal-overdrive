/**
 * @fileoverview Celadon Mansion 3F (Game Freak Development Room) Diploma interactions.
 * Source of truth: scripts/pokecrystal_raw/maps__CeladonMansion3F.asm and
 * scripts/pokecrystal_raw/engine__events__diploma.asm.
 * @module world/interactions/CeladonMansion3FInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import {
  DIPLOMA_EVENT_FLAG,
  DIPLOMA_TEXT,
  isPokedexCompleteForDiploma,
} from '../../core/diploma';
import type { NpcInteractionRegistration } from '../../types/worldContext';

export function getCeladonMansion3FInteractions(): NpcInteractionRegistration[] {
  return [
    {
      npcIds: ['game_freak_designer'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || '🎮 GAME DESIGNER';
        const caughtCount = ctx.caughtSpecies?.size ?? 0;

        if (!isPokedexCompleteForDiploma(caughtCount)) {
          ctx.openDialogue([DIPLOMA_TEXT.designerDefault], speaker);
          return true;
        }

        BattleAudio.playOverworldSound('FANFARE');
        ctx.openDialogue(
          [
            DIPLOMA_TEXT.designerDefault,
            DIPLOMA_TEXT.designerCompleted,
            DIPLOMA_TEXT.designerPause,
          ],
          speaker,
          () => {
            const after = () => {
              ctx.storyFlags.add(DIPLOMA_EVENT_FLAG);
              ctx.openDialogue([DIPLOMA_TEXT.designerAfter], speaker, () => {
                ctx.saveCurrentGame?.();
              });
            };
            if (ctx.openDiplomaModal) {
              ctx.openDiplomaModal({
                playerName: ctx.playerName,
                playTimeSeconds: ctx.getPlayTimeSeconds?.() ?? 0,
                showPage2: false,
                onClose: after,
              });
            } else {
              after();
            }
          }
        );
        return true;
      },
    },
    {
      npcIds: ['game_freak_artist'],
      handler: (targetNpc, _map, ctx) => {
        const speaker = targetNpc.speaker || '🎨 GRAPHIC ARTIST';

        if (!ctx.storyFlags.has(DIPLOMA_EVENT_FLAG)) {
          ctx.openDialogue([DIPLOMA_TEXT.artistDefault], speaker);
          return true;
        }

        const showPrinted = () => {
          ctx.openDiplomaModal?.({
            playerName: ctx.playerName,
            playTimeSeconds: ctx.getPlayTimeSeconds?.() ?? 0,
            showPage2: true,
          });
        };

        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue([DIPLOMA_TEXT.artistPrompt], speaker, (choice) => {
            if (choice === 'YES') {
              showPrinted();
            } else {
              ctx.openDialogue([DIPLOMA_TEXT.artistRefused], speaker);
            }
          });
        } else {
          ctx.openDialogue([DIPLOMA_TEXT.artistPrompt], speaker, showPrinted);
        }
        return true;
      },
    },
  ];
}
