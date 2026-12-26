/**
 * The user's decisions of 2026-12-26 on docs/extras-to-confirm.md: five extras removed.
 * Real NPC data and the real interaction router; the Victory Road route is walked with the real map data.
 *  - Poké Flute channel only through the Lavender Expansion Card (maps__LavRadioTower1F.asm).
 *  - No extra Strength boulders on Victory Road (the original map has none).
 *  - No "Viridian Trainer House Ace" in the Stadium roster.
 *  - No "pay ¥ per missing coin" offer at the Game Corner prize counter (PC delivery of prizes stays).
 */
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { handleLiberatedDirectorRewards } from '../../src/world/interactions/GoldenrodTakeoverInteractions';
import { GOLDENROD_PRIZE_MONS } from '../../src/world/interactions/GoldenrodExpansionInteractions';
import { STADIUM_CHALLENGERS } from '../../src/battle/StadiumArenaManager';
import { stationAt, type RadioContext } from '../../src/world/radio/radioStations';
import { createNpcsByMap } from '../../src/world/npcData';
import { createHarness } from './playthroughHarness';
import { findPath, place } from './playthroughSteps';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/worldContext';

const RAW = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const DUMMY_MAP = { id: 'x', width: 10, height: 10, warps: [], collisionGrid: [] } as unknown as MapData;

function makeCtx(flags: string[] = []) {
  const dialogues: string[][] = [];
  const toasts: string[] = [];
  const inventory: any = { money: 99999, badges: [], items: {}, balls: {}, berries: {}, tms: [], keyItems: [] };
  const ctx: any = {
    playerName: 'Gold',
    player: { direction: 'UP' },
    getOppositeDirection: () => 'DOWN',
    playerParty: [],
    playerBox: [],
    inventory,
    storyFlags: new Set<string>(flags),
    mapManager: { getCurrentMap: () => null },
    saveCurrentGame: vi.fn(),
    renderMap: vi.fn(),
    openDialogue: (pages: string[], _s?: string, done?: () => void) => { dialogues.push(pages); done?.(); },
    showToast: (m: string) => { toasts.push(m); },
  };
  return { ctx: ctx as NpcInteractionContext, dialogues, toasts, inventory };
}

const radio = (mapId: string, flags: string[]): RadioContext => ({
  mapId, hour: 12, weekday: 1, date: new Date(2026, 0, 1), flags: new Set(flags), badgeCount: 8, caughtSpecies: [],
});

describe('Poké Flute channel comes only from the Lavender Expansion Card', () => {
  it('the original Director gives the card after the Power Plant, with the original closing line', () => {
    const asm = fs.readFileSync(path.join(RAW, 'radio__LavRadioTower1F.asm'), 'utf8');
    expect(asm).toContain('setflag ENGINE_EXPN_CARD');
    expect(asm).toContain('the radio programs');
  });

  const director = createNpcsByMap().lavender_radio_tower_1f.find((n) => n.action === 'LAVENDER_RADIO_TOWER_DIRECTOR')!;

  it('without power restored the Director gives nothing; afterwards the card, and the flute dial then plays', () => {
    const router = createDefaultNpcInteractionRouter();
    const a = makeCtx();
    router.dispatch(director, DUMMY_MAP, a.ctx);
    expect(a.inventory.keyItems).toEqual([]);

    const b = makeCtx(['EVENT_RESTORED_POWER_TO_KANTO']);
    router.dispatch(director, DUMMY_MAP, b.ctx);
    expect(b.inventory.keyItems).toContain('expn-card');
    expect(b.dialogues.flat().join(' ')).toContain('radio programs here in KANTO');
    // The dial reads the same flags the Director set: 20.0 (knob 78) is the Poké Flute in Kanto
    expect(stationAt(78, radio('lavender_town', [...b.ctx.storyFlags]))?.id).toBe('flute');
  });

  it('the Goldenrod Director no longer offers a channel and nothing else unlocks it', () => {
    const { ctx, dialogues, toasts } = makeCtx(['radio_tower_liberated', 'has_radio_card']);
    handleLiberatedDirectorRewards({ id: 'liberated_director_radio_5f', speaker: 'DIRECTOR', pages: [] } as any, DUMMY_MAP, ctx);
    expect([...dialogues.flat(), ...toasts].join('\n')).not.toMatch(/FLUTE|20\.0/i);
    expect(ctx.storyFlags.has('poke_flute_channel_unlocked')).toBe(false);
    expect(ctx.inventory.keyItems).toContain('CLEAR BELL');
    // Radio card alone: no flute station in Kanto or Johto
    for (const map of ['lavender_town', 'goldenrod_city']) {
      expect(stationAt(78, radio(map, [...ctx.storyFlags]))).toBeNull();
    }
  });
});

