// The checker of rib-xylophone: P108 (a tune played back exactly is always correct), P109 (one wrong note is always caught and names the right bar),
// P110 (uncertain is never a mistake) and P111 (the hints shown never increase from level to level). fast-check runs each property 100 times (the shared setup).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, CheckResult, Item } from '../../../skeleton/index';
import { compareTunes, guidedPositions, hintLevel, interpreter, onAppEvent, tuneOf, type Bar } from '../checker';
import { BAR_COUNT, FIRST_LEVEL_SUPPORT, MAX_TUNE_NOTES, UNKNOWN_SUPPORT_HINT_LEVEL } from '../constants';

const bar = fc.integer({ min: 1, max: BAR_COUNT }) as fc.Arbitrary<Bar>;
const tune = fc.array(bar, { minLength: 1, maxLength: MAX_TUNE_NOTES });
const itemOf = (notes: unknown, extra: Record<string, unknown> = {}): Item => ({ id: 'tune-x', label: 'Tune', pass: { consecutiveCorrect: 2 }, target: { kind: 'tune', notes, ...extra } as never });

/** Plays keys through the Interpreter and gives each event's result (null for no result), as the lesson does. */
function play(notes: readonly number[], item: Item): (CheckResult | null)[] {
  let state = interpreter.initial();
  const results: (CheckResult | null)[] = [];
  for (const n of notes) {
    const out = interpreter.step(state, { kind: 'key', t: 0, key: String(n) });
    state = out.state;
    for (const event of out.events) results.push(onAppEvent(event, item));
  }
  return results;
}

describe('P108: a tune played back exactly is always correct', () => {
  it('compareTunes gives correct for the whole tune and incomplete for every proper prefix', () => {
    fc.assert(fc.property(tune, (t) => {
      expect(compareTunes(t, t)).toEqual({ kind: 'correct' });
      for (let k = 0; k < t.length; k++) expect(compareTunes(t.slice(0, k), t)).toEqual({ kind: 'incomplete', next: k });
    }));
  });

  it('through the Interpreter and onAppEvent the keys give no result until the last, then exactly one correct and no mistake', () => {
    fc.assert(fc.property(tune, (t) => {
      const results = play(t, itemOf(t));
      expect(results).toHaveLength(t.length);
      expect(results.slice(0, -1).every((r) => r === null)).toBe(true);
      expect(results[results.length - 1]).toEqual({ status: 'correct' });
      expect(results.filter((r) => r?.status === 'mistake')).toEqual([]);
    }));
  });

  it('is pure: the same input gives the same verdict', () => {
    fc.assert(fc.property(fc.array(bar, { maxLength: 9 }), tune, (p, t) => {
      expect(compareTunes(p, t)).toEqual(compareTunes([...p], [...t]));
    }));
  });
});

describe('P109: one wrong note is always caught and names the right bar', () => {
  const wrongCase = tune.chain((t) => fc.record({ t: fc.constant(t), i: fc.integer({ min: 0, max: t.length - 1 }) }))
    .chain(({ t, i }) => fc.record({ t: fc.constant(t), i: fc.constant(i), b: bar.filter((b) => b !== t[i]), after: fc.array(bar, { maxLength: MAX_TUNE_NOTES }) }));

  it('compareTunes returns wrong at the first wrong position with the bar the tune has there, as soon as the note is played', () => {
    fc.assert(fc.property(wrongCase, ({ t, i, b, after }) => {
      const upTo = [...t.slice(0, i), b];
      expect(compareTunes(upTo, t)).toEqual({ kind: 'wrong', position: i, tryBar: t[i] });
      // Whatever follows does not change the first wrong position.
      expect(compareTunes([...upTo, ...after], t)).toEqual({ kind: 'wrong', position: i, tryBar: t[i] });
    }));
  });

  it('through onAppEvent the wrong note is a mistake with bodyPart bar-<n> and a hint that names the bar, and the notes before it gave no result', () => {
    fc.assert(fc.property(wrongCase, ({ t, i, b }) => {
      const results = play([...t.slice(0, i), b], itemOf(t));
      expect(results.slice(0, i).every((r) => r === null)).toBe(true);
      const last = results[i];
      expect(last?.status).toBe('mistake');
      if (last?.status !== 'mistake') return;
      expect(last.mistake.bodyPart).toBe(`bar-${t[i]}`);
      expect(last.mistake.expected).toBe(String(t[i]));
      expect(last.mistake.actual).toBe(String(b));
      expect(last.mistake.hint).toBe(`Try bar ${t[i]}.`);
      expect(last.mistake.code).toBe('wrong-note');
    }));
  });
});

