import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { practiceEnabled } from './gate';

describe('A26: practice-test mode gate (Req 21.1, 21.2)', () => {
  const allowed = { practiceTest: true } as const;

  it('is on only with the manifest flag AND the exact query, in all four combinations', () => {
    expect(practiceEnabled({ practiceTest: true }, '?test=1')).toBe(true);
    expect(practiceEnabled({ practiceTest: true }, '')).toBe(false);
    expect(practiceEnabled({}, '?test=1')).toBe(false);
    expect(practiceEnabled({}, '')).toBe(false);
    expect(practiceEnabled({ practiceTest: false }, '?test=1')).toBe(false);
  });

  it('accepts the query with or without the leading question mark and among other parameters', () => {
    for (const q of ['test=1', '?test=1', '?bench=1&test=1', '?test=1&bench=1', '?a=b&test=1&c=d']) expect(practiceEnabled(allowed, q), q).toBe(true);
  });

  it('is off for look-alike queries', () => {
    for (const q of ['?test=0', '?test=', '?test', '?Test=1', '?TEST=1', '?x=test=1', '?test=11', '?test=true', '?test=%201', '?testing=1', '?test%3D1', '#test=1']) expect(practiceEnabled(allowed, q), q).toBe(false);
  });

  it('is off for every query that lacks test=1, whatever else it holds', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.string({ maxLength: 6 }), fc.string({ maxLength: 6 })), { maxLength: 6 }), (pairs) => {
        const params = new URLSearchParams();
        for (const [k, v] of pairs) if (!(k === 'test' && v === '1')) params.append(k, v);
        // The first value of `test`, if any, is not "1" here, so the mode is off.
        fc.pre(params.get('test') !== '1');
        expect(practiceEnabled(allowed, `?${params.toString()}`)).toBe(false);
      }),
    );
  });

  it('is on for the exact query among any other parameters, only when the flag is exactly true', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.string({ maxLength: 6 }).filter((k) => k !== 'test'), fc.string({ maxLength: 6 })), { maxLength: 5 }), fc.nat({ max: 5 }), fc.constantFrom(true, false, undefined), (pairs, at, flag) => {
        const params = new URLSearchParams();
        pairs.forEach(([k, v], i) => {
          if (i === at) params.append('test', '1');
          params.append(k, v);
        });
        if (at >= pairs.length) params.append('test', '1');
        expect(practiceEnabled(flag === undefined ? {} : { practiceTest: flag }, `?${params.toString()}`)).toBe(flag === true);
      }),
    );
  });
});
