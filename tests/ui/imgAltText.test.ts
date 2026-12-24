import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager, StorageManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { APRICORN_BALL_MAPPINGS } from '../../src/world/KurtCraftingManager';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { BugContestSpecimenSwapModal } from '../../src/ui/BugContestSpecimenSwapModal';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { RadioTowerQuizUI, RADIO_TOWER_QUIZ_QUESTIONS } from '../../src/ui/RadioTowerQuizUI';
import { EvolutionSceneUI } from '../../src/ui/EvolutionSceneUI';
import { IntroSequenceUI } from '../../src/ui/IntroSequenceUI';
import { OverworldHUD } from '../../src/ui/OverworldHUD';
import { StartMenuUI } from '../../src/ui/StartMenuUI';
import { mountGitHubReportButton, type BugReportContext } from '../../src/ui/BugReportModal';
import { getCompleteDexSpecies } from '../../src/ui/start-menu/pokedexData';
import {
  BattleBagAndPartySubModal,
  type BagAndPartyUIContext,
} from '../../src/ui/battle/BattleBagAndPartySubModal';
import { REPO_ROOT, readRepoFile } from '../helpers/SourceInspector';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';
import type { PokemonInstance } from '../../src/types/game';

// ---------------------------------------------------------------------------
// Source scanner
// ---------------------------------------------------------------------------

function skipInterpolation(s: string, start: number): number {
  let i = start + 2;
  let depth = 1;
  let quote = '';
  while (i < s.length && depth > 0) {
    const c = s[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    i++;
  }
  return i;
}

/** Reads the attribute names of the tag whose `<img` ends at `start`. */
function readTagAttributes(s: string, start: number): { names: Set<string>; closed: boolean } {
  const names = new Set<string>();
  let i = start;
  while (i < s.length) {
    if (s[i] === '>') return { names, closed: true };
    if (s.startsWith('${', i)) {
      i = skipInterpolation(s, i);
      continue;
    }
    const name = /^[^\s=/>"'`\\$]+/.exec(s.slice(i))?.[0];
    if (!name) {
      i++;
      continue;
    }
    names.add(name.toLowerCase());
    i += name.length;
    const assign = /^\s*=\s*/.exec(s.slice(i))?.[0];
    if (!assign) continue;
    i += assign.length;
    if (s[i] === '\\') i++;
    const quote = s[i] === '"' || s[i] === "'" ? s[i] : '';
    if (quote) i++;
    while (i < s.length && (quote ? s[i] !== quote : !/[\s>]/.test(s[i]))) {
      i = s.startsWith('${', i) ? skipInterpolation(s, i) : i + 1;
    }
    if (quote) i++;
  }
  return { names, closed: false };
}

interface ImgTag {
  offset: number;
  hasAlt: boolean;
}

function findImgTags(markup: string, baseOffset = 0): ImgTag[] {
  return [...markup.matchAll(/<img(?=[\s/>\\$]|$)/gi)].map((m) => {
    const { names, closed } = readTagAttributes(markup, m.index! + m[0].length);
    return { offset: baseOffset + m.index!, hasAlt: closed && names.has('alt') };
  });
}

/** True for `document.createElement('img')` and `new Image()`. */
function createsImage(node: ts.Node): boolean {
  if (ts.isNewExpression(node)) return node.expression.getText() === 'Image';
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
  const arg = node.arguments[0];
  return (
    node.expression.name.text === 'createElement' &&
    !!arg &&
    ts.isStringLiteralLike(arg) &&
    arg.text.toLowerCase() === 'img'
  );
}

/** Whether a scripted image gets `.alt =` afterwards inside the same function. */
function scriptedImageGetsAlt(creation: ts.Node): boolean {
  let node = creation;
  while (
    ts.isParenthesizedExpression(node.parent) ||
    ts.isAsExpression(node.parent) ||
    ts.isNonNullExpression(node.parent)
  ) {
    node = node.parent;
  }
  const parent = node.parent;
  let target = '';
  if (ts.isVariableDeclaration(parent)) target = parent.name.getText();
  else if (ts.isBinaryExpression(parent) && parent.right === node) target = parent.left.getText();
  if (!target) return false;

  let scope: ts.Node = creation.parent;
  while (!ts.isSourceFile(scope) && !ts.isFunctionLike(scope)) scope = scope.parent;

  let found = false;
  const search = (n: ts.Node): void => {
    if (
      n.pos >= creation.end &&
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(n.left) &&
      n.left.name.text === 'alt' &&
      n.left.expression.getText() === target
    ) {
      found = true;
    }
    ts.forEachChild(n, search);
  };
  search(scope);
  return found;
}

function scanScript(source: string): { tags: ImgTag[]; scripted: Array<{ offset: number; hasAlt: boolean }> } {
  const sf = ts.createSourceFile('scan.ts', source, ts.ScriptTarget.Latest, true);
  const tags: ImgTag[] = [];
  const scripted: Array<{ offset: number; hasAlt: boolean }> = [];
  const visit = (node: ts.Node, inMarkup: boolean): void => {
    const isMarkup = ts.isStringLiteralLike(node) || ts.isTemplateExpression(node);
    if (isMarkup && !inMarkup) tags.push(...findImgTags(node.getText(sf), node.getStart(sf)));
    if (createsImage(node)) scripted.push({ offset: node.getStart(sf), hasAlt: scriptedImageGetsAlt(node) });
    ts.forEachChild(node, (child) => visit(child, inMarkup || isMarkup));
  };
  visit(sf, false);
  return { tags, scripted };
}

function scanFile(relPath: string, source = readRepoFile(relPath)): { tagCount: number; violations: string[] } {
  const at = (text: string, offset: number) => `${relPath}:${text.slice(0, offset).split('\n').length}`;

  if (!relPath.endsWith('.html')) {
    const { tags, scripted } = scanScript(source);
    return {
      tagCount: tags.length,
      violations: [...tags, ...scripted].filter((t) => !t.hasAlt).map((t) => at(source, t.offset)),
    };
  }

  const blank = (m: string) => m.replace(/[^\n]/g, ' ');
  let markup = source.replace(/<!--[\s\S]*?-->/g, blank);
  const violations: string[] = [];
  let tagCount = 0;
  markup = markup.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_m, open, body, close, offset) => {
    const { tags, scripted } = scanScript(body);
    tagCount += tags.length;
    for (const t of [...tags, ...scripted]) {
      if (!t.hasAlt) violations.push(at(source, offset + open.length + t.offset));
    }
    return open + blank(body) + close;
  });
  const tags = findImgTags(markup);
  tagCount += tags.length;
  violations.push(...tags.filter((t) => !t.hasAlt).map((t) => at(source, t.offset)));
  return { tagCount, violations };
}

