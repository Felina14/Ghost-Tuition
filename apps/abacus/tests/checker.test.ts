import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item, Transcript } from '../../../skeleton/index';
import { checker, parseAnswer, targetFor } from '../checker';
import { MAX_ANSWER_WORDS } from '../constants';

const say = (text: string, source: Transcript['source'] = 'typed', timestamp = 1): Transcript => ({ text, language: 'en-IN', source, timestamp });

/** Test-only English number writer (A9), independent of the parser: built from word lists, not from the parser's tables. */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const TEEN = ['ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TY = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

interface Style {
  readonly and: boolean;
  readonly hyphen: boolean;
  readonly casing: 'lower' | 'upper' | 'title';
  readonly punct: string;
  readonly pad: string;
}

function words(n: number, st: Style): string {
  if (n === 0) return 'zero';
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h > 0) parts.push(ONES[h] as string, 'hundred');
  if (h > 0 && r > 0 && st.and) parts.push('and');
  if (r >= 10 && r < 20) parts.push(TEEN[r - 10] as string);
  else if (r >= 20) parts.push(r % 10 === 0 ? (TY[Math.floor(r / 10)] as string) : st.hyphen ? `${TY[Math.floor(r / 10)]}-${ONES[r % 10]}` : `${TY[Math.floor(r / 10)]} ${ONES[r % 10]}`);
  else if (r > 0) parts.push(ONES[r] as string);
  let s = parts.join(' ');
  if (st.casing === 'upper') s = s.toUpperCase();
  if (st.casing === 'title') s = s.replace(/(^|[ -])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return `${st.pad}${s}${st.punct}${st.pad}`;
}

const arbStyle: fc.Arbitrary<Style> = fc.record({
  and: fc.boolean(),
  hyphen: fc.boolean(),
  casing: fc.constantFrom('lower' as const, 'upper' as const, 'title' as const),
  punct: fc.constantFrom('', '.', ',', '!', '?', ' .', '...', '?!'),
  pad: fc.constantFrom('', ' ', '  ', '\t'),
});
const arbN = fc.integer({ min: 0, max: 999 });

describe('answer parsing: examples (Req 14.3)', () => {
  it('reads digits and the documented words', () => {
    expect(parseAnswer('42')).toBe(42);
    expect(parseAnswer(' 7. ')).toBe(7);
    expect(parseAnswer('007')).toBe(7);
    expect(parseAnswer('forty two')).toBe(42);
    expect(parseAnswer('Forty-Two!')).toBe(42);
    expect(parseAnswer('one hundred and five')).toBe(105);
    expect(parseAnswer('nine hundred ninety-nine')).toBe(999);
    expect(parseAnswer('nine hundred and ninety nine')).toBe(999);
    expect(parseAnswer('five hundred')).toBe(500);
    expect(parseAnswer('zero')).toBe(0);
    expect(parseAnswer('thirteen')).toBe(13);
    expect(parseAnswer('twenty')).toBe(20);
  });

  it('returns null for everything else', () => {
    for (const t of ['', '   ', 'and', 'hundred', 'um', '1000', '12345', '4.5', '-5', '+5', '１２', 'five twenty', 'twenty twenty', 'one hundred hundred', 'zero five', 'one hundred zero', 'and five', 'one hundred and', 'twenty-', '-twenty', 'forty  -two', 'a hundred', 'seven eleven', 'one one one one one one one', 'thousand', 'fifty-ten', 'twenty one one'])
      expect(parseAnswer(t), JSON.stringify(t)).toBeNull();
  });
});

describe('A9: answer parsing (Req 14.3, 14.4, 14.7, 20.10)', () => {
  it('parses the digits of every n in 0..999, with spaces and trailing punctuation', () => {
    for (let n = 0; n < 1000; n++) {
      expect(parseAnswer(String(n))).toBe(n);
      expect(parseAnswer(` ${n}. `)).toBe(n);
    }
  });

  it('parses the English words of every n in 0..999 in every style, including "and", hyphens, capitals and a trailing full stop', () => {
    fc.assert(fc.property(arbN, arbStyle, (n, st) => parseAnswer(words(n, st)) === n));
    for (let n = 0; n < 1000; n++) {
      expect(parseAnswer(words(n, { and: false, hyphen: false, casing: 'lower', punct: '', pad: '' }))).toBe(n);
      expect(parseAnswer(words(n, { and: true, hyphen: true, casing: 'title', punct: '.', pad: ' ' }))).toBe(n);
    }
  });

  it('gives null for numbers above 999 written as digits, and for digit strings of the wrong shape', () => {
    fc.assert(fc.property(fc.integer({ min: 1000, max: 10_000_000 }), (n) => parseAnswer(String(n)) === null));
    fc.assert(fc.property(arbN, fc.constantFrom('-', '+', '0x', 'e', '.5', ',5'), (n, junk) => parseAnswer(`${junk}${n}`) === null));
  });

  it('gives null for out-of-grammar tokens and for over-long phrases', () => {
    const garbage = fc.constantFrom('apple', 'um', 'thousand', 'million', 'ten ten', 'fourty', 'sevinty', 'a', 'the', 'ok', 'hundred hundred', 'oh');
    fc.assert(fc.property(arbN, st(), garbage, fc.boolean(), (n, style, junk, before) => {
      const w = words(n, style).trim();
      const text = before ? `${junk} ${w}` : `${w} ${junk}`;
      return parseAnswer(text) === null;
    }));
    fc.assert(fc.property(fc.integer({ min: MAX_ANSWER_WORDS + 1, max: 20 }), fc.constantFrom('one', 'twenty', 'hundred', 'and'), (len, w) => parseAnswer(Array.from({ length: len }, () => w).join(' ')) === null));
    function st(): fc.Arbitrary<Style> {
      return arbStyle;
    }
  });

  it('only accepts text that is the canonical words or digits of the number it returns (no wrong acceptance)', () => {
    const vocab = [...ONES, ...TEEN, ...TY.slice(2), 'hundred', 'and', 'thousand', 'um'];
    const canonical = (n: number): string => words(n, { and: false, hyphen: false, casing: 'lower', punct: '', pad: '' });
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...vocab), { minLength: 0, maxLength: 7 }), (toks) => {
        const n = parseAnswer(toks.join(' '));
        if (n === null) return;
        const kept = toks.filter((_t, i) => !(toks[i] === 'and' && toks[i - 1] === 'hundred'));
        expect(kept.join(' ')).toBe(canonical(n));
      }),
    );
  });

  it('never throws, whatever the text', () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (text) => {
      const n = parseAnswer(text);
      expect(n === null || (Number.isInteger(n) && n >= 0 && n <= 999)).toBe(true);
    }));
  });

  it('gives the same result for the same text from speech and typed, whatever the timestamp or language', () => {
    fc.assert(
      fc.property(fc.oneof(arbN.map(String), arbN.chain((n) => arbStyle.map((s) => words(n, s))), fc.string({ maxLength: 20 })), arbN, fc.integer({ min: 0, max: 1e9 }), fc.integer({ min: 0, max: 1e9 }), (text, answer, t1, t2) => {
        const a = checker.check({ text, language: 'en-IN', source: 'speech', timestamp: t1 }, { answer });
        const b = checker.check({ text, language: 'en-US', source: 'typed', timestamp: t2 }, { answer });
        expect(a).toEqual(b);
      }),
    );
  });
});

