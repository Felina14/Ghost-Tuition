import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_UNSEEN_FEATURES, validateCheckResult } from './validate';

// hand-overlap-tracking, task 3.3: `unseen` is accepted only on `uncertain` and only in the documented shape.
const entry = { feature: 'handshape-right', bodyPart: 'right hand' };
const mistake = { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' };

describe('validateCheckResult and `unseen`', () => {
  it('accepts a well-formed list on uncertain and returns a clean copy', () => {
    const out = validateCheckResult({ status: 'uncertain', unseen: [{ ...entry, extra: 1 }, { feature: 'location', bodyPart: 'face' }] });
    expect(out).toEqual({ ok: true, result: { status: 'uncertain', unseen: [entry, { feature: 'location', bodyPart: 'face' }] } });
  });

  it('keeps a plain uncertain as it was, and drops an empty list', () => {
    expect(validateCheckResult({ status: 'uncertain' })).toEqual({ ok: true, result: { status: 'uncertain' } });
    expect(validateCheckResult({ status: 'uncertain', unseen: [] })).toEqual({ ok: true, result: { status: 'uncertain' } });
  });

  it('accepts exactly MAX_UNSEEN_FEATURES entries and rejects one more', () => {
    const list = (n: number) => Array.from({ length: n }, (_, i) => ({ feature: `f${i}`, bodyPart: `p${i}` }));
    expect(validateCheckResult({ status: 'uncertain', unseen: list(MAX_UNSEEN_FEATURES) }).ok).toBe(true);
    expect(validateCheckResult({ status: 'uncertain', unseen: list(MAX_UNSEEN_FEATURES + 1) }).ok).toBe(false);
  });

  it('rejects unseen on correct and on mistake', () => {
    expect(validateCheckResult({ status: 'correct', unseen: [entry] }).ok).toBe(false);
    expect(validateCheckResult({ status: 'mistake', mistake, unseen: [entry] }).ok).toBe(false);
    expect(validateCheckResult({ status: 'correct' }).ok).toBe(true);
  });

  it('rejects a malformed list: not an array, entries that are not objects, blank or non-string fields', () => {
    const bad: unknown[] = ['x', {}, null, 5, [null], [5], [{}], [{ feature: 'f' }], [{ bodyPart: 'p' }], [{ feature: '', bodyPart: 'p' }], [{ feature: 'f', bodyPart: '   ' }], [{ feature: 1, bodyPart: 'p' }], [entry, { feature: 'f', bodyPart: 2 }]];
    for (const unseen of bad) {
      const out = validateCheckResult({ status: 'uncertain', unseen });
      expect(out.ok, JSON.stringify(unseen)).toBe(false);
      if (!out.ok) expect(out.reason).toMatch(/unseen/);
    }
  });

  it('property: valid lists round-trip as clean copies, and the result never gains a mistake', () => {
    const text = fc.string({ minLength: 1, maxLength: 20 }).filter((t) => t.trim().length > 0);
    fc.assert(
      fc.property(fc.array(fc.record({ feature: text, bodyPart: text }), { maxLength: MAX_UNSEEN_FEATURES }), (unseen) => {
        const out = validateCheckResult({ status: 'uncertain', unseen });
        expect(out).toEqual({ ok: true, result: unseen.length > 0 ? { status: 'uncertain', unseen } : { status: 'uncertain' } });
      }),
    );
  });
});
