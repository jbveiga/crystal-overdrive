/**
 * @fileoverview Bag use of Rare Candy, the PP items and Escape Rope.
 * @module ui/bag/BagFieldItems
 * @exports BagFieldItems, FieldItemContext
 * @layer ui
 * @sections L1-30: Header, Imports & Context | L31-end: Rare Candy, PP items, Escape Rope
 */

import type { PokemonInstance } from '../../types/game';
import type { TimeOfDay } from '../../core/GameClock';
import { PokemonFactory } from '../../battle/PokemonFactory';
import { BattleAudio } from '../../audio/BattleAudio';
import { EvolutionManager } from '../../world/EvolutionManager';
import { EvolutionSceneUI } from '../EvolutionSceneUI';
import { MoveReplacementModalUI } from '../MoveReplacementModalUI';
import { applyPpItem, getPpItem } from '../../core/ppItems';
import { gainLevelFriendship } from '../../core/friendship';
import { recalculateMonStats } from '../../core/stats';
import { resolveLocationId } from '../../world/townMapData';

export interface FieldItemContext {
  bucket: Partial<Record<string, number>>;
  target: PokemonInstance | undefined;
  showFeedback: (msg: string, isError?: boolean) => void;
  hideBag: () => void;
  reRender: () => void;
  onInventoryChanged?: () => void;
  getTimeOfDay?: () => TimeOfDay;
  /** Returns the current map id so Rare Candy applies HAPPINESS_GAINLEVELATHOME. */
  getCurrentMapId?: () => string | undefined;
  /** Returns the escape to run, or null where the rope cannot be used. */
  onUseEscapeRope?: () => (() => void) | null;
  /** The original marks an evolved species as seen and caught (engine/pokemon/evolve.asm). */
  onEvolved?: (speciesId: string) => void;
}

const BUTTON_STYLE =
  "background: #16A34A; color: white; border: 1.5px solid #22C55E; border-radius: 6px; padding: 8px 14px; font-family: 'Space Mono', monospace; font-weight: 800; font-size: 11px; cursor: pointer; white-space: nowrap; box-shadow: 0 3px 0 0 #070B14; pointer-events: auto;";

