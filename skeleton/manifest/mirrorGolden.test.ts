import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseManifest } from './parse';
import { printManifest } from './print';

// camera-mirror-fix, task 2.6 (clauses 3.1, 3.9): a manifest with none of the new fields (`zones.from`, `zones.to`, `airOptIn`) prints byte-identical to what it printed
// before this spec, and every other unknown field is still an error. The golden file was printed by the code before any camera-mirror-fix change.

const root = join(import.meta.dirname, '../..');
const golden = readFileSync(join(root, 'tests/fixtures/manifestZones.golden.json'), 'utf8');
const text = golden.trimEnd();
const parse = (t: string) => parseManifest(t, { recordingPaths: new Set() });

describe('camera-mirror-fix preservation: the manifest', () => {
  it('a manifest with zones and a line, and none of the new fields, prints byte-identical to the golden text', () => {
    const parsed = parse(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(printManifest(parsed.manifest)).toBe(golden);
    // parse(print(m)) equals m.
    const again = parse(printManifest(parsed.manifest));
    expect(again.ok && again.manifest).toEqual(parsed.manifest);
  });

  it('every other unknown field is still an error, at the root, in zones and in an item', () => {
    const base = JSON.parse(text) as Record<string, unknown> & { zones: Record<string, unknown>; items: Record<string, unknown>[] };
    const cases: ReadonlyArray<readonly [string, (m: typeof base) => void]> = [
      ['root', (m) => void (m['iconn'] = 'x')],
      ['root colour', (m) => void (m['colour'] = 'red')],
      ['zones', (m) => void (m.zones['colour'] = 'red')],
      ['item', (m) => void (m.items[0]!['flavour'] = 'x')],
    ];
    for (const [name, change] of cases) {
      const m = structuredClone(base);
      change(m);
      const r = parse(JSON.stringify(m));
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.message).join('\n'), name).toMatch(/Unknown field/);
    }
  });

  it('the boundary script passes (no app names in the skeleton, apps use only the public entry)', () => {
    // Throws, with the script's output, if it exits non-zero.
    const out = execFileSync('node', [join(root, 'scripts/check-boundaries.mjs')], { cwd: root, encoding: 'utf8' });
    expect(out).toContain('Boundary check passed');
  });
});
