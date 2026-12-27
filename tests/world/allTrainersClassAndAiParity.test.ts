import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createNpcsByMap } from '../../src/world/npcData';
import type { GridEntity } from '../../src/world/GridPhysics';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { type MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import {
  AI_AGGRESSIVE,
  AI_BASIC,
  AI_CAUTIOUS,
  AI_OFFENSIVE,
  AI_OPPORTUNIST,
  AI_RISKY,
  AI_SETUP,
  AI_SMART,
  AI_STATUS,
  AI_TYPES,
  ALWAYS_USE,
  CONTEXT_USE,
  NO_AI,
  SWITCH_OFTEN,
  SWITCH_RARELY,
  SWITCH_SOMETIMES,
  UNKNOWN_USE,
  getTrainerClassAttributes,
  resolveTrainerClass,
  type TrainerClassId,
} from '../../src/battle/ai/trainerClassAttributes';

const RAW_DIR = path.resolve(__dirname, '../../scripts/pokecrystal_raw');
const MAPS_DIR = path.resolve(__dirname, '../../public/assets/data/maps');

const MAP_NAME_ALIASES: Record<string, string> = {
  BillsFamilysHouse: 'goldenrod_bill_house',
  CeruleanGymBadgeSpeechHouse: 'cerulean_badge_house',
  CeruleanTradeSpeechHouse: 'cerulean_trade_house',
  MahoganyMart1F: 'mahogany_mart',
  PewterNidoranSpeechHouse: 'pewter_nidoran_house',
  PewterSnoozeSpeechHouse: 'pewter_snooze_house',
  Route5UndergroundPathEntrance: 'route_5_underground_entrance',
  Route6UndergroundPathEntrance: 'route_6_underground_entrance',
  VermilionDiglettsCaveSpeechHouse: 'vermilion_digletts_house',
  VermilionFishingSpeechHouse: 'vermilion_fishing_house',
  VermilionMagnetTrainSpeechHouse: 'vermilion_magnet_train_house',
  ViridianNicknameSpeechHouse: 'viridian_nickname_house',
};

function asmNameToMapId(asmName: string): string {
  const aliased = MAP_NAME_ALIASES[asmName];
  if (aliased) return aliased;
  return asmName
    .replace(/Pokecenter1F$/g, 'PokeCenter')
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .replace(/([a-zA-Z])(\d)/g, '$1_$2')
    .replace(/(\d)([A-Z][a-z])/g, '$1_$2')
    .replace(/_b_(\d)/gi, '_b$1')
    .toLowerCase();
}

const FLAG_VALUES: Record<string, number> = {
  NO_AI,
  AI_BASIC,
  AI_SETUP,
  AI_TYPES,
  AI_OFFENSIVE,
  AI_SMART,
  AI_OPPORTUNIST,
  AI_AGGRESSIVE,
  AI_CAUTIOUS,
  AI_STATUS,
  AI_RISKY,
  SWITCH_OFTEN,
  SWITCH_RARELY,
  SWITCH_SOMETIMES,
  ALWAYS_USE,
  UNKNOWN_USE,
  CONTEXT_USE,
};

function parseBitExpr(expr: string): number {
  return expr
    .split('|')
    .map((tok) => tok.trim())
    .reduce((acc, tok) => {
      if (!(tok in FLAG_VALUES)) throw new Error(`Unknown flag constant: ${tok}`);
      return acc | FLAG_VALUES[tok];
    }, 0);
}

function normalizeAsmItem(raw: string): string | null {
  const s = raw.trim();
  if (s === 'NO_ITEM') return null;
  return s.toLowerCase().replace(/_/g, '-');
}

interface OrigClassAttr {
  items: [string | null, string | null];
  baseReward: number;
  aiFlags: number;
  itemSwitchFlags: number;
}

function parseTrainerClassOrder(): TrainerClassId[] {
  const text = fs.readFileSync(path.join(RAW_DIR, 'constants__trainer_constants.asm'), 'utf8');
  const classes: TrainerClassId[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/;.*/, '').trim();
    const m = line.match(/^trainerclass\s+([A-Z0-9_]+)/);
    if (m && m[1] !== 'TRAINER_NONE') {
      classes.push(m[1] as TrainerClassId);
    }
  }
  return classes;
}