describe('Victory Road has no extra Strength boulders and stays crossable', () => {
  it('no boulder objects on the map', () => {
    const npcs = createNpcsByMap().victory_road;
    expect(npcs.filter((n) => n.spriteType === 'boulder' || n.action === 'STRENGTH_BOULDER')).toEqual([]);
  });

  it('from the gate door the Route 23 exit is reachable through the stairs (no Strength needed)', () => {
    const h = createHarness();
    const map = h.mapManager.getMap('victory_road')!;
    const exit = map.warps.find((w) => w.targetMapId === 'route_23')!;
    const seen = new Set<string>();
    const queue = [{ x: 9, y: 66 }];
    let reached = false;
    for (let i = 0; i < queue.length && !reached; i++) {
      const cur = queue[i];
      const key = `${cur.x},${cur.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      place(h, 'victory_road', cur.x, cur.y);
      if (findPath(h, (x, y) => x === exit.x && y === exit.y)) { reached = true; break; }
      for (const w of map.warps) {
        if (w.targetMapId !== 'victory_road') continue;
        if (findPath(h, (x, y) => x === w.x && y === w.y)) queue.push({ x: w.targetX, y: w.targetY });
      }
    }
    expect(reached, [...seen].join(' ')).toBe(true);
  });
});

describe('Stadium roster', () => {
  it('has no Viridian Trainer House Ace', () => {
    expect(STADIUM_CHALLENGERS.map((c) => c.id)).not.toContain('stadium_cal');
    expect(STADIUM_CHALLENGERS.some((c) => /Trainer House|CAL/i.test(`${c.title} ${c.name}`))).toBe(false);
    expect(STADIUM_CHALLENGERS.length).toBeGreaterThan(0);
  });
});

describe('Game Corner prize counter: coins only', () => {
  const clerk = createNpcsByMap().goldenrod_game_corner.find((n) => n.action === 'GAME_CORNER_MON_PRIZE')!;

  function run(label: string, coins: number, party: number) {
    const t = makeCtx(['EVENT_GOT_COIN_CASE']);
    t.inventory.items.coins = coins;
    for (let i = 0; i < party; i++) t.ctx.playerParty.push({ speciesId: 'rattata' } as any);
    const asked: string[][] = [];
    const prize = GOLDENROD_PRIZE_MONS.find((p) => p.label === label)!;
    let menu: ((v: string) => void) | undefined;
    (t.ctx as any).openMenuDialogue = (_p: string[], _s: string, _o: unknown, cb: (v: string) => void) => { menu = cb; };
    (t.ctx as any).openChoiceDialogue = (pages: string[], _s: string, cb: (c: string) => void) => { asked.push(pages); cb('YES'); };
    createDefaultNpcInteractionRouter().dispatch(clerk, DUMMY_MAP, t.ctx);
    menu!(prize.speciesId);
    return { t, asked, prize };
  }

  it.each(GOLDENROD_PRIZE_MONS.map((p) => p.label))('%s: short of coins -> "need more coins", no money offer, money untouched', (label) => {
    const { t, asked, prize } = run(label, prize0(label) - 1, 2);
    expect(asked).toEqual([]);
    expect(t.dialogues.flat().join(' ')).toContain('You need more coins');
    expect(t.dialogues.flat().join(' ')).not.toMatch(/¥|instead/);
    expect(t.inventory.money).toBe(99999);
    expect(t.ctx.playerParty.length).toBe(2);
    expect(prize.cost).toBeGreaterThan(0);
  });

  it.each(GOLDENROD_PRIZE_MONS.map((p) => p.label))('%s: with the coins it is bought; a full party sends it to the PC', (label) => {
    const full = run(label, prize0(label), 6);
    expect(full.t.inventory.items.coins).toBe(0);
    expect(full.t.ctx.playerParty.length).toBe(6);
    expect(full.t.ctx.playerBox!.map((m: any) => m.speciesId)).toContain(full.prize.speciesId);
  });
});

function prize0(label: string): number {
  return GOLDENROD_PRIZE_MONS.find((p) => p.label === label)!.cost;
}
