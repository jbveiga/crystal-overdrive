import { describe, it, expect, beforeAll, vi } from 'vitest';
import { Dex } from '@pkmn/dex';
import { installMockDomGlobals, MockElement, type MockDocument } from './helpers/MockDomEnv';
import { genderFor, genderFromSeed } from '../src/core/gender';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import { SaveManager } from '../src/core/SaveManager';
import { BattleHUD } from '../src/ui/BattleHUD';
import { PartyManagementUI } from '../src/ui/PartyManagementUI';
import type { PokemonInstance, PokemonGender } from '../src/types/game';

const SPECIES = Dex.species.all().filter((s) => s.num >= 1 && s.num <= 251 && !s.forme);
const GENDERLESS = [
  'magnemite', 'magneton', 'voltorb', 'electrode', 'staryu', 'starmie', 'porygon', 'ditto', 'porygon2',
  'articuno', 'zapdos', 'moltres', 'mewtwo', 'mew', 'unown', 'raikou', 'entei', 'suicune', 'lugia', 'hooh', 'celebi',
];

const femaleDvs = (id: string) => Array.from({ length: 16 }, (_, dv) => genderFor(id, dv)).filter((g) => g === 'F').length;

describe('gender from the species ratio', () => {
  it('covers all 251 species and all 16 Attack DVs', () => {
    expect(SPECIES).toHaveLength(251);
    expect(SPECIES.filter((s) => genderFor(s.id, 0) === 'N').map((s) => s.id).sort()).toEqual([...GENDERLESS].sort());
    for (const s of SPECIES) {
      const results = Array.from({ length: 16 }, (_, dv) => genderFor(s.id, dv));
      if (GENDERLESS.includes(s.id)) expect(new Set(results), s.id).toEqual(new Set(['N']));
      else expect(femaleDvs(s.id), s.id).toBe(s.genderRatio.F * 16);
    }
  });

  it('matches the Gen 2 thresholds', () => {
    expect(['nidoranm', 'cyndaquil', 'pidgey', 'vulpix', 'clefairy', 'chansey'].map(femaleDvs)).toEqual([0, 2, 8, 12, 12, 16]);
    expect([genderFor('cyndaquil', 1), genderFor('cyndaquil', 2)]).toEqual(['F', 'M']);
  });

  it('new Pokémon of each ratio come out at that ratio', () => {
    for (const [id, share] of [['chikorita', 0.125], ['growlithe', 0.25], ['pidgey', 0.5], ['clefairy', 0.75]] as const) {
      let female = 0;
      for (let i = 0; i < 2000; i++) if (genderFromSeed(id, `${id}-1766400000000-7-${i}`) === 'F') female++;
      expect(female / 2000, id).toBeGreaterThan(share - 0.04);
      expect(female / 2000, id).toBeLessThan(share + 0.04);
    }
  });

  it('every new Pokémon, Egg and the Red Gyarados has a gender its species allows', () => {
    for (const s of SPECIES) {
      for (const p of [PokemonFactory.create(s.id, 10), PokemonFactory.createEgg(s.id)]) {
        expect(p.gender, s.id).toBe(genderFromSeed(s.id, p.uid));
      }
    }
    expect(PokemonFactory.createShinyRedGyarados().gender).toBe('M');
  });

  it('evolving within a family never leaves an impossible gender', () => {
    const changes = SPECIES.filter((s) => s.prevo && Dex.species.get(s.prevo).num <= 251)
      .filter((s) => s.genderRatio.F !== Dex.species.get(s.prevo).genderRatio.F)
      .map((s) => s.id);
    // Every Gen 2 family shares one ratio, so the gender kept on evolving is always valid.
    expect(changes).toEqual([]);
  });
});

