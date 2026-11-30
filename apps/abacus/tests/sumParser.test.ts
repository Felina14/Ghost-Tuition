// Properties S6 and S7 and fixed examples for the sum parser (abacus-solver design.md, Req 4, 9.11, 10.8). numRuns comes from the global fast-check setup (100).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_SUM_TEXT_CHARS } from '../constants';
import { formatSum, parseSum } from '../sumParser';
import type { Operator, Sum } from '../types';

const num = fc.integer({ min: 0, max: 999 });
const op = fc.constantFrom<Operator>('+', '-');
const sums: fc.Arbitrary<Sum> = fc.record({ start: num, operator: op, operand: num });
const ws = fc.array(fc.constantFrom(' ', '\t'), { maxLength: 3 }).map((a) => a.join(''));
const tails = fc.constantFrom('', '=', ' =', '= ?', ' = ?', '?', ' ?', '.', ' = .', '=?');
const minusSymbols = fc.constantFrom('-', '\u2212', '\u2013');

const ok = (text: string): Sum | null => {
  const r = parseSum(text);
  return r.ok ? r.sum : null;
};

describe('parseSum examples (Req 4.1 to 4.5)', () => {
  it('reads the sums from the brief', () => {
    expect(ok('47 + 38')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('120 - 45')).toEqual({ start: 120, operator: '-', operand: 45 });
    expect(ok('47+38')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('  47   +   38  ')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('47 + 38 = ?')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('47 + 38?')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('47 plus 38.')).toEqual({ start: 47, operator: '+', operand: 38 });
    expect(ok('120 MINUS 45')).toEqual({ start: 120, operator: '-', operand: 45 });
    expect(ok('120 \u2212 45')).toEqual({ start: 120, operator: '-', operand: 45 });
    expect(ok('120\u201345')).toEqual({ start: 120, operator: '-', operand: 45 });
    expect(ok('007 + 1')).toEqual({ start: 7, operator: '+', operand: 1 });
  });

  it('does not decide scope: 999 + 999 parses', () => {
    expect(ok('999 + 999')).toEqual({ start: 999, operator: '+', operand: 999 });
    expect(ok('5 - 9')).toEqual({ start: 5, operator: '-', operand: 9 });
  });

  it('names what to type in every error', () => {
    const cases: [string, string][] = [
      ['', 'not-a-sum'],
      ['hello', 'not-a-sum'],
      ['47', 'not-a-sum'],
      ['47 +', 'not-a-sum'],
      ['47 + + 38', 'not-a-sum'],
      ['47 + -38', 'not-a-sum'],
      ['-47 + 38', 'not-a-sum'],
      ['4.7 + 38', 'not-a-sum'],
      ['47 + 3.8', 'not-a-sum'],
      ['47plus38', 'not-a-sum'],
      ['1 + 2 + 3', 'not-a-sum'],
      ['1234 + 5', 'too-many-digits'],
      ['5 + 1000', 'too-many-digits'],
      ['0047 + 1', 'too-many-digits'],
      ['47 * 38', 'unsupported-operator'],
      ['47 x 38', 'unsupported-operator'],
      ['47 / 38', 'unsupported-operator'],
      ['47 \u00d7 38', 'unsupported-operator'],
    ];
    for (const [text, code] of cases) {
      const r = parseSum(text);
      expect(r.ok, text).toBe(false);
      if (!r.ok) {
        expect(r.code, text).toBe(code);
        expect(r.message, text).toMatch(/\d/);
      }
    }
  });

  it('does not accept digits of other scripts or look-alike letters', () => {
    expect(parseSum('\u0664\u0667 + \u0663\u0668').ok).toBe(false); // Arabic-Indic
    expect(parseSum('\u0BE6 + \u0BE7').ok).toBe(false); // Tamil digits
    expect(parseSum('\uFF14\uFF17 + \uFF13\uFF18').ok).toBe(false); // fullwidth
    expect(parseSum('47 plu\u017F 38').ok).toBe(false); // long s
  });

  it('reads text in NFC and cuts text that is too long before reading it', () => {
    expect(ok('47 + 38'.normalize('NFD'))).toEqual({ start: 47, operator: '+', operand: 38 });
    const longValid = `47 + 38${' '.repeat(MAX_SUM_TEXT_CHARS)}`;
    expect(longValid.length).toBeGreaterThan(MAX_SUM_TEXT_CHARS);
    expect(parseSum(longValid).ok).toBe(false);
    expect(parseSum(`${'47 + 38'}${' '.repeat(MAX_SUM_TEXT_CHARS - 7)}`).ok).toBe(true);
  });

  it('returns an error for values that are not strings, without throwing', () => {
    for (const v of [null, undefined, 47, {}, [], true]) expect(() => parseSum(v as never)).not.toThrow();
    expect(parseSum(null as never).ok).toBe(false);
  });
});

