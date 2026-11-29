import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppEvent, CheckResult, Item, StepContext } from '../../../skeleton/index';
import { judgeChord, letterSpoken, onAppEvent, otherLetterHeard, readChecker, readChord, readTarget, targetFor } from '../checker';
import { REPEAT_MISTAKES_FOR_SLOW } from '../constants';
import { SPOKEN_FORMS, LETTER_IDS } from '../patterns';
import { bannedWordIn } from '../wording';
import { CHART, FINGER_WORDS, LETTERS, cellOf, itemOf, maskOfDots } from './chartHelpers';

const CODES = ['dot-missing', 'dot-extra', 'dot-wrong'];
const chord = (dots: readonly number[], flagged = false): AppEvent => ({ type: 'chord-complete', payload: { dots: [...dots], flagged } });
const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, ...over });
const arbMask = fc.integer({ min: 1, max: 63 });
const arbLetter = fc.constantFrom(...LETTERS);
const dotsOfMask = (m: number): number[] => [1, 2, 3, 4, 5, 6].filter((d) => Math.floor(m / 2 ** (d - 1)) % 2 === 1);

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('readTarget (Req 1.6, 6.8)', () => {
  it('reads all 26 letters from their target dots', () => {
    for (const l of LETTERS) expect(readTarget(itemOf(l))).toEqual({ letter: l, mask: maskOfDots(cellOf(l)) });
  });

  it('refuses an Item that is not a letter, a missing or malformed target, a repeated dot, and dots that differ from the pattern', () => {
    const base = itemOf('c');
    const bad: Item[] = [
      { ...base, id: 'C' },
      { ...base, id: 'cc' },
      { ...base, target: undefined } as unknown as Item,
      { ...base, target: {} },
      { ...base, target: { dots: [] } },
      { ...base, target: { dots: 'c' } },
      { ...base, target: { dots: [1, 4, 4] } },
      { ...base, target: { dots: [1, 7] } },
      { ...base, target: { dots: [1, '4'] } },
      { ...base, target: { dots: [1, 5] } },
      { ...base, target: { dots: [1, 4, 5] } },
    ];
    for (const item of bad) expect(readTarget(item), JSON.stringify(item.target)).toBeNull();
  });
});

describe('P2: judging a chord (Req 6.1, 6.2, 6.3, 19.3)', () => {
  it('is correct if and only if the dots equal the pattern, for every letter and every chord', () => {
    for (const l of LETTERS) {
      const target = maskOfDots(cellOf(l));
      for (let m = 1; m <= 63; m++) {
        const r = judgeChord(target, m);
        if (m === target) expect(r).toEqual({ status: 'correct' });
        else {
          expect(r.status, `${l} ${m}`).toBe('mistake');
          if (r.status !== 'mistake') continue;
          expect(CODES).toContain(r.mistake.code);
          expect(r.mistake.expected).toBe(cellOf(l).join(','));
          expect(r.mistake.actual).toBe(dotsOfMask(m).join(','));
          for (const f of ['bodyPart', 'expected', 'actual', 'hint'] as const) expect(r.mistake[f].length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('goes through onAppEvent the same way for the Item and the event', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, (l, m) => {
        const viaEvent = onAppEvent(chord(dotsOfMask(m)), itemOf(l), ctx());
        expect(viaEvent).toEqual(judgeChord(maskOfDots(cellOf(l)), m, { sessionMistakes: 0 }));
      }),
    );
  });

  it('is uncertain, never a mistake, for an empty chord, a chord outside the cell and a target that is not a cell', () => {
    for (const bad of [0, 64, -1, 1.5, Number.NaN]) {
      expect(judgeChord(5, bad)).toEqual({ status: 'uncertain' });
      expect(judgeChord(bad, 5)).toEqual({ status: 'uncertain' });
    }
  });
});

describe('P3: mistake codes, dots and fingers against a plain-array reference (Req 6.2, 6.3, 6.4, 19.4)', () => {
  it('names the code from the proper subset and superset rule and the lowest differing dot with its finger', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, fc.integer({ min: 0, max: 5 }), (l, m, mistakes) => {
        const target = cellOf(l);
        const got = dotsOfMask(m);
        fc.pre(target.join('') !== got.join(''));
        const subset = got.every((d) => target.includes(d));
        const superset = target.every((d) => got.includes(d));
        const expected = subset ? 'dot-missing' : superset ? 'dot-extra' : 'dot-wrong';
        const diff = [...target.filter((d) => !got.includes(d)), ...got.filter((d) => !target.includes(d))].sort((a, b) => a - b);
        const first = diff[0] as number;
        const r = judgeChord(maskOfDots(target), m, { sessionMistakes: mistakes });
        if (r.status !== 'mistake') throw new Error('expected a mistake');
        expect(r.mistake.code).toBe(expected);
        expect(r.mistake.bodyPart).toBe(FINGER_WORDS[first]);
        expect(r.mistake.hint).toContain(`ot ${first}`);
        expect(r.mistake.hint).toContain(FINGER_WORDS[first] as string);
        expect(r.mistake.hint).not.toContain('dot-wrong');
        expect(r.mistake.hint).not.toMatch(/dot-(missing|extra)/);
      }),
    );
  });

  it('says "Dot 4 is missing. That is your right index finger." for c written as dot 1 alone', () => {
    const r = judgeChord(maskOfDots(cellOf('c')), 1, { sessionMistakes: 1 });
    expect(r.status === 'mistake' && r.mistake.hint).toBe('Dot 4 is missing. That is your right index finger. That was the letter a.');
  });

  it('adds the letter that was chorded, only when the chord is a letter, and never changes the verdict', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, (l, m) => {
        const r = judgeChord(maskOfDots(cellOf(l)), m, { sessionMistakes: 1 });
        if (r.status !== 'mistake') return;
        const letter = LETTERS.find((x) => maskOfDots(cellOf(x)) === m);
        if (letter === undefined) expect(r.mistake.hint).not.toContain('That was the letter');
        else expect(r.mistake.hint).toContain(`That was the letter ${letter}.`);
      }),
    );
  });

  it('opens the first mistake of a session with a good try, and repeats the dots one at a time from the second', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, fc.integer({ min: 0, max: 6 }), (l, m, mistakes) => {
        fc.pre(maskOfDots(cellOf(l)) !== m);
        const r = judgeChord(maskOfDots(cellOf(l)), m, { sessionMistakes: mistakes });
        if (r.status !== 'mistake') throw new Error('expected a mistake');
        expect(r.mistake.hint.startsWith('Good try.')).toBe(mistakes === 0);
        expect(r.mistake.hint.includes("Let's go one dot at a time")).toBe(mistakes >= REPEAT_MISTAKES_FOR_SLOW);
        expect(bannedWordIn(r.mistake.hint)).toBeNull();
      }),
    );
  });
});

