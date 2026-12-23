import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { Dex } from '@pkmn/dex';
import { BattleStateMachine } from '../src/battle/BattleStateMachine';
import { LEVEL_UP_MOVES } from '../src/battle/levelUpMoves.generated';
import { BattleController } from '../src/battle/BattleController';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import type { PokemonInstance } from '../src/types/game';
import type { GridEntity } from '../src/world/GridPhysics';
import { BattleHUD } from '../src/ui/BattleHUD';
import { OverworldCutsceneAndPokegearModals } from '../src/ui/hud/OverworldCutsceneAndPokegearModals';
import { FieldObstacleDispatcher } from '../src/world/interactions/FieldObstacleDispatcher';
import { installMockDomGlobals, MockElement, resetDefaultContainers } from './helpers/MockDomEnv';

const LEVELS = [1, 5, 10, 25, 40, 50, 100];
const gen2 = Dex.forGen(2);

/** The original's learnsets, read here straight from the asm (not from our generated table). */
const ORIGINAL: Array<{ id: string; learnset: Array<[number, string]> }> = fs
  .readFileSync(path.join(__dirname, '../scripts/pokecrystal_raw/data__pokemon__evos_attacks.asm'), 'utf8')
  .split(/^(?=\w+EvosAttacks:)/m)
  .slice(1)
  .map((block) => {
    const id = Dex.species.get(block.slice(0, block.indexOf('EvosAttacks:')).replace(/_/g, '')).id;
    const moveLines = block.split(/^\s*db 0\b.*$/m)[1];
    const learnset = [...moveLines.matchAll(/^\s*db (\d+), (\w+)/gm)].map(([, level, name]): [number, string] => [
      Number(level),
      Dex.moves.get(name === 'PSYCHIC_M' ? 'psychic' : name === 'VICEGRIP' ? 'visegrip' : name.replace(/_/g, '')).id,
    ]);
    return { id, learnset };
  });

/** engine/pokemon/evolve.asm FillMoves. */
function fillMoves(learnset: Array<[number, string]>, level: number): string[] {
  const slots: string[] = [];
  for (const [learnedAt, move] of learnset) {
    if (learnedAt > level) break;
    if (!slots.includes(move)) slots.push(move);
    if (slots.length > 4) slots.shift();
  }
  return slots;
}

const moveIds = (p: PokemonInstance) => p.moves.map((m) => m.moveId);
const moveNames = (p: PokemonInstance) => p.moves.map((m) => Dex.moves.get(m.moveId).name);

