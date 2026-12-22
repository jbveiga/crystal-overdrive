import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MapData, PokemonInstance } from '../../src/types/game';
import type { NpcInteractionContext, TriggerBattleOptions } from '../../src/types/gameContext';
import { BattleController } from '../../src/battle/BattleController';
import { BattleStateMachine } from '../../src/battle/BattleStateMachine';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { createNpcsByMap } from '../../src/world/npcData';
import { createDefaultNpcInteractionRouter } from '../../src/world/interactions';
import {
  MockDocument,
  installMockDomGlobals,
  resetDefaultContainers,
} from '../helpers/MockDomEnv';

const repoRoot = path.resolve(__dirname, '../..');
const asmPath = path.join(repoRoot, 'scripts/pokecrystal_raw/data__trainers__parties.asm');
const jsonMapsDir = path.join(repoRoot, 'public/assets/data/maps');

interface AsmMon {
  level: number;
  species: string;
  moves?: string[];
}

interface AsmParty {
  label: string;
  type: string;
  mons: AsmMon[];
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parsePartiesByLabel(asmText: string): Map<string, AsmParty> {
  const byLabel = new Map<string, AsmParty>();
  let label = '';
  let current: AsmParty | null = null;
  for (const rawLine of asmText.split(/\r?\n/)) {
    const commentMatch = rawLine.match(/;(.*)$/);
    const raw = rawLine.replace(/;.*$/, '').trim();
    const comment = commentMatch ? commentMatch[1].trim() : '';
    if (!raw) {
      if (/^[A-Z0-9_]+\s*\(\d+\)/.test(comment)) label = comment;
      continue;
    }
    const header = raw.match(/^db\s+"[^"]+",\s*(TRAINERTYPE_[A-Z_]+)$/);
    if (header) {
      current = { label, type: header[1], mons: [] };
      continue;
    }
    if (raw === 'db -1' && current) {
      if (current.label) byLabel.set(current.label, current);
      current = null;
      label = '';
      continue;
    }
    const mon = raw.match(/^db\s+(.+)$/);
    if (mon && current) {
      const parts = mon[1].split(',').map((p) => p.trim());
      const level = Number(parts[0]);
      const species = norm(parts[1]);
      if (current.type === 'TRAINERTYPE_MOVES') {
        const moves = parts.slice(2, 6).filter((m) => m !== 'NO_MOVE').map(norm);
        current.mons.push({ level, species, moves });
      } else {
        current.mons.push({ level, species });
      }
    }
  }
  return byLabel;
}

function loadMapJson(mapId: string): MapData {
  return JSON.parse(fs.readFileSync(path.join(jsonMapsDir, `${mapId}.json`), 'utf8')) as MapData;
}

const TARGET_TRAINERS = [
  { mapId: 'violet_gym', npcId: 'falkner', asmLabel: 'FALKNER (1)', expectedIsGymLeader: true },
  { mapId: 'violet_gym', npcId: 'bird_keeper_abe', asmLabel: 'BIRD_KEEPER (2)', expectedIsGymLeader: false },
  { mapId: 'violet_gym', npcId: 'bird_keeper_rod', asmLabel: 'BIRD_KEEPER (1)', expectedIsGymLeader: false },
  { mapId: 'route_42', npcId: 'route_42_fisher_tully', asmLabel: 'FISHER (7)', expectedIsGymLeader: false },
] as const;

describe('Falkner, Violet Gym trainers, and Fisher Tully real battle start', () => {
  let mockDoc: MockDocument;
  let hud: OverworldHUD;
  const router = createDefaultNpcInteractionRouter();
  const npcsByMap = createNpcsByMap();
  const asmByLabel = parsePartiesByLabel(fs.readFileSync(asmPath, 'utf8'));

  beforeEach(() => {
    const env = installMockDomGlobals();
    mockDoc = env.doc;
    resetDefaultContainers(mockDoc);
    hud = new OverworldHUD('overworld-hud-container', {
      onMenuToggle: () => {},
      onSpeedToggle: () => {},
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(TARGET_TRAINERS)(
    '$mapId/$npcId starts battle via dialogue click with canonical $asmLabel team, levels, and moves',
    ({ mapId, npcId, asmLabel, expectedIsGymLeader }) => {
      const map = loadMapJson(mapId);
      const npc = npcsByMap[mapId]?.find((n) => n.id === npcId);
      expect(npc, `NPC ${mapId}/${npcId} must exist`).toBeDefined();
      const asmParty = asmByLabel.get(asmLabel);
      expect(asmParty, `asm label ${asmLabel} must exist`).toBeDefined();

      let startedBattle: { lead: PokemonInstance; options: TriggerBattleOptions } | null = null;
      const defeatedTrainers = new Set<string>();
      const storyFlags = new Set<string>();

      const ctx = {
        player: { direction: 'UP', isMoving: false },
        getOppositeDirection: BattleController.getOppositeDirection,
        storyFlags,
        defeatedTrainers,
        playerParty: [PokemonFactory.create('chikorita', 10, ['tackle', 'growl'])],
        inventory: { badges: [], tms: [], items: {} },
        missionManager: { checkStoryFlags: vi.fn() },
        audioManager: { playSfx: vi.fn() },
        buildTrainerTeamInstances: (trainer: typeof npc) =>
          BattleController.buildTrainerTeamInstances(trainer!),
        openDialogue: (pages: string[], speaker?: string, onComplete?: () => void) => {
          hud.openDialogue(pages, speaker, onComplete);
        },
        triggerBattle: (opponent: PokemonInstance, options: TriggerBattleOptions = {}) => {
          startedBattle = { lead: opponent, options };
        },
        handleTrainerDefeatRewards: vi.fn(),
        saveCurrentGame: vi.fn(),
        showToast: vi.fn(),
      } as unknown as NpcInteractionContext;

      const handled = router.dispatch(npc!, map, ctx);
      expect(handled).toBe(true);
      expect(startedBattle).toBeNull();

      // Advance real rendered #dialogue-box with clicks until the battle starts.
      const dialogueBox = mockDoc.getElementById('dialogue-box');
      expect(dialogueBox).not.toBeNull();
      for (let clicks = 0; clicks < 10 && !startedBattle; clicks++) {
        dialogueBox!.click();
      }

      expect(startedBattle, `Battle should start for ${mapId}/${npcId}`).not.toBeNull();
      expect(startedBattle!.options.isTrainer).toBe(true);
      expect(Boolean(startedBattle!.options.isGymLeader)).toBe(expectedIsGymLeader);

      const team = startedBattle!.options.trainerTeam ?? [startedBattle!.lead];
      expect(team.length).toBe(asmParty!.mons.length);

      // Start real BattleStateMachine with the player lead and opponent lead.
      const bsm = new BattleStateMachine(ctx.playerParty[0], startedBattle!.lead);
      expect(bsm.enemyPokemon.speciesId).toBe(team[0].speciesId);
      expect(bsm.enemyPokemon.level).toBe(team[0].level);
      expect(bsm.enemyPokemon.moves.map((m) => m.moveId)).toEqual(team[0].moves.map((m) => m.moveId));

      for (let i = 0; i < asmParty!.mons.length; i++) {
        const expected = asmParty!.mons[i];
        const actual = team[i];
        expect(norm(actual.speciesId), `${npcId} #${i} species`).toBe(norm(expected.species));
        expect(actual.level, `${npcId} #${i} level`).toBe(expected.level);
        if (expected.moves && expected.moves.length > 0) {
          expect(
            actual.moves.map((m) => norm(m.moveId)),
            `${npcId} #${i} moves`,
          ).toEqual(expected.moves.map(norm));
        }
      }
    },
  );
});
