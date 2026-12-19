import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PartyManagementUI } from '../../src/ui/PartyManagementUI';
import { BagAndMartUI, type BagInventory } from '../../src/ui/BagAndMartUI';
import { BoxManagementUI } from '../../src/ui/BoxManagementUI';
import { DayCareModalUI } from '../../src/ui/DayCareModalUI';
import { KurtCraftingModalUI } from '../../src/ui/KurtCraftingModalUI';
import { MissionLogUI } from '../../src/ui/MissionLogUI';
import { PokemonFactory } from '../../src/battle/PokemonFactory';
import { BoxManager } from '../../src/world/StorageManager';
import { DayCareManager } from '../../src/world/DayCareManager';
import { MissionManager } from '../../src/world/MissionManager';
import {
  MockDocument,
  MockElement,
  installMockDomGlobals,
  createMockContainer,
} from '../helpers/MockDomEnv';

function createInventory(): BagInventory {
  return {
    money: 5000,
    badges: ['zephyr_badge', 'hive_badge'],
    balls: { 'poke-ball': 5, 'great-ball': 2 },
    items: { potion: 3 },
    keyItems: ['town_map'],
    tms: ['tm31', 'hm01'],
    berries: { red_apricorn: 3, blu_apricorn: 2 },
  };
}

function isTagContainedInRawHtml(html: string, parentId: string, childId: string): boolean {
  const openTagRegex = /<(\/?)([a-z0-9]+)([^>]*)>/gi;
  const stack: Array<{ tag: string; id: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = openTagRegex.exec(html)) !== null) {
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    const selfClosing = /\/\s*$/.test(attrs) || ['img', 'input', 'br', 'hr', 'meta', 'link'].includes(tag);
    if (isClose) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          stack.splice(i);
          break;
        }
      }
      continue;
    }
    const idMatch = attrs.match(/\bid=(?:"([^"]*)"|'([^']*)')/i);
    const id = idMatch ? (idMatch[1] ?? idMatch[2]) : '';
    if (id === childId) {
      return stack.some((entry) => entry.id === parentId);
    }
    if (!selfClosing) {
      stack.push({ tag, id });
    }
  }
  return false;
}

