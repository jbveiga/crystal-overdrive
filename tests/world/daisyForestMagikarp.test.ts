/**
 * Forest's trade, Daisy's grooming and Magikarp measuring: KeyZ on the real maps, then clicks on the real HUD.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { getNpcsForMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { FieldObstacleDispatcher } from '../../src/world/interactions/FieldObstacleDispatcher';
import { formatLength, magikarpInches, magikarpLengthOf } from '../../src/world/magikarpLength';
import { OverworldTrainerSightAndTourController } from '../../src/world/OverworldTrainerSightAndTourController';
import { MapManager } from '../../src/world/MapManager';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { OverworldTouchAndKeyController } from '../../src/ui/hud/OverworldTouchAndKeyController';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BattleAudio } from '../../src/audio/BattleAudio';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import type { MapData } from '../../src/types/game';

const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.resolve(__dirname, `../../public/assets/data/maps/${id}.json`), 'utf8'));

/** Faces the NPC from one side, presses Z, and returns handles to drive the real dialogue box. */
function talk(mapId: string, npcId: string, over: Record<string, any> = {}) {
  vi.useFakeTimers();
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const listeners: Array<(e: unknown) => void> = [];
  (globalThis.window as any).addEventListener = (type: string, fn: any) => type === 'keydown' && listeners.push(fn);
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.show();

  const flags: Set<string> = over.storyFlags ?? new Set<string>();
  const map = readMap(mapId);
  const npc = getNpcsForMap(mapId, flags).find((n) => n.id === npcId)!;
  const mapManager = new MapManager();
  mapManager.registerMap(map);
  mapManager.setCurrentMap(mapId);
  const said: string[] = [];
  const ctx: any = {
    playerName: 'GOLD', playerTrainerId: 0, playerParty: [], storyFlags: flags, mapManager,
    getOppositeDirection: () => 'DOWN',
    inventory: { items: {}, keyItems: [], tms: [], badges: [] },
    seenSpecies: new Set<string>(), caughtSpecies: new Set<string>(),
    openDialogue: (p: string[], s?: string, cb?: () => void) => { said.push(...p); hud.openDialogue(p, s, cb); },
    openChoiceDialogue: (p: string[], s: string | undefined, cb: any) => { said.push(...p); hud.openChoiceDialogue(p, s, cb); },
    openMenuDialogue: (p: string[], s: string | undefined, o: any, cb: any) => { said.push(...p); hud.openMenuDialogue(p, s, o, cb); },
    playTradeAnimation: (p: any, cb?: () => void) => hud.playTradeAnimation(p, cb),
    addOverworldItemToInventory: (id: string) => { ctx.inventory.items[id] = (ctx.inventory.items[id] ?? 0) + 1; },
    saveCurrentGame: vi.fn(), showToast: () => {},
    ...over,
  };
  const router = createDefaultNpcInteractionRouter();
  const sides = [['UP', 0, -1], ['DOWN', 0, 1], ['LEFT', -1, 0], ['RIGHT', 1, 0]] as const;
  const people = getNpcsForMap(mapId, flags);
  // Stand on a free walkable tile next to the NPC and face it.
  const [direction, dx, dy] = sides.find(([, sx, sy]) => {
    const x = npc.x - sx, y = npc.y - sy;
    return x >= 0 && y >= 0 && x < map.width && y < map.height &&
      [0, 2].includes(map.collisionGrid[y * map.width + x]) && !people.some((n) => n.x === x && n.y === y);
  })!;
  ctx.player = { x: npc.x - dx, y: npc.y - dy, direction };
  const controller = new OverworldTouchAndKeyController({
    rootElement: {} as HTMLElement, isVisible: () => true, isDialogueOpen: () => false, advanceDialogue: () => {},
    onInteract: () => {
      const target = people.find((n) => n.x === ctx.player.x + dx && n.y === ctx.player.y + dy)!;
      router.dispatch(target, map, ctx);
    },
  } as any);
  (controller as any).setupControls();
  listeners.forEach((fn) => fn({ code: 'KeyZ', key: 'z', repeat: false, preventDefault: () => {} }));

  /** Reads on until the wanted button is up (or, with no id, to the end of the talk). */
  const until = (id?: string) => {
    const choice = (hud as any).choiceController;
    for (let i = 0; i < 60; i++) {
      // The YES/NO buttons exist while hidden, so wait until the choice is actually up.
      if (id && (id.includes('menu') ? choice.menuChoiceActive : choice.choiceActive)) return doc.getElementById(id);
      // Never confirm a choice that the test did not click.
      if (choice.menuChoiceActive || choice.choiceActive) return null;
      hud.advanceDialogue();
      vi.advanceTimersByTime(3000);
    }
    return null;
  };
  const click = (id: string) => {
    const button = until(id);
    expect(button, id).toBeTruthy();
    button!.click();
  };
  return {
    ctx, said, npc,
    yes: () => click('dialogue-choice-yes'),
    no: () => click('dialogue-choice-no'),
    pick: (i: number) => click(`dialogue-menu-option-${i}`),
    finish: () => { until(); },
  };
}

