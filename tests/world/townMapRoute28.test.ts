import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { JOHTO_LANDMARKS, JOHTO_CONNECTIONS, resolveCurrentLandmark } from '../../src/world/townMapData';
import { getTownMapPercentCoord, renderSvgTopology } from '../../src/ui/town-map/TownMapStylesAndInspectorRenderer';

const mapsDir = path.resolve(__dirname, '../../public/assets/data/maps');
const mapIds = fs.readdirSync(mapsDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -'.json'.length));
const loadMap = (id: string) => JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8'));
const landmarks = Object.values(JOHTO_LANDMARKS);

/** Cells covered by a link, drawn as `renderTacticalConnections` draws it: straight, or one bend along the longer axis first. */
function linkCells(fromId: string, toId: string): string[] {
  const a = JOHTO_LANDMARKS[fromId];
  const b = JOHTO_LANDMARKS[toId];
  const wide = Math.abs(a.gridX - b.gridX) > Math.abs(a.gridY - b.gridY);
  const bend = wide ? [b.gridX, a.gridY] : [a.gridX, b.gridY];
  const cells: string[] = [];
  let [x, y] = [a.gridX, a.gridY];
  for (const [toX, toY] of [bend, [b.gridX, b.gridY]]) {
    while (x !== toX || y !== toY) {
      x += Math.sign(toX - x);
      y += Math.sign(toY - y);
      cells.push(`${x},${y}`);
    }
  }
  return cells.slice(0, -1);
}

/** Links that run through an unrelated landmark (emptied once all overlaps were untangled). */
const KNOWN_OVERLAPS: string[] = [];

describe('Town map invariants', () => {
  it('draws no link through a landmark it does not connect', () => {
    const overlaps = JOHTO_CONNECTIONS.flatMap((c) => {
      const cells = linkCells(c.from, c.to);
      return landmarks.filter((l) => cells.includes(`${l.gridX},${l.gridY}`)).map((l) => `${c.from}-${c.to} over ${l.id}`);
    });
    expect(overlaps).toEqual(KNOWN_OVERLAPS);
  });

  it('gives every landmark its own grid cell, filed under its own id', () => {
    const cells = landmarks.map((l) => `${l.gridX},${l.gridY}`);
    expect(cells.filter((c, i) => cells.indexOf(c) !== i)).toEqual([]);
    Object.entries(JOHTO_LANDMARKS).forEach(([key, l]) => expect(l.id).toBe(key));
  });

  it('connects only landmarks that exist', () => {
    const unknown = JOHTO_CONNECTIONS.filter((c) => !JOHTO_LANDMARKS[c.from] || !JOHTO_LANDMARKS[c.to]);
    expect(unknown).toEqual([]);
  });

  it('keeps victory_road-route_28 and route_28-silver_cave_outside clear of unrelated links on the grid and rendered SVG', () => {
    const fullCells = (fromId: string, toId: string) => {
      const a = JOHTO_LANDMARKS[fromId];
      const b = JOHTO_LANDMARKS[toId];
      return [`${a.gridX},${a.gridY}`, ...linkCells(fromId, toId), `${b.gridX},${b.gridY}`];
    };
    const svg = renderSvgTopology(new Set());
    const expectedPathD = (fromId: string, toId: string) => {
      const a = JOHTO_LANDMARKS[fromId];
      const b = JOHTO_LANDMARKS[toId];
      const p1 = getTownMapPercentCoord(a.gridX, a.gridY);
      const p2 = getTownMapPercentCoord(b.gridX, b.gridY);
      if (p1.leftPct === p2.leftPct || p1.topPct === p2.topPct) {
        return `M ${p1.leftPct} ${p1.topPct} L ${p2.leftPct} ${p2.topPct}`;
      }
      if (Math.abs(a.gridX - b.gridX) > Math.abs(a.gridY - b.gridY)) {
        return `M ${p1.leftPct} ${p1.topPct} L ${p2.leftPct} ${p1.topPct} L ${p2.leftPct} ${p2.topPct}`;
      }
      return `M ${p1.leftPct} ${p1.topPct} L ${p1.leftPct} ${p2.topPct} L ${p2.leftPct} ${p2.topPct}`;
    };
    const pathSegments = (d: string) => {
      const nums = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      return pts.slice(0, -1).map((p, i) => [p, pts[i + 1]] as const);
    };
    const segsTouch = (s1: readonly [[number, number], [number, number]], s2: readonly [[number, number], [number, number]]) => {
      const [ax1, ay1] = s1[0], [ax2, ay2] = s1[1];
      const [bx1, by1] = s2[0], [bx2, by2] = s2[1];
      return (
        Math.max(ax1, ax2) >= Math.min(bx1, bx2) - 1e-6 &&
        Math.max(bx1, bx2) >= Math.min(ax1, ax2) - 1e-6 &&
        Math.max(ay1, ay2) >= Math.min(by1, by2) - 1e-6 &&
        Math.max(by1, by2) >= Math.min(ay1, ay2) - 1e-6
      );
    };

    const newLinks = [
      { from: 'victory_road', to: 'route_28' },
      { from: 'route_28', to: 'silver_cave_outside' },
    ];
    for (const target of newLinks) {
      expect(JOHTO_CONNECTIONS).toContainEqual(target);
      const targetD = expectedPathD(target.from, target.to);
      expect(svg).toContain(`<path d="${targetD}"`);
      const targetSegs = pathSegments(targetD);
      const targetCells = new Set(fullCells(target.from, target.to));

      const unrelated = JOHTO_CONNECTIONS.filter(
        (c) => c.from !== target.from && c.from !== target.to && c.to !== target.from && c.to !== target.to
      );
      const gridTouches = unrelated
        .filter((c) => fullCells(c.from, c.to).some((cell) => targetCells.has(cell)))
        .map((c) => `${c.from}-${c.to}`);
      const svgTouches = unrelated
        .filter((c) => {
          const otherD = expectedPathD(c.from, c.to);
          expect(svg).toContain(`<path d="${otherD}"`);
          return pathSegments(otherD).some((s2) => targetSegs.some((s1) => segsTouch(s1, s2)));
        })
        .map((c) => `${c.from}-${c.to}`);

      expect(gridTouches).toEqual([]);
      expect(svgTouches).toEqual([]);
    }
    expect(JOHTO_LANDMARKS.silver_cave_outside.gridX).toBeLessThan(JOHTO_LANDMARKS.route_28.gridX);
  });
});

