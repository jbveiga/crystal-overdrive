import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  JOHTO_LANDMARKS,
  resolveCurrentLandmark,
  findHabitatsForSpecies,
} from '../../src/world/townMapData';
import { canTriggerWildEncounter } from '../../src/world/map/MapClassificationAndWarpRules';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { isNpcActiveForStoryFlags } from '../../src/world/npcs/npcShared';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { MapData } from '../../src/types/game';
import type { NpcInteractionContext } from '../../src/types/gameContext';
import { installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');
const mapIds = fs
  .readdirSync(mapsDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.slice(0, -'.json'.length))
  .sort();

const loadMap = (id: string): MapData =>
  JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8')) as MapData;

const mapsByLandmark = new Map<string, MapData[]>();
for (const id of mapIds) {
  const lm = resolveCurrentLandmark(id);
  if (!lm) continue;
  const list = mapsByLandmark.get(lm.id) ?? [];
  list.push(loadMap(id));
  mapsByLandmark.set(lm.id, list);
}

interface SpecialEncounterException {
  landmarkId: string;
  speciesId: string;
  mapId: string;
  npcId: string;
  mechanism: string;
  prerequisiteFlags?: string[];
  mode: 'battle' | 'party_gift';
}

/**
 * Every wildSpecies entry outside counted grassEncounters/waterEncounters must appear here
 * with the proving source file and mechanism explaining how it is obtainable at that landmark.
 */
const SPECIAL_ENCOUNTER_EXCEPTIONS: SpecialEncounterException[] = [
  {
    landmarkId: 'union_cave',
    speciesId: 'lapras',
    mapId: 'union_cave_b2f',
    npcId: 'union_cave_lapras',
    mechanism:
      'Static Friday overworld encounter on Union Cave B2F (requires HM03 Surf) via VioletAndAzaleaServiceInteractions.ts',
    mode: 'battle',
  },
  {
    landmarkId: 'route_36',
    speciesId: 'sudowoodo',
    mapId: 'route_36',
    npcId: 'sudowoodo',
    mechanism:
      'Static overworld encounter on Route 36 unlocked with Squirtbottle via Route36AndNationalParkInteractions.ts',
    prerequisiteFlags: ['has_squirtbottle'],
    mode: 'battle',
  },
  {
    landmarkId: 'mount_mortar',
    speciesId: 'tyrogue',
    mapId: 'mount_mortar_b1f',
    npcId: 'mount_mortar_b1f_kiyo',
    mechanism:
      'Gift Pokémon from Karate King Kiyo in Mt. Mortar B1F after defeating him via EastJohtoQuestInteractions.ts',
    prerequisiteFlags: ['EVENT_BEAT_BLACKBELT_KIYO'],
    mode: 'party_gift',
  },
  {
    landmarkId: 'whirl_islands',
    speciesId: 'lugia',
    mapId: 'whirl_island_lugia_chamber',
    npcId: 'whirl_island_lugia',
    mechanism:
      'Static legendary encounter in Whirl Island Lugia Chamber via WhirlIslandsInteractions.ts (handler checks Silver Wing; no in-game Silver Wing giver yet — see OPEN_ITEMS.md)',
    prerequisiteFlags: ['has_silver_wing'],
    mode: 'battle',
  },
];

function computeCountedMapSpecies(landmarkId: string): string[] {
  const maps = mapsByLandmark.get(landmarkId) ?? [];
  const species = new Set<string>();
  for (const map of maps) {
    const grid = map.collisionGrid ?? [];
    const allowGrass =
      (grid.includes(2) && canTriggerWildEncounter(map.id, 2)) ||
      (grid.includes(0) && canTriggerWildEncounter(map.id, 0));
    const allowWater = grid.includes(3) && canTriggerWildEncounter(map.id, 3);

    if (allowGrass) {
      for (const slot of map.grassEncounters ?? []) {
        species.add(slot.speciesId);
      }
    }
    if (allowWater) {
      for (const slot of map.waterEncounters ?? []) {
        species.add(slot.speciesId);
      }
    }
  }
  return [...species];
}

const landmarksWithWildSpecies = Object.values(JOHTO_LANDMARKS).filter(
  (lm) => lm.wildSpecies !== undefined
);

const landmarksWithoutWildSpecies = Object.values(JOHTO_LANDMARKS).filter(
  (lm) => lm.wildSpecies === undefined
);

describe('Town map wildSpecies match map encounter tables and proved exceptions', () => {
  it('keeps landmarks without a wildSpecies list untouched', () => {
    expect(landmarksWithoutWildSpecies.map((lm) => lm.id).sort()).toEqual([
      'azalea_town',
      'blackthorn_city',
      'cherrygrove_city',
      'cianwood_city',
      'ecruteak_city',
      'goldenrod_city',
      'indigo_plateau',
      'mahogany_town',
      'new_bark_town',
      'olivine_city',
      'violet_city',
    ]);
    for (const lm of landmarksWithoutWildSpecies) {
      expect(lm.wildSpecies).toBeUndefined();
    }
  });

  it.each(landmarksWithWildSpecies.map((lm) => [lm.id, lm] as const))(
    '%s: wildSpecies matches counted map tables plus proved exceptions',
    (landmarkId, landmark) => {
      const listed = landmark.wildSpecies!;
      expect(new Set(listed).size).toBe(listed.length);

      const expected = new Set(computeCountedMapSpecies(landmarkId));
      for (const ex of SPECIAL_ENCOUNTER_EXCEPTIONS) {
        if (ex.landmarkId === landmarkId) {
          expected.add(ex.speciesId);
        }
      }

      expect([...listed].sort()).toEqual([...expected].sort());
    }
  );

  it('excludes grassEncounters on water-only outdoor maps and lists Rattata and Gastly in Tin Tower', () => {
    for (const id of ['route_40', 'route_41']) {
      const map = loadMap(id);
      expect(map.collisionGrid.includes(2)).toBe(false);
      expect(canTriggerWildEncounter(id, 0)).toBe(false);
      expect(canTriggerWildEncounter(id, 3)).toBe(true);
      expect(map.collisionGrid.includes(3)).toBe(true);
    }
    expect(JOHTO_LANDMARKS.tin_tower.wildSpecies).toEqual(['rattata', 'gastly']);
  });
});

describe('Town map wildSpecies special-encounter exception proofs', () => {
  const npcsByMap = createNpcsByMap();

  it.each(SPECIAL_ENCOUNTER_EXCEPTIONS)(
    '$landmarkId -> $speciesId: resolves to the landmark and places its NPC on a walkable tile',
    (ex) => {
      expect(resolveCurrentLandmark(ex.mapId)?.id).toBe(ex.landmarkId);
      const npc = (npcsByMap[ex.mapId] ?? []).find((n) => n.id === ex.npcId);
      expect(npc).toBeDefined();

      const map = loadMap(ex.mapId);
      const tile = map.collisionGrid[npc!.y * map.width + npc!.x];
      expect([0, 2, 3]).toContain(tile);
    }
  );

  it('executes every exception NPC handler to yield its listed species', () => {
    const router = createDefaultNpcInteractionRouter();

    for (const ex of SPECIAL_ENCOUNTER_EXCEPTIONS) {
      const npc = (npcsByMap[ex.mapId] ?? []).find((n) => n.id === ex.npcId)!;
      const map = loadMap(ex.mapId);

      if (ex.npcId === 'union_cave_lapras') {
        expect(isNpcActiveForStoryFlags(ex.npcId, new Set(), true)).toBe(true);
      } else {
        expect(isNpcActiveForStoryFlags(ex.npcId, new Set())).toBe(true);
      }

      const battleSpecies: string[] = [];
      const party: any[] = [];
      const ctx: Partial<NpcInteractionContext> = {
        playerName: 'Gold',
        playerParty: party,
        player: { x: npc.x, y: npc.y, direction: 'UP', isMoving: false, progress: 0 } as any,
        getOppositeDirection: () => 'DOWN',
        storyFlags: new Set(ex.prerequisiteFlags ?? []),
        defeatedTrainers: new Set(),
        inventory: { money: 0, badges: [], items: {}, balls: {}, tms: [], keyItems: [] },
        npcsByMap: { [ex.mapId]: [npc] },
        mapManager: { getCurrentMap: () => map } as any,
        audioManager: { playSfx: () => {} } as any,
        openDialogue: (_pages, _speaker, onComplete) => {
          onComplete?.();
        },
        showToast: () => {},
        saveCurrentGame: () => {},
        triggerBattle: (enemy) => {
          battleSpecies.push(enemy.speciesId);
          return Promise.resolve();
        },
      };

      const handled = router.dispatch(npc, map, ctx as NpcInteractionContext);
      expect(handled).toBe(true);

      if (ex.mode === 'battle') {
        expect(battleSpecies).toContain(ex.speciesId);
      } else {
        expect(party.some((p) => p.speciesId === ex.speciesId)).toBe(true);
      }
    }
  });
});

describe('TownMapUI and habitat lookup reflect updated wildSpecies lists', () => {
  let prevDocument: unknown;
  let prevWindow: unknown;

  beforeEach(() => {
    prevDocument = (globalThis as Record<string, unknown>).document;
    prevWindow = (globalThis as Record<string, unknown>).window;
    const { doc } = installMockDomGlobals();
    resetDefaultContainers(doc);
  });

  afterEach(() => {
    if (prevDocument === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prevDocument;
    }
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  it('no longer advertises Magmar when the map is opened inside Burned Tower', () => {
    const ui = new TownMapUI({ containerId: 'modal-container' });
    ui.open('burned_tower_b1f');
    const html =
      (globalThis as unknown as { document: Document }).document.getElementById('town-map-card')
        ?.innerHTML ?? '';
    expect(html).toContain('koffing');
    expect(html).not.toContain('magmar');
    ui.close();
  });

  it('renders every wildSpecies entry in TownMapUI and resolves habitats via findHabitatsForSpecies', () => {
    const ui = new TownMapUI({ containerId: 'modal-container' });
    ui.open('new_bark_town');

    for (const lm of landmarksWithWildSpecies) {
      ui.selectLandmark(lm.id);
      const cardHtml =
        (globalThis as unknown as { document: Document }).document.getElementById('town-map-card')
          ?.innerHTML ?? '';

      if (lm.wildSpecies!.length > 0) {
        expect(cardHtml).toContain('WILD HABITAT RADAR');
        for (const sp of lm.wildSpecies!) {
          expect(cardHtml).toContain(PokemonFactory.formatSpeciesName(sp).toLowerCase());
          expect(findHabitatsForSpecies(sp).some((h) => h.id === lm.id)).toBe(true);
        }
      } else {
        expect(cardHtml).not.toContain('WILD HABITAT RADAR');
      }
    }

    ui.selectLandmark('route_43');
    const route43Html =
      (globalThis as unknown as { document: Document }).document.getElementById('town-map-card')
        ?.innerHTML ?? '';
    expect(route43Html).toContain('farfetch’d');
    expect(route43Html).not.toContain('farfetch_d');

    ui.selectLandmark('national_park');
    const nationalParkHtml =
      (globalThis as unknown as { document: Document }).document.getElementById('town-map-card')
        ?.innerHTML ?? '';
    expect(nationalParkHtml).toContain('nidoran♂');
    expect(nationalParkHtml).not.toContain('nidoran-m');

    ui.close();
  });
});
