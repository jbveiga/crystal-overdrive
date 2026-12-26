/**
 * @fileoverview The original's NPCTrade script (engine/events/npc_trade.asm) for the seven in-game trades:
 * ask, pick a party member, check species and gender, then hand over the fixed received Pokémon.
 * @module world/interactions/npcTradeFlow
 * @layer world
 */
import { BattleAudio } from '../../audio/BattleAudio';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { NPC_TRADES, tradeIvs, tradeTexts } from '../../core/npcTrades';
import { npcTradeGender } from '../../core/fixedDvs';
import { recalculateMonStats } from '../../core/stats';
import type { GridEntity } from '../GridPhysics';
import type { NpcInteractionContext } from '../../types/worldContext';
import type { PokemonInstance } from '../../types/pokemon';
import { pickPartyMon } from './partyPicker';

type TradeKey = keyof typeof NPC_TRADES & string;
const upper = (id: string) => id.toUpperCase();

/** Fixed DVs, nickname, OT name and ID, and held item of the Pokémon received in trade `key`. */
export function applyTradeIdentity(mon: PokemonInstance, key: TradeKey): PokemonInstance {
  const t = NPC_TRADES[key];
  mon.ivs = tradeIvs(t.dvs);
  mon.stats = recalculateMonStats(mon);
  mon.currentHp = mon.stats.hp;
  mon.nickname = t.nickname;
  mon.heldItem = t.item;
  mon.originalTrainer = t.otName;
  mon.otId = String(t.otId);
  return mon;
}

/** CheckTradeGender plus the species test: an egg never matches. */
export function tradeAccepts(key: TradeKey, mon: PokemonInstance): boolean {
  const t = NPC_TRADES[key];
  if (mon.isEgg || mon.speciesId.toLowerCase() !== t.requested) return false;
  if (t.gender === 'FEMALE') return mon.gender === 'F';
  if (t.gender === 'MALE') return mon.gender !== 'F';
  return true;
}

/** Requested species as the original names it: with ♀ when a gender is required. */
export function wantedName(key: TradeKey): string {
  const t = NPC_TRADES[key];
  return upper(t.requested) + (t.gender === 'FEMALE' ? '♀' : t.gender === 'MALE' ? '♂' : '');
}

export const tradeLines = (key: TradeKey, kind: Parameters<typeof tradeTexts>[1]) => {
  const t = NPC_TRADES[key];
  return tradeTexts(t.dialogSet, kind, wantedName(key), upper(t.requested), upper(t.given));
};

/**
 * Asks which party member to trade. Without a party menu (never in the real game) the first Pokémon
 * the NPC accepts is used. Calls back with its index, `'wrong'` for one the NPC will not take, or `null` for CANCEL.
 */
export function pickTradeMon(
  key: TradeKey,
  ctx: NpcInteractionContext,
  speaker: string | undefined,
  done: (result: number | 'wrong' | null) => void
): void {
  if (!ctx.openMenuDialogue) {
    const first = ctx.playerParty.findIndex((p) => !p.isEgg && p.speciesId.toLowerCase() === NPC_TRADES[key].requested);
    return done(first === -1 ? 'wrong' : first);
  }
  pickPartyMon(ctx, 'Which POKéMON will you trade?', speaker, (index) =>
    done(index === null ? null : tradeAccepts(key, ctx.playerParty[index]) ? index : 'wrong')
  );
}

/** The complete trade for the NPCs that follow the original script word for word. */
export function runNpcTrade(
  key: TradeKey,
  npc: GridEntity,
  ctx: NpcInteractionContext,
  flags: readonly string[],
  build: (level: number) => PokemonInstance,
  tradeAnimation?: {
    givenSpeciesId: string;
    givenName: string;
    receivedSpeciesId: string;
    receivedName: string;
    traderName: string;
  }
): boolean {
  const t = NPC_TRADES[key];
  const speaker = npc.speaker;
  const say = (kind: Parameters<typeof tradeTexts>[1], done?: () => void) =>
    ctx.openDialogue(tradeLines(key, kind), speaker, done);
  if (flags.some((f) => ctx.storyFlags.has(f))) {
    say('AFTER');
    return true;
  }

  const trade = (index: number) => {
    const given = ctx.playerParty[index];
    flags.forEach((f) => ctx.storyFlags.add(f));
    ctx.playerParty.splice(index, 1);
    ctx.playerParty.push(build(given.level));
    ctx.seenSpecies?.add(t.given);
    ctx.caughtSpecies?.add(t.given);
    ctx.saveCurrentGame();
    const finish = () => {
      BattleAudio.playOverworldSound('KEY_ITEM');
      const traded = `${ctx.playerName} traded ${upper(t.requested)} for ${upper(t.given)}.`;
      ctx.openDialogue([traded, ...tradeLines(key, 'COMPLETE')], speaker);
    };
    ctx.openDialogue(['OK, connect the Game Link Cable.'], speaker, () => {
      if (!ctx.playTradeAnimation) return finish();
      ctx.playTradeAnimation(
        tradeAnimation ?? {
          givenSpeciesId: t.requested,
          givenName: upper(t.requested),
          receivedSpeciesId: t.given,
          receivedName: `${upper(t.given)} (${t.nickname})`,
          traderName: t.otName,
        },
        finish
      );
    });
  };

  const cancel = () => say('CANCEL');
  ctx.openChoiceDialogue?.(tradeLines(key, 'INTRO'), speaker, (choice) => {
    if (choice !== 'YES') return cancel();
    pickTradeMon(key, ctx, speaker, (result) => {
      if (result === null) return cancel();
      if (result === 'wrong') return say('WRONG');
      trade(result);
    });
  });
  return true;
}

/** A received Pokémon of trade `key` at `level`, with the original's gender for its fixed Attack DV. */
export function createTradeMon(key: TradeKey, level: number): PokemonInstance {
  const mon = PokemonFactory.create(NPC_TRADES[key].given, level);
  mon.gender = npcTradeGender(key as never);
  return applyTradeIdentity(mon, key);
}