describe('onAppEvent (Req 3.10, 6.6, 6.7, 6.8)', () => {
  it('is uncertain for a flagged chord, however right it is, and for an empty or invalid payload', () => {
    fc.assert(
      fc.property(arbLetter, (l) => {
        expect(onAppEvent(chord(cellOf(l), true), itemOf(l), ctx())).toEqual({ status: 'uncertain' });
        expect(onAppEvent(chord(cellOf(l), false), itemOf(l), ctx())).toEqual({ status: 'correct' });
      }),
    );
    const item = itemOf('c');
    for (const payload of [{ dots: [], flagged: false }, { dots: [1, 4] }, { dots: 'x', flagged: false }, { dots: [0], flagged: false }, { dots: [1, 4], flagged: 'no' }, {}]) {
      expect(onAppEvent({ type: 'chord-complete', payload } as AppEvent, item, ctx()), JSON.stringify(payload)).toEqual({ status: 'uncertain' });
    }
  });

  it('gives no result for the other events and for no Item', () => {
    for (const type of ['chord-discarded', 'repeat', 'hand-guide', 'other']) expect(onAppEvent({ type, payload: {} }, itemOf('c'), ctx())).toBeNull();
    expect(onAppEvent(chord([1]), null, ctx())).toBeNull();
  });

  it('is uncertain with a diagnostic, and does not throw, for an Item with no valid target', () => {
    const r = onAppEvent(chord([1, 4]), { ...itemOf('c'), target: { dots: [1, 5] } }, ctx());
    expect(r).toEqual({ status: 'uncertain' });
    expect(warn).toHaveBeenCalled();
  });

  it('judges a chord answer to the read step the same as a written one (Req 7.8)', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, (l, m) => {
        const a = onAppEvent(chord(dotsOfMask(m)), itemOf(l), ctx({ step: 0 }));
        const b = onAppEvent(chord(dotsOfMask(m)), itemOf(l), ctx({ step: 1, slot: 'transcript' }));
        expect(b).toEqual(a);
      }),
    );
  });

  it('reads a payload only as the plain data it is', () => {
    expect(readChord(chord([4, 1, 4]))).toEqual({ mask: maskOfDots([1, 4]), flagged: false });
    expect(readChord(chord([]))).toBeNull();
  });
});

describe('P14 (Checker part): determinism, and no input is changed (Req 6.8, 19.15)', () => {
  it('gives the same result for the same inputs, frozen', () => {
    fc.assert(
      fc.property(arbLetter, arbMask, fc.boolean(), fc.integer({ min: 0, max: 4 }), (l, m, flagged, mistakes) => {
        const event = Object.freeze({ type: 'chord-complete', payload: Object.freeze({ dots: Object.freeze(dotsOfMask(m)) as unknown as number[], flagged }) }) as AppEvent;
        const item = Object.freeze(itemOf(l));
        const c = Object.freeze(ctx({ sessionMistakes: mistakes }));
        const a = onAppEvent(event, item, c);
        const b = onAppEvent(event, item, c);
        expect(b).toEqual(a);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
      }),
    );
  });
});

