import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ZONE_LABEL_MAX_CHARS, ZONE_MAX_BANDS } from '../constants';
import type { LessonManifest, ZoneGuideSpec } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

// S3 (zone guide), task 17.1: the optional manifest field `zones`.

const base = (): LessonManifest => ({
  id: 'fixture', title: 'Fixture', description: 'd', order: 1, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['s'],
  items: [{ id: 'i1', label: 'One', recording: 'r.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }],
});
const ctx = { recordingPaths: new Set<string>(['r.json']) };
const textWith = (extra: Record<string, unknown>, drop: readonly string[] = []): string => {
  const doc: Record<string, unknown> = { ...JSON.parse(printManifest(base())), ...extra };
  for (const k of drop) delete doc[k];
  return JSON.stringify(doc);
};
const paths = (text: string): string[] => {
  const r = parseManifest(text, ctx);
  return r.ok ? [] : r.errors.map((e) => e.path);
};

const label = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,22}[A-Za-z]$/).filter((s) => s.length <= ZONE_LABEL_MAX_CHARS);
const zonesArb: fc.Arbitrary<ZoneGuideSpec> = fc.record({
  bands: fc.array(label, { minLength: 2, maxLength: ZONE_MAX_BANDS }),
  line: fc.option(fc.record({ at: fc.double({ min: 0.001, max: 0.999, noNaN: true }), label }), { nil: undefined }),
}).map((z) => ({ bands: z.bands, ...(z.line ? { line: z.line } : {}) }));

describe('S3: manifest zones', () => {
  it('accepts valid zones, and parse then print then parse gives an equal manifest', () => {
    fc.assert(
      fc.property(zonesArb, (zones) => {
        const m: LessonManifest = { ...base(), zones };
        const first = parseManifest(printManifest(m), ctx);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.manifest).toEqual(m);
        const second = parseManifest(printManifest(first.manifest), ctx);
        expect(second.ok && second.manifest).toEqual(first.manifest);
      }),
    );
  });

  it('prints zones after penHand and before speechLanguages and coach', () => {
    const text = printManifest({ ...base(), zones: { bands: ['a', 'b'] }, coach: 'ghost' });
    expect(text.indexOf('"landmarkers"')).toBeLessThan(text.indexOf('"zones"'));
    expect(text.indexOf('"zones"')).toBeLessThan(text.indexOf('"coach"'));
  });

  it('reports one injected violation at a time, naming the field path', () => {
    const bad = fc.oneof(
      fc.record({ zones: fc.constantFrom('x', 3, null, [], true), path: fc.constant('zones') }),
      fc.record({ zones: fc.constant({}), path: fc.constant('zones.bands') }),
      fc.record({ zones: fc.constant({ bands: 'a' }), path: fc.constant('zones.bands') }),
      fc.nat(1).map((n) => ({ zones: { bands: Array.from({ length: n }, () => 'a') }, path: 'zones.bands' })),
      fc.integer({ min: ZONE_MAX_BANDS + 1, max: ZONE_MAX_BANDS + 10 }).map((n) => ({ zones: { bands: Array.from({ length: n }, () => 'a') }, path: 'zones.bands' })),
      fc.tuple(fc.integer({ min: 0, max: 1 }), fc.constantFrom('', '   ', 7, null, 'x'.repeat(ZONE_LABEL_MAX_CHARS + 1))).map(([i, v]) => ({
        zones: { bands: i === 0 ? [v, 'b'] : ['a', v] }, path: `zones.bands[${i}]`,
      })),
      fc.constantFrom('x', 3, null, []).map((line) => ({ zones: { bands: ['a', 'b'], line }, path: 'zones.line' })),
      fc.constantFrom(0, 1, -0.5, 1.5, '0.5', null, Number.NaN).map((at) => ({ zones: { bands: ['a', 'b'], line: { at, label: 'L' } }, path: 'zones.line.at' })),
      fc.constantFrom('', '  ', 4, 'x'.repeat(ZONE_LABEL_MAX_CHARS + 1)).map((l) => ({ zones: { bands: ['a', 'b'], line: { at: 0.5, label: l } }, path: 'zones.line.label' })),
      fc.constant({ zones: { bands: ['a', 'b'], extra: 1 }, path: 'zones.extra' }),
    );
    fc.assert(
      fc.property(bad, ({ zones, path }) => {
        expect(paths(textWith({ zones }))).toEqual([path]);
      }),
    );
  });

  it('allows zones only for an App that declares a landmarker', () => {
    const touch = { inputs: ['touch'], landmarkers: [], zones: { bands: ['a', 'b'] } };
    const r = parseManifest(textWith(touch, ['normalisation']).replace(/"recording":"r.json",?/, ''), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toEqual(['zones']);
  });

  it('accepts the largest labels and the most bands', () => {
    const zones = { bands: Array.from({ length: ZONE_MAX_BANDS }, () => 'x'.repeat(ZONE_LABEL_MAX_CHARS)), line: { at: 0.999, label: 'y'.repeat(ZONE_LABEL_MAX_CHARS) } };
    expect(paths(textWith({ zones }))).toEqual([]);
  });
});
