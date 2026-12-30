import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { createGoldenrodTakeoverInteractions } from '../../src/world/interactions/GoldenrodTakeoverInteractions';
import { handleMahoganyExecutiveAriana } from '../../src/world/interactions/MahoganyRocketHideoutInteractions';
import { handleVictoryRoadStep } from '../../src/world/interactions/VictoryRoadInteractions';
import type { MapData } from '../../src/types/game';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

const FACING_BY_MOVEDATA: Record<string, string> = {
  SPRITEMOVEDATA_STANDING_UP: 'UP',
  SPRITEMOVEDATA_STANDING_DOWN: 'DOWN',
  SPRITEMOVEDATA_STANDING_LEFT: 'LEFT',
  SPRITEMOVEDATA_STANDING_RIGHT: 'RIGHT',
};

interface RawObjectEvent {
  x: number;
  y: number;
  sprite: string;
  moveData: string;
  script: string;
  eventFlag: string;
}

function parseObjectEvents(asmFile: string): RawObjectEvent[] {
  const text = fs.readFileSync(path.join(RAW_DIR, asmFile), 'utf8');
  const out: RawObjectEvent[] = [];
  const re = /^\s*object_event\s+(\d+),\s*(\d+),\s*(\w+),\s*(\w+),\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*(\w+),\s*(\w+)/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({
      x: Number(m[1]),
      y: Number(m[2]),
      sprite: m[3],
      moveData: m[4],
      script: m[5],
      eventFlag: m[6],
    });
  }
  return out;
}

function isTargetCharacter(npc: any): boolean {
  const id = String(npc.id || '').toLowerCase();
  const speaker = String(npc.speaker || '').toLowerCase();
  if (id === 'silver_cave_room_3_red_0') return false; // Trainer Red reuses silver sprite
  return (
    npc.spriteType === 'silver' ||
    id.includes('ariana') ||
    id.includes('archer') ||
    /\b(silver|ariana|archer)\b/.test(speaker)
  );
}

const EXPECTED_SOURCE: Record<
  string,
  { mapId: string; asm: string; sprite: string; eventFlag: string }
