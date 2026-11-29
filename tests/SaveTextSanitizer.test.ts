import { describe, it, expect } from 'vitest';
import { SaveManager } from '../src/core/SaveManager';
import { signSaveData } from '../src/core/SaveIntegrity';
import { stripMarkupChars, stripMarkupDeep } from '../src/core/textSanitizer';

const PAYLOAD = '<img src=x onerror="alert(1)">';

describe('Untrusted save text is stripped of HTML markup', () => {
  it('keeps the punctuation canonical names use', () => {
    for (const name of ["FARFETCH'D", 'NIDORAN♀', 'NIDORAN♂', 'MR. MIME', 'PIKACHU (RENTAL)', 'POKéFAN']) {
      expect(stripMarkupChars(name)).toBe(name);
    }
  });

  it('cleans nested strings and keys without touching other values or prototypes', () => {
    const input = JSON.parse('{"a<b":["<x>",{"n":3,"ok":true,"none":null}],"__proto__":{"polluted":1}}');
    const out = stripMarkupDeep(input);
    expect(out['ab']).toEqual(['x', { n: 3, ok: true, none: null }]);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(({} as any).polluted).toBeUndefined();
  });

  it('sanitizes a correctly signed but hostile imported save', async () => {
    const manager = new SaveManager();
    const hostile = SaveManager.createFreshSaveData(PAYLOAD, 'BOY');
    hostile.rivalName = PAYLOAD;
    hostile.party = [{ speciesId: 'cyndaquil', nickname: PAYLOAD, level: 5 } as any];
    hostile.inventory.keyItems = [PAYLOAD];

    expect(await manager.importSaveJson(JSON.stringify(await signSaveData(hostile)))).toBe(true);

    const loaded = await manager.loadGame();
    expect(loaded).not.toBeNull();
    for (const text of [loaded!.player.name, loaded!.rivalName!, loaded!.party[0].nickname!, loaded!.inventory.keyItems![0]]) {
      expect(text).toBe('img src=x onerror=alert(1)');
    }
    expect((await manager.getSavePreview())!.playerName).not.toMatch(/[<>"&]/);
  });
});
