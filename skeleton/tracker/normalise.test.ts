import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { aspectArb, bodyFrame, handFrame, mapFrame, vec } from '../../tests/arbitraries';
import type { Landmark, LandmarkFrame, NormalisedFrame, Point3 } from '../types/frame';
import { normalise } from './normalise';

const lm = (x: number, y: number, z: number): Landmark => ({ x, y, z, visibility: 1 });
const filler = (n: number): Landmark[] => Array.from({ length: n }, () => lm(0, 0, 0));
const parts = {
  leftShoulder: { detected: true, confidence: 1 },
  rightShoulder: { detected: true, confidence: 1 },
  head: { detected: true, confidence: 1 },
  leftHand: { detected: true, confidence: 1 },
  rightHand: { detected: true, confidence: 1 },
};
const base = { t: 42, confidence: 0.9, lowConfidence: false, parts } as const;

function flatten(f: NormalisedFrame): number[] {
  const out: number[] = [];
  const add = (pts: readonly Point3[] | undefined): void => {
    out.push(pts ? pts.length : -1);
    for (const p of pts ?? []) out.push(p.x, p.y, p.z);
  };
  if (f.mode === 'body') add(f.pose);
  add(f.hands?.left);
  add(f.hands?.right);
  if (f.mode === 'body') add(f.face);
  return out;
}

function close(a: number[], b: number[], tol = 1e-6): boolean {
  return a.length === b.length && a.every((v, i) => Math.abs(v - (b[i] as number)) <= tol * Math.max(1, Math.abs(v)));
}

describe('3.5 reference formula on fixed frames', () => {
  it('body: aspect 2, shoulders (0.4,0.5,0.1) and (0.6,0.5,-0.1)', () => {
    // Aspect-corrected shoulders: (0.8,0.5,0.1) and (1.2,0.5,-0.1). Midpoint (1.0,0.5,0).
    // Unit = sqrt(0.4^2 + 0 + 0.2^2) = sqrt(0.2) = 0.4472135955.
    const pose = filler(33);
    pose[11] = lm(0.4, 0.5, 0.1);
    pose[12] = lm(0.6, 0.5, -0.1);
    pose[0] = lm(0.5, 0.25, 0.05); // corrected (1.0, 0.25, 0.05) -> (0, -0.25, 0.05) / unit
    const r = normalise({ ...base, aspect: 2, pose }, 'body');
    expect(r.ok).toBe(true);
    if (!r.ok || r.frame.mode !== 'body') throw new Error('expected body');
    const u = Math.sqrt(0.2);
    const s11 = r.frame.pose[11];
    const s12 = r.frame.pose[12];
    expect(s11?.x).toBeCloseTo(-0.2 / u, 12);
    expect(s11?.y).toBeCloseTo(0, 12);
    expect(s11?.z).toBeCloseTo(0.1 / u, 12);
    expect(s12?.x).toBeCloseTo(0.2 / u, 12);
    expect(s12?.z).toBeCloseTo(-0.1 / u, 12);
    expect(r.frame.pose[0]?.x).toBeCloseTo(0, 12);
    expect(r.frame.pose[0]?.y).toBeCloseTo(-0.559016994, 8);
    expect(r.frame.pose[0]?.z).toBeCloseTo(0.111803399, 8);
    expect(r.frame.t).toBe(42);
    expect(r.frame.hands).toBeUndefined();
  });

  it('body: not normalisable when a shoulder is missing or the distance is below the minimum', () => {
    const pose = filler(33);
    pose[11] = lm(0.5, 0.5, 0);
    pose[12] = lm(0.54, 0.5, 0); // 0.04 < 0.05 at aspect 1
    expect(normalise({ ...base, aspect: 1, pose }, 'body')).toEqual({ ok: false, reason: 'not-normalisable' });
    expect(normalise({ ...base, aspect: 1, pose: filler(11) }, 'body').ok).toBe(false);
    expect(normalise({ ...base, aspect: 1 }, 'body').ok).toBe(false);
    pose[12] = lm(0.55, 0.5, 0); // 0.05 is exactly the minimum: accepted
    expect(normalise({ ...base, aspect: 1, pose }, 'body').ok).toBe(true);
  });

  it('hand: wrist (0.2,0.3,0), MCP (0.2,0.1,0), unit 0.2', () => {
    const left = filler(21);
    left[0] = lm(0.2, 0.3, 0);
    left[9] = lm(0.2, 0.1, 0);
    left[4] = lm(0.3, 0.2, 0.02); // offset (0.1,-0.1,0.02) / 0.2 = (0.5,-0.5,0.1)
    const r = normalise({ ...base, aspect: 1, hands: { left } }, 'hand');
    if (!r.ok || r.frame.mode !== 'hand') throw new Error('expected hand');
    expect(r.frame.hands.right).toBeUndefined();
    const h = r.frame.hands.left;
    expect(h?.[0]).toEqual({ x: 0, y: 0, z: 0 });
    expect(h?.[9]).toEqual({ x: 0, y: -1, z: 0 });
    expect(h?.[4]?.x).toBeCloseTo(0.5, 12);
    expect(h?.[4]?.y).toBeCloseTo(-0.5, 12);
    expect(h?.[4]?.z).toBeCloseTo(0.1, 12);
  });

  it('hand: omits a degenerate or incomplete hand; none left means not normalisable', () => {
    const good = filler(21);
    good[9] = lm(0.1, 0, 0);
    const tiny = filler(21);
    tiny[9] = lm(0.019, 0, 0); // below 0.02
    const short = filler(5); // MCP index 9 missing
    const r = normalise({ ...base, aspect: 1, hands: { left: tiny, right: good } }, 'hand');
    expect(r.ok && r.frame.mode === 'hand' && r.frame.hands.left === undefined && r.frame.hands.right !== undefined).toBe(true);
    expect(normalise({ ...base, aspect: 1, hands: { left: tiny, right: short } }, 'hand')).toEqual({ ok: false, reason: 'not-normalisable' });
    expect(normalise({ ...base, aspect: 1 }, 'hand').ok).toBe(false);
  });
});

