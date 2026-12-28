import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { TOUCH_TARGET_CSS, TOUCH_TARGET_MODAL_IDS } from '../../src/ui/styles/globalNeoKantoStyles';

// No layout engine in vitest: this guards the stylesheet contract (every screen's
// buttons/tabs/toggles get a 44px floor on touch / <=768px, nothing wider than the screen).
// The real 390px measurement is done by the orchestrator's smoke check.
const OWNERS: Record<string, string> = {
  'pokedex-modal': 'src/ui/start-menu/StartMenuDomSetup.ts',
  'settings-modal': 'src/ui/start-menu/StartMenuDomSetup.ts',
  'trainer-card-modal': 'src/ui/start-menu/StartMenuDomSetup.ts',
  'save-confirm-modal': 'src/ui/start-menu/StartMenuDomSetup.ts',
  'bag-modal': 'src/ui/BagAndMartUI.ts',
  'mission-log-modal': 'src/ui/MissionLogUI.ts',
  'party-management-modal': 'src/ui/PartyManagementUI.ts',
};

describe('touch targets on start-menu screens', () => {
  it('covers every screen and each id is a real element id in source', () => {
    expect(Object.keys(OWNERS).sort()).toEqual([...TOUCH_TARGET_MODAL_IDS].sort());
    for (const id of TOUCH_TARGET_MODAL_IDS) {
      expect(readFileSync(OWNERS[id], 'utf8'), id).toContain(`'${id}'`);
    }
  });

  it('applies on coarse pointers and narrow screens', () => {
    expect(TOUCH_TARGET_CSS).toContain('@media (pointer: coarse), (max-width: 768px)');
  });

  for (const id of TOUCH_TARGET_MODAL_IDS) {
    for (const tail of ['button', 'select', '[role="tab"]', '[role="switch"]']) {
      it(`#${id} ${tail} gets 44x44 floor`, () => {
        expect(TOUCH_TARGET_CSS).toContain(`#${id} ${tail}`);
      });
    }
  }

  it('sets 44px floors, width containment and wrapping filter tabs', () => {
    expect(TOUCH_TARGET_CSS).toMatch(/min-height: 44px !important/);
    expect(TOUCH_TARGET_CSS).toMatch(/min-width: 44px !important/);
    expect(TOUCH_TARGET_CSS).toMatch(/max-width: 100% !important/);
    expect(TOUCH_TARGET_CSS).toContain('max-width: 100vw');
    expect(TOUCH_TARGET_CSS).toContain('flex-wrap: wrap');
  });
});
