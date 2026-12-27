import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { createNpcsByMap } from '../../src/world/npcData';
import { MapManager } from '../../src/world/MapManager';
import { GridPhysics, type Direction, type GridEntity } from '../../src/world/GridPhysics';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import {
  installMockDomGlobals,
  resetDefaultContainers,
  type MockDocument,
} from '../helpers/MockDomEnv';

const RAW_DIR = path.resolve(process.cwd(), 'scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(process.cwd(), 'public/assets/data/maps');

interface ParsedAsmBoulder {
  mapId: string;
  asmFile: string;
  x: number;
  y: number;
  scriptLabel: string;
}

function parseStrengthBoulders(mapId: string, asmFile: string): ParsedAsmBoulder[] {
  const src = fs.readFileSync(path.join(RAW_DIR, asmFile), 'utf8');
  const results: ParsedAsmBoulder[] = [];
  for (const line of src.split(/\r?\n/)) {
    const m = line.match(
      /object_event\s+(\d+),\s*(\d+),\s*SPRITE_BOULDER,\s*SPRITEMOVEDATA_STRENGTH_BOULDER,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*(\w+),/
    );
    if (m) {
      results.push({
        mapId,
        asmFile,
        x: Number(m[1]),
        y: Number(m[2]),
        scriptLabel: m[3],
      });
    }
  }
  return results;
}

const MOUNT_MORTAR_MAPS = [
  ['mount_mortar_1f_inside', 'maps__MountMortar1FInside.asm'],
  ['mount_mortar_1f_outside', 'maps__MountMortar1FOutside.asm'],
  ['mount_mortar_2f_inside', 'maps__MountMortar2FInside.asm'],
  ['mount_mortar_b1f', 'maps__MountMortarB1F.asm'],
] as const;

const MOUNT_MORTAR_BOULDERS = MOUNT_MORTAR_MAPS.flatMap(([mapId, asmFile]) =>
  parseStrengthBoulders(mapId, asmFile)
);

const ICE_PATH_B1F_BOULDERS = parseStrengthBoulders('ice_path_b1f', 'maps__IcePathB1F.asm');

function loadMap(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(MAPS_DIR, `${mapId}.json`), 'utf8'));
}

function createRealMapManager(map: MapData): MapManager {
  const mgr = new MapManager();
  (mgr as any).loadedMaps?.set(map.id, map);
  (mgr as any).currentMap = map;
  (mgr as any).currentMapId = map.id;
  return mgr;
}

function pressKey(keyListeners: Function[], key: string): void {
  const ev = { type: 'keydown', key, code: key, repeat: false, preventDefault() {}, stopPropagation() {} };
  for (const fn of [...keyListeners]) fn(ev);
}