const mon = (species: string, level = 20) => PokemonFactory.create(species, level);
const egg = () => Object.assign(mon('togepi', 5), { isEgg: true });

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Forest's trade (power_plant 5,5)", () => {
  const open = (party = [mon('pikachu')], flags = new Set<string>()) =>
    talk('power_plant', 'power_plant_forest', { playerParty: party, storyFlags: flags });

  it('NO and CANCEL both give the original refusal', () => {
    const a = open();
    a.no();
    a.finish();
    const b = open();
    b.yes();
    b.pick(1);
    b.finish();
    for (const t of [a, b]) {
      expect(t.said.at(-1)).toBe("You don't want to trade? Aww…");
      expect(t.ctx.storyFlags.size).toBe(0);
    }
  });

  it.each([
    ['magneton', () => mon('magneton')],
    ['diglett', () => mon('diglett')],
    ['egg of dugtrio', () => Object.assign(mon('dugtrio'), { isEgg: true })],
  ])('turns down %s', (_name, make) => {
    const t = open([make()]);
    t.yes();
    t.pick(0);
    t.finish();
    expect(t.said.at(-1)).toBe("Huh? That's not DUGTRIO. What a letdown…");
    expect(t.ctx.playerParty).toHaveLength(1);
    expect(t.ctx.storyFlags.size).toBe(0);
  });

  it.each([0, 1, 2])('trades the DUGTRIO in slot %i for MAGGIE, once', (slot) => {
    const party = [mon('pikachu'), mon('rattata')];
    party.splice(slot, 0, mon('dugtrio', 34));
    const flags = new Set<string>();
    const t = open(party, flags);
    t.yes();
    t.pick(slot);
    t.finish();
    expect(t.ctx.playerParty.map((p: any) => p.speciesId)).toEqual(['pikachu', 'rattata', 'magneton']);
    expect(t.ctx.playerParty[2]).toMatchObject({
      nickname: 'MAGGIE', level: 34, heldItem: 'metal-coat', originalTrainer: 'FOREST', otId: '50082',
      ivs: { attack: 18, defense: 12, speed: 12, spAttack: 12 },
    });
    // Original formula at DV 9: floor((base 60 + 9) * 2 * 34 / 100) + 5.
    expect(t.ctx.playerParty[2].stats.attack).toBe(Math.floor(((60 + 9) * 2 * 34) / 100) + 5);
    expect(t.said).toEqual([
      'I collect POKéMON. Do you have DUGTRIO?', 'Want to trade it for my MAGNETON?',
      'Which POKéMON will you trade?', 'OK, connect the Game Link Cable.',
      'GOLD traded DUGTRIO for MAGNETON.', 'Yay! I got myself DUGTRIO! Thanks!',
    ]);
    const again = open(t.ctx.playerParty, flags);
    expect(again.said).toEqual(["Hi, how's my old MAGNETON doing?"]);
  });
});

describe('Daisy (blues_house 2,3)', () => {
  const clock = (hour: number) => ({ getSimulatedHour: () => hour });
  const open = (party: any[], hour = 15, flags = new Set<string>()) =>
    talk('blues_house', 'blues_house_daisy_2_3', { playerParty: party, gameClock: clock(hour), storyFlags: flags });

  it('only greets at the other 23 hours', () => {
    for (let hour = 0; hour < 24; hour++) {
      if (hour === 15) continue;
      const t = open([mon('eevee')], hour);
      expect(t.said, `${hour}h`).toEqual(t.npc.pages);
    }
  });

  it('NO and CANCEL leave the grooming for later', () => {
    const a = open([mon('eevee')]);
    a.no();
    a.finish();
    const b = open([mon('eevee')]);
    b.yes();
    b.pick(1);
    b.finish();
    for (const t of [a, b]) {
      expect(t.said.at(-1)).toBe("DAISY: You don't want to have one groomed? OK, we'll just have tea.");
      expect(t.ctx.storyFlags.size).toBe(0);
    }
  });

  it('cannot groom an EGG', () => {
    const t = open([egg()]);
    t.yes();
    t.pick(0);
    t.finish();
    expect(t.said.at(-1)).toBe("DAISY: Oh, sorry. I honestly can't groom an EGG.");
    expect(t.ctx.storyFlags.size).toBe(0);
  });

  it.each([
    [0, 70, 73], [1, 99, 102], [2, 100, 103], [3, 199, 202], [4, 200, 201], [5, 255, 255],
  ])('grooms slot %i from friendship %i to %i, once a day', (slot, before, after) => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const cry = vi.spyOn(BattleAudio, 'playCry').mockImplementation(() => {});
    const party = ['pikachu', 'rattata', 'eevee', 'pidgey', 'sentret', 'hoothoot'].map((s) => mon(s));
    party.forEach((p) => (p.friendship = before));
    const flags = new Set<string>();
    const t = open(party, 15, flags);
    t.yes();
    t.pick(slot);
    t.finish();
    expect(party.map((p) => p.friendship)).toEqual(party.map((_, i) => (i === slot ? after : before)));
    expect(cry).toHaveBeenCalledWith(party[slot].speciesId);
    expect(t.said).toContain(`${party[slot].speciesId.toUpperCase()} looks content.`);
    expect(open(party, 15, flags).said).toEqual(['DAISY: I always have tea around this time. Come join me.']);
  });

  it('keeps the original 1 in 256 roll that gains nothing', () => {
    vi.spyOn(Math, 'random').mockReturnValue(255 / 256);
    const lead = mon('eevee');
    lead.friendship = 70;
    const t = open([lead]);
    t.yes();
    t.pick(0);
    t.finish();
    expect(lead.friendship).toBe(70);
  });
});