describe('the Checker (Req 14.4 to 14.7)', () => {
  it('is correct for the right number, however it is said or typed', () => {
    fc.assert(fc.property(arbN, arbStyle, fc.constantFrom('speech' as const, 'typed' as const), (n, st, source) => {
      expect(checker.check(say(String(n), source), { answer: n })).toEqual({ status: 'correct' });
      expect(checker.check(say(words(n, st), source), { answer: n })).toEqual({ status: 'correct' });
    }));
  });

  it('gives the wrong-answer mistake of requirement 14.5 for another number', () => {
    expect(checker.check(say('forty one'), { answer: 42 })).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-answer', bodyPart: 'answer', expected: '42', actual: '41', hint: 'Not quite. Try the sum again in your head.' },
    });
    fc.assert(
      fc.property(arbN, arbN, (a, b) => {
        fc.pre(a !== b);
        const r = checker.check(say(String(b)), { answer: a });
        expect(r).toMatchObject({ status: 'mistake', mistake: { code: 'wrong-answer', expected: String(a), actual: String(b) } });
      }),
    );
  });

  it('is uncertain, and does not count, when the text is not a number or the target is not valid', () => {
    for (const text of ['', 'um', '1000', 'nineteen hundred']) expect(checker.check(say(text), { answer: 5 })).toEqual({ status: 'uncertain' });
    for (const answer of [null, -1, 1000, 1.5]) expect(checker.check(say('5'), { answer })).toEqual({ status: 'uncertain' });
  });

  it('cuts an overlong text like the Skeleton does and still never throws', () => {
    expect(checker.check(say(`5${' '.repeat(500)}`), { answer: 5 })).toEqual({ status: 'correct' });
    expect(checker.check(say('x'.repeat(5000)), { answer: 5 })).toEqual({ status: 'uncertain' });
  });

  it('declares no occlusionAware flag because it reads no frames', () => {
    expect('occlusionAware' in checker).toBe(false);
  });
});

describe('targetFor', () => {
  const item = (target: Item['target']): Item => ({ id: 'x', label: 'x', pass: { consecutiveCorrect: 2 }, ...(target !== undefined ? { target } : {}) });
  it('returns the Item answer, or null for an invalid target', () => {
    expect(targetFor(item({ kind: 'show', answer: 7, rods: 1 }))).toEqual({ answer: 7 });
    expect(targetFor(item({ kind: 'show', answer: 7000, rods: 1 }))).toEqual({ answer: null });
    expect(targetFor(item(undefined))).toEqual({ answer: null });
  });
});
