import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  handleLanceMartReveal,
  MAHOGANY_MART_LANCE_LEAVES_STEPS,
} from '../../src/world/interactions/MahoganyTownAndLakeInteractions';
import {
  handleExecutivePetrel,
  handleGeneratorElectrode,
  PETREL_LEAVES_STEPS,
  LANCE_BASE_B2F_LEAVES_STEPS,
} from '../../src/world/interactions/MahoganyRocketHideoutInteractions';
import {
  handleDragonMasterElder,
  CLAIR_DRAGON_DEN_LEAVES_STEPS,
} from '../../src/world/interactions/BlackthornGymAndDragonDenInteractions';
import { completeSlowpokeWellProtonVictory } from '../../src/world/interactions/AzaleaAndRuinsQuestInteractions';
import { SuicuneAndBeastsCutscenes } from '../../src/world/SuicuneAndBeastsCutscenes';
import { CUTSCENE_SUFFIX } from '../../src/world/CutsceneWalkOff';
import type { GridEntity } from '../../src/world/GridPhysics';

function readAsm(name: string): string {
  return readFileSync(`scripts/pokecrystal_raw/${name}`, 'utf8');
}

function movement(src: string, label: string): string[] {
  const block = src.split(`${label}:`)[1].split('step_end')[0];
  return [...block.matchAll(/^\s+(?:(?:big|slow|fast_jump)_)?step (UP|DOWN|LEFT|RIGHT)/gm)].map((m) => m[1]);
}

function npc(id: string, x: number, y: number, spriteType = 'lance'): GridEntity {
  return {
    id,
    x,
    y,
    gridX: x,
    gridY: y,
    targetX: x,
    targetY: y,
    renderX: x,
    renderY: y,
    direction: 'DOWN',
    spriteType,
    isMoving: false,
    progress: 0,
  };
}

const tick = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

const MOVEMENT_TABLE = [
  {
    name: 'Mahogany Mart 1F — Lance goes down stairs',
    asm: 'maps__MahoganyMart1F.asm',
    labels: ['MahoganyMart1FLanceGoDownStairsMovement'],
    steps: MAHOGANY_MART_LANCE_LEAVES_STEPS,
  },
  {
    name: 'Team Rocket Base B2F — Lance leaves base after generator cleared',
    asm: 'maps__TeamRocketBaseB2F.asm',
    labels: ['RocketBaseLanceLeavesBaseMovement'],
    steps: LANCE_BASE_B2F_LEAVES_STEPS,
  },
  {
    name: 'Team Rocket Base B3F — Executive Petrel hits table and flees',
    asm: 'maps__TeamRocketBaseB3F.asm',
    labels: ['RocketBaseBossHitsTableMovement', 'RocketBaseBossLeavesMovement'],
    steps: PETREL_LEAVES_STEPS,
  },
  {
    name: "Dragon's Den B1F / Shrine — Clair walks away after awarding TM24",
    asm: 'maps__DragonsDenB1F.asm',
    labels: ['MovementDragonsDen_ClairWalksAway'],
    steps: CLAIR_DRAGON_DEN_LEAVES_STEPS,
  },
] as const;

