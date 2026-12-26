/**
 * @fileoverview BankOfMomInteractions: Mom's money-saving bank flow in Player's House 1F.
 * Canonical source:
 * - scripts/pokecrystal_raw/engine__events__mom.asm
 * - scripts/pokecrystal_raw/maps__PlayersHouse1F.asm
 * - scripts/pokecrystal_raw/data__text__common_1.asm
 * @sections Amount Prompts, Deposit/Withdraw Flow, NPC Handler
 * @module world/interactions/BankOfMomInteractions
 * @layer world
 */

import { BattleAudio } from '../../audio/BattleAudio';
import {
  MOM_FLAGS,
  MOM_TEXTS,
  depositToMom,
  getMomMoney,
  isMomBankActive,
  isMomSavingMoney,
  withdrawFromMom,
} from '../../core/bankOfMom';
import type { NpcInteractionContext } from '../../types/worldContext';

const AMOUNT_PRESETS = [100, 500, 1000, 5000, 10000] as const;

function buildAmountOptions(available: number): Array<{ label: string; value: string }> {
  const opts: Array<{ label: string; value: string }> = AMOUNT_PRESETS.map((n) => ({
    label: `¥${n.toLocaleString()}`,
    value: String(n),
  }));
  if (available > 0) {
    opts.push({ label: `ALL (¥${available.toLocaleString()})`, value: String(available) });
  }
  opts.push({ label: 'CANCEL', value: 'CANCEL' });
  return opts;
}

function finishMomInteraction(ctx: NpcInteractionContext): void {
  ctx.healPlayerParty(false);
  ctx.saveCurrentGame();
  ctx.playFieldRestAnimation();
}

function openAmountPrompt(
  mode: 'deposit' | 'withdraw',
  ctx: NpcInteractionContext,
  speaker: string
): void {
  const momMoney = getMomMoney(ctx.storyFlags);
  const walletMoney = ctx.inventory.money;
  const available = mode === 'deposit' ? walletMoney : momMoney;
  const header = mode === 'deposit' ? MOM_TEXTS.storeMoney[0] : MOM_TEXTS.takeMoney[0];
  const statusLine = `SAVED: ¥${momMoney.toLocaleString()}  HELD: ¥${walletMoney.toLocaleString()}`;

  if (!ctx.openMenuDialogue) {
    ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
    return;
  }

  ctx.openMenuDialogue(
    [header, statusLine],
    speaker,
    buildAmountOptions(available),
    (choice) => {
      if (choice === null || choice === 'CANCEL') {
        ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
        return;
      }
      const amount = Number.parseInt(choice, 10);
      if (mode === 'deposit') {
        const res = depositToMom(ctx.storyFlags, ctx.inventory.money, amount);
        if (!res.ok) {
          const msg =
            res.reason === 'bank_full'
              ? MOM_TEXTS.notEnoughRoomInBank
              : res.reason === 'insufficient_wallet'
                ? MOM_TEXTS.insufficientFundsInWallet
                : MOM_TEXTS.justDoWhatYouCan;
          ctx.openDialogue([...msg], speaker, () => finishMomInteraction(ctx));
          return;
        }
        ctx.inventory.money = res.newWalletMoney;
        BattleAudio.playOverworldSound('ITEM_FOUND');
        ctx.openDialogue([...MOM_TEXTS.storedMoney], speaker, () => finishMomInteraction(ctx));
      } else {
        const res = withdrawFromMom(ctx.storyFlags, ctx.inventory.money, amount);
        if (!res.ok) {
          const msg =
            res.reason === 'wallet_full'
              ? MOM_TEXTS.notEnoughRoomInWallet
              : res.reason === 'insufficient_bank'
                ? MOM_TEXTS.haventSavedThatMuch
                : MOM_TEXTS.justDoWhatYouCan;
          ctx.openDialogue([...msg], speaker, () => finishMomInteraction(ctx));
          return;
        }
        ctx.inventory.money = res.newWalletMoney;
        BattleAudio.playOverworldSound('ITEM_FOUND');
        ctx.openDialogue([...MOM_TEXTS.takenMoney(ctx.playerName)], speaker, () =>
          finishMomInteraction(ctx)
        );
      }
    }
  );
}