function button(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = className;
  btn.style.cssText = BUTTON_STYLE;
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

/** The parts of the context that come from the running game rather than the Bag. */
export type FieldHooks = Pick<FieldItemContext, 'onUseEscapeRope' | 'getTimeOfDay' | 'getCurrentMapId' | 'onEvolved'> & {
  /** Returns true when the player owns the Itemfinder (key item or Ecruteak gift flag). */
  hasItemfinder?: () => boolean;
};

export class BagFieldItems {
  public static decorator(ctx: FieldItemContext): (card: HTMLElement, itemId: string) => void {
    return (card, itemId) => this.decorateCard(card, itemId, ctx);
  }

  /** Adds the Use button to an item card, when the item is one of these. */
  public static decorateCard(card: HTMLElement, itemId: string, ctx: FieldItemContext): void {
    const id = itemId.toLowerCase().replace(/[\s_]+/g, '-');
    const label = `USE ON ${ctx.target?.nickname.toUpperCase() ?? 'PARTY'}`;
    if (id === 'rare-candy') {
      card.appendChild(button('use-field-btn', label, () => void this.useRareCandy(itemId, ctx)));
    } else if (id === 'escape-rope') {
      card.appendChild(button('use-field-btn', 'USE', () => this.useEscapeRope(itemId, ctx)));
    } else if (getPpItem(id)) {
      card.appendChild(button('use-field-btn', label, () => this.startPpItem(card, itemId, ctx)));
    }
  }

  private static fail(ctx: FieldItemContext, message: string): void {
    BattleAudio.playMenuSound('CANCEL');
    ctx.showFeedback(message, true);
  }

  private static consume(itemId: string, ctx: FieldItemContext): void {
    ctx.bucket[itemId] = (ctx.bucket[itemId] ?? 0) - 1;
  }

  private static useEscapeRope(itemId: string, ctx: FieldItemContext): void {
    if ((ctx.bucket[itemId] ?? 0) <= 0) return;
    const escape = ctx.onUseEscapeRope?.();
    if (!escape) {
      this.fail(ctx, "OAK: This isn't the time to use that!");
      return;
    }
    this.consume(itemId, ctx);
    ctx.hideBag();
    ctx.onInventoryChanged?.();
    escape();
  }

  /** Elixers act at once; the others first ask which move. */
  private static startPpItem(card: HTMLElement, itemId: string, ctx: FieldItemContext): void {
    const { target } = ctx;
    if (!target) return;
    if (getPpItem(itemId)!.allMoves || target.isEgg) {
      this.usePpItem(itemId, 0, ctx);
      return;
    }
    if (card.querySelector('.pp-move-picker')) return;
    const picker = document.createElement('div');
    picker.className = 'pp-move-picker';
    picker.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';
    target.moves.forEach((move, index) => {
      const name = PokemonFactory.getMoveData(move.moveId).name;
      picker.appendChild(
        button('pp-move-btn', `${name} ${move.currentPp}/${move.maxPp}`, () => this.usePpItem(itemId, index, ctx))
      );
    });
    card.appendChild(picker);
  }

  private static usePpItem(itemId: string, moveIndex: number, ctx: FieldItemContext): void {
    const { target } = ctx;
    const def = getPpItem(itemId);
    if (!target || !def || (ctx.bucket[itemId] ?? 0) <= 0) return;
    const move = target.moves[moveIndex];
    const basePp = def.ppUp && move ? PokemonFactory.getMoveData(move.moveId).pp : 0;
    const result = applyPpItem(target, def, moveIndex, basePp);
    if (!result.ok) {
      this.fail(ctx, result.message);
      return;
    }
    this.consume(itemId, ctx);
    BattleAudio.playMenuSound('HEAL');
    ctx.showFeedback(result.message);
    ctx.reRender();
    ctx.onInventoryChanged?.();
  }

  /** One level up, then new moves and evolution as in RareCandyEffect (engine/items/item_effects.asm). */
  public static async useRareCandy(itemId: string, ctx: FieldItemContext): Promise<void> {
    const { target } = ctx;
    if (!target || (ctx.bucket[itemId] ?? 0) <= 0) return;
    if (target.isEgg) {
      this.fail(ctx, "That can't be used on an EGG.");
      return;
    }
    if (target.level >= 100) {
      this.fail(ctx, "It won't have any effect.");
      return;
    }

    this.consume(itemId, ctx);
    const oldMaxHp = target.stats.hp;
    target.level += 1;
    target.exp = target.level * target.level * target.level;
    target.nextLevelExp = (target.level + 1) * (target.level + 1) * (target.level + 1);
    target.stats = recalculateMonStats(target);
    const hpGain = target.stats.hp - oldMaxHp;
    target.currentHp = Math.max(0, Math.min(target.stats.hp, target.currentHp + hpGain));
    gainLevelFriendship(target, resolveLocationId(ctx.getCurrentMapId?.()));
    BattleAudio.playBallEvent('LEVEL_UP');
    const s = target.stats;
    ctx.showFeedback(
      `🎉 ${target.nickname} grew to Lv. ${target.level}! HP ${s.hp} · ATK ${s.attack} · DEF ${s.defense} · SPA ${s.spAttack} · SPD ${s.spDefense} · SPE ${s.speed}`
    );
    ctx.reRender();
    ctx.onInventoryChanged?.();

    await this.learnLevelMoves(target, ctx.showFeedback);

    const evolution = EvolutionManager.canEvolve(target, {
      trigger: 'LEVEL_UP',
      level: target.level,
      timeOfDay: ctx.getTimeOfDay?.(),
    });
    if (evolution) {
      ctx.hideBag();
      const res = await new EvolutionSceneUI('modal-container').play(target, evolution.targetSpeciesId, {
        mutatePokemon: true,
      });
      if (res.evolved) {
        const species = res.newSpeciesId || res.targetSpecies || evolution.targetSpeciesId;
        if (target.speciesId.toLowerCase() !== species.toLowerCase()) {
          EvolutionManager.executeEvolution(target, species);
        }
        ctx.onEvolved?.(target.speciesId);
        await this.learnLevelMoves(target, ctx.showFeedback);
      }
    } else {
      ctx.reRender();
    }
    ctx.onInventoryChanged?.();
  }

  /** Teaches the moves of the current level, asking which to forget when all four slots are full. */
  public static async learnLevelMoves(
    target: PokemonInstance,
    showFeedback?: (msg: string) => void
  ): Promise<void> {
    const moveIds = await PokemonFactory.getLearnableMovesAtLevel(target.speciesId, target.level);
    for (const moveId of moveIds) {
      if (target.moves.some((m) => m.moveId === moveId)) continue;
      const data = PokemonFactory.getMoveData(moveId);
      const learned = { moveId: data.id, currentPp: data.pp, maxPp: data.pp };
      if (target.moves.length < 4) {
        target.moves.push(learned);
      } else {
        const slot = await new MoveReplacementModalUI('modal-container').open(target, data);
        if (slot === null || slot < 0 || slot >= 4) continue;
        target.moves[slot] = learned;
      }
      showFeedback?.(`✨ ${target.nickname} learned ${data.name}!`);
    }
  }
}