describe('img alt guard: source scan', () => {
  it('finds no image without alt in src/ or index.html', () => {
    const files = [
      'index.html',
      ...(fs.readdirSync(path.join(REPO_ROOT, 'src'), { recursive: true }) as string[])
        .filter((f) => /\.(ts|tsx|js|html)$/.test(f))
        .map((f) => `src/${f}`),
    ];
    const results = files.map((file) => scanFile(file));
    expect(results.flatMap((r) => r.violations)).toEqual([]);
    // A scanner that stops matching would pass vacuously.
    expect(results.reduce((sum, r) => sum + r.tagCount, 0)).toBeGreaterThanOrEqual(20);
  });

  it('catches a missing alt in HTML markup and inline scripts, ignoring comments', () => {
    const scan = (html: string) => scanFile('x.html', html).violations;
    expect(scan('<body>\n  <img\n    src="a.png">\n</body>')).toEqual(['x.html:2']);
    expect(scan('<img src="a.png" alt="">')).toEqual([]);
    expect(scan('<!-- <img src="a.png"> -->')).toEqual([]);
    expect(scan("<p></p>\n<script>\nfunction f() { const i = document.createElement('img'); }\n</script>")).toEqual(['x.html:3']);
    expect(scan('<script>el.innerHTML = `<img src="a.png">`;</script>')).toEqual(['x.html:1']);
  });

  it.each([
    ['multi-line tag with alt', 'const a = `<img\n  src="a.png"\n  alt="A"\n/>`;', 0],
    ['decorative empty alt', `const a = '<img src="a.png" alt="">';`, 0],
    ['> inside an interpolation and a handler', 'const a = `<img src="${n > 1 ? "a" : "b"}" onerror="if(x>0){}" alt="A">`;', 0],
    ['multi-line tag without alt', 'const a = `<img\n  src="a.png"\n/>`;', 1],
    ['data-alt only', 'const a = `<img data-alt="A" src="a.png">`;', 1],
    ['alt= only inside another value', `const a = \`<img title='alt="A"' src="a.png">\`;`, 1],
    ['tag nested in a template', 'const a = `<div>${ok ? `<img src="a.png">` : ""}</div>`;', 1],
    ['commented-out tag is ignored', '// <img src="a.png">\nconst a = 1;', 0],
    ['createElement with .alt', `function f() { const i = document.createElement('img'); i.alt = ''; }`, 0],
    ['createElement without .alt', `function f() { const i = document.createElement('img'); i.src = 'a'; }`, 1],
    ['.alt set in another function', `function f() { const i = document.createElement('img'); }\nfunction g(i) { i.alt = 'A'; }`, 1],
    ['createElement never stored', `function f() { box.appendChild(document.createElement('img')); }`, 1],
    ['new Image() without .alt', 'function f() { const i = new Image(); }', 1],
  ])('%s', (_label, source, expected) => {
    const { tags, scripted } = scanScript(source as string);
    expect([...tags, ...scripted].filter((t) => !t.hasAlt)).toHaveLength(expected as number);
  });
});