describe('S6: round trip and white space (Req 4.1, 4.2, 4.3, 4.9)', () => {
  it('parseSum(formatSum(sum)) returns the same sum for every start, operator and operand', () => {
    fc.assert(
      fc.property(sums, (s) => {
        expect(parseSum(formatSum(s))).toEqual({ ok: true, sum: s });
      }),
    );
  });

  it('extra white space around the operator, before, after and a trailing tail do not change the result', () => {
    fc.assert(
      fc.property(sums, ws, ws, ws, ws, tails, (s, a, b, c, d, tail) => {
        const text = `${a}${s.start}${b}${s.operator}${c}${s.operand}${d}${tail}`;
        expect(parseSum(text)).toEqual({ ok: true, sum: s });
      }),
    );
  });

  it('the word operators in any letter case and the unicode minus signs give the same sum as the symbols', () => {
    const casing = (w: string, flips: boolean[]): string => [...w].map((ch, i) => (flips[i % flips.length] ? ch.toUpperCase() : ch)).join('');
    fc.assert(
      fc.property(num, num, op, fc.array(fc.boolean(), { minLength: 1, maxLength: 5 }), minusSymbols, (a, b, o, flips, minus) => {
        const word = casing(o === '+' ? 'plus' : 'minus', flips);
        expect(parseSum(`${a} ${word} ${b}`)).toEqual({ ok: true, sum: { start: a, operator: o, operand: b } });
        if (o === '-') expect(parseSum(`${a} ${minus} ${b}`)).toEqual({ ok: true, sum: { start: a, operator: '-', operand: b } });
      }),
    );
  });
});

describe('S7: totality and strictness (Req 4.4, 4.5, 4.6, 4.10, 9.11)', () => {
  const anyString = fc.oneof(fc.string({ maxLength: 60 }), fc.string({ unit: 'binary', maxLength: 60 }), fc.stringMatching(/^[0-9 +\-=?.\u2212\u2013a-z]{0,50}$/));

  it('never throws, is deterministic, and every success is a whole-number sum in 0..999', () => {
    fc.assert(
      fc.property(anyString, (text) => {
        const a = parseSum(text);
        expect(parseSum(text)).toEqual(a);
        if (a.ok) {
          expect(Number.isInteger(a.sum.start) && a.sum.start >= 0 && a.sum.start <= 999).toBe(true);
          expect(Number.isInteger(a.sum.operand) && a.sum.operand >= 0 && a.sum.operand <= 999).toBe(true);
          expect(['+', '-']).toContain(a.sum.operator);
        } else {
          expect(a.message.length).toBeGreaterThan(0);
        }
      }),
    );
  });

  it('gives an error for strings with no ASCII digit', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.string({ maxLength: 60 }), fc.string({ unit: 'binary', maxLength: 60 })).filter((t) => !/[0-9]/.test(t)),
        (text) => {
          expect(parseSum(text).ok).toBe(false);
        },
      ),
    );
  });

  it('gives too-many-digits when a number has more than three digits (and the text fits the cap)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1000, max: 99999 }), num, op, fc.boolean(), (big, small, o, first) => {
        const text = first ? `${big} ${o} ${small}` : `${small} ${o} ${big}`;
        const r = parseSum(text);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.code).toBe('too-many-digits');
      }),
    );
  });

  it('never accepts digits of other scripts', () => {
    const exotic = fc.constantFrom('\u0664', '\u0667', '\u0BE6', '\u0BE9', '\u0966', '\u096A', '\uFF14', '\uFF17');
    fc.assert(
      fc.property(fc.array(exotic, { minLength: 1, maxLength: 3 }), fc.array(exotic, { minLength: 1, maxLength: 3 }), op, (a, b, o) => {
        expect(parseSum(`${a.join('')} ${o} ${b.join('')}`).ok).toBe(false);
      }),
    );
  });

  it('gives an error for any text longer than the cap, even a valid sum with spaces', () => {
    fc.assert(
      fc.property(sums, fc.integer({ min: 1, max: 30 }), (s, extra) => {
        const text = formatSum(s).padEnd(MAX_SUM_TEXT_CHARS + extra, ' ');
        expect(text.length).toBeGreaterThan(MAX_SUM_TEXT_CHARS);
        expect(parseSum(text).ok).toBe(false);
      }),
    );
  });
});