describe('P2 body-mode translation invariance', () => {
  it('holds', () => {
    fc.assert(
      fc.property(bodyFrame, vec, (f, d) => {
        const moved = mapFrame(f, (p) => ({ ...p, x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }));
        const a = normalise(f, 'body');
        const b = normalise(moved, 'body');
        return a.ok && b.ok && close(flatten(a.frame), flatten(b.frame));
      }),
    );
  });
});

describe('P3 body-mode uniform-scale invariance', () => {
  it('holds for scale in (0.1, 10) about any centre', () => {
    fc.assert(
      fc.property(bodyFrame, fc.double({ min: 0.1, max: 10, noNaN: true }), vec, (f, s, c) => {
        const scaled = mapFrame(f, (p) => ({ ...p, x: c.x + s * (p.x - c.x), y: c.y + s * (p.y - c.y), z: c.z + s * (p.z - c.z) }));
        const a = normalise(f, 'body');
        const b = normalise(scaled, 'body');
        return a.ok && b.ok && close(flatten(a.frame), flatten(b.frame));
      }),
    );
  });
});

describe('P4 hand-mode translation invariance', () => {
  it('holds', () => {
    fc.assert(
      fc.property(handFrame, vec, (f, d) => {
        const moved = mapFrame(f, (p) => ({ ...p, x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }));
        const a = normalise(f, 'hand');
        const b = normalise(moved, 'hand');
        return a.ok && b.ok && close(flatten(a.frame), flatten(b.frame));
      }),
    );
  });
});

describe('P5 hand-mode uniform-scale invariance', () => {
  it('holds for scale in (0.1, 10)', () => {
    fc.assert(
      fc.property(handFrame, fc.double({ min: 0.1, max: 10, noNaN: true }), vec, (f, s, c) => {
        const scaled = mapFrame(f, (p) => ({ ...p, x: c.x + s * (p.x - c.x), y: c.y + s * (p.y - c.y), z: c.z + s * (p.z - c.z) }));
        const a = normalise(f, 'hand');
        const b = normalise(scaled, 'hand');
        return a.ok && b.ok && close(flatten(a.frame), flatten(b.frame));
      }),
    );
  });
});

describe('P7 frames are not dropped for irrelevant missing parts', () => {
  it('body mode delivers with any presence of hands and face', () => {
    fc.assert(
      fc.property(bodyFrame, (f) => {
        const r = normalise(f, 'body');
        return r.ok && r.frame.mode === 'body' && r.frame.pose.length === 33;
      }),
    );
    const noHands: LandmarkFrame = (() => {
      const { hands: _h, face: _f, ...rest } = fc.sample(bodyFrame, 1)[0] as LandmarkFrame;
      return rest;
    })();
    expect(normalise(noHands, 'body').ok).toBe(true);
  });

  it('hand mode delivers with any presence of pose and face, even without shoulders', () => {
    fc.assert(
      fc.property(handFrame, (f) => {
        const r = normalise(f, 'hand');
        return r.ok && r.frame.mode === 'hand' && (r.frame.hands.left !== undefined || r.frame.hands.right !== undefined);
      }),
    );
  });

  it('aspect arbitrary stays in range (guards the generators)', () => {
    fc.assert(fc.property(aspectArb, (a) => a >= 0.75 && a <= 2));
  });
});
