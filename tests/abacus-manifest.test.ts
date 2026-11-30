// The Phantom Abacus manifest against the Skeleton's Manifest_Parser and Manifest_Printer (app-abacus A11, Req 1.8, 20.12).
// It lives in the host `tests/` folder because the parser is a Skeleton internal that an App may not import.
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../skeleton/manifest/parse';
import { printManifest } from '../skeleton/manifest/print';

const text = readFileSync(new URL('../apps/abacus/lesson.json', import.meta.url), 'utf8');
const doc = JSON.parse(text) as Record<string, unknown> & { items: Array<Record<string, unknown>> };

/** What the Skeleton does not parse yet: `demo` with no recording (Skeleton addition S5). `featured` and `practiceTest` are parsed now. */
const PENDING = (path: string): boolean => /^items\[\d+\]\.(?:demo|recording)$/.test(path);

/** The manifest with the pending part replaced by what today's parser needs: a recording path per Item and no `demo`. */
function parseable(): { readonly json: string; readonly paths: ReadonlySet<string> } {
  const copy = structuredClone(doc);
  const paths = new Set<string>();
  for (const it of copy.items) {
    delete it['demo'];
    const path = `recordings/${String(it['id'])}.json`;
    it['recording'] = path;
    paths.add(path);
  }
  return { json: JSON.stringify(copy), paths };
}

describe('lesson.json and the Skeleton parser (A11)', () => {
  it('has no error the parser should not already give for the pending Skeleton parts', () => {
    const r = parseManifest(text, { recordingPaths: new Set() });
    if (r.ok) return; // once S5, 13.1 and 14.1 exist the file parses as it is
    const unexpected = r.errors.filter((e) => !PENDING(e.path));
    expect(unexpected).toEqual([]);
  });

  it.todo('parses as it is, with `demo` and no recording (Skeleton addition S5)');

  // repro of first-run-fixes 1.1, 1.2, 1.4: the real file, as it is, with no workaround. Flipped by task 3.5; the workaround above and the todo go in task 3.6.
  it.fails('parses as it is, with demo and no recording (first-run-fixes)', () => {
    const r = parseManifest(text, { recordingPaths: new Set() });
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors.slice(0, 3))).toBe(true);
  });

  it('parses once the pending part is set aside, and keeps every field it reads', () => {
    const { json, paths } = parseable();
    const r = parseManifest(json, { recordingPaths: paths });
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
    if (!r.ok) return;
    const m = r.manifest;
    expect(m.id).toBe('abacus');
    expect(m.icon).toBe('beads');
    expect(m.coach).toBe('bones');
    expect(m.landmarkers).toEqual(['hands']);
    expect(m.normalisation).toBe('hand');
    expect(m.requiredHands).toEqual(['right']);
    expect(m.inputs).toEqual(['touch', 'air', 'voice']);
    expect(m.penHand).toBe('right');
    expect(m.zones).toEqual({ bands: ['Ones', 'Tens', 'Hundreds'], line: { at: 0.5, label: 'Beam' } });
    expect(m.speechLanguages).toEqual(['en-US']);
    expect(m.supportLevels).toEqual(['visible', 'faded', 'outline', 'invisible']);
    expect(m.items).toHaveLength(28);
    expect(m.levels.map((l) => l.items.length)).toEqual([10, 12, 6]);
    expect(m.order).toBe(1);
  });

  it('prints and parses back to an equal manifest (parse then print then parse)', () => {
    const { json, paths } = parseable();
    const first = parseManifest(json, { recordingPaths: paths });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = parseManifest(printManifest(first.manifest), { recordingPaths: paths });
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.manifest).toEqual(first.manifest);
    expect(printManifest(first.manifest)).toBe(printManifest((second as { manifest: typeof first.manifest }).manifest));
  });

  it('rejects damaged copies, each with an error naming where it is', () => {
    const { json, paths } = parseable();
    const base = JSON.parse(json) as Record<string, unknown> & { items: Array<Record<string, unknown>>; levels: Array<{ id: string; items: string[] }> };
    const damage: ReadonlyArray<readonly [string, (m: typeof base) => void]> = [
      ['speech language "en"', (m) => (m['speechLanguages'] = ['en'])],
      ['unknown icon', (m) => (m['icon'] = 'abacus')],
      ['audience over 80 characters', (m) => (m['audience'] = 'x'.repeat(81))],
      ['empty audience', (m) => (m['audience'] = '  ')],
      ['unknown coach', (m) => (m['coach'] = 'robot')],
      ['air without hands', (m) => (m['landmarkers'] = [])],
      ['normalisation without landmarker mode', (m) => delete m['normalisation']],
      ['unknown input', (m) => (m['inputs'] = ['touch', 'smell'])],
      ['duplicate item id', (m) => (m.items[1]!['id'] = m.items[0]!['id'])],
      ['level names an unknown item', (m) => m.levels[0]!.items.push('digit-42')],
      ['bad pass', (m) => (m.items[0]!['pass'] = { consecutiveCorrect: 0 })],
      ['unknown field', (m) => (m['requiresCitations'] = true)],
      ['no supportLevels', (m) => (m['supportLevels'] = [])],
      ['pen hand without air', (m) => (m['inputs'] = ['touch', 'voice'])],
    ];
    for (const [name, change] of damage) {
      const m = structuredClone(base);
      change(m);
      const r = parseManifest(JSON.stringify(m), { recordingPaths: paths });
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.errors.length, name).toBeGreaterThan(0);
    }
    fc.assert(
      fc.property(fc.integer({ min: 0, max: damage.length - 1 }), (k) => {
        const m = structuredClone(base);
        damage[k]![1](m);
        return !parseManifest(JSON.stringify(m), { recordingPaths: paths }).ok;
      }),
    );
  });
});