function parseOriginalAttributes(): Map<TrainerClassId, OrigClassAttr> {
  const classes = parseTrainerClassOrder();
  const text = fs.readFileSync(path.join(RAW_DIR, 'data__trainers__attributes.asm'), 'utf8');
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/;.*/, '').trim())
    .filter((l) => l.startsWith('db ') || l.startsWith('dw '));

  const map = new Map<TrainerClassId, OrigClassAttr>();
  for (let i = 0; i < classes.length; i++) {
    const itemsLine = lines[i * 4];
    const rewardLine = lines[i * 4 + 1];
    const aiLine = lines[i * 4 + 2];
    const switchLine = lines[i * 4 + 3];
    const [item1, item2] = itemsLine.slice(3).split(',').map(normalizeAsmItem);
    const baseReward = Number(rewardLine.slice(3).trim());
    const aiFlags = parseBitExpr(aiLine.slice(3));
    const itemSwitchFlags = parseBitExpr(switchLine.slice(3));
    map.set(classes[i], {
      items: [item1, item2],
      baseReward,
      aiFlags,
      itemSwitchFlags,
    });
  }
  return map;
}

interface OrigTrainerEvent {
  mapId: string;
  x: number;
  y: number;
  label: string;
  trainerClass: string;
  trainerConst: string;
}

