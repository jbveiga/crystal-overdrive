import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createNpcsByMap } from '../../src/world/npcData';
import type { GridEntity } from '../../src/world/GridPhysics';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { applyTrainerClassGenders } from '../../src/battle/TrainerFixedGenders';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { type MockDocument, installMockDomGlobals, resetDefaultContainers } from '../helpers/MockDomEnv';
import {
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

interface OrigTrainerEvent {
  mapId: string;
  asmFile: string;
  x: number;
  y: number;
  label: string;
  kind: 'trainer' | 'loadtrainer';
  trainerClass: TrainerClassId;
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
    const labelToTrainer = new Map<string, { kind: 'trainer' | 'loadtrainer'; cls: TrainerClassId; id: string }>();
    let activeLabel = '';
    for (const rawLine of lines) {
      const line = rawLine.replace(/;.*/, '').trim();
      const lm = line.match(/^([A-Za-z0-9_]+):$/);
      if (lm) {
        activeLabel = lm[1];
        continue;
      }
      const tm = line.match(/^(trainer|loadtrainer)\s+([A-Z0-9_]+),\s*([A-Z0-9_]+)/);
      if (tm && activeLabel && !labelToTrainer.has(activeLabel)) {
        labelToTrainer.set(activeLabel, {
          kind: tm[1] as 'trainer' | 'loadtrainer',
          cls: tm[2] as TrainerClassId,
          id: tm[3],
        });
      }
    }

    for (const rawLine of lines) {
      if (!/^\s*object_event\b/.test(rawLine)) continue;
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
        asmFile: file,
        x,
        y,
        label,
        kind: t.kind,
        trainerClass: t.cls,
        trainerConst: t.id,
      });
    }
  }
  return out;
}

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

/** Known HGSS rename/override preserved for existing story tests. */
const KNOWN_CLASS_OVERRIDES = new Set([
  'slowpoke_well_b1f@5,2:TrainerGruntM1', // Executive Proton HGSS rename + Zubat/Koffing
]);

describe('Explicit trainerClass parity across all matched original trainers', () => {
  const origEvents = parseOriginalTrainerEvents();
  const npcsByMap = createNpcsByMap() as Record<string, GridEntity[]>;

  it('gives every matched original trainer NPC its explicit canonical trainerClass', () => {
    const inferred: Array<{ mapId: string; id: string; kind: string; origClass: string; resolved: string | null }> = [];
    const mismatches: Array<{ mapId: string; id: string; kind: string; explicit: string | undefined; resolved: string | null; origClass: string }> = [];
    let explicitOk = 0;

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
      const resolved = resolveTrainerClass({
        trainerClass: npc.trainerClass,
        trainerName: npc.trainerName || npc.speaker || 'Trainer',
        trainerId: npc.trainerId,
      });

      if (resolved !== o.trainerClass) {
        mismatches.push({
          mapId: o.mapId,
          id: npc.id,
          kind: o.kind,
          explicit: npc.trainerClass,
          resolved,
          origClass: o.trainerClass,
        });
      }
      if (!npc.trainerClass) {
        inferred.push({
          mapId: o.mapId,
          id: npc.id,
          kind: o.kind,
          origClass: o.trainerClass,
          resolved,
        });
      } else if (npc.trainerClass === o.trainerClass) {
        explicitOk += 1;
      } else {
        mismatches.push({
          mapId: o.mapId,
          id: npc.id,
          kind: o.kind,
          explicit: npc.trainerClass,
          resolved,
          origClass: o.trainerClass,
        });
      }
    }

    if (process.env.DUMP_TRAINER_CLASS_JSON) {
      const outPath = process.env.DUMP_TRAINER_CLASS_JSON;
      fs.writeFileSync(outPath, JSON.stringify({ explicitOk, inferred, mismatches }, null, 2));
    }

    expect(explicitOk).toBeGreaterThanOrEqual(344);
    expect({ explicitOk, inferredCount: inferred.length, mismatchCount: mismatches.length, mismatches, inferred }).toMatchObject({
      inferredCount: 0,
      mismatchCount: 0,
    });
  });

  describe('real battle start proof for fixed mismatch (Pokéfan Jaime: POKEFANM -> POKEFANF)', () => {
    let doc: MockDocument;
    beforeEach(() => {
      doc = installMockDomGlobals().doc;
      resetDefaultContainers(doc);
    });

    it('forwards explicit POKEFANF through real DOM dialogue clicks, BattleStateMachine, and fixed gender DV', () => {
      const jaime = (npcsByMap.route_39 ?? []).find((n) => n.id === 'pokefan_jaime');
      expect(jaime).toBeDefined();
      expect(jaime!.trainerClass).toBe('POKEFANF');

      // Confirm the old fallback without explicit trainerClass wrongly inferred POKEFANM (male Meowth).
      expect(
        resolveTrainerClass({ trainerName: jaime!.trainerName, trainerId: jaime!.trainerId }),
      ).toBe('POKEFANM');
      const oldTeam = BattleController.buildTrainerTeamInstances(jaime!);
      applyTrainerClassGenders(oldTeam, { trainerName: jaime!.trainerName, trainerId: jaime!.trainerId });
      expect(oldTeam[0].gender).toBe('M');

      const hud = new OverworldHUD('overworld-hud-container', {});
      const captured: Array<Record<string, any>> = [];
      const fakeMap = { id: 'route_39', name: 'route_39', width: 20, height: 40, npcs: [jaime!] } as any;
      const mockCtx = {
        defeatedTrainers: new Set<string>(),
        storyFlags: new Set<string>(),
        player: {
          id: 'player', x: jaime!.x, y: jaime!.y + 1, gridX: jaime!.x, gridY: jaime!.y + 1,
          targetX: jaime!.x, targetY: jaime!.y + 1, renderX: jaime!.x, renderY: jaime!.y + 1,
          originX: jaime!.x, originY: jaime!.y + 1, originDirection: 'UP', direction: 'UP',
          isMoving: false, progress: 0, isPlayer: true, spriteType: 'player',
        } as GridEntity,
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

      createDefaultNpcInteractionRouter().dispatch(jaime!, fakeMap, mockCtx);
      for (let i = 0; i < 15 && hud.isDialogueOpen(); i++) {
        const box = doc.getElementById('dialogue-box');
        expect(box).not.toBeNull();
        box!.click();
      }

      expect(captured).toHaveLength(1);
      const opts = captured[0];
      expect(opts.trainerClass).toBe('POKEFANF');

      const sm = new BattleStateMachine(
        PokemonFactory.create('cyndaquil', 20),
        opts.trainerTeam[0],
      );
      sm.setTrainerAI(opts);
      expect(sm.trainerClass).toBe('POKEFANF');
      expect(getTrainerClassAttributes(sm.trainerClass!).baseReward).toBe(20);

      applyTrainerClassGenders(opts.trainerTeam, opts);
      expect(opts.trainerTeam[0].gender).toBe('F');
    });
  });
});