describe('Mount Mortar Strength boulders vs Ice Path B1F', () => {
  let doc: MockDocument;
  let keyListeners: Function[];
  let hud: OverworldHUD;
  let router: ReturnType<typeof createDefaultNpcInteractionRouter>;
  let savedCount: number;
  let renderedCount: number;
  let activeInteract: (() => void) | null;

  function makeContext(
    map: MapData,
    npcs: GridEntity[],
    player: { x: number; y: number; direction: Direction },
    storyFlags: Set<string>,
    opts: { withStrength: boolean }
  ): NpcInteractionContext {
    const mapManager = createRealMapManager(map);
    return {
      playerName: 'GOLD',
      playerParty: opts.withStrength
        ? [PokemonFactory.create('machoke', 30, ['strength'])]
        : [PokemonFactory.create('totodile', 15, ['scratch'])],
      inventory: {
        balls: {},
        items: {},
        tms: opts.withStrength ? ['HM04'] : [],
        badges: opts.withStrength ? ['plain'] : [],
      },
      player: { ...player, isMoving: false, progress: 0 } as any,
      storyFlags,
      defeatedTrainers: new Set<string>(),
      mapManager,
      npcsByMap: { [map.id]: npcs },
      getOppositeDirection: (d) =>
        d === 'UP' ? 'DOWN' : d === 'DOWN' ? 'UP' : d === 'LEFT' ? 'RIGHT' : 'LEFT',
      openDialogue: (pages, speaker, onClose) => {
        hud.openDialogue(pages, speaker, onClose);
      },
      showToast: (msg) => hud.showToast(msg),
      renderMap: () => {
        renderedCount++;
      },
      saveCurrentGame: () => {
        savedCount++;
      },
    } as unknown as NpcInteractionContext;
  }

  function readDialogueText(): string {
    const el = doc.getElementById('dialogue-text') as any;
    return String(el?.innerText || el?.textContent || '').trim();
  }

  function pressInteractAndCollectAllPages(
    map: MapData,
    npcs: GridEntity[],
    player: { x: number; y: number; direction: Direction },
    storyFlags: Set<string>,
    opts: { withStrength: boolean }
  ): string {
    activeInteract = () => {
      const ctx = makeContext(map, npcs, player, storyFlags, opts);
      const { dx, dy } = GridPhysics.getDirectionDelta(player.direction);
      const facingX = player.x + dx;
      const facingY = player.y + dy;
      const target = npcs.find((n) => n.x === facingX && n.y === facingY);
      expect(target, `expected NPC at (${facingX}, ${facingY}) on ${map.id}`).toBeDefined();
      const handled = router.dispatch(target!, map, ctx);
      expect(handled).toBe(true);
    };

    // Real Enter keydown triggers OverworldHUD -> onInteract -> router.dispatch
    pressKey(keyListeners, 'Enter');
    expect(hud.isDialogueOpen()).toBe(true);

    const pages: string[] = [];
    for (let i = 0; i < 6 && hud.isDialogueOpen(); i++) {
      vi.advanceTimersByTime(5000);
      const t = readDialogueText();
      if (t) pages.push(t);
      pressKey(keyListeners, 'Enter');
    }
    expect(hud.isDialogueOpen()).toBe(false);
    activeInteract = null;
    return pages.join(' ');
  }

  beforeEach(() => {
    vi.useFakeTimers();
    const env = installMockDomGlobals();
    doc = env.doc;
    keyListeners = env.keyListeners;
    resetDefaultContainers(doc);
    savedCount = 0;
    renderedCount = 0;
    activeInteract = null;
    router = createDefaultNpcInteractionRouter();
    hud = new OverworldHUD('overworld-hud-container', {
      onSpeedCycle: () => 1,
      onMenuToggle: () => {},
      onPartyOpen: () => {},
      onBagOpen: () => {},
      onMartOpen: () => {},
      onSaveGame: () => {},
      onInteract: () => activeInteract?.(),
      isModalOpen: () => false,
    });
    hud.show();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('finds every Mount Mortar and Ice Path B1F boulder from pokecrystal asm', () => {
    expect(MOUNT_MORTAR_BOULDERS.map((b) => [b.mapId, b.x, b.y])).toEqual([
      ['mount_mortar_1f_inside', 21, 43],
      ['mount_mortar_b1f', 9, 10],
    ]);
    expect(ICE_PATH_B1F_BOULDERS.map((b) => [b.mapId, b.x, b.y])).toEqual([
      ['ice_path_b1f', 11, 7],
      ['ice_path_b1f', 7, 8],
      ['ice_path_b1f', 8, 9],
      ['ice_path_b1f', 17, 7],
    ]);
  });

  describe.each(MOUNT_MORTAR_BOULDERS)(
    'Mount Mortar boulder $mapId ($x, $y) from $asmFile',
    (entry) => {
      it('prompts for Strength without icy-lake text when lacking Plain Badge/Strength', () => {
        const map = loadMap(entry.mapId);
        const npcs = createNpcsByMap()[entry.mapId];
        const boulder = npcs.find((n) => n.x === entry.x && n.y === entry.y)!;
        expect(boulder).toBeDefined();

        const flags = new Set<string>();
        const player = { x: entry.x, y: entry.y + 1, direction: 'UP' as Direction };
        const text = pressInteractAndCollectAllPages(map, npcs, player, flags, {
          withStrength: false,
        });

        expect(text).not.toMatch(/icy lake|hole/i);
        expect(text).toContain('A POKéMON may be able to move this.');
        expect([boulder.x, boulder.y]).toEqual([entry.x, entry.y]);
        expect(flags.size).toBe(0);
      });

      it('activates Strength via A without teleporting the boulder or falling into an icy lake', () => {
        const dirs: Array<[Direction, number, number]> = [
          ['UP', 0, -1],
          ['DOWN', 0, 1],
          ['LEFT', -1, 0],
          ['RIGHT', 1, 0],
        ];
        const map = loadMap(entry.mapId);

        for (const [direction, dx, dy] of dirs) {
          const npcs = createNpcsByMap()[entry.mapId];
          const boulder = npcs.find((n) => n.x === entry.x && n.y === entry.y)!;
          const flags = new Set<string>();
          savedCount = 0;
          renderedCount = 0;

          const text = pressInteractAndCollectAllPages(
            map,
            npcs,
            { x: entry.x - dx, y: entry.y - dy, direction },
            flags,
            { withStrength: true }
          );

          expect(text).not.toMatch(/icy lake|plunged through/i);
          expect([...flags].some((f) => f.startsWith('EVENT_BOULDER_IN_ICE_PATH_'))).toBe(false);
          expect(text).toContain('used STRENGTH!');
          expect(flags.has('BIKEFLAGS_STRENGTH_ACTIVE')).toBe(true);
          expect([boulder.x, boulder.y]).toEqual([entry.x, entry.y]);
          expect(savedCount).toBe(1);
        }
      });
    }
  );

  it('mount_mortar_b1f boulder A press repeats BouldersMayMove / BouldersMove without bypassing walls', () => {
    const map = loadMap('mount_mortar_b1f');
    const npcs = createNpcsByMap().mount_mortar_b1f;
    const boulder = npcs.find((n) => n.id === 'mount_mortar_b1f_boulder')!;
    const flags = new Set<string>();

    const first = pressInteractAndCollectAllPages(
      map,
      npcs,
      { x: 9, y: 9, direction: 'DOWN' },
      flags,
      { withStrength: true }
    );
    expect(first).toContain('used STRENGTH!');
    expect(flags.has('BIKEFLAGS_STRENGTH_ACTIVE')).toBe(true);
    expect([boulder.x, boulder.y]).toEqual([9, 10]);

    const second = pressInteractAndCollectAllPages(
      map,
      npcs,
      { x: 9, y: 9, direction: 'DOWN' },
      flags,
      { withStrength: true }
    );
    expect(second).toContain('Boulders may now be moved!');
    expect([boulder.x, boulder.y]).toEqual([9, 10]);
  });

  describe.each(ICE_PATH_B1F_BOULDERS)(
    'Ice Path B1F boulder $mapId ($x, $y) activates Strength without instant hole-drop',
    (entry) => {
      it('sets BIKEFLAGS_STRENGTH_ACTIVE and waits for player to walk it into its hole', () => {
        const map = loadMap(entry.mapId);
        const npcs = createNpcsByMap()[entry.mapId];
        const boulder = npcs.find((n) => n.x === entry.x && n.y === entry.y)!;
        expect(boulder).toBeDefined();
        const num = boulder.id.match(/\d+$/)![0];
        const flags = new Set<string>();

        const text = pressInteractAndCollectAllPages(
          map,
          npcs,
          { x: entry.x, y: entry.y + 1, direction: 'UP' },
          flags,
          { withStrength: true }
        );
        expect(text).toContain('used STRENGTH!');
        expect(flags.has('BIKEFLAGS_STRENGTH_ACTIVE')).toBe(true);
        expect(flags.has(`EVENT_BOULDER_IN_ICE_PATH_${num}`)).toBe(false);
        expect(savedCount).toBe(1);
      });
    }
  );
});