function parseOriginalTrainerEvents(): OrigTrainerEvent[] {
  const files = fs
    .readdirSync(RAW_DIR)
    .filter((f) => f.startsWith('maps__') && f.endsWith('.asm'))
    .sort();
  const out: OrigTrainerEvent[] = [];

  for (const file of files) {
    const asmName = file.slice('maps__'.length, -'.asm'.length);
    const mapId = asmNameToMapId(asmName);
    if (!fs.existsSync(path.join(MAPS_DIR, `${mapId}.json`))) continue;

    const lines = fs.readFileSync(path.join(RAW_DIR, file), 'utf8').split(/\r?\n/);
    const labelToTrainer = new Map<string, { cls: string; id: string }>();
    let activeLabel = '';
    for (const rawLine of lines) {
      const line = rawLine.replace(/;.*/, '').trim();
      const lm = line.match(/^([A-Za-z0-9_]+):$/);
      if (lm) {
        activeLabel = lm[1];
        continue;
      }
      const tm = line.match(/^trainer\s+([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
      if (tm && activeLabel) {
        labelToTrainer.set(activeLabel, { cls: tm[1], id: tm[2] });
      }
    }

    for (const rawLine of lines) {
      if (!/^\s*object_event\b/.test(rawLine) || !rawLine.includes('OBJECTTYPE_TRAINER')) continue;
      const parts = rawLine
        .replace(/;.*/, '')
        .replace(/^\s*object_event\s+/, '')
        .split(',')
        .map((s) => s.trim());
      const x = Number(parts[0]);
      const y = Number(parts[1]);
      const label = parts[11];
      const t = labelToTrainer.get(label);
      if (!t) continue;
      out.push({
        mapId,
        x,
        y,
        label,
        trainerClass: t.cls,
        trainerConst: t.id,
      });
    }
  }
  return out;
}

/**
 * Same documented exceptions as tests/world/allTrainersLocationAndPartyParity.test.ts:
 * trainers missing on the map, replaced by a story NPC, or implemented via custom actions.
 */
const KNOWN_MISSING_OR_REPLACED = new Set([
  'burned_tower_1f@8,9:ObjectEvent',
  'route_32@11,82:TrainerBirdKeeperPeter',
  'ruins_of_alph_outside@4,20:TrainerPsychicNathan',
  'radio_tower_1f@14,1:TrainerGruntM3',
  'radio_tower_2f@1,4:TrainerGruntM4',
  'radio_tower_2f@8,4:TrainerGruntM5',
  'radio_tower_2f@4,1:TrainerGruntM6',
  'radio_tower_2f@10,5:TrainerGruntF2',
  'radio_tower_3f@5,1:TrainerGruntM7',
  'radio_tower_3f@6,2:TrainerGruntM8',
  'radio_tower_3f@16,6:TrainerGruntM9',
  'radio_tower_3f@9,6:TrainerScientistMarc',
  'radio_tower_4f@5,6:TrainerGruntM10',
  'radio_tower_4f@12,4:TrainerGruntF4',
  'radio_tower_4f@4,2:TrainerScientistRich',
  'radio_tower_5f@17,2:TrainerExecutivef1',
  'team_rocket_base_b3f@21,7:SlowpokeTailGrunt',
  'team_rocket_base_b3f@5,14:RaticateTailGrunt',
  'fast_ship_b1f@9,11:TrainerTeacherShirley',
  'fast_ship_cabins_nnw_nne_ne@1,5:TrainerPokemaniacEthan',
  'fast_ship_cabins_se_sse_captains_cabin@5,5:TrainerPokefanfGeorgia',
]);

/** Known HGSS renames/upgrades preserved for existing story tests (matches allTrainersLocationAndPartyParity.test.ts). */
const KNOWN_CLASS_OVERRIDES = new Set([
  'slowpoke_well_b1f@5,2:TrainerGruntM1', // Executive Proton HGSS rename + Zubat/Koffing
]);

describe('Dataset-wide trainer class and AI layer parity (data__trainers__attributes.asm)', () => {
  const origEvents = parseOriginalTrainerEvents();
  const origAttrs = parseOriginalAttributes();
  const npcsByMap = createNpcsByMap() as Record<string, GridEntity[]>;

  it('resolves every trainer NPC to its exact original trainerClass and AI layers', () => {
    const classMismatches: string[] = [];
    const aiMismatches: string[] = [];
    let checked = 0;

    for (const o of origEvents) {
      const key = `${o.mapId}@${o.x},${o.y}:${o.label}`;
      if (KNOWN_MISSING_OR_REPLACED.has(key)) continue;
      if (KNOWN_CLASS_OVERRIDES.has(key)) continue;

      const list = npcsByMap[o.mapId] ?? [];
      const exact = list.filter(
        (n) => n.x === o.x && n.y === o.y && (n.action === 'TRAINER_BATTLE' || n.trainerId || n.trainerTeam),
      );
      if (exact.length === 0) continue;

      const npc = exact[0];
      checked += 1;

      const resolved = resolveTrainerClass({
        trainerClass: npc.trainerClass,
        trainerName: npc.trainerName || npc.speaker || 'Trainer',
        trainerId: npc.trainerId,
      });

      const origClass = o.trainerClass as TrainerClassId;
      if (resolved !== origClass) {
        classMismatches.push(
          `${key} id=${npc.id} name="${npc.trainerName || npc.speaker}" explicit=${npc.trainerClass ?? 'none'} resolved=${resolved ?? 'null'} orig=${origClass}`,
        );
        continue;
      }

      const expectedAttr = origAttrs.get(origClass);
      const actualAttr = getTrainerClassAttributes(resolved);
      if (!expectedAttr) {
        aiMismatches.push(`${key} missing orig attr for ${origClass}`);
        continue;
      }
      if (
        actualAttr.aiFlags !== expectedAttr.aiFlags ||
        actualAttr.itemSwitchFlags !== expectedAttr.itemSwitchFlags ||
        actualAttr.baseReward !== expectedAttr.baseReward ||
        actualAttr.items[0] !== expectedAttr.items[0] ||
        actualAttr.items[1] !== expectedAttr.items[1]
      ) {
        aiMismatches.push(
          `${key} ${origClass}: actual=${JSON.stringify(actualAttr)} orig=${JSON.stringify(expectedAttr)}`,
        );
      }
    }

    expect(checked).toBeGreaterThan(290);
    expect({ classMismatches, aiMismatches }).toEqual({
      classMismatches: [],
      aiMismatches: [],
    });
  });

  describe('real DOM dialogue -> triggerBattle -> BattleStateMachine.setTrainerAI wiring', () => {
    let doc: MockDocument;
    beforeEach(() => {
      doc = installMockDomGlobals().doc;
      resetDefaultContainers(doc);
    });

    const SAMPLES: Array<{ mapId: string; npcId: string; expectedClass: TrainerClassId; path: 'interact' | 'sight' }> = [
      { mapId: 'azalea_gym', npcId: 'twins_amy', expectedClass: 'TWINS', path: 'interact' },
      { mapId: 'azalea_gym', npcId: 'twins_may', expectedClass: 'TWINS', path: 'sight' },
      { mapId: 'national_park', npcId: 'pokefan_f_beverly', expectedClass: 'POKEFANF', path: 'interact' },
      { mapId: 'national_park', npcId: 'pokefan_m_william', expectedClass: 'POKEFANM', path: 'sight' },
      { mapId: 'goldenrod_underground', npcId: 'pokemaniac_issac', expectedClass: 'POKEMANIAC', path: 'interact' },
      { mapId: 'route_34', npcId: 'cooltrainer_irene', expectedClass: 'COOLTRAINERF', path: 'sight' },
      { mapId: 'union_cave_b2f', npcId: 'ace_trainer_gwen', expectedClass: 'COOLTRAINERF', path: 'interact' },
      { mapId: 'route_40', npcId: 'swimmerf_elaine', expectedClass: 'SWIMMERF', path: 'interact' },
      { mapId: 'route_19', npcId: 'route_19_swimmerf_dawn', expectedClass: 'SWIMMERF', path: 'sight' },
      { mapId: 'cerulean_gym', npcId: 'cerulean_gym_swimmer_diana', expectedClass: 'SWIMMERF', path: 'interact' },
      { mapId: 'slowpoke_well_b1f', npcId: 'rocket_grunt_3', expectedClass: 'GRUNTF', path: 'sight' },
      { mapId: 'goldenrod_underground_switch_room_entrances', npcId: 'takeover_goldenrod_underground_switch_room_entrances_grunt_gruntf_3', expectedClass: 'GRUNTF', path: 'interact' },
    ];

    it.each(SAMPLES)(
      'forwards $expectedClass for $npcId ($mapId) via $path and real dialogue clicks',
      async ({ mapId, npcId, expectedClass, path: triggerPath }) => {
        const npc = (npcsByMap[mapId] ?? []).find((n) => n.id === npcId);
        expect(npc, `missing ${npcId} on ${mapId}`).toBeDefined();

        const hud = new OverworldHUD('overworld-hud-container', {});
        const captured: Array<Record<string, any>> = [];
        const defeated = new Set<string>();
        const storyFlags = new Set<string>();
        const player = {
          id: 'player', x: npc!.x, y: npc!.y + 1, gridX: npc!.x, gridY: npc!.y + 1,
          targetX: npc!.x, targetY: npc!.y + 1, renderX: npc!.x, renderY: npc!.y + 1,
          originX: npc!.x, originY: npc!.y + 1, originDirection: 'UP', direction: 'UP',
          isMoving: false, progress: 0, isPlayer: true, spriteType: 'player',
        } as GridEntity;
        const fakeMap = { id: mapId, name: mapId, width: 40, height: 40, npcs: [npc!] } as any;

        const mockCtx = {
          defeatedTrainers: defeated,
          storyFlags,
          player,
          playerParty: [PokemonFactory.create('cyndaquil', 20)],
          overworldHUD: hud,
          overworldRenderer: { showEmote: () => {}, playExclamationSound: () => {} },
          gameClock: { playerSpeed: 1 },
          mapManager: { getCurrentMap: () => fakeMap, isSolid: () => false, getTileType: () => 0 },
          schedule: () => {},
          getOppositeDirection: () => 'DOWN',
          openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) =>
            hud.openDialogue(pages, speaker, onComplete),
          setCutsceneLocked: () => {},
          buildTrainerTeamInstances: (t: GridEntity) => BattleController.buildTrainerTeamInstances(t),
          handleTrainerDefeatRewards: () => {},
          triggerBattle: (_lead: any, opts: Record<string, any>) => {
            captured.push(opts);
          },
          saveCurrentGame: () => {},
        } as any;

        if (triggerPath === 'sight') {
          await BattleController.runTrainerSightSequence(
            { ...npc!, x: player.x, y: player.y - 1, gridX: player.x, gridY: player.y - 1 } as GridEntity,
            mockCtx,
          );
        } else {
          createDefaultNpcInteractionRouter().dispatch(npc!, fakeMap, mockCtx);
        }

        // Advance every dialogue page via real click on the rendered #dialogue-box
        for (let i = 0; i < 15 && hud.isDialogueOpen(); i++) {
          const box = doc.getElementById('dialogue-box');
          expect(box).not.toBeNull();
          box!.click();
        }

        expect(captured).toHaveLength(1);
        const opts = captured[0];
        expect(opts.trainerId).toBe(npc!.trainerId);
        if (npc!.trainerClass) {
          expect(opts.trainerClass).toBe(expectedClass);
        }

        const sm = new BattleStateMachine(
          PokemonFactory.create('cyndaquil', 20),
          PokemonFactory.create('rattata', 10),
        );
        sm.setTrainerAI(opts);

        const expectedAttr = origAttrs.get(expectedClass)!;
        expect(sm.trainerClass).toBe(expectedClass);
        expect(sm.trainerItems).toEqual(expectedAttr.items);
        const actualAttr = getTrainerClassAttributes(sm.trainerClass!);
        expect(actualAttr.aiFlags).toBe(expectedAttr.aiFlags);
        expect(actualAttr.itemSwitchFlags).toBe(expectedAttr.itemSwitchFlags);
      },
    );
  });
});
