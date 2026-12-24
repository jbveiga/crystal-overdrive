import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../..');
const bundlePath = path.join(repoRoot, 'public/assets/data/world_maps.json');
const mapsDir = path.join(repoRoot, 'public/assets/data/maps');

describe('world_maps.json bundle parity with maps/*.json', () => {
  it('contains the exact same set of maps with identical content for every map', () => {
    const bundleArr: Array<Record<string, unknown> & { id: string }> = JSON.parse(
      fs.readFileSync(bundlePath, 'utf8')
    );
    const files = fs
      .readdirSync(mapsDir)
      .filter((f) => f.endsWith('.json'))
      .sort();

    const bundleById = new Map<string, Record<string, unknown>>();
    const duplicateIds: string[] = [];
    for (const entry of bundleArr) {
      if (bundleById.has(entry.id)) {
        duplicateIds.push(entry.id);
      }
      bundleById.set(entry.id, entry);
    }

    expect(duplicateIds, `Duplicate IDs in world_maps.json: ${duplicateIds.join(', ')}`).toEqual([]);

    const fileIds = files.map((f) => f.replace(/\.json$/, ''));
    const fileIdSet = new Set(fileIds);

    const onlyInBundle = [...bundleById.keys()].filter((id) => !fileIdSet.has(id));
    const onlyInFiles = fileIds.filter((id) => !bundleById.has(id));

    expect(onlyInBundle, `Maps only in world_maps.json: ${onlyInBundle.join(', ')}`).toEqual([]);
    expect(onlyInFiles, `Maps only in public/assets/data/maps/: ${onlyInFiles.join(', ')}`).toEqual([]);

    const diffs: string[] = [];
    for (const id of fileIds) {
      const fileData = JSON.parse(fs.readFileSync(path.join(mapsDir, `${id}.json`), 'utf8'));
      const bundleData = bundleById.get(id);
      if (JSON.stringify(bundleData) !== JSON.stringify(fileData)) {
        const allKeys = new Set([
          ...Object.keys(bundleData ?? {}),
          ...Object.keys(fileData ?? {}),
        ]);
        const diffKeys = [...allKeys].filter(
          (k) => JSON.stringify(bundleData?.[k]) !== JSON.stringify(fileData?.[k])
        );
        diffs.push(`${id}: [${diffKeys.join(', ')}]`);
      }
    }

    expect(
      diffs,
      `world_maps.json disagrees with public/assets/data/maps/*.json (run node scripts/build-world-maps.cjs):\n${diffs.join('\n')}`
    ).toEqual([]);
  });
});
