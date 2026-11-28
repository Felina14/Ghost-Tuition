import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckResult, Item, Transcript } from '../../../skeleton/index';
import { foldSay, sayChecker, targetFor } from '../say';
import type { SayTarget, StepContext } from '../types';
import { makeItem } from './itemHelpers';
import { FIXTURES, normT } from './templateHelpers';
import type { Template } from '../types';

const FORMS = ['amma', 'appa', 'apple', 'ball', 'cat', 'அணில்', 'ஆடு', 'அம்மா', 'அப்பா', 'கொக்கு', 'சோறு', 'ice cream'];
const say = (forms: readonly string[], language: SayTarget['language'] = 'en-IN'): SayTarget => ({ forms, language });
const said = (text: string, over: Partial<Transcript> = {}): Transcript => ({ text, language: 'en-IN', source: 'speech', timestamp: 1000, ...over });

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

// ---- the independent reference: a second, differently written fold, character by character -------------------------------------------
const isKept = (c: string): boolean => /[\p{L}\p{M}\p{N}]/u.test(c);
const ref = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .split(/\s+/u)
    .map((w) => Array.from(w).filter(isKept).join(''))
    .filter((w) => w.length > 0)
    .join(' ');

describe('foldSay', () => {
  it('lowers case, removes punctuation, collapses spaces, and composes Tamil vowel signs', () => {
    expect(foldSay('  Amma!! ')).toBe('amma');
    expect(foldSay('Ice,   CREAM.')).toBe('ice cream');
    expect(foldSay('கொக்கு'.normalize('NFD'))).toBe('கொக்கு'.normalize('NFC'));
    expect(foldSay('சோறு'.normalize('NFD'))).toBe('சோறு');
    expect(foldSay('...')).toBe('');
    expect(foldSay('அம்மா!')).toBe('அம்மா');
  });

  it('is idempotent and agrees with the independent reference', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (s) => {
        expect(foldSay(foldSay(s))).toBe(foldSay(s));
        expect(foldSay(s)).toBe(ref(s));
      }),
    );
  });
});

/** Variants of a form that must fold to the same text: case, punctuation, extra spaces, and decomposed Unicode. */
const variantOf = (form: string): fc.Arbitrary<string> =>
  fc
    .record({
      upper: fc.array(fc.boolean(), { minLength: form.length, maxLength: form.length }),
      nfd: fc.boolean(),
      punct: fc.array(fc.constantFrom('', '', '', '.', ',', '!', '?', ';', ':', "'", '"', '-', '(', ')'), { minLength: 3, maxLength: 3 }),
      lead: fc.constantFrom('', ' ', '  ', '\t', '\n'),
      trail: fc.constantFrom('', ' ', '   ', '\n'),
      gap: fc.constantFrom(' ', '  ', ' \t '),
    })
    .map(({ upper, nfd, punct, lead, trail, gap }) => {
      const chars = Array.from(form).map((c, i) => (upper[i] === true ? c.toUpperCase() : c));
      let text = chars.join('').replace(/ /gu, gap);
      text = `${punct[0]}${text}${punct[1]}${punct[2]}`;
      if (nfd) text = text.normalize('NFD');
      return `${lead}${text}${trail}`;
    });

