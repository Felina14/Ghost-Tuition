import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { zoneRangeArb } from '../../tests/arbitraries';
import { ZONE_RANGE_MIN_HEIGHT } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// camera-mirror-fix, task 4.4 (P-M10): `zones.from` and `zones.to` are parsed, validated at their own paths, printed in a fixed place after `line`, and a manifest
// without them is unchanged.

const golden = readFileSync(join(import.meta.dirname, '../../tests/fixtures/manifestZones.golden.json'), 'utf8');
const base = JSON.parse(golden) as Record<string, unknown> & { zones: Record<string, unknown> };
const withZones = (zones: Record<string, unknown>): string => JSON.stringify({ ...base, zones: { ...base.zones, ...zones } });
const parse = (text: string) => parseManifest(text, { recordingPaths: new Set() });

describe('P-M10: the zone range in the manifest', () => {
  it('round-trips for any range: parse(print(m)) equals m, and the range is printed after the line', () => {
    fc.assert(
      fc.property(zoneRangeArb, ({ from, to }) => {
        const r = parse(withZones({ from, to }));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.manifest.zones?.from).toBe(from);
        expect(r.manifest.zones?.to).toBe(to);
        const printed = printManifest(r.manifest);
        expect(printed.indexOf('"line"')).toBeLessThan(printed.indexOf('"from"'));
        expect(printed.indexOf('"from"')).toBeLessThan(printed.indexOf('"to"'));
        const again = parse(printed);
        expect(again.ok && again.manifest).toEqual(r.manifest);
      }),
    );
  });

  it('either end alone is allowed (the other end is the edge of the frame)', () => {
    expect(parse(withZones({ from: 0.4 })).ok).toBe(true);
    expect(parse(withZones({ to: 0.7 })).ok).toBe(true);
    const bad = parse(withZones({ from: 0.9 }));
    expect(bad.ok).toBe(false);
  });

  it('rejects a bad range at zones.from or zones.to with a plain message, and never throws', () => {
    const cases: ReadonlyArray<readonly [string, Record<string, unknown>, string]> = [
      ['from above to', { from: 0.8, to: 0.5 }, 'zones.to'],
      ['equal', { from: 0.5, to: 0.5 }, 'zones.to'],
      ['too short', { from: 0.5, to: 0.5 + ZONE_RANGE_MIN_HEIGHT / 2 }, 'zones.to'],
      ['from negative', { from: -0.1, to: 0.9 }, 'zones.from'],
      ['from above 1', { from: 1.2, to: 1 }, 'zones.from'],
      ['to above 1', { from: 0.1, to: 1.5 }, 'zones.to'],
      ['from a string', { from: '0.3', to: 0.9 }, 'zones.from'],
      ['to null', { from: 0.1, to: null }, 'zones.to'],
      ['from not finite', { from: 1e999, to: 0.9 }, 'zones.from'],
    ];
    for (const [name, zones, path] of cases) {
      const r = parse(withZones(zones));
      expect(r.ok, name).toBe(false);
      if (!r.ok) {
        const hit = r.errors.find((e) => e.path === path);
        expect(hit, `${name}: an error at ${path}`).toBeDefined();
        expect(hit?.message.length, name).toBeGreaterThan(10);
      }
    }
    fc.assert(
      fc.property(fc.anything(), fc.anything(), (from, to) => {
        expect(() => parse(withZones({ from, to }))).not.toThrow();
      }),
    );
  });

  it('a span of exactly ZONE_RANGE_MIN_HEIGHT is accepted', () => {
    expect(parse(withZones({ from: 0.5, to: 0.5 + ZONE_RANGE_MIN_HEIGHT })).ok).toBe(true);
  });

  it('a manifest with no range prints byte-identical to the golden text (task 2.6 still holds)', () => {
    const r = parse(golden.trimEnd());
    expect(r.ok && printManifest(r.manifest)).toBe(golden);
  });
});
