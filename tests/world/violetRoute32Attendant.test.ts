import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createNpcsByMap, isNpcActiveForStoryFlags } from '../../src/world/npcData';
import { getVioletAndAzaleaServiceInteractions } from '../../src/world/interactions/VioletAndAzaleaServiceInteractions';

const COOLTRAINER = 'route_32_cooltrainer_m_19_8';
const flags = (...f: string[]) => new Set<string>(f);

function runHandler(npcId: string, storyFlags: Set<string>) {
  const reg = getVioletAndAzaleaServiceInteractions().find((r) => r.npcIds?.includes(npcId))!;
  const ctx: any = {
    storyFlags,
    inventory: { balls: {}, items: {}, badges: [] as string[], tms: [] },
    playerName: 'GOLD',
    openDialogue: vi.fn((_p: string[], _s: string, cb?: () => void) => cb?.()),
    showToast: vi.fn(),
    saveCurrentGame: vi.fn(),
  };
  const handled = reg.handler({ id: npcId, speaker: 'COOLTRAINER' } as any, {} as any, ctx);
  return { handled, ctx };
}

describe('Violet City south exit to Route 32 (open from start) & Route 32 Miracle Seed giver', () => {
  it('has no blocking attendants at (14,33)/(15,33) and lets a fresh player walk south from Violet City to Route 32 with no event', () => {
    const f = flags();
    const violetNpcs = createNpcsByMap().violet_city;
    expect(violetNpcs.find((n: any) => n.id === 'violet_r32_attendant_w')).toBeUndefined();
    expect(violetNpcs.find((n: any) => n.id === 'violet_r32_attendant_e')).toBeUndefined();
    expect(violetNpcs.find((n: any) => n.id === 'violet_r32_attendant_side')).toBeUndefined();

    const activeNpcs = violetNpcs.filter((n: any) => isNpcActiveForStoryFlags(n.id, f));
    for (const [x, y] of [[14, 33], [15, 33]]) {
      expect(activeNpcs.find((n: any) => n.x === x && n.y === y)).toBeUndefined();
    }

    const violetMap = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/violet_city.json'), 'utf8'));
    const route32Map = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/route_32.json'), 'utf8'));

    expect(violetMap.connections.SOUTH).toEqual({ mapId: 'route_32', offset: 0 });
    expect((violetMap.coordEvents || []).filter((e: any) => e.y >= 31)).toHaveLength(0);
    expect((violetMap.signs || []).filter((s: any) => s.y >= 31)).toHaveLength(0);

    // Both corridor lanes (x=14 and x=15) are unobstructed from y=31 all the way to the south border and onto Route 32
    for (const x of [14, 15]) {
      for (let y = 31; y < violetMap.height; y++) {
        expect([0, 2]).toContain(violetMap.collisionGrid[y * violetMap.width + x]);
        expect(activeNpcs.find((n: any) => n.x === x && n.y === y)).toBeUndefined();
      }
      expect([0, 2]).toContain(route32Map.collisionGrid[0 * route32Map.width + x]);
    }
  });

  it('Route 32 CooltrainerM stands at the original position (19,8) on a walkable tile', () => {
    const npcs = createNpcsByMap().route_32;
    const map = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/route_32.json'), 'utf8'));
    const giver = npcs.find((n: any) => n.id === COOLTRAINER)!;
    expect(giver.x).toBe(19);
    expect(giver.y).toBe(8);
    expect([0, 2]).toContain(map.collisionGrid[giver.y * map.width + giver.x]);
  });

  it('Route 32 CooltrainerM refuses when badge or egg is missing, without giving the seed', () => {
    for (const f of [flags(), flags('falkner_defeated'), flags('togepi_egg_received')]) {
      const { handled, ctx } = runHandler(COOLTRAINER, f);
      expect(handled).toBe(true);
      expect(ctx.inventory.items.miracle_seed).toBeUndefined();
      expect(f.has('received_miracle_seed')).toBe(false);
    }
  });

  it('Route 32 CooltrainerM with Zephyr Badge + Mystery Egg gives exactly one Miracle Seed', () => {
    const f = flags('route_32_entered', 'falkner_defeated', 'togepi_egg_received');
    const { handled, ctx } = runHandler(COOLTRAINER, f);
    expect(handled).toBe(true);
    expect(ctx.inventory.items.miracle_seed).toBe(1);
    expect(f.has('received_miracle_seed')).toBe(true);
    expect(f.has('EVENT_GOT_MIRACLE_SEED_IN_ROUTE_32')).toBe(true);
    // Spamming A afterwards never duplicates the item
    const again = runHandler(COOLTRAINER, f);
    expect(again.ctx.inventory.items.miracle_seed).toBeUndefined();
  });

  it('save safety: legacy saves holding received_miracle_seed do not get a duplicate Miracle Seed', () => {
    const f = flags('received_miracle_seed', 'falkner_defeated', 'togepi_egg_received');
    const { handled, ctx } = runHandler(COOLTRAINER, f);
    expect(handled).toBe(true);
    expect(ctx.inventory.items.miracle_seed).toBeUndefined();
  });
});

describe('Route 32 Pokémon Center Fisherman & Old Rod', () => {
  it('gives the Old Rod exactly once as a key item and is placed on a walkable tile', () => {
    const reg = getVioletAndAzaleaServiceInteractions().find((r) => r.npcIds?.includes('r32_old_rod_fisherman'))!;
    const sf = new Set<string>();
    const ctx: any = {
      storyFlags: sf, inventory: { balls: {}, items: {}, keyItems: [] as string[], tms: [] }, playerName: 'GOLD',
      openDialogue: vi.fn((_p: string[], _s: string, cb?: () => void) => cb?.()), showToast: vi.fn(), saveCurrentGame: vi.fn(),
    };
    reg.handler({ id: 'r32_old_rod_fisherman', speaker: 'F' } as any, {} as any, ctx);
    reg.handler({ id: 'r32_old_rod_fisherman', speaker: 'F' } as any, {} as any, ctx);
    expect(ctx.inventory.keyItems.filter((k: string) => k === 'old_rod')).toHaveLength(1);
    expect(sf.has('has_old_rod')).toBe(true);

    const npc = createNpcsByMap().route_32_poke_center.find((n: any) => n.id === 'r32_old_rod_fisherman')!;
    const map = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/route_32_poke_center.json'), 'utf8'));
    expect([0, 2]).toContain(map.collisionGrid[npc.y * map.width + npc.x]);
  });
});

describe('Route 32 SlowpokeTail merchant (foreshadows the Slowpoke Well crisis)', () => {
  it('stands on a walkable tile off the Pokémon Center approach and quotes the unaffordable ¥1,000,000 price', () => {
    const npc: any = createNpcsByMap().route_32.find((n: any) => n.id === 'r32_slowpoke_tail_merchant')!;
    const map = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../public/assets/data/maps/route_32.json'), 'utf8'));
    expect([0, 2]).toContain(map.collisionGrid[npc.y * map.width + npc.x]);
    expect(`${npc.x},${npc.y}`).not.toBe('11,74'); // tile directly in front of the Pokémon Center door
    expect(JSON.stringify(npc.dialogue ?? npc.pages ?? npc)).toContain('1,000,000');
  });
});