// ---------------------------------------------------------------------------
// Rendered screens
// ---------------------------------------------------------------------------

const NICKNAME = 'ZIPPY';
const SPECIES = getCompleteDexSpecies();
/** Species name as the game names an un-nicknamed Pokémon. */
const NAMES = new Map<string, string>();
let MONS: PokemonInstance[] = [];

function allMons(): PokemonInstance[] {
  if (MONS.length === 0) {
    MONS = SPECIES.map((sp) => {
      const mon = PokemonFactory.create(sp.id, 10);
      NAMES.set(mon.speciesId, mon.nickname.toUpperCase());
      mon.nickname = NICKNAME;
      return mon;
    });
  }
  return MONS;
}

const nameOf = (mon: PokemonInstance): string => NAMES.get(mon.speciesId)!;
const alts = (root: MockElement): Array<string | null> =>
  root.querySelectorAll('img').map((img) => img.getAttribute('alt'));
/** Scripts assign `.alt`, which MockElement keeps as a property rather than an attribute. */
const liveAlt = (img: MockElement): string | null =>
  (img as unknown as { alt?: string }).alt ?? img.getAttribute('alt');
const press = (el: MockElement | null): void => {
  const handler = (el as unknown as { onclick?: (e: unknown) => void } | null)?.onclick;
  if (handler) handler({ preventDefault: () => {}, stopPropagation: () => {} });
  else el!.click();
};

let doc: MockDocument;

function freshDom(): { modal: MockElement; hud: MockElement } {
  ({ doc } = installMockDomGlobals());
  // PartyManagementUI writes element.dataset.slotIndex; MockElement omits dataset.
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => Object.assign(create(tag), { dataset: {} });
  (globalThis.window as { innerWidth?: number }).innerWidth = 1280;
  return {
    modal: createMockContainer('modal-container', doc),
    hud: createMockContainer('overworld-hud-container', doc),
  };
}

