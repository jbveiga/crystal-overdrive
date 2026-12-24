/**
 * Radio Tower Lucky Number Show (engine/events/lucky_number.asm, maps/RadioTower1F.asm) and the
 * Viridian Trainer House daily battle (maps/TrainerHouseB1F.asm), driven by real key presses.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { OverworldTickerCoordinator } from '../../src/world/OverworldTickerCoordinator';
import { BoxManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { ENTER, EXIT } from '../../src/world/interactions/TrainerHouseInteractions';
import { GridPhysics } from '../../src/world/GridPhysics';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const root = path.resolve(__dirname, '../..');
const readMap = (id: string) => JSON.parse(fs.readFileSync(path.join(root, `public/assets/data/maps/${id}.json`), 'utf8'));
const asm = (file: string) => fs.readFileSync(path.join(root, 'scripts/pokecrystal_raw', file.replace(/\//g, '__')), 'utf8');
const RADIO = readMap('radio_tower_1f');
const HOUSE = readMap('trainer_house_b1f');

const LUCKY = 12345;
/** 2026-12-24 is a Thursday. */
const THURSDAY = new Date(2026, 11, 24, 12);

function setupHud(onInteract?: () => void) {
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const listeners: Record<string, Array<(e: unknown) => void>> = {};
  vi.stubGlobal('window', {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] ??= []).push(fn),
    removeEventListener: () => {},
  });
  const hud = new OverworldHUD('overworld-hud-container', { onInteract });
  hud.show();
  const key = (code: string, type: 'keydown' | 'keyup' = 'keydown') =>
    [...(listeners[type] ?? [])].forEach((fn) => fn({ code, key: code === 'KeyZ' ? 'z' : code, repeat: false, preventDefault() {}, stopPropagation() {} }));
  const shown = (id: string) => doc.getElementById(id)?.style.display === 'flex';
  return { doc, hud, key, shown };
}

interface Mon { id?: number; species?: string; egg?: boolean }
const make = ({ id, species = 'rattata', egg }: Mon) => {
  const mon = PokemonFactory.create(species, 5);
  if (id !== undefined) mon.otId = String(id);
  if (egg) mon.isEgg = true;
  return mon;
};

function radio(opts: { party?: Mon[]; boxes?: Array<[number, Mon]>; currentBox?: number; playerId?: number } = {}) {
  // Z with no dialogue open: the across-counter lookup of main.ts handleInteract, then the real router.
  const { hud, key } = setupHud(() => {
    const x = ctx.player.x, y = ctx.player.y + 2;
    if (ctx.player.direction === 'DOWN' && man.talkAcrossCounter && man.x === x && man.y === y) router.dispatch(man, RADIO, ctx);
  });
  const boxManager = new BoxManager();
  for (const [box, mon] of opts.boxes ?? []) boxManager.deposit(make(mon), box);
  if (opts.currentBox !== undefined) boxManager.changeBox(opts.currentBox);
  const said: string[] = [];
  const ctx: any = {
    playerName: 'GOLD', playerTrainerId: opts.playerId ?? 40000,
    playerParty: (opts.party ?? []).map(make), boxManager,
    player: { x: 8, y: 4, direction: 'DOWN' }, getOppositeDirection: () => 'UP',
    inventory: { money: 0, items: {}, balls: {}, keyItems: [], tms: [] },
    storyFlags: new Set<string>(),
    gameClock: { getDayOfWeek: () => new Date().getDay() },
    openDialogue: (p: string[], s?: string, cb?: () => void) => { said.push(...p); hud.openDialogue(p, s, cb); },
    addOverworldItemToInventory: (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, ctx.inventory, ctx.storyFlags, { checkStoryFlags() {} } as any),
    showToast: () => {}, saveCurrentGame: vi.fn(),
  };
  const man = createNpcsByMap()['radio_tower_1f'].find((n) => n.id === 'origciv_radio_lucky_number_man')!;
  expect([man.x, man.y, man.talkAcrossCounter]).toEqual([8, 6, true]);
  expect(RADIO.collisionGrid[4 * RADIO.width + 8], 'the player stands before the counter').toBe(0);
  const router = createDefaultNpcInteractionRouter();
  /** A real Z press facing the man, then Z until every page is closed. */
  const talk = () => {
    said.length = 0;
    key('KeyZ');
    expect(hud.isDialogueOpen()).toBe(true);
    for (let i = 0; i < 60 && hud.isDialogueOpen(); i++) key('KeyZ');
    expect(hud.isDialogueOpen()).toBe(false);
    return said.join(' ').replace(/\s+/g, ' ');
  };
  return { ctx, talk };
}