function openBankMenu(ctx: NpcInteractionContext, speaker: string): void {
  if (!ctx.openMenuDialogue) {
    ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
    return;
  }

  ctx.openMenuDialogue(
    [...MOM_TEXTS.whatDoYouWantToDo],
    speaker,
    [
      { label: 'GET', value: 'GET' },
      { label: 'SAVE', value: 'SAVE' },
      { label: 'CHANGE', value: 'CHANGE' },
      { label: 'CANCEL', value: 'CANCEL' },
    ],
    (choice) => {
      if (choice === 'GET') {
        openAmountPrompt('withdraw', ctx, speaker);
      } else if (choice === 'SAVE') {
        openAmountPrompt('deposit', ctx, speaker);
      } else if (choice === 'CHANGE') {
        const savingStatus = isMomSavingMoney(ctx.storyFlags)
          ? 'Currently saving money.'
          : 'Not currently saving money.';
        if (ctx.openChoiceDialogue) {
          ctx.openChoiceDialogue(
            [savingStatus, ...MOM_TEXTS.saveMoney],
            speaker,
            (yesNo) => {
              if (yesNo === 'YES') {
                ctx.storyFlags.add(MOM_FLAGS.bankActive);
                ctx.storyFlags.add(MOM_FLAGS.savingMoney);
                ctx.openDialogue([...MOM_TEXTS.startSavingMoney(ctx.playerName)], speaker, () =>
                  finishMomInteraction(ctx)
                );
              } else {
                ctx.storyFlags.add(MOM_FLAGS.bankActive);
                ctx.storyFlags.delete(MOM_FLAGS.savingMoney);
                ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () =>
                  finishMomInteraction(ctx)
                );
              }
            }
          );
        } else {
          ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () =>
            finishMomInteraction(ctx)
          );
        }
      } else {
        ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
      }
    }
  );
}

/**
 * Runs BankOfMom from engine__events__mom.asm.
 * Called once the player has delivered the Mystery Egg to Prof. Elm.
 */
export function runBankOfMom(ctx: NpcInteractionContext, speaker: string): void {
  ctx.storyFlags.add(MOM_FLAGS.talkedAfterEgg);
  if (!ctx.storyFlags.has(MOM_FLAGS.firstTimeBanking)) {
    ctx.storyFlags.add(MOM_FLAGS.firstTimeBanking);
  }

  if (!isMomBankActive(ctx.storyFlags)) {
    if (ctx.openChoiceDialogue) {
      ctx.openChoiceDialogue([...MOM_TEXTS.leaving1], speaker, (choice) => {
        ctx.storyFlags.add(MOM_FLAGS.bankActive);
        if (choice === 'YES') {
          ctx.storyFlags.add(MOM_FLAGS.savingMoney);
          ctx.openDialogue([...MOM_TEXTS.leaving2, ...MOM_TEXTS.leaving3], speaker, () =>
            finishMomInteraction(ctx)
          );
        } else {
          ctx.storyFlags.delete(MOM_FLAGS.savingMoney);
          ctx.openDialogue([...MOM_TEXTS.leaving3], speaker, () => finishMomInteraction(ctx));
        }
      });
      return;
    }
    ctx.storyFlags.add(MOM_FLAGS.bankActive);
    ctx.openDialogue([...MOM_TEXTS.leaving3], speaker, () => finishMomInteraction(ctx));
    return;
  }

  if (ctx.openChoiceDialogue) {
    ctx.openChoiceDialogue([...MOM_TEXTS.isThisAboutYourMoney], speaker, (choice) => {
      if (choice === 'YES') {
        openBankMenu(ctx, speaker);
      } else {
        ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
      }
    });
    return;
  }

  ctx.openDialogue([...MOM_TEXTS.justDoWhatYouCan], speaker, () => finishMomInteraction(ctx));
}
