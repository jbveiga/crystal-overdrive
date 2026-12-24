import { it } from 'vitest';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'fs';
import { createDefaultMissions } from '../../src/world/missionData';

it('dump', () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((n) => {
    const p = `${d}/${n}`;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|json)$/.test(p) && !p.includes('src/world/missions/')) files.push(p);
  });
  walk('src'); walk('public/assets/data');
  const lines = files.flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => ({ f, i: i + 1, l })));
  const rows: string[] = [];
  const seen = new Set<string>();
  for (const m of createDefaultMissions()) {
    const flags: [string | undefined, string][] = [
      [m.unlockedAtStoryFlag, `${m.id} unlock`], [m.completedAtStoryFlag, `${m.id} complete`],
      ...m.steps.map((s): [string | undefined, string] => [s.storyFlag, `${s.id} map=${s.targetMapId}`]),
    ];
    for (const [flag, where] of flags) {
      if (!flag || seen.has(flag)) continue;
      seen.add(flag);
      const hits = lines.filter(({ l }) => [`'${flag}'`, `"${flag}"`, `\`${flag}\``].some((q) => l.includes(q)));
      const writes = hits.filter(({ l }) => !/\.has\(|includes\(/.test(l) || /\.add\(/.test(l));
      const adds = hits.filter(({ l }) => /\.add\(|push\(|[Ff]lag\w*:/.test(l));
      rows.push(`${adds.length ? 'ok ' : writes.length ? 'CHECK ' : 'NONE '}${flag} [${where}] ${adds.length ? '' : writes.slice(0, 3).map((h) => `${h.f}:${h.i} ${h.l.trim().slice(0, 90)}`).join(' | ')}`);
    }
  }
  writeFileSync('/tmp/mflags187.txt', rows.sort().join('\n'));
});
