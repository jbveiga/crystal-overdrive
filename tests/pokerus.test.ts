import { readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { givePokerusAfterBattle, getPokerusDay, hasPokerus, isPokerusImmune, setPokerusDay, tickPokerus, gainStatExp, NURSE_POKERUS_PAGES } from '../src/core/pokerus';
import { BattleSessionController } from '../src/battle/BattleSessionController';
import { PokemonFactory } from '../src/battle/PokemonFactory';
import { EvolutionManager } from '../src/world/EvolutionManager';
import { BattleHUD } from '../src/ui/BattleHUD';
import { PartyManagementUI } from '../src/ui/PartyManagementUI';
import { BoxManagementUI } from '../src/ui/BoxManagementUI';
import { BoxManager, StorageManager } from '../src/world/StorageManager';
import { GameClock } from '../src/core/GameClock';
import { SaveManager } from '../src/core/SaveManager';
import { SaveStateReconciler } from '../src/core/SaveStateReconciler';
import { RoamingManager } from '../src/world/RoamingManager';
import { OverworldItemManager } from '../src/world/OverworldItemManager';
import { MissionManager } from '../src/world/MissionManager';
import { DayCareManager } from '../src/world/DayCareManager';
import { KurtCraftingManager } from '../src/world/KurtCraftingManager';
import { BugContestManager } from '../src/world/BugContestManager';
import { npcsByMap } from '../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../src/world/interactions';
import { pickPokegearCall } from '../src/world/PokegearCalls';
import { MockElement, installMockDomGlobals, resetDefaultContainers } from './helpers/MockDomEnv';
import { createHarness } from './world/playthroughHarness';
import type { PokemonInstance } from '../src/types/game';

const day = (d: number) => new Date(2026, 0, d, 12);
const bytes = (...values: number[]) => () => {
  if (!values.length) throw new Error('out of random bytes');
  return values.shift()!;
};
const mon = (pokerus?: number) => {
  const p = PokemonFactory.create('cyndaquil', 10, ['tackle']);
  if (pokerus !== undefined) p.pokerus = pokerus;
  return p;
};
const pkrs = (party: PokemonInstance[]) => party.map((p) => p.pokerus ?? 0);

afterEach(() => {
  setPokerusDay(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('catching (pokerus.asm)', () => {
  it('gives every strain/duration the original can roll, and only after Goldenrod', () => {
    for (let roll = 1; roll < 256; roll++) {
      const party = [mon()];
      givePokerusAfterBattle(party, true, bytes(0, 2, 8, roll));
      const s = (roll & 0xf0) === 0 ? 0 : (roll & 7) + 1;
      expect(party[0].pokerus, `roll ${roll}`).toBe((s << 4) | ((s & 3) + 1));
    }
    const early = [mon()];
    givePokerusAfterBattle(early, false, bytes());
    expect(early[0].pokerus).toBeUndefined();
  });

  it('needs the 3/65536 roll, rejects slots past the party and immune Pokémon', () => {
    for (const draw of [[1], [0, 3]]) {
      const party = [mon()];
      givePokerusAfterBattle(party, true, bytes(...draw));
      expect(party[0].pokerus).toBeUndefined();
    }
    const party = [mon(), mon(0x30)];
    givePokerusAfterBattle(party, true, bytes(0, 0, 5, 1)); // slot 5 rerolled, slot 1 is immune
    expect(pkrs(party)).toEqual([0, 0x30]);
  });
});

describe('spreading', () => {
  it('passes the strain up or down the party with a fresh duration', () => {
    const down = [mon(0x21), mon(), mon()];
    givePokerusAfterBattle(down, false, bytes(0, 128));
    expect(pkrs(down)).toEqual([0x21, 0x23, 0]);
    const up = [mon(), mon(0x52), mon()];
    givePokerusAfterBattle(up, false, bytes(0, 127));
    expect(pkrs(up)).toEqual([0x52, 0x52, 0]);
    const last = [mon(), mon(0x11)];
    givePokerusAfterBattle(last, false, bytes(84));
    expect(pkrs(last)).toEqual([0x12, 0x11]);
  });

  it('passes over an infected neighbour, stops at a cured one, and fails 171/256 of the time', () => {
    const over = [mon(0x21), mon(0x31), mon()];
    givePokerusAfterBattle(over, true, bytes(0, 200));
    expect(pkrs(over)).toEqual([0x21, 0x31, 0x34]);
    const stop = [mon(0x21), mon(0x40), mon()];
    givePokerusAfterBattle(stop, true, bytes(0, 200));
    expect(pkrs(stop)).toEqual([0x21, 0x40, 0]);
    const unlucky = [mon(0x21), mon()];
    givePokerusAfterBattle(unlucky, true, bytes(85));
    expect(pkrs(unlucky)).toEqual([0x21, 0]);
  });
});

describe('curing over days', () => {
  it('takes one day per calendar day from the party, keeps the strain and becomes immune', () => {
    for (let strain = 0; strain <= 8; strain++) {
      setPokerusDay(null);
      const days = (strain & 3) + 1;
      const p = mon((strain << 4) | days);
      tickPokerus([p], day(1));
      for (let d = 1; d <= days; d++) {
        expect(hasPokerus(p), `strain ${strain} day ${d}`).toBe(true);
        tickPokerus([p], day(1 + d));
      }
      expect(hasPokerus(p)).toBe(false);
      expect(p.pokerus).toBe(strain << 4);
      expect(isPokerusImmune(p)).toBe(strain !== 0);
    }
  });

  it('jumps several days at once and ignores a clock set back', () => {
    const p = mon(0x34);
    tickPokerus([p], day(10));
    tickPokerus([p], day(3));
    expect(p.pokerus).toBe(0x34);
    tickPokerus([p], day(20));
    expect(p.pokerus).toBe(0x30);
  });

  it('is saved, and a loaded save catches up on the days passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(day(1));
    const party = [mon(0x34)];
    const boxes = new BoxManager();
    const boxed = mon(0x21);
    gainStatExp(boxed, boxed.baseStats);
    boxes.deposit(boxed);
    tickPokerus(party);
    const snapshot = SaveStateReconciler.createSaveSnapshot({
      playTimeSeconds: 1, playerName: 'GOLD', playerGender: 'BOY', rivalName: 'SILVER',
      player: { x: 1, y: 1, direction: 'DOWN' }, mapId: 'route_29', gameClock: { playerSpeed: 3, battleSpeed: 1 },
      inventory: SaveStateReconciler.createEmptyBag(), playerParty: party,
      boxManager: boxes, roamingManager: new RoamingManager(),
      defeatedTrainers: new Set(), storyFlags: new Set(), seenSpecies: new Set(),
      overworldItemManager: new OverworldItemManager(), gameOptions: SaveManager.getDefaultOptions(),
      missionManager: new MissionManager(), dayCareManager: new DayCareManager(),
      kurtCraftingManager: new KurtCraftingManager(), bugContestManager: new BugContestManager(),
    });
    expect(snapshot.pokerusDay).toBe(getPokerusDay());
    expect(snapshot.storyFlags).not.toContain('REACHED_GOLDENROD');
    const storage = new SaveManager();
    await storage.saveGame(snapshot);
    const save = (await storage.loadGame())!;
    setPokerusDay(null);
    vi.setSystemTime(day(3));
    const loaded: PokemonInstance[] = [];
    const loadedBoxes = new BoxManager();
    SaveStateReconciler.hydrateGameState(save, {
      playTimeSeconds: { val: 0 }, playerName: { val: '' }, playerGender: { val: 'BOY' }, rivalName: { val: '' },
      playerParty: loaded, playerBox: [], boxManager: loadedBoxes,gameOptions: SaveManager.getDefaultOptions(),
      inventory: SaveStateReconciler.createEmptyBag(), defeatedTrainers: new Set(), storyFlags: new Set(),
      seenSpecies: new Set(), overworldItemManager: new OverworldItemManager(), missionManager: new MissionManager(),
      gameClock: new GameClock(), roamingManager: new RoamingManager(),
    } as any);
    expect(loaded[0].pokerus).toBe(0x32);
    // The boxed one did not count down, and keeps its stat experience.
    const stored = loadedBoxes.flatten()[0];
    expect([stored.pokerus, stored.statExp]).toEqual([0x21, boxed.statExp]);
  });
});

describe('Goldenrod gate', () => {
  it('is set by the save once Goldenrod City has been visited', () => {
    const storyFlags = new Set<string>();
    SaveStateReconciler.createSaveSnapshot({
      playTimeSeconds: 1, playerName: 'GOLD', playerGender: 'BOY', rivalName: 'SILVER',
      player: { x: 1, y: 1, direction: 'DOWN' }, mapId: 'goldenrod_city', gameClock: { playerSpeed: 3, battleSpeed: 1 },
      inventory: SaveStateReconciler.createEmptyBag(), playerParty: [], visitedMaps: new Set(['goldenrod_city']),
      boxManager: new BoxManager(), roamingManager: new RoamingManager(), defeatedTrainers: new Set(), storyFlags,
      seenSpecies: new Set(), overworldItemManager: new OverworldItemManager(), gameOptions: SaveManager.getDefaultOptions(),
      missionManager: new MissionManager(), dayCareManager: new DayCareManager(),
      kurtCraftingManager: new KurtCraftingManager(), bugContestManager: new BugContestManager(),
    });
    expect(storyFlags.has('REACHED_GOLDENROD')).toBe(true);
  });
});

describe('stat experience', () => {
  it('adds the defeated base stats, twice with any Pokérus byte, and reaches the stats', () => {
    const base = PokemonFactory.create('snorlax', 50).baseStats;
    for (const [byte, times] of [[undefined, 1], [0x21, 2], [0x20, 2]] as const) {
      const p = mon(byte);
      gainStatExp(p, base);
      expect(p.statExp!.hp).toBe(base.hp * times);
      expect(p.statExp!.spAttack).toBe(base.spAttack * times);
      expect(p.evs!.spDefense).toBe(p.evs!.spAttack);
    }
    const trained = mon();
    for (let i = 0; i < 500; i++) gainStatExp(trained, base);
    expect(trained.statExp!.hp).toBe(65535);
    expect(trained.evs!.hp).toBe(252); // floor(252 / 4) = 63, as floor(ceil(sqrt(65535)) / 4) capped
    const plain = mon();
    for (const p of [trained, plain]) PokemonFactory.gainExp(p, 500000);
    const maxHp = (effort: number) =>
      Math.floor(((2 * plain.baseStats.hp + 15 + effort) * plain.level) / 100) + plain.level + 10;
    expect([plain.stats.hp, trained.stats.hp]).toEqual([maxHp(0), maxHp(63)]);
    expect(EvolutionManager.calculateStats(trained.baseStats, 50, trained.ivs, trained.evs).hp)
      .toBeGreaterThan(EvolutionManager.calculateStats(trained.baseStats, 50, trained.ivs).hp);
  });
});

describe('after a real battle', () => {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  async function fight(party: PokemonInstance[], action: 'win' | 'run' | 'catch' | 'lose', isTrainer = false,
    flags: string[] = [], pokerusByte?: () => number) {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    resetDefaultContainers(doc);
    const battleHUD = new BattleHUD('battle-hud-container');
    vi.spyOn(battleHUD, 'showMessage').mockResolvedValue(undefined);
    vi.spyOn(Math, 'random').mockImplementation(() =>
      pokerusByte && new Error().stack!.includes('randomByte') ? pokerusByte() : 0.1);
    const noop = vi.fn();
    const anim = vi.fn(async () => {});
    const done = vi.fn();
    const ctx = {
      setGameState: noop, overworldHUD: { hide: noop, show: noop, showToast: noop, hideRoamerAlert: noop },
      itemfinderHUD: { suspend: noop, resume: noop }, player: { isMoving: false, progress: 0, x: 1, y: 1, direction: 'UP' },
      audioManager: { playBattleBgm: noop, restoreOverworldBgm: noop }, seenSpecies: new Set(), caughtSpecies: new Set(),
      playerParty: party, playerBox: [], battleHUD,
      battleRenderer: { animateThrowBall: anim, animateShake: anim, animateBallThrow: anim, animateCatch: anim, setSpeedMultiplier: noop,startBattle: anim, animateAttack: anim, animateDamage: anim, animateFaint: anim, animateStatChange: anim, endBattle: noop },
      inventory: { money: 0, items: {}, balls: { 'master-ball': 1 }, badges: [], berries: {} }, gameClock: new GameClock(),
      respawnAtLastPokecenter: anim,
      gameOptions: { expShare: 'ALL' }, eventBus: { emit: noop },
      mapManager: { activateEncounterGracePeriod: noop, getCurrentMap: () => null }, storyFlags: new Set(flags),
      bugContestManager: { state: { isActive: false } }, roamingManager: { getAllRoamers: () => [] },
      playerName: 'GOLD', cycleBattleSpeed: () => 1, saveCurrentGame: noop,
      playEvolutionScene: vi.fn(async () => ({ evolved: false })), openMoveReplacementModal: vi.fn(async () => null),
    };
    const foe = action === 'lose'
      ? PokemonFactory.create('mewtwo', 70, ['psychic'])
      : PokemonFactory.create('magikarp', 2, ['splash']);
    if (action !== 'lose') foe.currentHp = 1;
    await BattleSessionController.runBattleSession(ctx as any, foe, { onBattleEnd: done, isTrainer });
    const root = (battleHUD as any).rootElement;
    const find = (el: any, match: (c: any) => boolean): any =>
      match(el) ? el : el.children.map((c: any) => find(c, match)).find(Boolean);
    if (action === 'run') root.querySelector('#btn-run').click();
    else if (action === 'catch') {
      root.querySelector('#btn-bag').click();
      const bag = (battleHUD as any).bagMenu;
      find(bag, (c) => c.className === 'battle-bag-tab-balls').click();
      find(bag, (c) => c.getAttribute('data-ball-id') === 'master-ball').click();
    } else {
      root.querySelector('#btn-fight').click();
      root.querySelector('#move-btn-0').click();
    }
    for (let i = 0; i < 80 && !done.mock.calls.length; i++) await tick();
    expect(done).toHaveBeenCalled();
    return foe;
  }

  it('spreads on a win, with doubled stat experience for the infected battler and half for the bench', async () => {
    const party = [mon(0x21), mon()];
    party[0].level = 10;
    const foe = await fight(party, 'win');
    expect(party[1].pokerus).toBeUndefined(); // the lead can only look backwards at random < 128
    expect(party[0].statExp!.attack).toBe(foe.baseStats.attack * 2);
    expect(party[1].statExp!.attack).toBe(Math.floor(foe.baseStats.attack / 2));
    const second = [mon(), mon(0x21)];
    await fight(second, 'win');
    expect(second[0].pokerus).toBe(0x23);
  });

  it('rolls after a trainer win', async () => {
    const party = [mon(), mon(0x21)];
    await fight(party, 'win', true);
    expect(party[0].pokerus).toBe(0x23);
  });

  it('rolls after a catch, as after a win', async () => {
    const party = [mon(), mon(0x21)];
    await fight(party, 'catch');
    expect(party).toHaveLength(3);
    expect(party[0].pokerus).toBe(0x23);
  });

  it('catches a new case from a real win once Goldenrod has been reached', async () => {
    const party = [mon()];
    // Answer only the Pokérus draws: the 3/65536 roll, slot 0, strain 2 with its 3 days.
    const draws = [0, 2, 0, 0x21];
    await fight(party, 'win', false, ['REACHED_GOLDENROD'], () => draws.shift()! / 256);
    expect(party[0].pokerus).toBe(0x23);
  });

  it('does not roll when the player runs or blacks out', async () => {
    const party = [mon(), mon(0x21)];
    await fight(party, 'run');
    expect(party[0].pokerus).toBeUndefined();
    // Slot 0 faints and stays clean: a lost battle never reaches the roll.
    const losing = [mon(), mon(0x21)];
    losing[1].currentHp = 0;
    await fight(losing, 'lose');
    expect(losing[0].currentHp).toBe(0);
    expect(losing[0].pokerus).toBeUndefined();
  });
});

describe('Pokémon Center nurses and Elm', () => {
  const nurses = Object.entries(npcsByMap).flatMap(([mapId, npcs]) =>
    mapId.endsWith('_poke_center') ? npcs.filter((n) => n.action === 'HEAL_AND_SAVE').map((n) => [mapId, n] as const) : []
  );

  function visit(mapId: string, npc: (typeof nurses)[number][1], party: PokemonInstance[], flags: Set<string>) {
    const said: string[][] = [];
    const ctx = {
      player: { direction: 'UP' }, getOppositeDirection: () => 'DOWN', storyFlags: flags, playerParty: party,
      defeatedTrainers: new Set(), inventory: { keyItems: [], items: {}, balls: {}, badges: [], tms: [] },
      openDialogue: (pages: string[], _s: string, cb?: () => void) => { said.push(pages); cb?.(); },
      openChoiceDialogue: vi.fn(), setLastVisitedPokecenter: vi.fn(), healPlayerParty: vi.fn(), saveCurrentGame: vi.fn(),
      playHealingAnimation: (_c: number, cb?: () => void) => cb?.(), playFieldRestAnimation: vi.fn(), openMart: vi.fn(),
      missionManager: new MissionManager(), mapManager: { getCurrentMap: () => ({ id: mapId }) }, showToast: vi.fn(),
    };
    createDefaultNpcInteractionRouter().dispatch({ ...npc, isMoving: false }, { id: mapId } as any, ctx as any);
    return said;
  }

  it('every center nurse reports an active infection once, never a cured or healthy party', () => {
    const centers = readdirSync('public/assets/data/maps').filter((f) => f.endsWith('_poke_center.json'));
    expect(nurses.map(([mapId]) => `${mapId}.json`).sort()).toEqual(centers.sort());
    for (const [mapId, npc] of nurses) {
      const flags = new Set<string>();
      expect(visit(mapId, npc, [mon(), mon(0x20)], flags).flat(), mapId).not.toContain(NURSE_POKERUS_PAGES[0]);
      expect(visit(mapId, npc, [mon(), mon(0x21)], flags), mapId).toContainEqual(NURSE_POKERUS_PAGES);
      expect(flags.has('CAUGHT_POKERUS'), mapId).toBe(true);
      expect(visit(mapId, npc, [mon(0x21)], flags), mapId).not.toContainEqual(NURSE_POKERUS_PAGES);
    }
  });

  it('Elm then calls once, outdoors only', () => {
    const storyFlags = new Set(['CAUGHT_POKERUS']);
    expect(pickPokegearCall({ storyFlags, isOutdoors: false })).toBeNull();
    const call = pickPokegearCall({ storyFlags, isOutdoors: true })!;
    expect(call.flag).toBe('ELM_CALLED_POKERUS');
    storyFlags.add(call.flag);
    expect(pickPokegearCall({ storyFlags, isOutdoors: true })).toBeNull();
  });
});

describe('through the overworld', () => {
  it('Elm rings on stepping outside, not on a warp indoors', async () => {
    const h = createHarness();
    h.storyFlags.add('CAUGHT_POKERUS');
    const rang = () => h.dialogues.filter((d) => d.pages.some((p) => p.includes('POKéRUS'))).length;
    await h.warpTo('players_house_1f');
    await h.talkToNpc('mom_npc');
    expect(rang()).toBe(0);
    await h.warpTo('new_bark_town');
    await vi.waitFor(() => expect(rang()).toBe(1));
    expect(h.storyFlags.has('ELM_CALLED_POKERUS')).toBe(true);
  });

  it('a Day-Care level-up keeps the stat experience in the stats and HP', () => {
    const dayCare = new DayCareManager();
    const deposited = mon();
    for (let i = 0; i < 500; i++) gainStatExp(deposited, PokemonFactory.create('snorlax', 50).baseStats);
    deposited.currentHp = 999;
    dayCare.deposit(deposited);
    const slot = dayCare.getSlot(0)!.pokemon;
    const level = slot.level;
    for (let step = 0; step < 5000 && slot.level === level; step++) dayCare.onStepTaken();
    const plain = PokemonFactory.create('cyndaquil', slot.level);
    expect(slot.stats.hp).toBeGreaterThan(plain.stats.hp);
    expect(slot.currentHp).toBe(slot.stats.hp);
  });
});

describe('status display', () => {
  const CASES = [
    ['healthy', undefined, false, false],
    ['infected', 0x21, true, false],
    ['cured', 0x20, false, true],
    ['cured strain 0', 0x00, false, false],
  ] as const;

  beforeEach(() => {
    const { doc } = installMockDomGlobals();
    (MockElement.prototype as any).classList ??= { add() {}, remove() {}, toggle() {}, contains: () => false };
    (MockElement.prototype as any).dataset ??= {};
    resetDefaultContainers(doc);
  });

  it.each(CASES)('party summary: %s', (_name, byte, active, immune) => {
    const ui = new PartyManagementUI('modal-container', [mon(byte)]);
    ui.open();
    const modal = (ui as any).modal;
    modal.querySelector('.party-slot-card').click();
    modal.querySelector('.party-action-summary-btn').click();
    const html = (ui as any).contentEl.children.map((c: any) => c.children.map((k: any) => k.innerHTML).join('')).join('');
    expect(html).toContain('STATUS:');
    expect(html.includes('>PKRS<')).toBe(active);
    expect(html.includes('summary-pokerus-immune')).toBe(immune);
    ui.hide();
  });

  it.each(CASES)('box summary: %s', (_name, byte, active, immune) => {
    const ui = new BoxManagementUI();
    const boxes = new BoxManager();
    boxes.getBox(0)!.pokemon[0] = mon(byte);
    const toast = vi.spyOn(ui as any, 'showToast');
    ui.open([mon()], boxes, {});
    const root = (ui as any).rootElement;
    root.querySelector('.box-slot').click();
    root.querySelector('#box-summary-btn').click();
    const text = String(toast.mock.calls.at(-1)![0]);
    expect(text.includes(' PKRS |')).toBe(active);
    expect(text.includes(' . |')).toBe(immune);
    ui.close();
  });
});
