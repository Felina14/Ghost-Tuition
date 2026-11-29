import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS } from '../../../skeleton/index';
import type { SessionRecap } from '../../../skeleton/index';
import { lettersOf, recapGenerator } from '../recap';
import { CHART, LETTERS } from './chartHelpers';

const recapOf = (learned: readonly string[], practise: readonly string[]): SessionRecap => ({ lessonId: 'braille', coach: 'bones', learned, practise, totals: { attempts: 3, mistakes: 1 } });
const deepFreeze = <T>(v: T): T => {
  if (typeof v === 'object' && v !== null) for (const x of Object.values(v)) deepFreeze(x);
  return Object.freeze(v);
};
const phrase = (letter: string): string => {
  const dots = (CHART[letter] ?? '').split('');
  return dots.length === 1 ? `dot ${dots[0]}` : `dots ${dots.slice(0, -1).join(', ')} and ${dots[dots.length - 1]}`;
};
const label = fc.oneof(fc.constantFrom(...LETTERS), fc.constantFrom(...LETTERS).map((l) => ` ${l.toUpperCase()} `), fc.string({ maxLength: 8 }), fc.constantFrom('ab', '1', '', 'alpha'));
const arbRecap = fc.tuple(fc.array(label, { maxLength: 40 }), fc.array(label, { maxLength: 40 })).map(([l, p]) => recapOf(l, p));
/** The entries "x: dots ..." of a text, in order, with the text of their dots. */
const entries = (text: string): [string, string][] => [...text.matchAll(/(?:^|[ ;])([a-z]): (dots? [0-9][0-9, and]*?)(?=[;.])/g)].map((m) => [m[1] as string, m[2] as string]);

describe('P15: the recap (Req 12.1 to 12.5, 19.16)', () => {
  it('is plain text only, at most MAX_RECAP_CHARS long, with no creative style and no beat', () => {
    fc.assert(
      fc.property(arbRecap, (recap) => {
        const r = recapGenerator(recap);
        expect(Array.from(r.plainText).length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(Object.keys(r)).toEqual(['plainText']);
      }),
    );
  });

  it('lists only letters of the recap with the dots of their patterns, alphabetically within each part', () => {
    fc.assert(
      fc.property(arbRecap, (recap) => {
        const learned = lettersOf(recap.learned);
        const practise = lettersOf(recap.practise).filter((l) => !learned.includes(l));
        const text = recapGenerator(recap).plainText;
        const seen = entries(text);
        for (const [letter, dots] of seen) {
          expect(dots, letter).toBe(phrase(letter));
          expect([...learned, ...practise, ...(learned.length === 0 ? ['a', practise[0] ?? 'a'] : [])]).toContain(letter);
        }
        const split = text.indexOf('Practise ');
        const learnedPart = split < 0 ? text : text.slice(0, split);
        const shown = entries(learnedPart).map(([l]) => l);
        expect(shown).toEqual([...shown].sort());
        if (learned.length > 0) expect(text.startsWith('You learned ')).toBe(true);
      }),
    );
  });

  it('names every letter when the list fits, and cuts on a whole letter with "and more" when it does not', () => {
    const all = recapGenerator(recapOf(LETTERS, [])).plainText;
    expect(Array.from(all).length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
    const named = entries(all).length;
    if (named < 26) expect(all).toContain('and more');
    const small = recapGenerator(recapOf(['c', 'a'], ['b'])).plainText;
    expect(small).toBe('You learned a: dot 1; c: dots 1 and 4. Practise b: dots 1 and 2.');
    expect(small).not.toContain('and more');
    expect(entries(small)).toEqual([['a', 'dot 1'], ['c', 'dots 1 and 4'], ['b', 'dots 1 and 2']]);
  });

  it('says nothing was learned kindly and names the first letter to try', () => {
    expect(recapGenerator(recapOf([], [])).plainText).toBe('Nothing learned yet, and that is fine. Try a: dot 1.');
    expect(recapGenerator(recapOf([], ['d', 'b'])).plainText).toBe('Nothing learned yet, and that is fine. Try b: dots 1 and 2.');
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...LETTERS), { maxLength: 10 }), (practise) => {
        const text = recapGenerator(recapOf([], practise)).plainText;
        expect(text.startsWith('Nothing learned yet, and that is fine. Try ')).toBe(true);
        expect(entries(text).map(([l]) => l)).toEqual([lettersOf(practise)[0] ?? 'a']);
      }),
    );
  });

  it('skips labels that are not one of the 26 letters, and repeated letters', () => {
    expect(recapGenerator(recapOf(['c', 'C', ' c ', '1', 'ab', ''], [])).plainText).toBe('You learned c: dots 1 and 4.');
  });

  it('is deterministic, reads only the recap, and leaves its input unchanged', () => {
    fc.assert(
      fc.property(arbRecap, (recap) => {
        const before = JSON.parse(JSON.stringify(recap)) as SessionRecap;
        const frozen = deepFreeze(recap);
        const a = recapGenerator(frozen);
        expect(recapGenerator(frozen)).toEqual(a);
        expect(frozen).toEqual(before);
      }),
    );
  });
});
