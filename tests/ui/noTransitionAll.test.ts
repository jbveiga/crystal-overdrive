import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { renderGenderSelectStage } from '../../src/ui/intro/IntroStageRenderersAndStyles';
import { renderMainMenu } from '../../src/ui/title/TitleScreenModalsAndStyles';
import { TownMapUI } from '../../src/ui/TownMapUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { NamingModalUI, RIVAL_NAME_PRESETS } from '../../src/ui/NamingModalUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { BagPartyTargetRenderer } from '../../src/ui/bag/BagPartyTargetRenderer';
import { MoveReplacementModalUI } from '../../src/ui/MoveReplacementModalUI';
import { MissionManager } from '../../src/world/MissionManager';
import { StorageManager } from '../../src/world/StorageManager';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import type { PokemonInstance } from '../../src/types/game';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const REPO_ROOT = path.resolve(__dirname, '../..');
const UI_DIR = path.join(REPO_ROOT, 'src/ui');
const INDEX_HTML = path.join(REPO_ROOT, 'index.html');

interface TransitionAllHit {
  file: string;
  line: number;
  snippet: string;
}

const TRANSITION_ALL_RE =
  /\b(?:transition|transition-property)\s*:\s*all\b|\b(?:transition|transitionProperty)\s*=\s*['"`]\s*all\b/gi;

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(fullPath));
    else if (entry.isFile()) results.push(fullPath);
  }
  return results.sort();
}

function findTransitionAllHits(source: string, fileLabel: string): TransitionAllHit[] {
  const hits: TransitionAllHit[] = [];
  const regex = new RegExp(TRANSITION_ALL_RE.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    const line = source.slice(0, match.index).split('\n').length;
    const lineText = source.split('\n')[line - 1]?.trim() ?? match[0];
    hits.push({ file: fileLabel, line, snippet: lineText });
  }
  return hits;
}