function resolveDialogAccessibleName(dialog: MockElement, container: MockElement, doc: MockDocument): string {
  const labelledBy = dialog.getAttribute('aria-labelledby')?.trim() ?? '';
  if (labelledBy) {
    const parts = labelledBy
      .split(/\s+/)
      .map((id) => {
        const target = dialog.querySelector(`#${id}`) || container.querySelector(`#${id}`) || doc.getElementById(id);
        if (!target) return '';
        return (target.innerText || target.textContent || '').trim();
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' ');
    return '';
  }

  return dialog.getAttribute('aria-label')?.trim() ?? '';
}

function getRenderedDialogs(container: MockElement): MockElement[] {
  const dialogs: MockElement[] = [];
  const walk = (el: MockElement): void => {
    if (el.getAttribute('role') === 'dialog') {
      dialogs.push(el);
    }
    for (const child of el.children) {
      walk(child);
    }
  };
  walk(container);
  return dialogs;
}

function assertDialogSemantics(
  container: MockElement,
  doc: MockDocument,
  expectedId: string,
  expectedTitleId: string,
  expectedNameContains: string
): MockElement {
  const dialogs = getRenderedDialogs(container);
  expect(dialogs.length).toBeGreaterThanOrEqual(1);

  const dialog = container.querySelector(`#${expectedId}`);
  expect(dialog, `Expected modal root #${expectedId} to exist in rendered DOM`).not.toBeNull();
  expect(dialog!.getAttribute('role')).toBe('dialog');
  expect(dialog!.getAttribute('aria-modal')).toBe('true');
  expect(dialog!.getAttribute('aria-labelledby')).toBe(expectedTitleId);

  // MockElement.innerHTML flattens sibling tags; fall back to container lookup and verify nesting in raw HTML.
  const nestedTitle = dialog!.querySelector(`#${expectedTitleId}`);
  const titleEl = nestedTitle || container.querySelector(`#${expectedTitleId}`);
  expect(titleEl, `Expected visible title element #${expectedTitleId}`).not.toBeNull();
  if (!nestedTitle) {
    const rawHtml = (dialog!.parent as unknown as { _innerHTML?: string } | null)?._innerHTML ?? '';
    expect(
      isTagContainedInRawHtml(rawHtml, expectedId, expectedTitleId),
      `Expected #${expectedTitleId} to be nested inside #${expectedId} in rendered HTML`
    ).toBe(true);
  }

  const accessibleName = resolveDialogAccessibleName(dialog!, container, doc);
  expect(accessibleName.length).toBeGreaterThan(0);
  expect(accessibleName).toContain(expectedNameContains);

  return dialog!;
}

interface ModalVariantCase {
  label: string;
  containerId: string;
  dialogId: string;
  titleId: string;
  expectedName: string;
  openAndCheck: (doc: MockDocument, container: MockElement) => () => void;
}

const MART_VARIANTS: Array<{ martId: string | undefined; expectedTitle: string }> = [
  { martId: undefined, expectedTitle: 'POKé MART' },
  { martId: 'cherrygrove_mart', expectedTitle: 'POKé MART' },
  { martId: 'goldenrod_dept_store_3f', expectedTitle: 'DEPT. STORE 3F (TMS)' },
  { martId: 'goldenrod_dept_store_4f', expectedTitle: 'DEPT. STORE 4F (GIFTS)' },
  { martId: 'goldenrod_dept_store_5f', expectedTitle: 'DEPT. STORE 5F (STONES & VITAMINS)' },
  { martId: 'goldenrod_dept_store_6f', expectedTitle: 'VENDING MACHINE' },
  { martId: 'goldenrod_dept_store_roof', expectedTitle: 'VENDING MACHINE' },
  { martId: 'celadon_dept_store_3f', expectedTitle: 'DEPT. STORE 3F (TMS)' },
  { martId: 'celadon_dept_store_4f', expectedTitle: 'DEPT. STORE 4F (GIFTS)' },
  { martId: 'celadon_dept_store_5f', expectedTitle: 'DEPT. STORE 5F (STONES & VITAMINS)' },
  { martId: 'celadon_dept_store_6f', expectedTitle: 'VENDING MACHINE' },
];

const VARIANT_CASES: ModalVariantCase[] = [
  {
    label: 'PartyManagementUI — deployable squad view',
    containerId: 'modal-container',
    dialogId: 'party-management-modal',
    titleId: 'party-management-title',
    expectedName: 'DEPLOYABLE SQUAD',
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('cyndaquil', 5), PokemonFactory.create('pidgey', 4)];
      const ui = new PartyManagementUI('modal-container', party);
      ui.open();
      assertDialogSemantics(container, doc, 'party-management-modal', 'party-management-title', 'DEPLOYABLE SQUAD');
      return () => {
        container.querySelector('#close-party-modal-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'PartyManagementUI — summary view',
    containerId: 'modal-container',
    dialogId: 'party-management-modal',
    titleId: 'party-management-title',
    expectedName: 'DEPLOYABLE SQUAD',
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('totodile', 6)];
      const ui = new PartyManagementUI('modal-container', party);
      ui.open();
      container.querySelector('.party-slot-card')?.click();
      container.querySelector('.party-action-summary-btn')?.click();
      assertDialogSemantics(container, doc, 'party-management-modal', 'party-management-title', 'DEPLOYABLE SQUAD');
      return () => {
        container.querySelector('#close-party-modal-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'PartyManagementUI — empty party state',
    containerId: 'modal-container',
    dialogId: 'party-management-modal',
    titleId: 'party-management-title',
    expectedName: 'DEPLOYABLE SQUAD',
    openAndCheck: (doc, container) => {
      const ui = new PartyManagementUI('modal-container', []);
      ui.open();
      assertDialogSemantics(container, doc, 'party-management-modal', 'party-management-title', 'DEPLOYABLE SQUAD');
      return () => {
        container.querySelector('#close-party-modal-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'BagAndMartUI — Bag ITEMS/TMS/BALLS tabs',
    containerId: 'modal-container',
    dialogId: 'bag-modal',
    titleId: 'bag-modal-title',
    expectedName: 'POKéMON BAG',
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('chikorita', 5)];
      const ui = new BagAndMartUI('modal-container', createInventory(), party);
      ui.open('ITEMS');
      assertDialogSemantics(container, doc, 'bag-modal', 'bag-modal-title', 'POKéMON BAG');

      container.querySelector('#tab-tms')?.click();
      assertDialogSemantics(container, doc, 'bag-modal', 'bag-modal-title', 'POKéMON BAG');

      container.querySelector('#tab-balls')?.click();
      assertDialogSemantics(container, doc, 'bag-modal', 'bag-modal-title', 'POKéMON BAG');

      return () => {
        container.querySelector('#close-bag-modal-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  ...MART_VARIANTS.map(({ martId, expectedTitle }): ModalVariantCase => ({
    label: `BagAndMartUI — Mart (${martId ?? 'default'})`,
    containerId: 'modal-container',
    dialogId: 'bag-modal',
    titleId: 'bag-modal-title',
    expectedName: expectedTitle,
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('cyndaquil', 5)];
      const ui = new BagAndMartUI('modal-container', createInventory(), party);
      ui.openMart(martId);
      assertDialogSemantics(container, doc, 'bag-modal', 'bag-modal-title', expectedTitle);
      return () => {
        container.querySelector('#close-bag-modal-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  })),
  {
    label: 'BoxManagementUI — desktop box view & next box',
    containerId: 'modal-container',
    dialogId: 'box-management-card',
    titleId: 'box-management-title',
    expectedName: "BILL'S PC // POKÉMON STORAGE MATRIX",
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('cyndaquil', 5)];
      const boxManager = new BoxManager();
      const ui = new BoxManagementUI('modal-container');
      ui.open(party, boxManager);
      assertDialogSemantics(container, doc, 'box-management-card', 'box-management-title', "BILL'S PC // POKÉMON STORAGE MATRIX");

      container.querySelector('#box-next-btn')?.click();
      assertDialogSemantics(container, doc, 'box-management-card', 'box-management-title', "BILL'S PC // POKÉMON STORAGE MATRIX");

      return () => {
        container.querySelector('#box-close-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'BoxManagementUI — mobile party tab',
    containerId: 'modal-container',
    dialogId: 'box-management-card',
    titleId: 'box-management-title',
    expectedName: "BILL'S PC // POKÉMON STORAGE MATRIX",
    openAndCheck: (doc, container) => {
      const party = [PokemonFactory.create('cyndaquil', 5)];
      const boxManager = new BoxManager();
      const ui = new BoxManagementUI('modal-container');
      ui.open(party, boxManager);
      container.querySelector('#mobile-tab-party')?.click();
      assertDialogSemantics(container, doc, 'box-management-card', 'box-management-title', "BILL'S PC // POKÉMON STORAGE MATRIX");
      return () => {
        container.querySelector('#box-close-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'DayCareModalUI — desktop nursery view & deposit selector',
    containerId: 'overworld-hud-container',
    dialogId: 'daycare-modal-container',
    titleId: 'daycare-modal-title',
    expectedName: 'DAY-CARE NURSERY',
    openAndCheck: (doc, container) => {
      const manager = new DayCareManager();
      const party = [PokemonFactory.create('cyndaquil', 5), PokemonFactory.create('sentret', 3)];
      let closed = false;
      const ui = new DayCareModalUI(manager, 'overworld-hud-container');
      ui.open({
        onClose: () => {
          closed = true;
        },
        onDeposit: () => false,
        onWithdraw: () => null,
        onCollectEgg: () => null,
        getPlayerMoney: () => 2500,
        getPlayerParty: () => party,
      });
      assertDialogSemantics(container, doc, 'daycare-modal-container', 'daycare-modal-title', 'DAY-CARE NURSERY');

      container.querySelector('#daycare-deposit-slot-0-btn')?.click();
      assertDialogSemantics(container, doc, 'daycare-modal-container', 'daycare-modal-title', 'DAY-CARE NURSERY');

      return () => {
        container.querySelector('#daycare-close-btn')?.click();
        expect(closed).toBe(true);
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
  {
    label: 'DayCareModalUI — mobile viewport (375px)',
    containerId: 'overworld-hud-container',
    dialogId: 'daycare-modal-container',
    titleId: 'daycare-modal-title',
    expectedName: 'DAY-CARE NURSERY',
    openAndCheck: (doc, container) => {
      const win = globalThis.window as { innerWidth?: number };
      const prevWidth = win.innerWidth;
      win.innerWidth = 375;
      const manager = new DayCareManager();
      const ui = new DayCareModalUI(manager, 'overworld-hud-container');
      ui.open({
        onClose: () => {},
        onDeposit: () => false,
        onWithdraw: () => null,
        onCollectEgg: () => null,
        getPlayerMoney: () => 500,
        getPlayerParty: () => [PokemonFactory.create('pidgey', 4)],
      });
      assertDialogSemantics(container, doc, 'daycare-modal-container', 'daycare-modal-title', 'DAY-CARE NURSERY');
      return () => {
        container.querySelector('#daycare-close-btn')?.click();
        win.innerWidth = prevWidth;
      };
    },
  },
  {
    label: 'KurtCraftingModalUI — initial mount & Apricorn slot switch',
    containerId: 'overworld-hud-container',
    dialogId: 'kurt-crafting-container',
    titleId: 'kurt-crafting-title',
    expectedName: 'CUSTOM APRICORN POKé BALL FORGE',
    openAndCheck: (doc, container) => {
      const counts: Record<string, number> = { red_apricorn: 3, blu_apricorn: 2 };
      let closed = false;
      const ui = new KurtCraftingModalUI('overworld-hud-container', {
        getApricornCount: (id) => counts[id] ?? 0,
        onSubmitOrder: () => {},
        onClose: () => {
          closed = true;
        },
      });
      assertDialogSemantics(container, doc, 'kurt-crafting-container', 'kurt-crafting-title', 'CUSTOM APRICORN POKé BALL FORGE');

      const bluSlot = container.querySelector('#slot-apricorn-blu_apricorn') as unknown as {
        onclick?: (e: { preventDefault: () => void; stopPropagation: () => void }) => void;
      } | null;
      expect(bluSlot).not.toBeNull();
      bluSlot?.onclick?.({ preventDefault: () => {}, stopPropagation: () => {} });
      assertDialogSemantics(container, doc, 'kurt-crafting-container', 'kurt-crafting-title', 'CUSTOM APRICORN POKé BALL FORGE');

      return () => {
        const closeBtn = container.querySelector('#btn-close-craft') as unknown as {
          onclick?: (e: { preventDefault: () => void; stopPropagation: () => void }) => void;
        } | null;
        expect(closeBtn).not.toBeNull();
        closeBtn?.onclick?.({ preventDefault: () => {}, stopPropagation: () => {} });
        expect(closed).toBe(true);
        ui.destroy();
      };
    },
  },
  {
    label: 'MissionLogUI — ALL/MAIN/SIDE/COMPLETED tabs',
    containerId: 'modal-container',
    dialogId: 'mission-log-card',
    titleId: 'mission-log-title',
    expectedName: 'MISSION LOG // PROTOCOL ARCHIVE',
    openAndCheck: (doc, container) => {
      const missionManager = new MissionManager();
      const ui = new MissionLogUI('modal-container', missionManager);
      ui.open('ALL');
      assertDialogSemantics(container, doc, 'mission-log-card', 'mission-log-title', 'MISSION LOG // PROTOCOL ARCHIVE');

      for (const tabId of ['#mission-tab-main', '#mission-tab-side', '#mission-tab-completed']) {
        container.querySelector(tabId)?.click();
        assertDialogSemantics(container, doc, 'mission-log-card', 'mission-log-title', 'MISSION LOG // PROTOCOL ARCHIVE');
      }

      return () => {
        container.querySelector('#close-mission-log-btn')?.click();
        expect(ui.isOpen()).toBe(false);
      };
    },
  },
];

describe('Modal dialog ARIA semantics (Batch 1)', () => {
  let doc: MockDocument;
  let origInnerWidth: number | undefined;

  beforeEach(() => {
    ({ doc } = installMockDomGlobals());
    // PartyManagementUI writes element.dataset.slotIndex; MockElement omits dataset.
    const origCreateElement = doc.createElement.bind(doc);
    doc.createElement = ((tag: string) => {
      const el = origCreateElement(tag) as MockElement & { dataset: Record<string, string> };
      el.dataset = {};
      return el;
    }) as typeof doc.createElement;
    const win = globalThis.window as { innerWidth?: number };
    origInnerWidth = win.innerWidth;
    win.innerWidth = 1280;
    createMockContainer('modal-container', doc);
    createMockContainer('overworld-hud-container', doc);
  });

  afterEach(() => {
    const win = globalThis.window as { innerWidth?: number };
    win.innerWidth = origInnerWidth;
  });

  it.each(VARIANT_CASES)('$label exposes role="dialog", aria-modal="true", and a non-empty aria-labelledby name', (variant) => {
    const container = doc.getElementById(variant.containerId)!;
    const cleanup = variant.openAndCheck(doc, container);
    cleanup();
  });
});
