import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SPECIAL_POINTERS_PATH = path.join(ROOT, 'scripts', 'pokecrystal_raw', 'data__events__special_pointers.asm');
const AUDIT_DOC_PATH = path.join(ROOT, 'docs', 'original-feature-audit.md');

function parseSpecialNames(asm: string): string[] {
  const names: string[] = [];
  for (const line of asm.split(/\r?\n/)) {
    const match = /^\s*add_special\s+([A-Za-z0-9_]+)/.exec(line);
    if (match) names.push(match[1]);
  }
  return names;
}

describe('docs/original-feature-audit.md', () => {
  const asm = fs.readFileSync(SPECIAL_POINTERS_PATH, 'utf8');
  const specialNames = parseSpecialNames(asm);
  const doc = fs.readFileSync(AUDIT_DOC_PATH, 'utf8');

  it('lists all 169 specials from data__events__special_pointers.asm', () => {
    expect(specialNames).toHaveLength(169);
    expect(new Set(specialNames).size).toBe(169);
  });

  it('includes every special name exactly once as a valid table row', () => {
    const section1 = doc.split('## 2. Event Script Families Audit')[0];
    const rowRegex = /^\|\s*`([A-Za-z0-9_]+)`\s*\|\s*[^|]+\|\s*(present|partial|missing)\s*\|\s*([^|]+)\|/gm;
    const rows: Array<{ name: string; status: string; files: string }> = [];
    let m: RegExpExecArray | null;
    while ((m = rowRegex.exec(section1)) !== null) {
      rows.push({ name: m[1], status: m[2], files: m[3].trim() });
    }

    expect(rows).toHaveLength(169);

    const rowCounts = new Map<string, number>();
    for (const r of rows) {
      rowCounts.set(r.name, (rowCounts.get(r.name) ?? 0) + 1);
    }

    for (const name of specialNames) {
      expect(rowCounts.get(name), `Special ${name} should appear once in table`).toBe(1);
      const tokenMatches = doc.match(new RegExp(`\`${name}\``, 'g')) ?? [];
      expect(tokenMatches.length, `Special \`${name}\` should appear exactly once in doc`).toBe(1);
    }

    for (const r of rows) {
      expect(specialNames, `Unexpected special in audit doc: ${r.name}`).toContain(r.name);
      if (r.status === 'present' || r.status === 'partial') {
        const fileRefs = [...r.files.matchAll(/`((?:src|scripts)\/[^`]+)`/g)].map((fm) => fm[1]);
        expect(fileRefs.length, `Row for ${r.name} (${r.status}) must cite at least one file`).toBeGreaterThan(0);
        for (const rel of fileRefs) {
          expect(fs.existsSync(path.join(ROOT, rel)), `Referenced file missing for ${r.name}: ${rel}`).toBe(true);
        }
      }
    }
  });
});
