import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SIDE_BORDER_TOLERANCE } from '../../../skeleton/index';
import { BEAM_Y_AIR } from '../constants';
import { isUpperRegionRaw, rodAtRawX } from '../layout';

// Task 17.5: the zone guide the manifest declares is the one the air gesture reader uses (Req 3.4).
interface Manifest {
  readonly zones: { readonly bands: readonly string[]; readonly line: { readonly at: number; readonly label: string } };
}
const { zones } = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Manifest;

describe('the zones in lesson.json', () => {
  it('puts the line at BEAM_Y_AIR, and the upper region is above it', () => {
    expect(zones.line.at).toBe(BEAM_Y_AIR);
    expect(zones.line.label).toBe('Beam');
    expect(isUpperRegionRaw(zones.line.at - 0.01)).toBe(true);
    expect(isUpperRegionRaw(zones.line.at + 0.01)).toBe(false);
  });

  it('has one band per rod, ones first, in camera-image order', () => {
    expect(zones.bands).toEqual(['Ones', 'Tens', 'Hundreds']);
  });

  it('draws the bands as the equal thirds rodAtRawX uses: the middle of band i is rod i, and the band edges are the rod edges', () => {
    const n = zones.bands.length;
    zones.bands.forEach((_, i) => {
      const lo = i / n;
      const hi = (i + 1) / n;
      for (const f of [0.1, 0.5, 0.9]) expect(rodAtRawX(lo + f * (hi - lo)), `band ${i} at ${f}`).toBe(i);
    });
    // Edges: a point within SIDE_BORDER_TOLERANCE of an edge picks no rod (camera-mirror-fix); just outside it the thirds are the rods.
    const e = SIDE_BORDER_TOLERANCE * 1.01;
    expect(rodAtRawX(1 / 3 - e)).toBe(0);
    expect(rodAtRawX(1 / 3 + e)).toBe(1);
    expect(rodAtRawX(2 / 3 - e)).toBe(1);
    expect(rodAtRawX(2 / 3 + e)).toBe(2);
    expect([1 / 3 - 1e-9, 1 / 3 + 1e-9, 2 / 3 - 1e-9, 2 / 3 + 1e-9].map(rodAtRawX)).toEqual([null, null, null, null]);
  });
});