describe('P11 say-back, with an independent reference (Req 8.2, 8.3, 8.4, 18.10)', () => {
  it('each accepted form, in any case, with punctuation, extra spaces and decomposed Unicode, is correct', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FORMS).chain((f) => fc.tuple(fc.constant(f), variantOf(f))), fc.constantFrom<'speech' | 'typed'>('speech', 'typed'), (pair, source) => {
        const [form, text] = pair;
        const target = say([form]);
        expect(ref(text)).toBe(ref(form));
        expect(sayChecker.check(said(text, { source }), target)).toEqual({ status: 'correct' });
      }),
    );
  });

  it('any other text is uncertain, never a mistake, and never correct', () => {
    const near = fc.oneof(
      fc.string({ unit: 'binary', maxLength: 30 }),
      fc.constantFrom(...FORMS).chain((f) => fc.nat(f.length).map((n) => f.slice(0, n))),
      fc.constantFrom(...FORMS).chain((f) => fc.constantFrom('x', ' x', 'a', 'ம்').map((tail) => f + tail)),
      fc.constantFrom(...FORMS).chain((f) => fc.constant(Array.from(f).reverse().join(''))),
    );
    fc.assert(
      fc.property(near, fc.subarray(FORMS, { minLength: 1, maxLength: 4 }), (text, forms) => {
        const r = sayChecker.check(said(text), say(forms));
        const match = ref(text).length > 0 && forms.some((f) => ref(f) === ref(text));
        expect(r.status).not.toBe('mistake');
        expect(r).toEqual({ status: match ? 'correct' : 'uncertain' });
      }),
    );
  });

  it('speech and typed give equal results; so do language and timestamp', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 20 }), fc.constantFrom(...FORMS), fc.constantFrom<'en-IN' | 'en-US' | 'ta-IN' | 'hi-IN'>('en-IN', 'en-US', 'ta-IN', 'hi-IN'), fc.nat(), (text, form, language, timestamp) => {
        const target = say([form, 'ball']);
        const a = sayChecker.check(said(text, { source: 'speech' }), target);
        const b = sayChecker.check(said(text, { source: 'typed', language, timestamp }), target);
        expect(b).toEqual(a);
        const exact = sayChecker.check(said(form, { source: 'typed', language, timestamp }), target);
        expect(exact).toEqual({ status: 'correct' });
      }),
    );
  });

  it('a different word, a half-heard word and the empty text are uncertain', () => {
    const target = say(['amma']);
    expect(sayChecker.check(said('mama'), target)).toEqual({ status: 'uncertain' });
    expect(sayChecker.check(said('am'), target)).toEqual({ status: 'uncertain' });
    expect(sayChecker.check(said('amma amma'), target)).toEqual({ status: 'uncertain' });
    expect(sayChecker.check(said(''), target)).toEqual({ status: 'uncertain' });
    expect(sayChecker.check(said('  ?! '), target)).toEqual({ status: 'uncertain' });
    // An accepted form made only of punctuation never matches an empty answer.
    expect(sayChecker.check(said('!!'), say(['...']))).toEqual({ status: 'uncertain' });
  });

  it('accepts any one of several forms', () => {
    const target = say(['அம்மா', 'amma'], 'ta-IN');
    expect(sayChecker.check(said('Amma'), target)).toEqual({ status: 'correct' });
    expect(sayChecker.check(said('அம்மா', { language: 'ta-IN' }), target)).toEqual({ status: 'correct' });
  });

  it('a malformed or missing target is uncertain with a diagnostic naming the App, and never throws', () => {
    const warn = vi.mocked(console.warn);
    const bad: unknown[] = [null, undefined, {}, [], 'x', { forms: [] }, { forms: 'amma' }, { forms: [1] }, { forms: [null] }];
    for (const target of bad) {
      warn.mockClear();
      let r: CheckResult | undefined;
      expect(() => { r = sayChecker.check(said('amma'), target as SayTarget); }, JSON.stringify(target)).not.toThrow();
      expect(r).toEqual({ status: 'uncertain' });
      expect(String(warn.mock.calls[0]?.[0])).toContain('ghostwriter');
    }
    fc.assert(
      fc.property(fc.anything(), (target) => {
        expect(['correct', 'uncertain']).toContain(sayChecker.check(said('amma'), target as SayTarget).status);
      }),
    );
    expect(sayChecker.check({ text: 5 } as unknown as Transcript, say(['amma']))).toEqual({ status: 'uncertain' });
    expect(sayChecker.check(null as unknown as Transcript, say(['amma']))).toEqual({ status: 'uncertain' });
  });
});

describe('targetFor (Req 8.3)', () => {
  const item = (): Item => makeItem([{ label: 'I', template: normT(FIXTURES.I as Template) }], { language: 'ta-IN', forms: ['அணில்'] });
  const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 1, steps: 2, slot: 'transcript', sessionMistakes: 0, ...over });

  it('reads the Say_Target for a transcript step, and for an Item with no context', () => {
    expect(targetFor(item(), ctx())).toEqual({ language: 'ta-IN', forms: ['அணில்'] });
    expect(targetFor(item())).toEqual({ language: 'ta-IN', forms: ['அணில்'] });
  });

  it('gives null for a stroke step and for an Item with no valid Say_Target, and never throws', () => {
    expect(targetFor(item(), ctx({ slot: 'stroke', step: 0 }))).toBeNull();
    expect(targetFor({ ...item(), target: {} } as Item, ctx())).toBeNull();
    fc.assert(
      fc.property(fc.anything(), fc.anything(), (anyItem, anyCtx) => {
        expect(() => targetFor(anyItem as Item, anyCtx as StepContext)).not.toThrow();
      }),
    );
  });

  it('judges the target it reads: a spoken Tamil word in decomposed form is correct', () => {
    const target = targetFor(makeItem([{ label: 'k', template: normT(FIXTURES.I as Template) }], { language: 'ta-IN', forms: ['கொக்கு'] }), ctx()) as SayTarget;
    expect(sayChecker.check(said('கொக்கு'.normalize('NFD'), { language: 'ta-IN' }), target)).toEqual({ status: 'correct' });
  });
});
