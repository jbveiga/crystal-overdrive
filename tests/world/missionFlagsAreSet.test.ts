import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { createDefaultMissions } from '../../src/world/missionData';

const root = path.resolve(__dirname, '../..');
const flags = new Set<string>();
for (const m of createDefaultMissions()) {
  for (const f of [m.unlockedAtStoryFlag, m.completedAtStoryFlag, ...m.steps.map((s) => s.storyFlag)]) {
    if (f) flags.add(f);
  }
}
const sources = fs
  .readdirSync(path.join(root, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && !f.replace(/\\/g, '/').startsWith('world/missions/'))
  .map((f) => fs.readFileSync(path.join(root, 'src', f), 'utf8'))
  .join('\n');

describe('every mission-log flag is set somewhere', () => {
  it('has a setter for each unlock, step and completion flag', () => {
    const unset = [...flags].filter((f) => {
      if (sources.includes(`.add('${f}')`)) return false;
      // Kanto leaders are added from a table: `flag: '...'`, then `.add(leaderConfig.flag)`.
      if (sources.includes(`flag: '${f}',\n            badge:`) && sources.includes('.add(leaderConfig.flag)')) return false;
      // MissionManager.registerMapEntry adds `entered_<mapId>` for any map walked into.
      const map = f.match(/^entered_(.+)$/)?.[1];
      return !(map && fs.existsSync(path.join(root, 'public/assets/data/maps', `${map}.json`)));
    });
    expect(unset).toEqual([]);
  });
});
