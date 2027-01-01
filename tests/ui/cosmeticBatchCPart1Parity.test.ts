import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { LATE_JOHTO_AND_LEAGUE_MISSIONS } from '../../src/world/missions/lateJohtoAndLeagueMissions';
import { handleDragonsDenGuard } from '../../src/world/interactions/BlackthornGymAndDragonDenInteractions';
import { npcsByMap } from '../../src/world/npcData';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { StorageManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import {
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const RAW_DIR = path.join(REPO_ROOT, 'scripts/pokecrystal_raw');

const normalize = (lines: string[] | undefined): string =>
  (lines ?? []).join(' ').replace(/\s+/g, ' ').trim();

function extractAsmText(fileName: string, label: string): string {
  const src = fs.readFileSync(path.join(RAW_DIR, fileName), 'utf8');
  const lines = src.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `${label}:`);
  if (start < 0) throw new Error(`Label ${label} not found in ${fileName}`);
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === 'done' || t === 'prompt') break;
    const m = t.match(/^(?:text|line|para|cont)\s+"(.*)"$/);
    if (m) out.push(m[1]);
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

describe('Cosmetic Batch C (QA, UI, Radio) parity checks', () => {
  let modalContainer: ReturnType<typeof createMockContainer>;

  beforeEach(() => {
    const globals = installMockDomGlobals();
    modalContainer = createMockContainer('modal-container', globals.doc);
  });

  it('S06, S14, S15 mission texts match actual game conditions', () => {
    const byId = new Map(LATE_JOHTO_AND_LEAGUE_MISSIONS.map((m) => [m.id, m]));
    const s06 = byId.get('S06')!;
    const s14 = byId.get('S14')!;
    const s15 = byId.get('S15')!;

    expect(s06.summary).not.toMatch(/Dunsparce/i);
    expect(s06.summary).toMatch(/Flash/i);

    expect(s14.summary).not.toMatch(/Surf|island/i);
    expect(s14.steps[0].description).not.toMatch(/Surf|island/i);
    expect(s14.summary).toMatch(/Mystic Water/i);

    expect(s15.summary).toMatch(/battle or catch/i);
    expect(s15.steps[0].description).toMatch(/battle or catch/i);
  });

  it('handleDragonsDenGuard grants entry on clair_defeated OR has_rising_badge', () => {
    const guardNpc = { id: 'blackthorn_city_gramps_2', speaker: '👴 GRAMPS' } as any;
    const cases: Array<[string[], boolean]> = [
      [[], false],
      [['clair_defeated'], true],
      [['has_rising_badge'], true],
      [['clair_defeated', 'has_rising_badge'], true],
    ];

    for (const [flags, allowed] of cases) {
      let pages: string[] = [];
      handleDragonsDenGuard(guardNpc, null as any, {
        storyFlags: new Set(flags),
        openDialogue: (p: string[]) => {
          pages = p;
        },
      } as any);
      if (allowed) {
        expect(pages[0], `flags=${flags.join(',')}`).toContain('let you pass');
      } else {
        expect(pages[0], `flags=${flags.join(',')}`).toContain('None may enter');
      }
    }
  });

  it('Blackthorn and Route 6 door guard NPC fallback texts match pokecrystal_raw', () => {
    const checks: Array<[string, string, string, string]> = [
      ['blackthorn_city', 'blackthorn_city_super_nerd_0', 'maps__BlackthornCity.asm', 'Text_ClairIsOut'],
      ['blackthorn_city', 'blackthorn_city_super_nerd_1', 'maps__BlackthornCity.asm', 'Text_ClairIsIn'],
      ['blackthorn_city', 'blackthorn_city_gramps_2', 'maps__BlackthornCity.asm', 'BlackthornGrampsRefusesEntryText'],
      ['blackthorn_city', 'blackthorn_city_gramps_3', 'maps__BlackthornCity.asm', 'BlackthornGrampsGrantsEntryText'],
      ['route_6', 'route_6_pokefan_m_0', 'maps__Route6.asm', 'Route6PokefanMText'],
    ];

    for (const [mapId, npcId, asmFile, label] of checks) {
      const npc = npcsByMap[mapId]?.find((n) => n.id === npcId);
      expect(npc, `${mapId}:${npcId}`).toBeDefined();
      const got = normalize((npc as any)!.pages ?? (npc as any)!.dialoguePages ?? (npc as any)!.dialogue);
      const expected = extractAsmText(asmFile, label);
      expect(got, `${mapId}:${npcId} vs ${label}`).toBe(expected);
    }
  });

  it('removes unused Gemini server capability from metadata.json', () => {
    const meta = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'metadata.json'), 'utf8'));
    expect(meta.majorCapabilities).toEqual([]);
  });

  it('removes !important from #box-release-btn colors so hover styles apply cleanly', () => {
    const boxUi = new BoxManagementUI('modal-container');
    boxUi.open(
      [PokemonFactory.create('cyndaquil', 12), PokemonFactory.create('pidgey', 8)],
      StorageManager.createDefaultStorage()
    );

    const releaseBtn = modalContainer.querySelector('#box-release-btn')!;
    expect(releaseBtn.style.background).not.toContain('!important');
    expect(releaseBtn.style.color).not.toContain('!important');
    expect(releaseBtn.style.border).not.toContain('!important');

    releaseBtn.listeners['mouseenter']?.forEach((fn) => fn());
    expect(releaseBtn.style.color).toBe('#EE4238');
    releaseBtn.listeners['mouseleave']?.forEach((fn) => fn());
    expect(releaseBtn.style.color).toBe('#64748B');
    boxUi.close();
  });
});
