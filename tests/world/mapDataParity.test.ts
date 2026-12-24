import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { MapData } from '../../src/types/map';

const data = path.resolve(__dirname, '../../public/assets/data');
const read = (p: string): unknown => JSON.parse(fs.readFileSync(path.join(data, p), 'utf8'));

// The game loads maps/<id>.json; many tests read the bundle. `npm run build` does not
// regenerate the bundle: after editing a map, run `npm run build:maps`.
describe('world_maps.json matches maps/*.json', () => {
  const bundle = read('world_maps.json') as MapData[];
  const ids = fs.readdirSync(path.join(data, 'maps')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

  it('holds the same maps', () => {
    expect(bundle.map((m) => m.id).sort()).toEqual(ids.sort());
  });

  it('has every field of every map equal', () => {
    const byId = new Map(bundle.map((m) => [m.id, m as unknown as Record<string, unknown>]));
    const differing: string[] = [];
    for (const id of ids) {
      const file = read(`maps/${id}.json`) as Record<string, unknown>;
      const copy = byId.get(id) ?? {};
      for (const key of new Set([...Object.keys(file), ...Object.keys(copy)])) {
        if (JSON.stringify(file[key]) !== JSON.stringify(copy[key])) differing.push(`${id}.${key}`);
      }
    }
    expect(differing).toEqual([]);
  });
});
