import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Dex } from '@pkmn/dex';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager, StorageManager } from '../../src/world/StorageManager';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import {
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

const EGG_ICON_SRC = './assets/sprites/pokemon/icons/egg.png';
const EGG_FRONT_SRC = './assets/sprites/pokemon/egg_front.png';

const SPECIES_IDS: string[] = Dex.species
  .all()
  .filter((s) => s.num >= 1 && s.num <= 251 && !s.forme)
  .sort((a, b) => a.num - b.num)
  .map((s) => s.id);

function freshDom(): { modal: MockElement } {
  const { doc } = installMockDomGlobals();
  const create = doc.createElement.bind(doc);
  doc.createElement = (tag: string) => Object.assign(create(tag), { dataset: {} });
  (globalThis.window as { innerWidth?: number }).innerWidth = 1280;
  return {
    modal: createMockContainer('modal-container', doc),
  };
}

function assertEggImg(img: MockElement, expectedSrc: string, expectedFallback: string, speciesId: string): void {
  expect(img.getAttribute('src'), `${speciesId} src`).toBe(expectedSrc);
  expect(img.getAttribute('alt'), `${speciesId} alt`).toBe('EGG');
  const onerror = img.getAttribute('onerror') ?? '';
  expect(onerror, `${speciesId} onerror fallback`).toContain(expectedFallback);
  expect(onerror, `${speciesId} onerror clears itself`).toContain('this.onerror=null');
  expect(onerror.toLowerCase(), `${speciesId} onerror must not leak species`).not.toContain(speciesId);
}

describe('Egg sprite privacy in Bill\'s PC and Party Summary', () => {
  beforeEach(() => {
    freshDom();
  });

  it('both egg sprite assets exist on disk', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    expect(fs.existsSync(path.join(repoRoot, 'public/assets/sprites/pokemon/icons/egg.png'))).toBe(true);
    expect(fs.existsSync(path.join(repoRoot, 'public/assets/sprites/pokemon/egg_front.png'))).toBe(true);
  });

  it('hides the species inside for all 251 species in Bill\'s PC grid and inspector', () => {
    expect(SPECIES_IDS).toHaveLength(251);
    const { modal } = freshDom();
    const boxManager = new BoxManager();
    for (const speciesId of SPECIES_IDS) {
      boxManager.deposit(PokemonFactory.createEgg(speciesId));
    }
    boxManager.changeBox(0);
    const ui = new BoxManagementUI('modal-container');
    ui.open([], boxManager);

    let checked = 0;
    for (let start = 0; start < SPECIES_IDS.length; start += StorageManager.BOX_CAPACITY) {
      const batch = SPECIES_IDS.slice(start, start + StorageManager.BOX_CAPACITY);
      const slots = modal.querySelectorAll('.box-slot');
      const gridImgs = modal.querySelectorAll('img').filter((img) => img.id !== 'inspector-front-sprite');
      expect(gridImgs).toHaveLength(batch.length);
      batch.forEach((speciesId, slotIdx) => {
        assertEggImg(gridImgs[slotIdx], EGG_ICON_SRC, EGG_FRONT_SRC, speciesId);

        slots[slotIdx].click();
        const inspectorImg = modal.querySelector('#inspector-front-sprite')!;
        assertEggImg(inspectorImg, EGG_FRONT_SRC, EGG_ICON_SRC, speciesId);
        checked++;
      });
      modal.querySelector('#box-next-btn')!.click();
    }

    expect(checked).toBe(251);
    ui.close();
  });

  it('hides the species inside for all 251 species in Bill\'s PC party column and inspector', () => {
    for (let start = 0; start < SPECIES_IDS.length; start += 6) {
      const batch = SPECIES_IDS.slice(start, start + 6);
      const { modal } = freshDom();
      const boxManager = new BoxManager();
      boxManager.changeBox(0);
      const party = batch.map((id) => PokemonFactory.createEgg(id));
      const ui = new BoxManagementUI('modal-container');
      ui.open(party, boxManager);

      const slots = modal.querySelectorAll('.party-slot');
      const partyImgs = modal.querySelectorAll('img').filter((img) => img.id !== 'inspector-front-sprite');
      expect(partyImgs).toHaveLength(batch.length);
      batch.forEach((speciesId, idx) => {
        assertEggImg(partyImgs[idx], EGG_ICON_SRC, EGG_FRONT_SRC, speciesId);

        slots[idx].click();
        const inspectorImg = modal.querySelector('#inspector-front-sprite')!;
        assertEggImg(inspectorImg, EGG_FRONT_SRC, EGG_ICON_SRC, speciesId);
      });
      ui.close();
    }
  });

  it('hides the species inside for all 251 species in Party Summary', () => {
    let checked = 0;
    for (const speciesId of SPECIES_IDS) {
      const { modal } = freshDom();
      const ui = new PartyManagementUI('modal-container', [PokemonFactory.createEgg(speciesId)]);
      ui.open();
      modal.querySelector('.party-slot-card')!.click();
      modal.querySelector('.party-action-summary-btn')!.click();

      const imgs = modal.querySelectorAll('img');
      expect(imgs).toHaveLength(1);
      assertEggImg(imgs[0], EGG_FRONT_SRC, EGG_ICON_SRC, speciesId);

      modal.querySelector('#close-party-modal-btn')!.click();
      expect(ui.isOpen()).toBe(false);
      checked++;
    }
    expect(checked).toBe(251);
  });

  it('still shows the species sprite and fallback for non-egg Pokémon in PC and Summary', () => {
    const { modal } = freshDom();
    const boxMon = PokemonFactory.create('cyndaquil', 5);
    const partyMon = PokemonFactory.create('chikorita', 5);
    const boxManager = new BoxManager();
    boxManager.deposit(boxMon);
    boxManager.changeBox(0);

    const boxUi = new BoxManagementUI('modal-container');
    boxUi.open([partyMon], boxManager);

    const nonInspectorImgs = modal.querySelectorAll('img').filter((img) => img.id !== 'inspector-front-sprite');
    expect(nonInspectorImgs).toHaveLength(2);
    const gridImg = nonInspectorImgs[0];
    expect(gridImg.getAttribute('src')).toBe('./assets/sprites/pokemon/icons/cyndaquil.png');
    expect(gridImg.getAttribute('onerror')).toContain('./assets/sprites/pokemon/cyndaquil_front.png');

    const partyColImg = nonInspectorImgs[1];
    expect(partyColImg.getAttribute('src')).toBe('./assets/sprites/pokemon/icons/chikorita.png');
    expect(partyColImg.getAttribute('onerror')).toContain('./assets/sprites/pokemon/chikorita_front.png');

    modal.querySelectorAll('.box-slot')[0].click();
    const inspectorImg = modal.querySelector('#inspector-front-sprite')!;
    expect(inspectorImg.getAttribute('src')).toBe('./assets/sprites/pokemon/cyndaquil_front.png');
    expect(inspectorImg.getAttribute('onerror')).toContain('./assets/sprites/pokemon/icons/cyndaquil.png');
    boxUi.close();

    const { modal: partyModal } = freshDom();
    const partyUi = new PartyManagementUI('modal-container', [partyMon]);
    partyUi.open();
    partyModal.querySelector('.party-slot-card')!.click();
    partyModal.querySelector('.party-action-summary-btn')!.click();
    const summaryImg = partyModal.querySelectorAll('img')[0];
    expect(summaryImg.getAttribute('src')).toBe('./assets/sprites/pokemon/chikorita_front.png');
    expect(summaryImg.getAttribute('onerror')).toContain('./assets/sprites/pokemon/unown_front.png');
    partyModal.querySelector('#close-party-modal-btn')!.click();
  });
});
