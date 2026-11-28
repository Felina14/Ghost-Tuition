import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MIN_SEQUENCE_FRAMES } from '../constants';
import { frameOf, smoothSequence } from '../../tests/sequences';
import type { NormalisedFrame } from '../types/frame';
import type { PartSpec } from './landmarks';
import { compareSequence } from './sequence';
import { closestTake, symmetricDistance, takeDistances, type TakeInput } from './takes';

const part: PartSpec = { name: 'p', source: 'pose', indices: [0, 1] };
const cfg = { parts: [part] };
const seq = smoothSequence(2, MIN_SEQUENCE_FRAMES, 14);
/** A fixed smooth sequence of 10 frames, for the cases that need one example. */
const fixed = (k: number): NormalisedFrame[] => Array.from({ length: 10 }, (_v, i) => frameOf([{ x: i * 0.1 + k, y: 0, z: 0 }, { x: 0, y: i * 0.05, z: k }], i * 50));
const takesOf = (list: readonly NormalisedFrame[][]): TakeInput[] => list.map((frames, i) => ({ key: `take-${String(i).padStart(2, '0')}`, frames }));

/** Independent reference: a plain loop over the takes sorted by key, strictly-smaller wins, so the first of equal distances stays. */
function referenceClosest(attempt: readonly NormalisedFrame[], takes: readonly TakeInput[]): { key: string; distance: number } | null {
  let best: { key: string; distance: number } | null = null;
  for (const t of [...takes].sort((a, b) => a.key.localeCompare(b.key))) {
    const d = compareSequence(attempt, t.frames, cfg).distance;
    if (d !== null && (best === null || d < best.distance)) best = { key: t.key, distance: d };
  }
  return best;
}

describe('SP2: closestTake (K2)', () => {
  it('SP2: equals the naive reference and does not depend on the order of the takes', () => {
    fc.assert(
      fc.property(
        seq,
        fc.array(seq, { minLength: 1, maxLength: 5 }),
        fc.boolean(),
        fc.nat(1000),
        (attempt, list, duplicateFirst, seed) => {
          // A duplicated take under a later key forces an exact tie that must go to the lower key.
          const base = takesOf(duplicateFirst ? [...list, list[0] as NormalisedFrame[]] : list);
          const rotated = [...base.slice(seed % base.length), ...base.slice(0, seed % base.length)];
          const shuffled = seed % 2 === 0 ? rotated : rotated.reverse();
          const a = closestTake(attempt, base, cfg);
          const b = closestTake(attempt, shuffled, cfg);
          const ref = referenceClosest(attempt, base);
          expect(a.best?.key).toBe(ref?.key);
          expect(a.best?.distance).toBe(ref?.distance);
          expect(b.best?.key).toBe(a.best?.key);
          expect(b.best?.distance).toBe(a.best?.distance);
          expect(b.distances).toEqual(a.distances);
          if (a.best) expect(a.best.distance).toBe(Math.min(...a.distances.flatMap((d) => (d.distance === null ? [] : [d.distance]))));
        },
      ),
    );
  });

  it('gives no best take when no take has a distance, and ignores a take with none', () => {
    const attempt = fixed(7);
    const empty: TakeInput = { key: 'a', frames: [] };
    expect(closestTake(attempt, [empty], cfg)).toEqual({ best: null, distances: [{ key: 'a', distance: null }] });
    const good: TakeInput = { key: 'b', frames: attempt };
    const r = closestTake(attempt, [empty, good], cfg);
    expect(r.best?.key).toBe('b');
    expect(r.best?.index).toBe(1);
    expect(r.best?.distance).toBe(0);
  });

  it('a tie goes to the lowest key, whatever the input order', () => {
    const attempt = fixed(11);
    const takes: TakeInput[] = [{ key: 'z', frames: attempt }, { key: 'a', frames: attempt }];
    expect(closestTake(attempt, takes, cfg).best?.key).toBe('a');
    expect(closestTake(attempt, [...takes].reverse(), cfg).best?.key).toBe('a');
  });
});

describe('SP3: takeDistances (K4)', () => {
  const groupsArb = fc.array(fc.array(seq, { minLength: 1, maxLength: 3 }), { minLength: 2, maxLength: 4 });

  it('SP3: symmetric, no self-pairs, each pair once, and every value equals an independent two-direction average', () => {
    fc.assert(
      fc.property(groupsArb, (lists) => {
        const groups = lists.map((l, i) => ({ id: `g${i}`, takes: l.map((frames, k) => ({ key: `g${i}-t${k}`, frames })) }));
        const m = takeDistances(groups, cfg);
        const seen = new Set<string>();
        for (const c of m.cross) {
          expect(c.a < c.b).toBe(true);
          const id = `${c.a}|${c.b}|${c.takeA}|${c.takeB}`;
          expect(seen.has(id)).toBe(false);
          seen.add(id);
          const x = groups.find((g) => g.id === c.a)!.takes.find((t) => t.key === c.takeA)!.frames;
          const y = groups.find((g) => g.id === c.b)!.takes.find((t) => t.key === c.takeB)!.frames;
          const ab = compareSequence(x, y, cfg).distance;
          const ba = compareSequence(y, x, cfg).distance;
          expect(ab).not.toBeNull();
          expect(c.distance).toBeCloseTo(((ab as number) + (ba as number)) / 2, 12);
          // Symmetric by construction.
          expect(symmetricDistance(y, x, cfg)).toBe(symmetricDistance(x, y, cfg));
        }
        for (const w of m.within) {
          expect(w.takeA < w.takeB).toBe(true);
        }
        // Every pair is either listed or counted as skipped.
        const take = (n: number): number => groups[n]!.takes.length;
        let expected = 0;
        for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) expected += take(i) * take(j);
        for (let i = 0; i < groups.length; i++) expected += (take(i) * (take(i) - 1)) / 2;
        expect(m.cross.length + m.within.length + m.skipped).toBe(expected);
      }),
    );
  });

  it('does not depend on the order of the groups or of the takes', () => {
    fc.assert(
      fc.property(groupsArb, (lists) => {
        const groups = lists.map((l, i) => ({ id: `g${i}`, takes: l.map((frames, k) => ({ key: `g${i}-t${k}`, frames })) }));
        const reversed = [...groups].reverse().map((g) => ({ ...g, takes: [...g.takes].reverse() }));
        expect(takeDistances(reversed, cfg)).toEqual(takeDistances(groups, cfg));
      }),
    );
  });

  it('skips pairs with no distance and counts them', () => {
    const a = fixed(3);
    const m = takeDistances([{ id: 'a', takes: [{ key: 'a1', frames: a }] }, { id: 'b', takes: [{ key: 'b1', frames: [] }] }], cfg);
    expect(m).toEqual({ cross: [], within: [], skipped: 1 });
  });
});