describe('Route 28 and Mt. Silver follow the map data', () => {
  const areas = [
    { id: 'route_28', owns: (id: string) => id.startsWith('route_28') },
    { id: 'silver_cave_outside', owns: (id: string) => id.startsWith('silver_cave') },
  ];

  it.each(areas)('$id: every one of its maps resolves to it', ({ id, owns }) => {
    const own = mapIds.filter(owns);
    expect(own.length).toBeGreaterThan(1);
    own.forEach((mapId) => expect([mapId, resolveCurrentLandmark(mapId)?.id]).toEqual([mapId, id]));
  });

  it.each(areas)('$id: town map links match the borders and doors of its maps', ({ id, owns }) => {
    const neighbours = mapIds.filter(owns).flatMap((mapId) => {
      const map = loadMap(mapId);
      const targets = [
        ...map.warps.map((w: any) => w.targetMapId),
        ...Object.values<any>(map.connections ?? {}).map((c) => c.mapId),
      ];
      return targets.map((t) => resolveCurrentLandmark(t)?.id).filter((t) => t && t !== id);
    });
    const linked = JOHTO_CONNECTIONS.filter((c) => c.from === id || c.to === id).map((c) => (c.from === id ? c.to : c.from));
    expect(linked.sort()).toEqual([...new Set(neighbours)].sort());
  });

  it.each(areas)('$id: listed wild species are those of its maps', ({ id, owns }) => {
    const encountered = mapIds.filter(owns).flatMap((mapId) => {
      const map = loadMap(mapId);
      return [...(map.grassEncounters ?? []), ...(map.waterEncounters ?? [])].map((e: any) => e.speciesId);
    });
    expect([...JOHTO_LANDMARKS[id].wildSpecies!].sort()).toEqual([...new Set(encountered)].sort());
  });

  it('places the Route 28 sign where pokecrystal does, in the file and the bundle', () => {
    const bundle = JSON.parse(fs.readFileSync(path.join(mapsDir, '../world_maps.json'), 'utf8'));
    for (const map of [loadMap('route_28'), bundle.find((m: any) => m.id === 'route_28')]) {
      expect(map.bgEvents).toEqual([{ x: 31, y: 5, speaker: '🪧 ROUTE 28 SIGN', pages: ['ROUTE 28'] }]);
      expect(map.collisionGrid[5 * map.width + 31]).toBe(1);
      expect(map.collisionGrid[6 * map.width + 31]).toBe(0);
    }
  });
});