> = {
  nbt_rival: {
    mapId: 'new_bark_town',
    asm: 'maps__NewBarkTown.asm',
    sprite: 'SPRITE_RIVAL',
    eventFlag: 'EVENT_RIVAL_NEW_BARK_TOWN',
  },
  silver_burned: {
    mapId: 'burned_tower_1f',
    asm: 'maps__BurnedTower1F.asm',
    sprite: 'SPRITE_RIVAL',
    eventFlag: 'EVENT_RIVAL_BURNED_TOWER',
  },
  executive_ariana_radio_3f: {
    mapId: 'radio_tower_5f',
    asm: 'maps__RadioTower5F.asm',
    sprite: 'SPRITE_ROCKET_GIRL',
    eventFlag: 'EVENT_RADIO_TOWER_ROCKET_TAKEOVER',
  },
  archer_radio_3f: {
    mapId: 'radio_tower_5f',
    asm: 'maps__RadioTower5F.asm',
    sprite: 'SPRITE_ROCKET',
    eventFlag: 'EVENT_RADIO_TOWER_ROCKET_TAKEOVER',
  },
  team_rocket_base_b2f_ariana: {
    mapId: 'team_rocket_base_b2f',
    asm: 'maps__TeamRocketBaseB2F.asm',
    sprite: 'SPRITE_ROCKET_GIRL',
    eventFlag: 'EVENT_TEAM_ROCKET_BASE_B2F_EXECUTIVE',
  },
  victory_road_rival: {
    mapId: 'victory_road',
    asm: 'maps__VictoryRoad.asm',
    sprite: 'SPRITE_RIVAL',
    eventFlag: 'EVENT_RIVAL_VICTORY_ROAD',
  },
};

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${id}.json`), 'utf8'));

describe('Rival Silver, Executive Ariana, and Executive Archer canonical placement', () => {
  const npcsByMap = createNpcsByMap();

  const found: Array<{ mapId: string; npc: any }> = [];
  for (const [mapId, list] of Object.entries(npcsByMap)) {
    for (const npc of list) {
      if (isTargetCharacter(npc)) found.push({ mapId, npc });
    }
  }

  it('every Silver, Ariana, and Archer map object in our data matches the original object_event tile, sprite, and facing', () => {
    expect(found.map((f) => f.npc.id).sort()).toEqual(Object.keys(EXPECTED_SOURCE).sort());

    for (const { mapId, npc } of found) {
      const spec = EXPECTED_SOURCE[npc.id];
      expect(spec, `unexpected NPC ${npc.id} on ${mapId}`).toBeDefined();
      expect(mapId, `${npc.id} map`).toBe(spec.mapId);

      const objs = parseObjectEvents(spec.asm);
      const match = objs.find(
        (o) =>
          o.x === npc.x &&
          o.y === npc.y &&
          o.sprite === spec.sprite &&
          o.eventFlag === spec.eventFlag
      );
      expect(
        match,
        `${npc.id} on ${mapId} (${npc.x},${npc.y} ${npc.direction}) did not match ${spec.asm}`
      ).toBeDefined();

      const expectedFacing = FACING_BY_MOVEDATA[match!.moveData];
      if (expectedFacing) {
        expect(npc.direction, `${npc.id} facing`).toBe(expectedFacing);
      }

      const map = loadMap(mapId);
      expect([0, 2]).toContain(map.collisionGrid[npc.y * map.width + npc.x]);
      expect(map.warps.some((w) => w.x === npc.x && w.y === npc.y)).toBe(false);
    }
  });

  it('Radio Tower 2F and 3F contain no Silver, Ariana, or Archer objects', () => {
    expect(found.filter((f) => f.mapId === 'radio_tower_2f')).toEqual([]);
    expect(found.filter((f) => f.mapId === 'radio_tower_3f')).toEqual([]);
  });

  it('moved Radio Tower 5F Ariana and Archer complete the takeover and grant the Clear Bell', () => {
    const flags = new Set(['pryce_defeated', 'card_key_obtained', 'EVENT_USED_CARD_KEY']);
    const defeatedTrainers = new Set<string>();
    const items: string[] = [];
    const handlers = createGoldenrodTakeoverInteractions();
    const ariana = npcsByMap.radio_tower_5f.find((n) => n.id === 'executive_ariana_radio_3f')!;
    const archer = npcsByMap.radio_tower_5f.find((n) => n.id === 'archer_radio_3f')!;

    expect(isNpcActiveForStoryFlags(ariana.id, flags)).toBe(true);
    expect(isNpcActiveForStoryFlags(archer.id, flags)).toBe(true);

    const ctx: any = {
      storyFlags: flags,
      defeatedTrainers,
      playerName: 'GOLD',
      mapManager: { getCurrentMap: () => loadMap('radio_tower_5f') },
      openDialogue: (_p: string[], _s?: string, cb?: () => void) => cb?.(),
      showToast: () => {},
      saveCurrentGame: () => {},
      addOverworldItemToInventory: (id: string) => items.push(id),
      triggerBattle: (_p: any, opts: any) => opts.onVictory?.(),
    };

    const arianaHandler = handlers.find((h) => h.npcIds?.includes(ariana.id))!;
    const archerHandler = handlers.find((h) => h.npcIds?.includes(archer.id))!;

    arianaHandler.handler(ariana, loadMap('radio_tower_5f'), ctx);
    expect(flags.has('ariana_defeated')).toBe(true);
    expect(isNpcActiveForStoryFlags(ariana.id, flags)).toBe(false);

    archerHandler.handler(archer, loadMap('radio_tower_5f'), ctx);
    expect(flags.has('archer_defeated')).toBe(true);
    expect(flags.has('radio_tower_liberated')).toBe(true);
    expect(flags.has('has_clear_bell')).toBe(true);
    expect(items).toContain('clear-bell');
    expect(isNpcActiveForStoryFlags(archer.id, flags)).toBe(false);
  });

  it('moved Team Rocket Base B2F Ariana at (20, 16) fights and clears the corridor on defeat', () => {
    const flags = new Set<string>(['EVENT_OPENED_DOOR_TO_ROCKET_HIDEOUT_TRANSMITTER']);
    const ariana = npcsByMap.team_rocket_base_b2f.find((n) => n.id === 'team_rocket_base_b2f_ariana')!;
    expect([ariana.x, ariana.y, ariana.direction]).toEqual([20, 16, 'UP']);
    expect(isNpcActiveForStoryFlags(ariana.id, flags)).toBe(true);

    const ctx: any = {
      storyFlags: flags,
      defeatedTrainers: new Set<string>(),
      openDialogue: (_p: string[], _s?: string, cb?: () => void) => cb?.(),
      showToast: () => {},
      saveCurrentGame: () => {},
      renderMap: () => {},
      triggerBattle: (_p: any, opts: any) => opts.onBattleEnd?.({ winner: 'PLAYER' }),
    };

    handleMahoganyExecutiveAriana(ariana, loadMap('team_rocket_base_b2f'), ctx);
    expect(flags.has('EVENT_BEAT_ROCKET_EXECUTIVEF_2')).toBe(true);
    expect(isNpcActiveForStoryFlags(ariana.id, flags)).toBe(false);
  });

  it('moved Victory Road Silver at (18, 13) triggers on the original (12, 8) and (13, 8) chokepoint tiles', () => {
    const vrMap = loadMap('victory_road');
    const silver = npcsByMap.victory_road.find((n) => n.id === 'victory_road_rival')!;
    expect([silver.x, silver.y, silver.direction]).toEqual([18, 13, 'UP']);

    for (const x of [12, 13]) {
      const flags = new Set<string>();
      const defeated = new Set<string>();
      let battled = false;
      const ctx: any = {
        player: { x, y: 8, isMoving: true, progress: 0.5, direction: 'UP' },
        npcsByMap: { victory_road: [{ ...silver }] },
        playerParty: [],
        storyFlags: flags,
        defeatedTrainers: defeated,
        openDialogue: (_p: string[], _s?: string, cb?: () => void) => cb?.(),
        buildTrainerTeamInstances: () => [{ speciesId: 'sneasel', level: 34, moves: [] }],
        triggerBattle: (_p: any, opts: any) => {
          battled = true;
          opts.onVictory?.();
        },
        showToast: () => {},
        saveCurrentGame: () => {},
        renderMap: () => {},
        audioManager: { playBattleBgm: () => {} },
      };

      expect(handleVictoryRoadStep({ x, y: 8 }, vrMap, ctx)).toBe(true);
      expect(battled).toBe(true);
      expect(flags.has('victory_road_rival_defeated')).toBe(true);
      expect(defeated.has('rival_victory_road')).toBe(true);
    }
  });
});