describe('Mid-to-late Johto cutscene speakers & walk-offs match pokecrystal', () => {
  for (const row of MOVEMENT_TABLE) {
    it(`movement table matches original: ${row.name}`, () => {
      const src = readAsm(row.asm);
      const expected = row.labels.flatMap((label) => movement(src, label));
      expect([...row.steps]).toEqual(expected);
    });
  }

  it('Route 42 Suicune matches Route42SuicuneMovement (UP x3, RIGHT x3) before disappearing', () => {
    const src = readAsm('maps__Route42.asm');
    expect(movement(src, 'Route42SuicuneMovement')).toEqual([
      'UP', 'UP', 'UP', 'RIGHT', 'RIGHT', 'RIGHT',
    ]);

    const npcsByMap: Record<string, GridEntity[]> = { route_42: [] };
    let suicuneAfterUp: { x: number; y: number } | undefined;
    let suicuneAfterRight: { x: number; y: number } | undefined;
    const storyFlags = new Set<string>();
    const ctx: any = {
      player: { x: 24, y: 14, direction: 'RIGHT', isMoving: false, progress: 0 },
      storyFlags,
      npcsByMap,
      setCutsceneLocked: () => {},
      overworldHUD: {
        openDialogue: (_p: string[], _s: string, cb?: () => void) => cb?.(),
        showToast: () => {},
      },
      saveCurrentGame: () => {},
    };

    vi.useFakeTimers();
    try {
      SuicuneAndBeastsCutscenes.triggerRoute42Suicune(ctx);
      vi.advanceTimersByTime(550);
      const s1 = npcsByMap.route_42.find((n) => n.id === 'route42_suicune_cutscene');
      expect(s1).toBeDefined();
      suicuneAfterUp = { x: s1!.x, y: s1!.y };

      vi.advanceTimersByTime(400);
      const s2 = npcsByMap.route_42.find((n) => n.id === 'route42_suicune_cutscene');
      expect(s2).toBeDefined();
      suicuneAfterRight = { x: s2!.x, y: s2!.y };

      vi.advanceTimersByTime(450);
      expect(suicuneAfterUp).toEqual({ x: 26, y: 11 });
      expect(suicuneAfterRight).toEqual({ x: 29, y: 11 });
      expect(npcsByMap.route_42.some((n) => n.id === 'route42_suicune_cutscene')).toBe(false);
      expect(storyFlags.has('EVENT_SAW_SUICUNE_ON_ROUTE_42')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Mahogany Mart 1F: Lance is visible during text, then walks RIGHT 1 tile before disappearing', async () => {
    const lance = npc('mahogany_mart_lance', 4, 6, 'lance');
    const npcsByMap: Record<string, GridEntity[]> = { mahogany_mart: [lance] };
    const seen: { x: number; y: number }[] = [];
    let visibleAtText = false;
    let onClose: (() => void) | undefined;

    const ctx: any = {
      storyFlags: new Set<string>(),
      npcsByMap,
      schedule: (cb: () => void) => {
        for (const n of npcsByMap.mahogany_mart) {
          if (n.id.startsWith('mahogany_mart_lance')) seen.push({ x: n.x, y: n.y });
        }
        cb();
      },
      openDialogue: (_p: string[], _s: string, cb?: () => void) => {
        visibleAtText = npcsByMap.mahogany_mart.some((n) => n.id === 'mahogany_mart_lance');
        onClose = cb;
      },
      saveCurrentGame: () => {},
      showToast: () => {},
    };

    handleLanceMartReveal(lance, { id: 'mahogany_mart', width: 10, tileMap: [] } as any, ctx);
    expect(visibleAtText).toBe(true);
    onClose!();
    await tick();

    expect(seen[seen.length - 1]).toEqual({ x: 5, y: 6 });
    expect(npcsByMap.mahogany_mart).toHaveLength(0);
  });

  it('Team Rocket Base B3F: Petrel is visible during post-battle text, then walks off before disappearing', async () => {
    const petrel = npc('team_rocket_base_b3f_petrel', 8, 3, 'super_nerd');
    const npcsByMap: Record<string, GridEntity[]> = { team_rocket_base_b3f: [petrel] };
    const seen: { x: number; y: number }[] = [];
    let visibleAtText = false;
    let battleEnd: ((res: any) => void) | undefined;
    let onClose: (() => void) | undefined;

    const ctx: any = {
      storyFlags: new Set<string>(),
      npcsByMap,
      schedule: (cb: () => void) => {
        for (const n of npcsByMap.team_rocket_base_b3f) {
          if (n.id.startsWith('team_rocket_base_b3f_petrel')) seen.push({ x: n.x, y: n.y });
        }
        cb();
      },
      openDialogue: (_p: string[], _s: string, cb?: () => void) => {
        visibleAtText = npcsByMap.team_rocket_base_b3f.some((n) => n.id === 'team_rocket_base_b3f_petrel');
        onClose = cb;
      },
      triggerBattle: (_p: any, opts: any) => {
        battleEnd = opts.onBattleEnd;
      },
      saveCurrentGame: () => {},
      renderMap: () => {},
      showToast: () => {},
    };

    handleExecutivePetrel(petrel, { id: 'team_rocket_base_b3f' } as any, ctx);
    onClose!();
    battleEnd!({ winner: 'PLAYER' });
    expect(visibleAtText).toBe(true);
    onClose!();
    await tick();

    expect(seen.length).toBeGreaterThanOrEqual(PETREL_LEAVES_STEPS.length);
    // Final net displacement of PETREL_LEAVES_STEPS from (8, 3): dx = -4, dy = -2 -> (4, 1)
    expect(seen[seen.length - 1]).toEqual({ x: 4, y: 1 });
    expect(npcsByMap.team_rocket_base_b3f).toHaveLength(0);
  });

  it('Team Rocket Base B2F: Lance stays visible during HM06 speech, then walks DOWN x2 + LEFT x6', async () => {
    const lance = npc('team_rocket_base_b2f_lance', 18, 11, 'lance');
    const npcsByMap: Record<string, GridEntity[]> = { team_rocket_base_b2f: [lance] };
    const seen: { x: number; y: number }[] = [];
    let visibleAtSpeech = false;
    let battleEnd: ((res: any) => void) | undefined;
    let onClose: (() => void) | undefined;

    const ctx: any = {
      storyFlags: new Set<string>(['b2f_electrode_1_cleared', 'b2f_electrode_2_cleared']),
      inventory: { tms: [] },
      npcsByMap,
      schedule: (cb: () => void) => {
        for (const n of npcsByMap.team_rocket_base_b2f) {
          if (n.id.startsWith('team_rocket_base_b2f_lance')) seen.push({ x: n.x, y: n.y });
        }
        cb();
      },
      openDialogue: (_p: string[], speaker: string, cb?: () => void) => {
        if (speaker.includes('LANCE')) {
          visibleAtSpeech = npcsByMap.team_rocket_base_b2f.some((n) => n.id.startsWith('team_rocket_base_b2f_lance'));
        }
        onClose = cb;
      },
      triggerBattle: (_p: any, opts: any) => {
        battleEnd = opts.onBattleEnd;
      },
      saveCurrentGame: () => {},
      renderMap: () => {},
      showToast: () => {},
    };

    handleGeneratorElectrode(npc('b2f_electrode_3', 7, 9, 'voltorb'), { id: 'team_rocket_base_b2f' } as any, ctx);
    onClose!();
    battleEnd!({ winner: 'PLAYER' });
    expect(visibleAtSpeech).toBe(true);
    onClose!();
    await tick();

    expect(seen[seen.length - 1]).toEqual({ x: 12, y: 13 });
    expect(npcsByMap.team_rocket_base_b2f.some((n) => n.id.includes(CUTSCENE_SUFFIX))).toBe(false);
  });

  it('Dragon Shrine: Clair is visible during Elder quiz speech, then walks LEFT x4 before disappearing', async () => {
    const npcsByMap: Record<string, GridEntity[]> = {
      dragon_shrine: [npc('dragon_elder', 5, 3, 'elder')],
    };
    const seen: { x: number; y: number }[] = [];
    let clairVisibleAtSpeech = false;
    let onClose: (() => void) | undefined;

    const ctx: any = {
      playerName: 'GOLD',
      playerParty: [],
      storyFlags: new Set<string>(['clair_defeated']),
      inventory: { badges: [], tms: [] },
      npcsByMap,
      schedule: (cb: () => void) => {
        for (const n of npcsByMap.dragon_shrine) {
          if (n.id.startsWith('dragon_shrine_clair_3')) seen.push({ x: n.x, y: n.y });
        }
        cb();
      },
      openDialogue: (_p: string[], _s: string, cb?: () => void) => {
        clairVisibleAtSpeech = npcsByMap.dragon_shrine.some((n) => n.id.startsWith('dragon_shrine_clair_3'));
        onClose = cb;
      },
      saveCurrentGame: () => {},
      showToast: () => {},
    };

    handleDragonMasterElder(npcsByMap.dragon_shrine[0], { id: 'dragon_shrine' } as any, ctx);
    expect(clairVisibleAtSpeech).toBe(true);
    onClose!();
    await tick();

    expect(seen[seen.length - 1]).toEqual({ x: 1, y: 4 });
    expect(npcsByMap.dragon_shrine.some((n) => n.id.includes(CUTSCENE_SUFFIX))).toBe(false);
  });

  it('Slowpoke Well B1F: Kurt stays visible during his victory speech and is removed after closing', () => {
    const kurt = npc('well_kurt', 11, 6, 'kurt');
    const proton = npc('executive_proton', 5, 2, 'rocket_grunt_m');
    const npcsByMap: Record<string, GridEntity[]> = {
      slowpoke_well_b1f: [kurt, proton],
      azalea_town: [],
    };
    let kurtVisibleAtSpeech = false;
    let protonVisibleAtSpeech = true;
    let onClose: (() => void) | undefined;

    const ctx: any = {
      playerName: 'GOLD',
      defeatedTrainers: new Set<string>(),
      storyFlags: new Set<string>(),
      inventory: { balls: {} },
      npcsByMap,
      openDialogue: (_p: string[], _s: string, cb?: () => void) => {
        kurtVisibleAtSpeech = npcsByMap.slowpoke_well_b1f.some((n) => n.id.startsWith('well_kurt'));
        protonVisibleAtSpeech = npcsByMap.slowpoke_well_b1f.some((n) => n.id === 'executive_proton');
        onClose = cb;
      },
      saveCurrentGame: () => {},
      showToast: () => {},
    };

    completeSlowpokeWellProtonVictory(ctx);
    expect(kurtVisibleAtSpeech).toBe(true);
    expect(protonVisibleAtSpeech).toBe(false);

    onClose!();
    expect(npcsByMap.slowpoke_well_b1f.some((n) => n.id.startsWith('well_kurt'))).toBe(false);
  });
});