describe('CalcMagikarpLength, hand-worked from the original', () => {
  const rawDir = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
  const parseLengthsTable = (): Array<[number, number]> => {
    const asm = fs.readFileSync(path.join(rawDir, 'data__events__magikarp_lengths.asm'), 'utf8');
    return [...asm.matchAll(/^\s*dwb\s+(\d+)\s*,\s*(\d+)/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  };
  const rotl = (byte: number, by: number) => ((byte << by) | (byte >> (8 - by))) & 0xff;
  const rotr = (byte: number, by: number) => ((byte >> by) | (byte << (8 - by))) & 0xff;
  // Invert bc = rotr(dv, 2) ^ rotr(id, 1) to pick a DV word that yields an exact bc for any trainerId.
  const dvForBc = (bc: number, id: number) =>
    (rotl(((bc >> 8) & 0xff) ^ rotr((id >> 8) & 0xff, 1), 2) << 8) |
    rotl((bc & 0xff) ^ rotr(id & 0xff, 1), 2);
  const originalInchesFromTable = (bc: number, table: Array<[number, number]>): number => {
    const b = (bc >> 8) & 0xff;
    const c = bc & 0xff;
    let mm: number;
    if (b === 0 && c < 10) {
      mm = bc + 190;
    } else {
      let i = 0;
      while (i < table.length && !(b < table[i][0] >> 8)) i++;
      mm = i >= table.length
        ? (bc - table[table.length - 1][0] + 1600) & 0xffff
        : (i + 2) * 100 + (Math.floor(((bc - table[i][0]) & 0xffff) / table[i][1]) & 0xff);
    }
    return Math.floor(((mm * 10) & 0xffff) / 254);
  };

  it.each([
    [0x0000, 0, 7], // bc 0: bc + 190
    [0x0028, 0, 15], // bc 10: first table row that matches underflows (original bug)
    [0x0100, 0, 32], // bc 0x4000
    [0xffff, 0, 63], // past the table
    [0xabcd, 0x1234, originalInchesFromTable(((rotr(0xab, 2) ^ rotr(0x12, 1)) << 8) | (rotr(0xcd, 2) ^ rotr(0x34, 1)), parseLengthsTable())],
    [0x9666, 50082, originalInchesFromTable(((rotr(0x96, 2) ^ rotr(50082 >> 8, 1)) << 8) | (rotr(0x66, 2) ^ rotr(50082 & 0xff, 1)), parseLengthsTable())],
  ])('dvs %i, id %i gives %i inches', (dvs, id, inches) => {
    expect(magikarpInches(dvs, id)).toBe(inches);
  });

  it('matches all 14 rows of data__events__magikarp_lengths.asm plus bc<10 and b=255', () => {
    const table = parseLengthsTable();
    expect(table).toHaveLength(14);
    const sampleBcs = [
      0, 9, 10, 255,
      ...table.map(([t]) => Math.max(0, ((t >> 8) - 1) << 8)),
      0xff00, 0xffff,
    ];
    for (const id of [0, 0x1234, 50082]) {
      for (const bc of sampleBcs) {
        expect(magikarpInches(dvForBc(bc, id), id), `bc=${bc} id=${id}`).toBe(originalInchesFromTable(bc, table));
      }
    }
  });

  it('uses otId over playerTrainerId when present, and hashes uid deterministically when ivs are absent', () => {
    const traded = Object.assign(mon('magikarp'), {
      ivs: { attack: 30, defense: 30, speed: 30, spAttack: 30 },
      otId: '50082',
    });
    expect(magikarpLengthOf(traded, 0)).toBe(magikarpInches(0xffff, 50082));
    expect(magikarpLengthOf(traded, 0)).not.toBe(magikarpInches(0xffff, 0));

    const noIvs = Object.assign(mon('magikarp'), { ivs: undefined, uid: 'karp-fixed-uid' });
    const first = magikarpLengthOf(noIvs, 12345);
    expect(magikarpLengthOf(noIvs, 12345)).toBe(first);
    expect(formatLength(first)).toMatch(/^\d+′\d+″$/);
  });

  it('vendors engine__events__magikarp.asm with CheckMagikarpLength and MagikarpHouseSign', () => {
    const asm = fs.readFileSync(path.join(rawDir, 'engine__events__magikarp.asm'), 'utf8');
    expect(asm).toContain('CheckMagikarpLength:');
    expect(asm).toContain('CalcMagikarpLength:');
    expect(asm).toContain('MagikarpHouseSign:');
  });
});

describe('Magikarp Guru (lake_of_rage_magikarp_house 2,3)', () => {
  const NPC = 'lake_of_rage_magikarp_house_fishing_guru_0';
  const open = (party: any[], flags: Set<string>) =>
    talk('lake_of_rage_magikarp_house', NPC, { playerParty: party, storyFlags: flags });
  const karp = (iv: number) =>
    Object.assign(mon('magikarp'), { ivs: { attack: iv, defense: iv, speed: iv, spAttack: iv } });
  const asked = () => new Set(['EVENT_CLEARED_ROCKET_HIDEOUT', 'EVENT_LAKE_OF_RAGE_ASKED_FOR_MAGIKARP']);

  it('tells the history, then the men in black, then asks once the hideout is cleared', () => {
    const flags = new Set<string>();
    expect(open([], flags).said[0]).toBe('LAKE OF RAGE is actually a crater made by rampaging GYARADOS.');
    expect(open([], flags).said[0]).toBe("The LAKE hasn't been normal since those men wearing black arrived.");
    flags.add('EVENT_CLEARED_ROCKET_HIDEOUT');
    expect(open([karp(15)], flags).said[0]).toBe('LAKE OF RAGE is back to normal. The MAGIKARP have returned.');
    expect(flags.has('EVENT_LAKE_OF_RAGE_ASKED_FOR_MAGIKARP')).toBe(true);
    expect(open([mon('pikachu')], flags).said[0]).toBe('LAKE OF RAGE is back to normal. The MAGIKARP have returned.');
  });

  it('answers backing out and a wrong POKéMON', () => {
    const party = [karp(15), mon('gyarados')];
    const a = open(party, asked());
    a.pick(2);
    a.finish();
    expect(a.said.at(-1)).toBe("Oh… So you didn't get one good enough to show me? Maybe next time.");
    const b = open(party, asked());
    b.pick(1);
    b.finish();
    expect(b.said.at(-1)).toBe("What? That's not a MAGIKARP!");
  });

  it('gives an ELIXIR only for beating the record, and the sign shows it', () => {
    const flags = asked();
    const lake = readMap('lake_of_rage');
    const sign = () => {
      const said: string[] = [];
      const ctx: any = {
        playerName: 'GOLD', storyFlags: flags,
        mapManager: { checkBgEvent: (x: number, y: number) => lake.bgEvents!.find((b: any) => b.x === x && b.y === y) },
        openDialogue: (p: string[]) => said.push(...p),
      };
      FieldObstacleDispatcher.handleFieldAndBgInteraction(ctx, lake, 25, 31);
      return said;
    };
    expect(sign().slice(1)).toEqual(['CURRENT RECORD', '3′6″ caught by RALPH']);

    const short = open([karp(0)], flags); // DVs 0: 0′7″
    short.pick(0);
    short.finish();
    expect(short.said).toContain('…Hm, it measures 0′7″.');
    expect(short.ctx.inventory.items).toEqual({});

    const long = open([karp(31)], flags); // DVs 15
    // The bag's own item function, not the helper's stand-in.
    long.ctx.addOverworldItemToInventory = (id: string) =>
      OverworldTrainerSightAndTourController.addOverworldItemToInventory(id, long.ctx.inventory, flags, {} as any);
    long.pick(0);
    long.finish();
    expect(long.said).toContain('…Hm, it measures 5′3″.');
    expect(long.ctx.inventory.items).toEqual({ elixer: 1 });
    expect(sign().slice(1)).toEqual(['CURRENT RECORD', '5′3″ caught by GOLD']);

    const tie = open([karp(31)], flags);
    tie.pick(0);
    tie.finish();
    expect(tie.ctx.inventory.items).toEqual({});

    flags.delete('EVENT_CLEARED_ROCKET_HIDEOUT');
    expect(sign()).toEqual(["FISHING GURU'S HOUSE"]);
  });
});