/** Fixes the clock and makes the week's number LUCKY. */
function at(date: Date, random = (LUCKY + 0.5) / 65536) {
  vi.useFakeTimers();
  vi.setSystemTime(date);
  vi.spyOn(Math, 'random').mockReturnValue(random);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Radio Tower Lucky Number Show', () => {
  const TIERS = [
    { digits: 5, id: 12345, prize: 'master-ball', text: 'You have won a MASTER BALL!' },
    { digits: 4, id: 2345, prize: 'exp-share', text: 'an EXP. SHARE!' },
    { digits: 3, id: 99345, prize: 'exp-share', text: 'an EXP. SHARE!' },
    { digits: 2, id: 99945, prize: 'pp-up', text: 'a PP UP.' },
    { digits: 1, id: 99995, prize: null, text: 'none of your ID numbers match' },
    { digits: 0, id: 12340, prize: null, text: 'none of your ID numbers match' },
  ];

  it.each(TIERS)('$digits matching digits (ID $id) gives $prize, once a week', ({ id, prize, text }) => {
    at(THURSDAY);
    const t = radio({ party: [{ id }] });
    const held = () => ({ ...t.ctx.inventory.items, ...t.ctx.inventory.balls });
    const first = t.talk();
    expect(first).toContain("This week's ID number is 12345.");
    expect(first).toContain(text);
    expect(held()).toEqual(prize ? { [prize]: 1 } : {});
    expect(t.ctx.saveCurrentGame).toHaveBeenCalled();
    const second = t.talk();
    if (prize) {
      expect(second).toContain('Please come back next week');
      expect(second).not.toContain("This week's ID");
      expect(held()).toEqual({ [prize]: 1 });
    } else {
      expect(second).toContain(text);
    }
  });

  it('pads both numbers with zeros, and uses the player ID for Pokémon with no OT number', () => {
    at(THURSDAY, 45.5 / 65536);
    const said = radio({ party: [{}], playerId: 45 }).talk();
    expect(said).toContain('ID number is 00045.');
    expect(said).toContain('perfect match');
  });

  it.each([
    ['RANDY', 1001], ['KIRK', 518], ['TIM', 29189], ['EMY', 283],
  ] as const)('counts the OT number of %s (%i), not the player ID', (ot, id) => {
    at(THURSDAY, (id + 0.5) / 65536);
    const t = radio({ party: [{}] });
    t.ctx.playerParty[0].originalTrainer = ot;
    expect(t.talk()).toContain('perfect match');
  });

  it('names the species and says party or PC BOX; eggs never count', () => {
    at(THURSDAY);
    expect(radio({ party: [{ id: LUCKY, species: 'pidgey' }] }).talk()).toContain('of PIDGEY in your party.');
    expect(radio({ party: [{ id: 1 }], boxes: [[9, { id: LUCKY, species: 'abra' }]] }).talk()).toContain('of ABRA in your PC BOX.');
    const egg = radio({ party: [{ id: LUCKY, egg: true }], boxes: [[0, { id: LUCKY, egg: true }], [3, { id: LUCKY, egg: true }]] }).talk();
    expect(egg).toContain('none of your ID numbers match');
    expect(egg).not.toContain('Congratulations');
  });

  it('keeps the best match, and on a tie the party, then the open box, then the others', () => {
    at(THURSDAY);
    const better = radio({ party: [{ id: 99945, species: 'pidgey' }], boxes: [[5, { id: LUCKY, species: 'abra' }]] });
    expect(better.talk()).toContain('of ABRA in your PC BOX.');
    expect(better.ctx.inventory.balls['master-ball']).toBe(1);
    expect(radio({ party: [{ id: LUCKY, species: 'pidgey' }], boxes: [[0, { id: LUCKY, species: 'abra' }]] }).talk())
      .toContain('of PIDGEY in your party.');
    expect(radio({ currentBox: 7, boxes: [[0, { id: LUCKY, species: 'abra' }], [7, { id: LUCKY, species: 'eevee' }]] }).talk())
      .toContain('of EEVEE in your PC BOX.');
  });

  it.each([['master-ball', 'balls', LUCKY], ['exp-share', 'items', 99345], ['pp-up', 'items', 99945]] as const)(
    'a full %s stack keeps the prize for later the same week', (item, pocket, id) => {
      at(THURSDAY);
      const t = radio({ party: [{ id }] });
      t.ctx.inventory[pocket][item] = 99;
      expect(t.talk()).toContain("You've got no room for your prize.");
      expect(t.ctx.inventory[pocket][item]).toBe(99);
      t.ctx.inventory[pocket][item] = 0;
      t.talk();
      expect(t.ctx.inventory[pocket][item]).toBe(1);
    });

  // December 2026: [day the show is first heard, day of the next Friday].
  it.each([
    ['Sunday', 20, 25], ['Monday', 21, 25], ['Tuesday', 22, 25], ['Wednesday', 23, 25],
    ['Thursday', 24, 25], ['Friday', 25, 32], ['Saturday', 26, 32],
  ] as const)('a show started on %s keeps its number until the next Friday', (_day, start, friday) => {
    at(new Date(2026, 11, start, 12));
    const t = radio({ party: [{ id: LUCKY }] });
    expect(t.talk()).toContain('perfect match');
    vi.setSystemTime(new Date(2026, 11, friday - 1, 23));
    vi.mocked(Math.random).mockReturnValue(7.5 / 65536);
    expect(t.talk()).toContain('Please come back next week');
    vi.setSystemTime(new Date(2026, 11, friday, 1));
    expect(t.talk()).toContain("This week's ID number is 00007.");
  });
});