describe('default moves come from the original level-up learnsets', () => {
  it('gives all 251 species the FillMoves result at several levels', () => {
    expect(ORIGINAL).toHaveLength(251);
    expect(ORIGINAL.map((s) => Dex.species.get(s.id).num)).toEqual(Array.from({ length: 251 }, (_, i) => i + 1));
    for (const { id, learnset } of ORIGINAL) {
      for (const level of LEVELS) {
        expect(moveIds(PokemonFactory.create(id, level)), `${id} Lv${level}`).toEqual(fillMoves(learnset, level));
      }
    }
  });

  it('matches the Gen 2 Dex learnsets except where Crystal itself differs', async () => {
    const differences: string[] = [];
    for (const [id, row] of Object.entries(LEVEL_UP_MOVES)) {
      const dex = new Set<string>();
      for (const [move, sources] of Object.entries((await gen2.learnsets.get(id))!.learnset!)) {
        for (const tag of sources as string[]) if (tag.startsWith('2L')) dex.add(`${tag.slice(2)} ${gen2.moves.get(move).id}`);
      }
      const ours = new Set(row.split(','));
      for (const entry of dex) if (!ours.has(entry)) differences.push(`${id}: only Dex has ${entry}`);
      for (const entry of ours) if (!dex.has(entry)) differences.push(`${id}: only Crystal has ${entry}`);
    }
    expect(differences.sort()).toEqual([
      'ariados: only Dex has 53 screech',
      'eevee: only Dex has 36 focusenergy',
      'hoppip: only Dex has 1 synthesis',
      'magneton: only Dex has 35 swift',
      'porygon2: only Crystal has 1 tackle',
      'porygon: only Crystal has 1 conversion2',
      'spinarak: only Dex has 45 screech',
      'suicune: only Dex has 11 watergun',
      'suicune: only Dex has 21 roar',
      'suicune: only Dex has 41 bubblebeam',
      'yanma: only Dex has 37 swift',
    ]);
  });

  it('gives every NPC trainer Pokémon without listed moves the FillMoves result', async () => {
    const npcsDir = path.join(__dirname, '../src/world/npcs');
    let checked = 0;
    for (const file of fs.readdirSync(npcsDir).filter((f) => f.endsWith('.ts'))) {
      const mod = (await import(path.join(npcsDir, file))) as Record<string, unknown>;
      for (const [name, factory] of Object.entries(mod)) {
        if (!/^create[A-Z].*Npcs$/.test(name)) continue;
        for (const npc of Object.values((factory as () => Record<string, GridEntity[]>)()).flat()) {
          const specs = npc.trainerTeam?.length ? npc.trainerTeam : npc.trainerPokemon ? [npc.trainerPokemon] : [];
          const team = BattleController.buildTrainerTeamInstances(npc);
          specs.forEach((spec, i) => {
            if (spec.moves) return;
            const original = ORIGINAL.find((s) => s.id === team[i].speciesId)!;
            expect(moveIds(team[i]), `${npc.id} ${spec.speciesId}`).toEqual(fillMoves(original.learnset, spec.level));
            checked++;
          });
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('keeps explicit move lists, including an empty one', () => {
    expect(moveIds(PokemonFactory.create('cyndaquil', 50, ['cut']))).toEqual(['cut']);
    expect(moveIds(PokemonFactory.create('cyndaquil', 50, []))).toEqual([]);
  });

  it('resolves a battle round with every move a learnset can hand out', () => {
    const moves = new Set(ORIGINAL.flatMap((s) => s.learnset.map(([, move]) => move)));
    for (const move of moves) {
      const user = PokemonFactory.create('mew', 50, [move]);
      const battle = new BattleStateMachine(user, PokemonFactory.create('mew', 50, ['splash']));
      expect(() => battle.executeRound({ type: 'FIGHT', moveId: move }), move).not.toThrow();
    }
  });
});

describe('the player sees those moves', () => {
  const { doc, keyListeners } = installMockDomGlobals();
  const press = (code: string) => keyListeners.forEach((fn) => fn({ code, repeat: false, preventDefault: () => {} }));
  let hud: BattleHUD;

  beforeAll(() => {
    // The HUD styles its HP bar through classList, which the mock element lacks.
    Object.defineProperty(MockElement.prototype, 'classList', {
      configurable: true,
      get: () => ({ add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false }),
    });
    resetDefaultContainers(doc);
    hud = new BattleHUD();
  });

  const shownFightMenu = (mon: PokemonInstance): string[] => {
    hud.initBattle(mon, PokemonFactory.create('rattata', 3), { onMoveSelected: () => {}, onRunSelected: () => {}, onBagSelected: () => {}, onSpeedToggle: () => 1 });
    hud.showActionMenu();
    press('Digit1'); // FIGHT
    const menu = doc.getElementById('battle-hud-container')!.querySelector('#battle-fight-menu') as MockElement;
    return menu.querySelectorAll('.move-btn-name').map((el) => el.textContent);
  };

  it('lists them in the FIGHT menu for every species', () => {
    for (const { id, learnset } of ORIGINAL) {
      const expected = fillMoves(learnset, 25).map((move) => Dex.moves.get(move).name);
      expect(shownFightMenu(PokemonFactory.create(id, 25)), id).toEqual(expected);
    }
  });

  it.each([
    ['STARTER_CYNDAQUIL', ['Tackle', 'Leer']],
    ['STARTER_TOTODILE', ['Scratch', 'Leer']],
    ['STARTER_CHIKORITA', ['Tackle', 'Growl']],
  ])('%s: taking the ball with YES gives the Lv. 5 moves', (action, expected) => {
    const rootElement = doc.createElement('div');
    const modals = new OverworldCutsceneAndPokegearModals({ rootElement, onClearActiveDirection: () => {} } as never);
    const party: PokemonInstance[] = [];
    const ctx = {
      playerParty: party,
      storyFlags: new Set<string>(),
      openStarterChoiceModal: modals.openStarterChoiceModal.bind(modals),
      missionManager: { reconcileStarterState: () => {} },
      removeItemBall: () => {},
      syncMapOverworldItems: () => {},
      openDialogue: () => {},
    };
    const lab = { id: 'elms_lab', bgEvents: [{ x: 1, y: 0, action, speaker: 'POKé BALL', pages: ['A Poké Ball!'] }] };

    FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx as never, lab as never, 1, 0);
    (rootElement.querySelector('#starter-confirm-yes') as MockElement).click();

    expect(party).toHaveLength(1);
    expect(moveNames(party[0])).toEqual(expected);
    expect(shownFightMenu(party[0])).toEqual(expected);
  });
});
