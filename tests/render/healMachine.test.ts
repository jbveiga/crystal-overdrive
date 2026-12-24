import fs from 'fs';
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('pixi.js', () => {
  class Graphics {
    destroyed = false;
    rects = 0;
    position = { set: () => {} };
    clear() { this.rects = 0; return this; }
    rect() { this.rects++; return this; }
    fill() { return this; }
    destroy() { this.destroyed = true; }
  }
  return { Graphics, Container: class {} };
});

import { createNpcsByMap } from '../../src/world/npcData';
import { findHealMachine, playHealMachine } from '../../src/render/HealMachineEffect';

const load = (id: string) => JSON.parse(fs.readFileSync(`public/assets/data/maps/${id}.json`, 'utf8'));
const centers = fs.readdirSync('public/assets/data/maps').filter((f) => f.endsWith('poke_center.json')).map((f) => f.replace('.json', ''));

describe('Pokémon Center healing machine', () => {
  afterEach(() => vi.useRealTimers());

  it('finds the machine beside the nurse in every Pokémon Center', () => {
    expect(centers.length).toBeGreaterThan(0);
    const npcs = createNpcsByMap();
    for (const id of centers) {
      const nurse = npcs[id]?.find((n) => n.spriteType === 'nurse');
      expect(findHealMachine(load(id)), id).toEqual({ x: nurse!.x - 3, y: nurse!.y - 1 });
    }
  });

  it.each([1, 6])('places one ball per party member (%i), then plays the jingle and finishes', (count) => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {});
    const children: any[] = [];
    const sounds = { ball: vi.fn(), jingle: vi.fn() };
    const done = vi.fn();
    expect(playHealMachine({ addChild: (c: any) => children.push(c) } as any, load(centers[0]!), count, sounds, done)).toBe(true);
    vi.advanceTimersByTime((10 + count * 30) * (1000 / 60) + 5);
    expect(sounds.ball).toHaveBeenCalledTimes(count);
    expect(sounds.jingle).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2000);
    expect(done).toHaveBeenCalledTimes(1);
    expect(children[0].destroyed).toBe(true);
    vi.unstubAllGlobals();
  });

  it('draws nothing on a map without a machine', () => {
    const done = vi.fn();
    expect(playHealMachine({ addChild: vi.fn() } as any, load('new_bark_town'), 3, { ball: vi.fn(), jingle: vi.fn() }, done)).toBe(false);
    expect(done).not.toHaveBeenCalled();
  });
});