/** The player on B1F, stepping onto the trigger tile through the real overworld tick. */
function house(flags = new Set<string>()) {
  const { doc, hud, key, shown } = setupHud();
  const said: string[] = [];
  const open = hud.openDialogue.bind(hud);
  // openChoiceDialogue goes through openDialogue, so this records the questions too.
  vi.spyOn(hud, 'openDialogue').mockImplementation((...args) => { said.push(...args[0]); open(...args); });
  let locked = false;
  const battles: any[] = [];
  const player: any = { id: 'player', isPlayer: true, x: 8, y: 3, targetX: 8, targetY: 3, renderX: 8, renderY: 3, direction: 'LEFT', isMoving: false, progress: 0 };
  const ctx: any = {
    getGameState: () => 'OVERWORLD',
    isCutsceneLocked: () => locked,
    setCutsceneLocked: (v: boolean) => { locked = v; },
    isDialogueOpen: () => hud.isDialogueOpen(), isMenuOpen: () => false, isAnyModalOpen: () => false,
    player, npcsByMap: {}, playerParty: [], seenSpecies: new Set(), defeatedTrainers: new Set(), storyFlags: flags,
    mapManager: {
      getCurrentMap: () => HOUSE, isCurrentMapOutdoor: () => false, checkWarp: () => undefined,
      isWalkable: () => true, isWalkableInBounds: (x: number, y: number) => HOUSE.collisionGrid[y * HOUSE.width + x] === 0,
      getTileType: () => 0, decrementRepelStep: () => ({ expiredJustNow: false }),
    },
    gameClock: { playerSpeed: 1, tick: () => ({ dtWorld: 0.016, dtPlayer: 0.016 }), getTimeOfDay: () => 'DAY' },
    overworldHUD: hud,
    overworldItemManager: { isSolidObstacle: () => false },
    overworldRenderer: { updateAmbientLighting() {}, spawnGrassRustle() {} },
    itemfinderHUD: { isActive: () => false },
    dayCareManager: { onStepTaken: () => 0 },
    addPlayTimeDelta() {}, saveCurrentGame: vi.fn(), handleMapTransition() {}, executeWarpTransition: async () => {},
    getActiveMapNpcs: () => [], populateWorldNpcs: () => [],
    triggerBattle: async (mon: any, options: any) => { battles.push({ mon, options, locked, at: [player.x, player.y] }); },
  };
  /** Holds the left arrow from (8, 3) while the overworld ticks, until the step onto (7, 3) lands. */
  const stepOn = () => {
    Object.assign(player, { x: 8, y: 3, targetX: 8, targetY: 3, direction: 'LEFT', isMoving: false, progress: 0 });
    key('ArrowLeft');
    for (let i = 0; i < 200 && player.x !== 7; i++) OverworldTickerCoordinator.updateOverworldTick(0.016, ctx);
    key('ArrowLeft', 'keyup');
  };
  /** Presses Z through pages and waits out walks until the script stops. */
  const finish = async () => {
    for (let i = 0; i < 80; i++) {
      if (hud.isDialogueOpen()) key('KeyZ');
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(locked).toBe(false);
    expect(hud.isDialogueOpen()).toBe(false);
  };
  const answer = async (yes: boolean) => {
    for (let i = 0; i < 20 && !shown('dialogue-choice-box'); i++) key('KeyZ');
    doc.getElementById(yes ? 'dialogue-choice-yes' : 'dialogue-choice-no')!.click();
    await finish();
  };
  return { ctx, player, said, battles, stepOn, answer, finish };
}

describe('Viridian Trainer House', () => {
  it('uses the trigger tile of the original, and both walks stay on free floor', () => {
    expect(asm('maps/TrainerHouseB1F.asm')).toContain('coord_event  7,  3, SCENE_TRAINERHOUSEB1F_ASK_BATTLE');
    for (const [steps, start] of [[ENTER, [7, 3]], [EXIT, [3, 11]]] as const) {
      let [x, y]: number[] = start;
      for (const dir of steps) {
        const { dx, dy } = GridPhysics.getDirectionDelta(dir);
        [x, y] = [x + dx, y + dy];
        expect(HOUSE.collisionGrid[y * HOUSE.width + x], `${x},${y}`).toBe(0);
        expect(['7,1', '6,11']).not.toContain(`${x},${y}`);
      }
    }
  });

  it('YES walks in, battles CAL with the CAL3 party, and walks out after a win', async () => {
    vi.useFakeTimers();
    const t = house();
    t.stepOn();
    await t.answer(true);
    expect(t.said).toContain('CAL is your opponent today.');
    expect(t.battles).toHaveLength(1);
    const [battle] = t.battles;
    const cal3 = [...asm('data/trainers/parties.asm').split('; CAL (3)')[1].split('db -1')[0].matchAll(/db (\d+), (\w+)/g)]
      .map((m) => [m[2].toLowerCase(), Number(m[1])]);
    expect(battle.options.trainerTeam.map((p: any) => [p.speciesId, p.level])).toEqual(cal3);
    expect(battle.options).toMatchObject({ isTrainer: true, trainerName: 'CAL' });
    expect([battle.at, battle.locked, t.player.direction]).toEqual([[3, 11], false, 'RIGHT']);
    battle.options.onVictory();
    await t.finish();
    expect(t.said).toContain('I lost…\nDarn…');
    expect([t.player.x, t.player.y]).toEqual([8, 3]);
  });

  it('NO turns the player back and leaves the day open', async () => {
    vi.useFakeTimers();
    const t = house();
    t.stepOn();
    await t.answer(false);
    expect(t.said.join(' ').replace(/\s+/g, ' ')).toContain('be battling are allowed to go in');
    expect([t.player.x, t.player.y, t.player.direction]).toEqual([8, 3, 'LEFT']);
    expect(t.battles).toHaveLength(0);
    t.said.length = 0;
    t.stepOn();
    expect(t.said.join(' ')).toContain('TRAINING HALL');
  });

  it('refuses a second battle the same day, even after a loss, and allows one the next day', async () => {
    at(THURSDAY);
    const t = house();
    t.stepOn();
    await t.answer(true);
    expect(t.battles).toHaveLength(1);
    // A saved game carries only the flags: a fresh session with them is refused too.
    const again = house(new Set(t.ctx.storyFlags));
    again.stepOn();
    await again.finish();
    expect(again.said.join(' ').replace(/\s+/g, ' ')).toContain('second time today');
    expect([again.player.x, again.battles.length]).toEqual([8, 0]);
    vi.setSystemTime(new Date(2026, 11, 25, 0, 1));
    again.stepOn();
    await again.answer(true);
    expect(again.battles).toHaveLength(1);
  });

  it('does not restart while a scripted walk crosses the trigger tile', () => {
    const t = house();
    t.ctx.setCutsceneLocked(true);
    t.stepOn();
    expect(t.said).toEqual([]);
  });
});