describe('old saves', () => {
  const bare = (speciesId: string, uid: string): PokemonInstance => {
    const p = PokemonFactory.create(speciesId, 5);
    delete p.gender;
    p.uid = uid;
    return p;
  };

  it('get the same gender on every load, in party, box, Day Care and roamers', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size; },
    });
    const boxed = [bare('ditto', 'old-box-1'), bare('pidgey', 'old-box-2')];
    const raw = JSON.stringify({
      player: { name: 'GOLD', gender: 'BOY' },
      party: [bare('cyndaquil', 'old-1'), bare('magnemite', 'old-2'), bare('chansey', 'old-3')],
      box: boxed,
      dayCare: { slot1: { pokemon: bare('nidoranm', 'old-dc') } },
      roamers: [{ speciesId: 'raikou', pokemon: bare('raikou', 'old-roam') }],
      inventory: { balls: {}, tms: [] },
      defeatedTrainers: [],
    });
    const load = async () => {
      store.clear();
      store.set('crystal-overdrive-save', raw);
      const save = (await new SaveManager().loadGame())!;
      const all = [
        ...save.party,
        ...save.storage!.boxes.flatMap((b) => b.pokemon).filter((p): p is PokemonInstance => !!p),
        save.dayCare!.slot1!.pokemon,
        save.roamers[0].pokemon,
      ];
      return Object.fromEntries(all.map((p) => [p.uid, p.gender]));
    };
    const first = await load();
    expect(Object.keys(first)).toHaveLength(7);
    expect(Object.values(first).every(Boolean)).toBe(true);
    expect(first).toMatchObject({ 'old-2': 'N', 'old-3': 'F', 'old-box-1': 'N', 'old-dc': 'M', 'old-roam': 'N' });
    expect(await load()).toEqual(first);
    vi.unstubAllGlobals();
  });
});

describe('the symbol on screen', () => {
  let doc: MockDocument;
  let hud: BattleHUD;
  const symbol = (g: PokemonGender) => (g === 'M' ? '♂' : g === 'F' ? '♀' : '');
  const gendersOf = (id: string): PokemonGender[] => [...new Set(Array.from({ length: 16 }, (_, dv) => genderFor(id, dv)!))];
  // The mock repeats child text inside innerHTML, so count distinct symbols.
  const shown = (html: string) => [...new Set(html.match(/[♂♀]/g))].join('');
  const deepHtml = (el: MockElement): string => el.innerHTML;

  beforeAll(() => {
    doc = installMockDomGlobals().doc;
    // The screens use dataset and classList, which the shared mock element does not have.
    const noop = () => {};
    Object.assign(MockElement.prototype, { classList: { add: noop, remove: noop, toggle: noop, contains: () => false } });
    const create = doc.createElement.bind(doc);
    doc.createElement = (tag) => Object.assign(create(tag), { dataset: {} });
    for (const id of ['battle-hud-container', 'modal-container']) {
      const el = doc.createElement('div');
      el.id = id;
      doc.body.appendChild(el);
      doc.register(el);
    }
    hud = new BattleHUD('battle-hud-container');
  });

  it('battle cards: every species in every gender it can have, on both sides', () => {
    const foe = PokemonFactory.create('pidgey', 5);
    for (const s of SPECIES) {
      for (const gender of gendersOf(s.id)) {
        const mon = { ...PokemonFactory.create(s.id, 5), gender };
        hud.initBattle(mon, { ...mon }, {} as never);
        for (const side of ['#player-gender', '#enemy-gender']) {
          const html = deepHtml(doc.getElementById(side.slice(1))!);
          expect(shown(html), `${s.id} ${gender} ${side}`).toBe(symbol(gender));
          if (['raikou', 'entei', 'suicune'].includes(s.id)) expect(html).toContain('★');
        }
      }
    }
    hud.initBattle(foe, { ...foe, gender: undefined }, {} as never);
    expect(shown(deepHtml(doc.getElementById('enemy-gender')!))).toBe('');
  });

  it('Party Summary: every species in every gender, opened by clicking; an Egg shows none', () => {
    const open = (mon: PokemonInstance) => {
      doc.getElementById('modal-container')!.innerHTML = '';
      new PartyManagementUI('modal-container', [mon]).open();
      (doc.querySelector('.party-slot-card') as MockElement).click();
      (doc.querySelector('.party-action-summary-btn') as MockElement).click();
      return (doc.querySelector('#party-content-area') as MockElement).innerHTML;
    };
    for (const s of SPECIES) {
      for (const gender of gendersOf(s.id)) {
        const mon = { ...PokemonFactory.create(s.id, 5), gender, nickname: 'MON' };
        expect(shown(open(mon)), `${s.id} ${gender}`).toBe(symbol(gender));
      }
    }
    expect(shown(open({ ...PokemonFactory.createEgg('pidgey'), gender: 'F' }))).toBe('');
  });
});
