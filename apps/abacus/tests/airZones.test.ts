import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SIDE_BORDER_TOLERANCE } from '../../../skeleton/index';
import { advance, initialAir } from '../airGesture';
import type { AirEvent, AirInput } from '../airGesture';
import { AIR_ZONE_FROM, AIR_ZONE_TO } from '../constants';
import { rodAtRaw } from '../layout';
import { ZONE_X, gestureFrames } from './helpers';

// camera-mirror-fix, task 4.4: the zones are drawn over the lower part of the frame (lesson.json `zones.from` and `zones.to`) and judged over the same part.

const lesson = JSON.parse(readFileSync(join(import.meta.dirname, '../lesson.json'), 'utf8')) as { zones: { from?: number; to?: number } };

function eventsOf(frames: readonly AirInput[]): AirEvent[] {
  let air = initialAir();
  const out: AirEvent[] = [];
  for (const f of frames) {
    const r = advance(air, f, 0);
    air = r.air;
    out.push(...r.events);
  }
  return out;
}

describe('the abacus air zones', () => {
  it('judge the same vertical range lesson.json draws', () => {
    expect(AIR_ZONE_FROM).toBe(lesson.zones.from);
    expect(AIR_ZONE_TO).toBe(lesson.zones.to);
  });

  it('rodAtRaw: a rod only inside the range, with rod 0 at the image-left', () => {
    expect(rodAtRaw(0.1, 0.6)).toBe(0);
    expect(rodAtRaw(0.9, 0.6)).toBe(2);
    expect(rodAtRaw(0.5, AIR_ZONE_FROM)).toBe(1); // the range includes its ends
    expect(rodAtRaw(0.5, AIR_ZONE_TO)).toBe(1);
    expect(rodAtRaw(0.5, AIR_ZONE_FROM - 0.01)).toBeNull();
    expect(rodAtRaw(0.5, AIR_ZONE_TO + 0.01)).toBeNull();
    expect(rodAtRaw(1 / 3, 0.6)).toBeNull();
  });

  it('property: outside the range there is never a rod, inside it the rod is the horizontal zone', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (x, y) => {
        const rod = rodAtRaw(x, y);
        if (y < AIR_ZONE_FROM || y > AIR_ZONE_TO) expect(rod).toBeNull();
        else if (Math.abs(x - 1 / 3) < SIDE_BORDER_TOLERANCE || Math.abs(x - 2 / 3) < SIDE_BORDER_TOLERANCE) expect(rod).toBeNull();
        else expect(rod).toBe(x < 1 / 3 ? 0 : x < 2 / 3 ? 1 : 2);
      }),
    );
  });

  it('a gesture that starts inside the zones moves a bead; the same gesture above or below the zones gives no event (never a mistake)', () => {
    const inside = eventsOf(gestureFrames('index', 0, -0.6, 1, { tipStartY: 0.7 }).map((a) => a));
    expect(inside.map((e) => e.type)).toEqual(['move']);
    for (const y of [AIR_ZONE_FROM - 0.1, AIR_ZONE_TO + 0.04]) {
      const outside = eventsOf(gestureFrames('index', 0, -0.6, 1, { tipStartY: y }));
      expect(outside, `start y ${y}`).toEqual([]);
    }
  });

  it('a gesture that starts on the edge between two zones gives no event', () => {
    void ZONE_X;
    const onEdge = eventsOf(gestureFrames('index', 0, -0.6, 1, { tipStartY: 0.7, tipStartX: 1 / 3 }));
    expect(onEdge).toEqual([]);
  });
});