describe('P110: uncertain is never a mistake', () => {
  const notBar = fc.oneof(fc.constantFrom(0, 9, -1, 1.5, Number.NaN, Infinity, 100), fc.string(), fc.constant(null), fc.boolean(), fc.constant(undefined)) as fc.Arbitrary<never>;
  const badTune = fc.oneof(
    fc.constantFrom(undefined, null, 'abc', 7, {}, [], [0], [9], [1.5], ['1'], [Number.NaN]) as fc.Arbitrary<never>,
    fc.array(bar, { minLength: MAX_TUNE_NOTES + 1, maxLength: 12 }),
    fc.tuple(fc.array(bar, { maxLength: 4 }), notBar, fc.array(bar, { maxLength: 4 })).map(([a, x, c]) => [...a, x, ...c]),
  ) as fc.Arbitrary<never>;

  it('an unreadable tune gives an uncertain verdict and an uncertain result', () => {
    fc.assert(fc.property(badTune, fc.array(bar, { maxLength: 8 }), (t, p) => {
      expect(compareTunes(p, t)).toEqual({ kind: 'uncertain' });
      expect(tuneOf(itemOf(t))).toBeNull();
      expect(onAppEvent({ type: 'note', payload: { played: p } }, itemOf(t))).toEqual({ status: 'uncertain' });
    }));
    expect(tuneOf(null)).toBeNull();
    expect(onAppEvent({ type: 'note', payload: { played: [1] } }, null)).toEqual({ status: 'uncertain' });
  });

  it('a played value that is not a bar gives uncertain, never wrong', () => {
    fc.assert(fc.property(tune, fc.array(bar, { maxLength: 4 }), notBar, fc.array(bar, { maxLength: 4 }), (t, before, x, after) => {
      const played = [...before, x, ...after];
      expect(compareTunes(played, t)).toEqual({ kind: 'uncertain' });
      expect(onAppEvent({ type: 'note', payload: { played } as never }, itemOf(t))).toEqual({ status: 'uncertain' });
    }));
    expect(onAppEvent({ type: 'note', payload: {} }, itemOf([1, 2]))).toEqual({ status: 'uncertain' });
    expect(onAppEvent({ type: 'note', payload: { played: 'x' } }, itemOf([1, 2]))).toEqual({ status: 'uncertain' });
  });

  it('an extra note after a complete tune is uncertain as a result, because there is no bar to name', () => {
    fc.assert(fc.property(tune, bar, (t, extra) => {
      expect(compareTunes([...t, extra], t)).toEqual({ kind: 'wrong', position: t.length, tryBar: null });
      expect(onAppEvent({ type: 'note', payload: { played: [...t, extra] } }, itemOf(t))).toEqual({ status: 'uncertain' });
    }));
  });

  it('gives no result for an event of another type', () => {
    const other: AppEvent = { type: 'answered', payload: { value: 1 } };
    expect(onAppEvent(other, itemOf([1]))).toBeNull();
  });
});

describe('P111: the hints shown never increase from level to level', () => {
  const lengths = fc.integer({ min: 1, max: MAX_TUNE_NOTES });
  const levels = [1, 2, 3, 4] as const;

  it('the number of guided positions does not increase, and each level guides a subset of the one before', () => {
    fc.assert(fc.property(lengths, (n) => {
      for (let k = 0; k < levels.length - 1; k++) {
        const here = guidedPositions(levels[k] as 1 | 2 | 3 | 4, n);
        const next = guidedPositions(levels[k + 1] as 1 | 2 | 3 | 4, n);
        expect(next.length).toBeLessThanOrEqual(here.length);
        for (const p of next) expect(here).toContain(p);
      }
    }));
  });

  it('level 1 guides every position, level 2 only the first, levels 3 and 4 none; a position is always inside the tune', () => {
    fc.assert(fc.property(lengths, (n) => {
      expect(guidedPositions(1, n)).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(guidedPositions(2, n)).toEqual([0]);
      expect(guidedPositions(3, n)).toEqual([]);
      expect(guidedPositions(4, n)).toEqual([]);
    }));
    for (const bad of [0, -3, 1.5, Number.NaN, Infinity]) for (const l of levels) expect(guidedPositions(l, bad)).toEqual([]);
  });

  it('hintLevel: a longer tune is level 4 whatever the support, the three support names give 1 to 3, and any other name gives 3', () => {
    const plain = itemOf([1, 2, 3, 4]);
    const longer = itemOf([1, 2, 3, 4, 5, 6, 7], { longer: true });
    FIRST_LEVEL_SUPPORT.forEach((name, i) => {
      expect(hintLevel(name, plain)).toBe(i + 1);
      expect(hintLevel(name, longer)).toBe(4);
    });
    fc.assert(fc.property(fc.string().filter((s) => !FIRST_LEVEL_SUPPORT.includes(s)), (name) => {
      expect(hintLevel(name, plain)).toBe(UNKNOWN_SUPPORT_HINT_LEVEL);
      expect(hintLevel(name, null)).toBe(UNKNOWN_SUPPORT_HINT_LEVEL);
      expect(hintLevel(name, longer)).toBe(4);
    }));
    expect(hintLevel('all-lit', itemOf([1], { longer: 'yes' }))).toBe(1);
  });

  it('as the support level moves towards none, for the same tune, the guided positions never increase', () => {
    fc.assert(fc.property(lengths, (n) => {
      const counts = FIRST_LEVEL_SUPPORT.map((name) => guidedPositions(hintLevel(name, itemOf(Array.from({ length: n }, () => 1))), n).length);
      for (let k = 0; k < counts.length - 1; k++) expect(counts[k + 1]).toBeLessThanOrEqual(counts[k] as number);
    }));
  });
});