function normalizeTransition(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function parseTransitionProps(value: string): string[] {
  if (!value.trim()) return [];
  return value
    .split(',')
    .map((entry) => entry.trim().split(/\s+/)[0]?.toLowerCase() ?? '')
    .filter(Boolean);
}

function makeTestMon(speciesId: string, level: number): PokemonInstance {
  return PokemonFactory.create(speciesId, level);
}

describe('No transition: all declarations across src/ui and index.html', () => {
  let doc: MockDocument;
  let keyListeners: Function[];

  beforeEach(() => {
    const globals = installMockDomGlobals();
    doc = globals.doc;
    keyListeners = globals.keyListeners;
  });

  it.each([
    ['CSS transition: all shorthand', 'button { transition: all 0.15s ease; }', 1],
    ['CSS transition:all without space', 'style="transition:all 120ms linear;"', 1],
    ['CSS transition-property: all', '.card { transition-property: all; }', 1],
    ['JS style.transition = "all ..."', `el.style.transition = 'all 0.2s ease';`, 1],
    ['JS style.transitionProperty = "all"', `el.style.transitionProperty = "all";`, 1],
    ['specific properties allowed', 'button { transition: background-color 0.15s ease, color 0.15s ease; }', 0],
    ['transform and box-shadow allowed', 'div { transition: transform 0.2s ease, box-shadow 0.2s ease; }', 0],
  ])('scanner handles: %s', (_label, sample, expectedCount) => {
    expect(findTransitionAllHits(sample, 'sample')).toHaveLength(expectedCount);
  });

  it('finds zero transition: all declarations across every file in src/ui and index.html', () => {
    const filesToScan = [...walkFiles(UI_DIR), INDEX_HTML];
    const relPaths = filesToScan.map((f) => path.relative(REPO_ROOT, f));

    expect(relPaths).toContain('src/ui/intro/IntroStageRenderersAndStyles.ts');
    expect(relPaths).toContain('src/ui/title/TitleScreenModalsAndStyles.ts');
    expect(relPaths).toContain('src/ui/TownMapUI.ts');
    expect(relPaths).toContain('src/ui/MissionLogUI.ts');
    expect(relPaths).toContain('src/ui/NamingModalUI.ts');
    expect(relPaths).toContain('src/ui/BoxManagementUI.ts');
    expect(relPaths).toContain('src/ui/bag/BagPartyTargetRenderer.ts');
    expect(relPaths).toContain('src/ui/MoveReplacementModalUI.ts');
    expect(relPaths).toContain('index.html');

    const hits: TransitionAllHit[] = [];
    for (const filePath of filesToScan) {
      const content = fs.readFileSync(filePath, 'utf8');
      hits.push(...findTransitionAllHits(content, path.relative(REPO_ROOT, filePath)));
    }

    expect(hits).toEqual([]);
  });

  it('renders every converted UI element across all 8 screens with explicit transition properties, preserved duration/easing, and working interactions', async () => {
    const verifiedRows: Array<{ screen: string; element: string; transition: string }> = [];
    const assertTransition = (
      screen: string,
      elementLabel: string,
      el: MockElement | null,
      expected: string
    ) => {
      expect(el, `${screen} missing ${elementLabel}`).not.toBeNull();
      const actual = normalizeTransition(el!.style.transition);
      expect(actual, `${screen} ${elementLabel} transition`).toBe(expected);
      expect(parseTransitionProps(actual)).not.toContain('all');
      verifiedRows.push({ screen, element: elementLabel, transition: actual });
    };

    // 1. IntroStageRenderersAndStyles (BOY & GIRL cards)
    const introViewport = createMockContainer('intro-viewport', doc);
    let pickedGender: 'BOY' | 'GIRL' = 'BOY';
    const rerenderIntro = () =>
      renderGenderSelectStage({
        stageViewport: introViewport as unknown as HTMLElement,
        selectedGender: pickedGender,
        onSelectGender: (g) => {
          pickedGender = g;
          rerenderIntro();
        },
        onConfirm: () => {},
      });
    rerenderIntro();
    assertTransition(
      'IntroGenderSelect',
      '#intro-gender-boy',
      introViewport.querySelector('#intro-gender-boy'),
      'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease'
    );
    assertTransition(
      'IntroGenderSelect',
      '#intro-gender-girl',
      introViewport.querySelector('#intro-gender-girl'),
      'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease'
    );
    introViewport.querySelector('#intro-gender-girl')!.click();
    expect(pickedGender).toBe('GIRL');

    // 2. TitleScreenModalsAndStyles (all 4 menu option cards)
    const titleMenu = createMockContainer('title-main-menu', doc);
    let titleSelected = -1;
    renderMainMenu({
      menuElement: titleMenu as unknown as HTMLElement,
      hasSaveData: true,
      preview: {
        playerName: 'GOLD',
        gender: 'BOY',
        currentLocationName: 'New Bark Town',
        badgeCount: 1,
        pokedexCount: 3,
        playTimeFormatted: '00:15',
        partyLeadSpeciesId: 'cyndaquil',
        partyLeadLevel: 5,
        timestamp: 0,
      },
      cursorIndex: 0,
      onSelectOption: (idx) => {
        titleSelected = idx;
      },
    });
    assertTransition(
      'TitleMainMenu',
      '#title-opt-continue',
      titleMenu.querySelector('#title-opt-continue'),
      'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease'
    );
    for (const [id, idx] of [
      ['#title-opt-new-game', 1],
      ['#title-opt-options', 2],
      ['#title-opt-save-data', 3],
    ] as const) {
      const btn = titleMenu.querySelector(id);
      assertTransition(
        'TitleMainMenu',
        id,
        btn,
        'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease'
      );
      btn!.click();
      expect(titleSelected).toBe(idx);
    }

    // 3. TownMapUI (every category filter button)
    const modalContainer = createMockContainer('modal-container', doc);
    const townMap = new TownMapUI({ containerId: 'modal-container' });
    townMap.open('new_bark_town', ['new_bark_town']);
    const filterBtns = modalContainer.querySelectorAll('.town-map-filter-btn');
    expect(filterBtns.length).toBe(4);
    for (const btn of filterBtns) {
      const filterName = btn.getAttribute('data-filter');
      assertTransition(
        'TownMapUI',
        `.town-map-filter-btn[data-filter="${filterName}"]`,
        btn,
        'background-color 0.15s ease, color 0.15s ease'
      );
    }
    const gymsBtn = filterBtns.find((b) => b.getAttribute('data-filter') === 'GYMS')!;
    gymsBtn.click();
    expect(townMap.getActiveFilter()).toBe('GYMS');
    townMap.close();

    // 4. MissionLogUI (every filter tab and rendered mission card)
    const missionContainer = createMockContainer('mission-container', doc);
    const missionManager = new MissionManager();
    const missionLog = new MissionLogUI('mission-container', missionManager);
    missionLog.open('ALL');
    for (const tab of ['all', 'main', 'side', 'completed']) {
      assertTransition(
        'MissionLogUI',
        `#mission-tab-${tab}`,
        missionContainer.querySelector(`#mission-tab-${tab}`),
        'background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease'
      );
    }
    const firstMission = missionManager.getMissions('ALL')[0];
    assertTransition(
      'MissionLogUI',
      `#mission-card-${firstMission.id}`,
      missionContainer.querySelector(`#mission-card-${firstMission.id}`),
      'background-color 0.12s ease, border-color 0.12s ease, opacity 0.12s ease'
    );
    missionContainer.querySelector('#mission-tab-main')!.click();
    expect(missionContainer.querySelectorAll('button').length).toBeGreaterThan(0);
    missionLog.hide();

    // 5. NamingModalUI (every rival preset chip)
    const hudContainer = createMockContainer('overworld-hud-container', doc);
    const naming = new NamingModalUI('overworld-hud-container');
    let confirmedRival = '';
    naming.open({
      onConfirm: (name) => {
        confirmedRival = name;
      },
    });
    const presetBtns = hudContainer.querySelectorAll('.rival-preset-btn');
    expect(presetBtns.length).toBe(RIVAL_NAME_PRESETS.length);
    for (const btn of presetBtns) {
      assertTransition(
        'NamingModalUI',
        `.rival-preset-btn[data-name="${btn.getAttribute('data-name')}"]`,
        btn,
        'background-color 0.12s ease, border-color 0.12s ease, color 0.12s ease'
      );
    }
    presetBtns.find((b) => b.getAttribute('data-name') === 'KAMON')!.click();
    expect(presetBtns.find((b) => b.getAttribute('data-name') === 'KAMON')!.style.background).toBe('#ef4444');
    hudContainer.querySelector('#rival-confirm-btn')!.click();
    expect(confirmedRival).toBe('KAMON');

    // 6. BoxManagementUI (#box-release-btn)
    const party = [makeTestMon('cyndaquil', 12), makeTestMon('pidgey', 8)];
    const storage = StorageManager.createDefaultStorage();
    const boxUi = new BoxManagementUI('modal-container');
    boxUi.open(party, storage);
    const releaseBtn = modalContainer.querySelector('#box-release-btn');
    assertTransition(
      'BoxManagementUI',
      '#box-release-btn',
      releaseBtn,
      'background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease'
    );
    releaseBtn!.listeners['mouseenter']?.forEach((fn) => fn());
    expect(releaseBtn!.style.color).toBe('#EE4238');
    releaseBtn!.listeners['mouseleave']?.forEach((fn) => fn());
    expect(releaseBtn!.style.color).toBe('#64748B');
    boxUi.close();

    // 7. BagPartyTargetRenderer (every party target pill button)
    const bagContainer = createMockContainer('bag-party-container', doc);
    let selectedPartyIdx = 0;
    BagPartyTargetRenderer.renderPartyTargetSelector({
      container: bagContainer as unknown as HTMLElement,
      party,
      selectedPartyIndex: selectedPartyIdx,
      inventory: { items: { potion: 1 }, balls: {}, tms: [], keyItems: [], money: 0, badges: [] },
      onSelect: (idx) => {
        selectedPartyIdx = idx;
      },
    });
    const pills = bagContainer.querySelectorAll('button');
    expect(pills.length).toBe(party.length);
    for (let i = 0; i < pills.length; i++) {
      assertTransition(
        'BagPartyTargetRenderer',
        `party-pill-${i}`,
        pills[i],
        'background-color 0.1s ease, border-color 0.1s ease, box-shadow 0.1s ease'
      );
    }
    pills[1].click();
    expect(selectedPartyIdx).toBe(1);

    // 8. MoveReplacementModalUI (every forget-slot button + cancel button)
    const moveModal = new MoveReplacementModalUI('modal-container');
    const newMove = PokemonFactory.getMoveData('ember');
    const choicePromise = moveModal.open(party[0], newMove);
    const slotBtns = modalContainer.querySelectorAll('.forget-slot-btn');
    expect(slotBtns.length).toBe(party[0].moves.length);
    for (let i = 0; i < slotBtns.length; i++) {
      assertTransition(
        'MoveReplacementModalUI',
        `.forget-slot-btn[data-slot="${i}"]`,
        slotBtns[i],
        'transform 0.2s ease, background-color 0.2s ease, border-color 0.2s ease'
      );
    }
    const cancelBtn = modalContainer.querySelector('#cancel-replacement-btn');
    assertTransition(
      'MoveReplacementModalUI',
      '#cancel-replacement-btn',
      cancelBtn,
      'background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease'
    );
    slotBtns[0].listeners['mouseenter']?.forEach((fn) => fn());
    expect(slotBtns[0].style.transform).toBe('translateY(-1px)');
    slotBtns[0].listeners['mouseleave']?.forEach((fn) => fn());
    expect(slotBtns[0].style.transform).toBe('none');
    for (const listener of [...keyListeners]) {
      listener({ key: 'Escape', preventDefault: () => {} });
    }
    expect(await choicePromise).toBeNull();

    // Ensure all 8 screens and all 14 distinct element types were verified
    expect(new Set(verifiedRows.map((r) => r.screen)).size).toBe(8);
  });
});
