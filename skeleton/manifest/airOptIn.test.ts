import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_KEY_HINTS, NOTE_MAX_CHARS } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// camera-mirror-fix, task 6.2 (P-M10 style): `airOptIn` and `keyHints` are parsed, validated at their own paths, printed in a fixed place after `practiceTest`, and a
// manifest without them prints byte-identical to before.

const golden = readFileSync(join(import.meta.dirname, '../../tests/fixtures/manifestZones.golden.json'), 'utf8');
const base = JSON.parse(golden) as Record<string, unknown>;
const withFields = (fields: Record<string, unknown>): string => JSON.stringify({ ...base, ...fields });
const parse = (text: string) => parseManifest(text, { recordingPaths: new Set() });
const hint = fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0 && s.trim().length <= NOTE_MAX_CHARS);

describe('airOptIn and keyHints in the manifest', () => {
  it('round-trips: parse(print(m)) equals m, and both are printed after practiceTest or in the fixed place', () => {
    fc.assert(
      fc.property(fc.option(fc.boolean(), { nil: undefined }), fc.option(fc.array(hint, { minLength: 1, maxLength: MAX_KEY_HINTS }), { nil: undefined }), (airOptIn, keyHints) => {
        const r = parse(withFields({ ...(airOptIn !== undefined ? { airOptIn } : {}), ...(keyHints !== undefined ? { keyHints } : {}), practiceTest: true }));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.manifest.airOptIn).toBe(airOptIn);
        expect(r.manifest.keyHints).toEqual(keyHints?.map((h) => h.trim()));
        const printed = printManifest(r.manifest);
        if (airOptIn !== undefined) expect(printed.indexOf('"practiceTest"')).toBeLessThan(printed.indexOf('"airOptIn"'));
        if (airOptIn !== undefined && keyHints !== undefined) expect(printed.indexOf('"airOptIn"')).toBeLessThan(printed.indexOf('"keyHints"'));
        const again = parse(printed);
        expect(again.ok && again.manifest).toEqual(r.manifest);
      }),
    );
  });

  it('a manifest with neither field prints byte-identical to the golden text, and defaults to no opt-in', () => {
    const r = parse(golden.trimEnd());
    expect(r.ok && printManifest(r.manifest)).toBe(golden);
    expect(r.ok && r.manifest.airOptIn).toBeUndefined();
  });

  it('rejects a bad airOptIn or keyHints at its own path, and never throws', () => {
    const cases: ReadonlyArray<readonly [string, Record<string, unknown>, string]> = [
      ['airOptIn a string', { airOptIn: 'yes' }, 'airOptIn'],
      ['airOptIn a number', { airOptIn: 1 }, 'airOptIn'],
      ['keyHints not a list', { keyHints: 'Up: up' }, 'keyHints'],
      ['keyHints empty', { keyHints: [] }, 'keyHints'],
      ['keyHints too many', { keyHints: Array.from({ length: MAX_KEY_HINTS + 1 }, (_, i) => `line ${i}`) }, 'keyHints'],
      ['a blank hint', { keyHints: ['Up: up', '   '] }, 'keyHints[1]'],
      ['a hint that is not a string', { keyHints: [3] }, 'keyHints[0]'],
      ['a hint that is too long', { keyHints: ['x'.repeat(NOTE_MAX_CHARS + 1)] }, 'keyHints[0]'],
    ];
    for (const [name, fields, path] of cases) {
      const r = parse(withFields(fields));
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.errors.some((e) => e.path === path), `${name}: an error at ${path}`).toBe(true);
    }
    fc.assert(fc.property(fc.anything(), fc.anything(), (airOptIn, keyHints) => void expect(() => parse(withFields({ airOptIn, keyHints }))).not.toThrow()));
  });

  it('airOptIn needs a declared landmarker, since the camera is what it turns on', () => {
    const doc = { ...base, landmarkers: [], airOptIn: true } as Record<string, unknown>;
    delete doc['zones']; // zones need a landmarker too
    delete doc['normalisation'];
    delete doc['requiredHands'];
    const r = parse(JSON.stringify(doc));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.path === 'airOptIn')).toBe(true);
  });
});