describe('img alt text on rendered screens', () => {
  beforeEach(() => {
    freshDom();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('Party list and Summary name every species, not the nickname', () => {
    for (const mon of allMons()) {
      const { modal } = freshDom();
      const ui = new PartyManagementUI('modal-container', [mon]);
      ui.open();
      expect(alts(modal)).toEqual([nameOf(mon)]);
      modal.querySelector('.party-slot-card')!.click();
      modal.querySelector('.party-action-summary-btn')!.click();
      expect(alts(modal)).toEqual([nameOf(mon)]);
      modal.querySelector('#close-party-modal-btn')!.click();
      expect(ui.isOpen()).toBe(false);
    }
  });

  it('Egg Summary says EGG instead of the species inside', () => {
    const { modal } = freshDom();
    const ui = new PartyManagementUI('modal-container', [PokemonFactory.createEgg('togepi')]);
    ui.open();
    modal.querySelector('.party-slot-card')!.click();
    modal.querySelector('.party-action-summary-btn')!.click();
    expect(alts(modal)).toEqual(['EGG']);
    modal.querySelector('#close-party-modal-btn')!.click();
    expect(ui.isOpen()).toBe(false);
  });

  it("Bill's PC grid, party column and inspector name every species", () => {
    const mons = allMons();
    const { modal } = freshDom();
    const boxManager = new BoxManager();
    for (const mon of mons) boxManager.deposit(mon);
    boxManager.changeBox(0);
    const party = [mons[0], PokemonFactory.createEgg('togepi')];
    const ui = new BoxManagementUI('modal-container');
    ui.open(party, boxManager);
    const inspected = () => modal.querySelector('#inspector-front-sprite')!.getAttribute('alt');

    let checkedCount = 0;
    for (let start = 0; start < mons.length; start += StorageManager.BOX_CAPACITY) {
      const inBox = mons.slice(start, start + StorageManager.BOX_CAPACITY);
      expect(alts(modal)).toEqual(expect.arrayContaining(inBox.map(nameOf)));
      inBox.forEach((mon, slot) => {
        modal.querySelectorAll('.box-slot')[slot].click();
        expect(inspected()).toBe(nameOf(mon));
        checkedCount++;
      });
      modal.querySelector('#box-next-btn')!.click();
    }
    expect(checkedCount).toBe(mons.length);

    expect(alts(modal)).toEqual(expect.arrayContaining([nameOf(mons[0]), 'EGG']));
    expect(alts(modal)).not.toContain(NICKNAME);
    modal.querySelectorAll('.party-slot')[1].click();
    expect(inspected()).toBe('EGG');
    ui.close();
  });

  it('Day-Care bays, deposit selector and egg icon', () => {
    const mons = allMons();
    const open = (manager: DayCareManager, party: PokemonInstance[]) => {
      const { hud } = freshDom();
      new DayCareModalUI(manager, 'overworld-hud-container').open({
        onClose: () => {},
        onDeposit: () => false,
        onWithdraw: () => null,
        onCollectEgg: () => null,
        getPlayerMoney: () => 500,
        getPlayerParty: () => party,
      });
      return hud;
    };

    for (let i = 0; i < mons.length; i += 2) {
      const pair = mons.slice(i, i + 2);
      const manager = new DayCareManager();
      pair.forEach((mon) => manager.deposit(mon));
      expect(alts(open(manager, []))).toEqual(pair.map(nameOf));
    }

    const selector = open(new DayCareManager(), mons);
    selector.querySelector('#daycare-deposit-slot-0-btn')!.click();
    expect(alts(selector)).toEqual(mons.map(nameOf));

    const withEgg = new DayCareManager();
    withEgg.setEggReady(true, 'togepi');
    expect(alts(open(withEgg, []))).toEqual(['EGG']);
  });

  it('Bug Contest swap names both specimens for every species', () => {
    const mons = allMons();
    mons.forEach((mon, i) => {
      const { hud } = freshDom();
      const next = mons[(i + 1) % mons.length];
      const ui = new BugContestSpecimenSwapModal('overworld-hud-container', {
        currentSpecimen: mon,
        newCatch: next,
        ballsRemaining: 5,
        timeRemainingSec: 60,
        onDecision: () => {},
      });
      expect(alts(hud)).toEqual([nameOf(mon), nameOf(next)]);
      ui.destroy();
    });
  });

  it('Evolution scene names both sprites for every evolution up to #251', () => {
    vi.useFakeTimers();
    const pairs = allMons().flatMap((mon) =>
      (Dex.species.get(mon.speciesId).evos ?? [])
        .map((name) => Dex.species.get(name))
        .filter((t) => t.num <= 251 && !t.forme)
        .map((target) => ({ mon, target }))
    );
    expect(pairs.length).toBeGreaterThan(100);

    for (const { mon, target } of pairs) {
      const { modal } = freshDom();
      const ui = new EvolutionSceneUI('modal-container');
      void ui.play(mon, target.id, { autoAdvance: false, mutatePokemon: false });
      expect(alts(modal)).toEqual([nameOf(mon), NAMES.get(target.id)]);
      modal.querySelector('#evo-cancel-btn')!.click();
      vi.clearAllTimers();
    }
  });

  // Three rotations so every species is checked as caught, seen and unseen.
  it.each([0, 1, 2])('Pokédex stage and roster thumbnails follow every species without revealing unseen ones (rotation %i)', (rotation) => {
    const { modal } = freshDom();
    const status = (i: number) => (['caught', 'seen', 'unseen'] as const)[(i + rotation) % 3];
    const caught = new Set(SPECIES.filter((_, i) => status(i) === 'caught').map((s) => s.id));
    const seen = new Set(SPECIES.filter((_, i) => status(i) !== 'unseen').map((s) => s.id));
    const menu = new StartMenuUI(
      'modal-container',
      {
        getTrainerName: () => 'GOLD',
        getMoney: () => 0,
        getBadges: () => [],
        getPartyCount: () => 1,
        getCaughtCount: () => caught.size,
        getCaughtSpeciesIds: () => caught,
        getSeenSpeciesIds: () => seen,
        getKeyItems: () => [],
        getPlayTimeSeconds: () => 0,
        getMapName: () => 'New Bark Town',
      },
      { onOpenParty: () => {}, onOpenBag: () => {}, onOpenPokegear: () => {}, onSaveGame: async () => {} }
    );
    menu.open();
    modal.querySelector('#start-opt-pokedex')!.click();

    const rows = () => modal.querySelectorAll('button').filter((b) => b.getAttribute('data-dex-id'));
    expect(rows()).toHaveLength(251);
    const thumbnails = SPECIES.filter((s) => seen.has(s.id)).map((s) => s.name);
    const rosterAlts = () =>
      modal
        .querySelectorAll('img')
        .filter((img) => img.id !== 'dex-stage-sprite')
        .map((img) => img.getAttribute('alt'));
    expect(rosterAlts()).toEqual(thumbnails);

    SPECIES.forEach((sp, i) => {
      rows().find((row) => row.getAttribute('data-dex-id') === sp.id)!.click();
      const stage = modal.querySelector('#dex-stage-sprite')!;
      expect(liveAlt(stage), `${sp.id} (${status(i)})`).toBe(status(i) === 'unseen' ? 'Unknown species' : sp.name);
    });
  });

  it('New-game Marill is named', () => {
    const { modal } = freshDom();
    const intro = new IntroSequenceUI('modal-container');
    intro.start();
    for (let i = 0; i < 3; i++) void intro.advance();
    expect(intro.getStage()).toBe('POKEMON_REVEAL');
    expect(alts(modal)).toContain('Marill');
  });

  it("Prof. Elm's starter choice names each starter", () => {
    const { hud } = freshDom();
    const overworldHud = new OverworldHUD('overworld-hud-container');
    for (const name of ['CYNDAQUIL', 'TOTODILE', 'CHIKORITA']) {
      overworldHud.openStarterChoiceModal(name.toLowerCase() as 'cyndaquil', name, 'FIRE', () => {});
      expect(alts(hud.querySelector('#starter-choice-modal')!)).toEqual([name]);
      hud.querySelector('#starter-confirm-yes')!.click();
    }
  });

  it('every in-game trade names the Pokémon sent and received', () => {
    const dir = path.join(REPO_ROOT, 'src/world/interactions');
    const trades = fs.readdirSync(dir).flatMap((file) =>
      [
        ...readRepoFile(`src/world/interactions/${file}`).matchAll(
          /givenSpeciesId: '(\w+)',\s*givenName: '([^']+)',\s*receivedSpeciesId: '(\w+)',\s*receivedName: '([^']+)',\s*traderName: '([^']+)'/g
        ),
      ].map(([, givenSpeciesId, givenName, receivedSpeciesId, receivedName, traderName]) => ({
        givenSpeciesId,
        givenName,
        receivedSpeciesId,
        receivedName,
        traderName,
      }))
    );
    expect(trades).toHaveLength(4);
    vi.useFakeTimers();

    for (const trade of trades) {
      const { hud } = freshDom();
      new OverworldHUD('overworld-hud-container').playTradeAnimation(trade);
      const img = hud.querySelector('#trade-pokemon-img')!;
      expect(img.getAttribute('alt')).toBe(Dex.species.get(trade.givenSpeciesId).name.toUpperCase());
      vi.advanceTimersByTime(1300);
      expect(liveAlt(img)).toBe(trade.receivedName);
      expect(liveAlt(img)).toContain(Dex.species.get(trade.receivedSpeciesId).name.toUpperCase());
      vi.clearAllTimers();
    }
  });

  it("Kurt's forge names the ball for every Apricorn", () => {
    const { hud } = freshDom();
    const ui = new KurtCraftingModalUI('overworld-hud-container', {
      getApricornCount: () => 1,
      onSubmitOrder: () => {},
      onClose: () => {},
    });
    for (const [key, mapping] of Object.entries(APRICORN_BALL_MAPPINGS)) {
      press(hud.querySelector(`#slot-apricorn-${key}`));
      expect(alts(hud), key).toContain(mapping.ballName);
    }
    ui.destroy();
  });

  it('Battle bag names every ball icon', () => {
    const balls = [
      'Quick Ball', 'Fast Ball', 'Net Ball', 'Dusk Ball', 'Timer Ball', 'Repeat Ball',
      'Nest Ball', 'Dream Ball', 'Ultra Ball', 'Great Ball', 'Poké Ball', 'Master Ball',
    ];
    const idOf = (name: string) => name.toLowerCase().replace('é', 'e').replace(' ', '-');
    const menu = () => doc.createElement('div') as unknown as HTMLElement;
    const bagMenu = doc.createElement('div');
    BattleBagAndPartySubModal.showBagMenu({
      messageBox: menu(),
      actionMenu: menu(),
      fightMenu: menu(),
      partyMenu: menu(),
      bagMenu: bagMenu as unknown as HTMLElement,
      playerParty: [],
      activeBagTab: 'BALLS',
      setActiveBagTab: () => {},
      selectedBagTargetIndex: 0,
      setSelectedBagTargetIndex: () => {},
      itemsInventory: {},
      berriesInventory: {},
      ballsInventory: Object.fromEntries(balls.map((b) => [idOf(b), 1])),
    } as unknown as BagAndPartyUIContext);
    expect(alts(bagMenu)).toEqual(balls);
  });

  it('Radio Tower quiz card and bug report screenshot are described', async () => {
    const { modal } = freshDom();
    new RadioTowerQuizUI('modal-container').open({ onComplete: () => {}, onClose: () => {} });
    for (const q of RADIO_TOWER_QUIZ_QUESTIONS) {
      modal.querySelector(q.correctAnswer ? '#radio-quiz-btn-yes' : '#radio-quiz-btn-no')!.click();
    }
    expect(alts(modal)).toEqual(['Radio Card']);

    const { hud } = freshDom();
    const canvas = Object.assign(doc.createElement('canvas'), { toDataURL: () => 'data:image/png;base64,AA==' });
    doc.body.appendChild(canvas);
    mountGitHubReportButton({
      uiOverlay: hud,
      mapManager: { getCurrentMap: () => ({ id: 'new_bark_town' }) },
      player: { x: 1, y: 1, direction: 'down' },
      getGameState: () => 'OVERWORLD',
      inventory: { money: 0, badges: [], balls: {}, items: {}, keyItems: [], tms: [], berries: {} },
      storyFlags: new Set<string>(),
      playerParty: [],
    } as unknown as BugReportContext);
    hud.querySelector('#github-report-issue-btn')!.click();
    await vi.waitFor(() => expect(alts(doc.body)).toContain('Current Screen Capture'));
  });
});
