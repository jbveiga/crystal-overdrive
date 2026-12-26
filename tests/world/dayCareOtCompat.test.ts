import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DayCareManager } from '../../src/world/DayCareManager';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { installMockDomGlobals, createMockContainer } from '../helpers/MockDomEnv';
import type { PokemonInstance } from '../../src/types/game';

// Original: engine/pokemon/breeding.asm CheckBreedmonCompatibility
//   different species 128, same species 254; same OT ID subtracts 77 (51 / 177);
//   engine/events/happiness_egg.asm thresholds 230 / 170 / 110 give our tiers 3 / 2 / 2 / 1.
const ROWS: Array<{ label: string; a: string; b: string; sameOt: boolean; tier: number; message: string }> = [
  { label: 'same species, different OT (254)', a: 'pikachu', b: 'pikachu', sameOt: false, tier: 3, message: 'The two seem to get along very well!' },
  { label: 'same species, same OT (177)', a: 'pikachu', b: 'pikachu', sameOt: true, tier: 2, message: 'The two seem to get along.' },
  { label: 'different species, different OT (128)', a: 'pikachu', b: 'clefairy', sameOt: false, tier: 2, message: 'The two seem to get along.' },
  { label: 'different species, same OT (51)', a: 'pikachu', b: 'clefairy', sameOt: true, tier: 1, message: "The two don't seem to like each other much." },
];

function mon(species: string, gender: 'M' | 'F', otId: string): PokemonInstance {
  return { ...PokemonFactory.create(species, 10), gender, otId };
}

describe('Day-Care compatibility uses Original Trainer IDs', () => {
  afterEach(() => vi.restoreAllMocks());

  for (const row of ROWS) {
    it(row.label, () => {
      const a = mon(row.a, 'F', '12345');
      const b = mon(row.b, 'M', row.sameOt ? '12345' : '54321');
      expect(a.uid).not.toBe(b.uid); // uid must not decide the rating
      const info = DayCareManager.evaluateCompatibility(a, b);
      expect(info.tier).toBe(row.tier);
      expect(info.message).toBe(row.message);
    });
  }

  it('different uids with the same OT ID are the same trainer', () => {
    const a = mon('pikachu', 'F', '777');
    const b = mon('pikachu', 'M', '777');
    expect(DayCareManager.evaluateCompatibility(a, b).tier).toBe(2);
  });

  it('deposit stamps the player trainer ID on Pokémon without an OT, keeps an existing OT', () => {
    const dc = new DayCareManager();
    const own = { ...PokemonFactory.create('pikachu', 10), gender: 'F' as const };
    const gift = { ...PokemonFactory.create('pikachu', 10), gender: 'M' as const, otId: '50082' };
    dc.deposit(own, 4242);
    dc.deposit(gift, 4242);
    expect(dc.getSlot(0)!.pokemon.otId).toBe('4242');
    expect(dc.getSlot(1)!.pokemon.otId).toBe('50082');
    expect(dc.getCompatibility()!.tier).toBe(3);
  });

  it('two Pokémon the player made rate as the same trainer (the real in-game path)', () => {
    const dc = new DayCareManager();
    dc.deposit({ ...PokemonFactory.create('pikachu', 10), gender: 'F' }, 4242);
    dc.deposit({ ...PokemonFactory.create('pikachu', 10), gender: 'M' }, 4242);
    expect(dc.getCompatibility()!.tier).toBe(2);
  });

  it('a pending Egg stays collectable, with its moves, after a parent is withdrawn (original keeps DAYCAREMAN_HAS_EGG)', () => {
    const dc = new DayCareManager();
    dc.deposit(mon('pikachu', 'F', '1'), 1);
    dc.deposit(mon('pikachu', 'M', '2'), 1);
    dc.setEggReady(true, 'pichu', ['thundershock']);
    dc.withdraw(0);
    expect(dc.isEggReady()).toBe(true);
    const egg = dc.collectEgg();
    expect(egg?.isEgg).toBe(true);
    expect(egg?.moves.map((m) => m.moveId)).toEqual(['thundershock']);
  });
});

describe('Day-Care modal: the player sees the OT-based rating', () => {
  let container: ReturnType<typeof createMockContainer>;
  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    container = createMockContainer('overworld-hud-container', doc);
  });

  for (const row of ROWS) {
    it(row.label, () => {
      const manager = new DayCareManager();
      const ui = new DayCareModalUI(manager, 'overworld-hud-container');
      const party = [mon(row.a, 'F', '12345'), mon(row.b, 'M', row.sameOt ? '12345' : '54321')];
      ui.open({
        onClose: () => {},
        onDeposit: (p) => manager.deposit(p, 99) >= 0,
        onWithdraw: () => null,
        onCollectEgg: () => null,
        getPlayerMoney: () => 1000,
        getPlayerParty: () => party,
      });
      manager.deposit(party[0], 99);
      manager.deposit(party[1], 99);
      ui.render();
      const banner = container.querySelector('#daycare-compatibility-banner');
      expect(banner?.innerHTML).toContain(row.message);
      expect(banner?.innerHTML).toContain(`TIER ${row.tier}`);
    });
  }
});