// ---- the read quiz ----------------------------------------------------------------------------------------------

const transcript = (text: string, source: 'speech' | 'typed' = 'speech') => ({ text, language: 'en-US' as const, source, timestamp: 1 });
const decorate = (form: string, upper: boolean, lead: string, trail: string, prefix: boolean): string => `${lead}${prefix ? 'letter ' : ''}${upper ? form.toUpperCase() : form}${trail}`;

describe('P12: the read quiz Checker (Req 7.2 to 7.6, 19.13)', () => {
  const decoration = fc.record({
    upper: fc.boolean(),
    lead: fc.constantFrom('', ' ', '  ', '\n'),
    trail: fc.constantFrom('', '.', '!', ' ', ' .', '?'),
    prefix: fc.boolean(),
  });

  it('is correct for every accepted form of the Item letter, in any case, with spaces, punctuation and "letter" in front, from speech or typing alike', () => {
    fc.assert(
      fc.property(fc.constantFrom(...LETTER_IDS), decoration, fc.integer({ min: 0, max: 9 }), (letter, d, pick) => {
        const forms = SPOKEN_FORMS[letter];
        const form = forms[pick % forms.length] as string;
        const text = decorate(form, d.upper, d.lead, d.trail, d.prefix);
        const target = targetFor(itemOf(letter));
        expect(readChecker.check(transcript(text, 'speech'), target)).toEqual({ status: 'correct' });
        expect(readChecker.check(transcript(text, 'typed'), target)).toEqual({ status: 'correct' });
      }),
    );
  });

  it('is uncertain, never a mistake, for a form of a different letter, and for any text at all', () => {
    fc.assert(
      fc.property(fc.constantFrom(...LETTER_IDS), fc.constantFrom(...LETTER_IDS), fc.string({ maxLength: 40 }), (letter, other, noise) => {
        fc.pre(letter !== other);
        const target = targetFor(itemOf(letter));
        const wrongLetter = readChecker.check(transcript(SPOKEN_FORMS[other][0] as string), target);
        expect(wrongLetter).toEqual({ status: 'uncertain' });
        const any = readChecker.check(transcript(noise), target);
        expect(['correct', 'uncertain']).toContain(any.status);
        expect(readChecker.check(transcript(noise, 'typed'), target)).toEqual(any);
      }),
    );
  });

  it('is correct for no text when the target is not valid', () => {
    expect(readChecker.check(transcript('c'), targetFor({ ...itemOf('c'), target: { dots: [1] } }))).toEqual({ status: 'uncertain' });
    expect(readChecker.check(transcript('c'), { letter: null })).toEqual({ status: 'uncertain' });
  });

  it('accepts "c", "see", "sea" and "letter c" for c, and the variants "bee" and "be" for b', () => {
    const c = targetFor(itemOf('c'));
    for (const t of ['c', 'see', 'sea', 'letter c', 'Letter C.', ' SEE ']) expect(readChecker.check(transcript(t), c).status, t).toBe('correct');
    const b = targetFor(itemOf('b'));
    for (const t of ['b', 'bee', 'be']) expect(readChecker.check(transcript(t), b).status, t).toBe('correct');
    expect(letterSpoken('double u')).toBe('w');
    expect(letterSpoken('double-u!')).toBe('w');
    expect(letterSpoken('see you')).toBeNull();
    expect(letterSpoken('letter')).toBeNull();
  });

  it('names the other letter that was heard, only when it is a letter that is not the Item\'s', () => {
    const c = targetFor(itemOf('c'));
    expect(otherLetterHeard('bee', c)).toBe('b');
    expect(otherLetterHeard('see', c)).toBeNull();
    expect(otherLetterHeard('banana', c)).toBeNull();
  });

  it('does not read the source, the language or the time', () => {
    const t = targetFor(itemOf('d'));
    expect(readChecker.check({ text: 'dee', language: 'ta-IN', source: 'typed', timestamp: 99 }, t)).toEqual(readChecker.check(transcript('dee'), t));
  });

  it('gives the same result every time', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 30 }), arbLetter, (text, l) => {
        const target = targetFor(itemOf(l));
        const a: CheckResult = readChecker.check(transcript(text), target);
        expect(readChecker.check(transcript(text), target)).toEqual(a);
      }),
    );
  });
});

describe('the independent chart agrees with the lesson letters', () => {
  it('has 26 letters', () => {
    expect(Object.keys(CHART)).toHaveLength(26);
  });
});
