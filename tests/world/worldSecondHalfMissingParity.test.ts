/**
 * Parity tests for the 5 fixes from the second half of "World, Maps, NPCs & Puzzles"
 * MISSING rows in docs/open-items-triage.md. Reads original sources from scripts/pokecrystal_raw/.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData } from '../../src/types/map';
import { createNpcsByMap } from '../../src/world/npcData';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcStoryVisibility';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { luckyIdOf } from '../../src/world/luckyNumber';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const ROOT = path.resolve(__dirname, '../..');
const readRaw = (file: string) => fs.readFileSync(path.join(ROOT, 'scripts/pokecrystal_raw', file), 'utf8');
const readMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(ROOT, `public/assets/data/maps/${id}.json`), 'utf8')) as MapData;

function parseAllOriginalTrades(): Array<{ otName: string; otId: number; nickname: string }> {
  const asm = readRaw('data__events__npc_trades.asm');
  const trades: Array<{ otName: string; otId: number; nickname: string }> = [];
  for (const m of asm.matchAll(/npctrade\s+\w+,\s*\w+,\s*\w+,\s*"([^"]+)",\s*\$[0-9A-F]+,\s*\$[0-9A-F]+,\s*\w+,\s*(\d+),\s*"([^"]+)"/gi)) {
    trades.push({ nickname: m[1], otId: Number(m[2]), otName: m[3] });
  }
  return trades;
}

function parseMukMovesUpTo(level: number): string[] {
  const asm = readRaw('data__pokemon__evos_attacks.asm');
  const block = asm.match(/MukEvosAttacks:[\s\S]*?db 0 ; no more level-up moves/);
  if (!block) throw new Error('MukEvosAttacks not found');
  const moves: Array<{ lvl: number; move: string }> = [];
  for (const m of block[0].matchAll(/^\s*db\s+(\d+),\s+([A-Z0-9_]+)/gm)) {
    const lvl = Number(m[1]);
    if (lvl <= level) moves.push({ lvl, move: m[2].toLowerCase().replace(/_/g, '') });
  }
  const seen = new Set<string>();
  return moves
    .filter((entry) => {
      if (seen.has(entry.move)) return false;
      seen.add(entry.move);
      return true;
    })
    .map((entry) => entry.move);
}

function setupHud() {
  const { doc } = installMockDomGlobals();
  resetDefaultContainers(doc);
  const hud = new OverworldHUD('overworld-hud-container', {});
  hud.show();
  return { doc, hud };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('World second-half MISSING parity fixes', () => {
  it.each([
    {
      trainerId: 'takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_11',
      level: 23,
    },
    {
      trainerId: 'takeover_goldenrod_underground_switch_room_entrances_grunt_gruntm_25',
      level: 24,
    },
  ])('gives Switch Room $trainerId Muk (Lv. $level) all original level-up moves including Minimize', ({ trainerId, level }) => {
    const expected = parseMukMovesUpTo(level);
    expect(expected).toEqual(['poisongas', 'pound', 'harden', 'minimize']);

    const npcs = createNpcsByMap().goldenrod_underground_switch_room_entrances;
    const npc = npcs.find((n) => n.id === trainerId)!;
    expect(npc).toBeDefined();
    const mukEntries = (npc.trainerTeam ?? []).filter((m) => m.speciesId === 'muk' && m.level === level);
    expect(mukEntries.length).toBeGreaterThan(0);
    for (const mon of mukEntries) {
      expect(mon.moves).toEqual(expected);
    }
    if (npc.trainerPokemon?.speciesId === 'muk') {
      expect(npc.trainerPokemon.moves).toEqual(expected);
    }
  });

  it('places Radio Tower 2F stair-blocking Black Belt at (0,1) matching original asm and story gating', () => {
    const asm = readRaw('maps__RadioTower2F.asm');
    expect(asm).toMatch(/object_event\s+0,\s+1,\s+SPRITE_BLACK_BELT[\s\S]{0,120}RadioTower2FBlackBelt1Script,\s+EVENT_RADIO_TOWER_BLACKBELT_BLOCKS_STAIRS/);

    const stdAsm = readRaw('engine__events__std_scripts.asm');
    expect(stdAsm).toContain('setevent EVENT_RADIO_TOWER_BLACKBELT_BLOCKS_STAIRS');

    const map = readMap('radio_tower_2f');
    const npc = createNpcsByMap().radio_tower_2f.find((n) => n.id === 'radio_tower_2f_black_belt_blocks_stairs')!;
    expect(npc).toBeDefined();
    expect([npc.x, npc.y, npc.direction]).toEqual([0, 1, 'DOWN']);
    expect(map.collisionGrid[npc.y * map.width + npc.x]).toBe(0);

    // Visible before takeover, hidden during takeover and after liberation.
    expect(isNpcActiveForStoryFlags(npc.id, new Set())).toBe(true);
    expect(isNpcActiveForStoryFlags(npc.id, new Set(['pryce_defeated']))).toBe(false);
    expect(isNpcActiveForStoryFlags(npc.id, new Set(['pryce_defeated', 'radio_tower_liberated']))).toBe(false);
    expect(isNpcActiveForStoryFlags(npc.id, new Set(['radio_tower_liberated']))).toBe(false);

    // Real HUD dialogue rendering through router
    vi.useFakeTimers();
    const { doc, hud } = setupHud();
    const ctx: any = {
      playerName: 'GOLD',
      player: { x: 0, y: 2, direction: 'UP' },
      getOppositeDirection: () => 'DOWN',
      storyFlags: new Set<string>(),
      defeatedTrainers: new Set<string>(),
      openDialogue: (pages: string[], speaker?: string, cb?: () => void) => hud.openDialogue(pages, speaker, cb),
      showToast: () => {},
      saveCurrentGame: vi.fn(),
    };
    const router = createDefaultNpcInteractionRouter();
    expect(router.dispatch(npc, map, ctx)).toBe(true);
    hud.advanceDialogue();
    expect(doc.getElementById('dialogue-text')!.innerText).toBe('Sorry. Authorized personnel only beyond this point.');
  });

  it('resolves all 7 original NPC trade OT IDs for Lucky Number when otId is missing', () => {
    const trades = parseAllOriginalTrades();
    expect(trades).toHaveLength(7);

    for (const trade of trades) {
      const mon = PokemonFactory.create('rattata', 5);
      mon.originalTrainer = trade.otName;
      delete mon.otId;
      expect(luckyIdOf(mon, 'GOLD', 40000), `${trade.nickname} (${trade.otName})`).toBe(trade.otId);
    }
  });

  it('stamps original OT ID on Shuckie (518) and Kenya (1001) when received through NPC interactions', () => {
    const shuckleAsm = readRaw('engine__events__shuckle.asm');
    expect(shuckleAsm).toMatch(/DEF MANIA_OT_ID EQU 00518/);

    const router = createDefaultNpcInteractionRouter();
    const baseCtx = (flags: string[] = []): any => ({
      playerName: 'GOLD',
      playerParty: [],
      playerBox: [],
      seenSpecies: new Set<string>(),
      caughtSpecies: new Set<string>(),
      inventory: { money: 0, badges: [], items: {}, balls: {}, keyItems: [], tms: [], berries: {} },
      storyFlags: new Set<string>(flags),
      defeatedTrainers: new Set<string>(),
      player: { x: 2, y: 4, direction: 'UP' },
      getOppositeDirection: () => 'DOWN',
      openDialogue: (_pages: string[], _speaker?: string, cb?: () => void) => cb?.(),
      openChoiceDialogue: (_pages: string[], _speaker: string | undefined, cb: (c: 'YES' | 'NO') => void) => cb('YES'),
      showToast: () => {},
      saveCurrentGame: vi.fn(),
    });

    const shuckieMap = readMap('manias_house');
    const kirkNpc = createNpcsByMap().manias_house.find((n) => n.action === 'MANIA_SHUCKLE_EVENT')!;
    const shuckieCtx = baseCtx();
    expect(router.dispatch(kirkNpc, shuckieMap, shuckieCtx)).toBe(true);
    expect(shuckieCtx.playerParty[0].nickname).toBe('SHUCKIE');
    expect(shuckieCtx.playerParty[0].originalTrainer).toBe('KIRK');
    expect(shuckieCtx.playerParty[0].otId).toBe('518');

    const gateMap = readMap('route_35_goldenrod_gate');
    const randyNpc = createNpcsByMap().route_35_goldenrod_gate.find((n) => n.action === 'OFFICER_RANDY_KENYA')!;
    const kenyaCtx = baseCtx();
    expect(router.dispatch(randyNpc, gateMap, kenyaCtx)).toBe(true);
    expect(kenyaCtx.playerParty[0].nickname).toBe('KENYA');
    expect(kenyaCtx.playerParty[0].originalTrainer).toBe('RANDY');
    expect(kenyaCtx.playerParty[0].otId).toBe('1001');
  });
});
