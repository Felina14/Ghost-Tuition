import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, Item, StepContext } from '../../../skeleton/index';
import { REPEAT_MISTAKES_FOR_SLOW } from '../constants';
import { judgeChord } from '../checker';
import { BANNED_WORDS, DISCARDED_NOTICE, FIRST_HINT_OPENER, GREETING, HAND_GUIDE, bannedWordIn, dotsPhrase, heardLine, noticeFor, promptFor, slowDots, slowLine } from '../wording';
import { LETTERS, cellOf, itemOf, maskOfDots } from './chartHelpers';

const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided', ...over });
const numbers = (s: string): number[] => (s.match(/\d/g) ?? []).map(Number);
const arbLetter = fc.constantFrom(...LETTERS);
const arbDots = fc.uniqueArray(fc.constantFrom(1, 2, 3, 4, 5, 6), { minLength: 1, maxLength: 6 });
const words = (s: string): string[] => s.toLowerCase().match(/[a-z']+/g) ?? [];

/** Every line the App can say, for the tone checks. */
function allLines(): string[] {
  const lines = [GREETING, FIRST_HINT_OPENER, HAND_GUIDE, DISCARDED_NOTICE, heardLine('b'), heardLine(null)];
  for (const l of LETTERS) {
    for (const step of [0, 1]) for (const support of ['guided', 'unguided']) for (const mistakes of [0, 1, 5]) lines.push(promptFor(itemOf(l), ctx({ step, support, sessionMistakes: mistakes })) as string);
    for (let m = 1; m <= 63; m++) {
      for (const mistakes of [0, 1, 5]) {
        const r = judgeChord(maskOfDots(cellOf(l)), m, { sessionMistakes: mistakes });
        if (r.status === 'mistake') lines.push(r.mistake.hint);
      }
    }
  }
  for (let m = 1; m <= 63; m++) {
    for (const flagged of [false, true]) lines.push(noticeFor({ type: 'chord-complete', payload: { dots: [1, 2, 3, 4, 5, 6].filter((d) => (m >> (d - 1)) & 1), flagged } }, null) as string);
  }
  return lines;
}

describe('dotsPhrase (Req 7.1, 19.13)', () => {
  it('says the dots in words, in ascending order', () => {
    expect(dotsPhrase([1])).toBe('dot 1');
    expect(dotsPhrase([4, 1])).toBe('dots 1 and 4');
    expect(dotsPhrase([5, 2, 1])).toBe('dots 1, 2 and 5');
    expect(dotsPhrase([6, 5, 4, 3, 2, 1])).toBe('dots 1, 2, 3, 4, 5 and 6');
    expect(dotsPhrase([])).toBe('no dots');
  });

  it('lists exactly the given dots once, ascending, whatever the order or repeats', () => {
    fc.assert(
      fc.property(arbDots, fc.array(fc.constantFrom(1, 2, 3, 4, 5, 6)), (dots, extra) => {
        const sorted = [...new Set([...dots, ...extra])].sort((a, b) => a - b);
        expect(numbers(dotsPhrase([...extra, ...dots]))).toEqual(sorted);
      }),
    );
  });
});

describe('P12 (wording part): the read prompt says the dots and never the letter (Req 7.1)', () => {
  it('lists exactly the dots of the pattern in ascending order, with no standalone letter name', () => {
    for (const l of LETTERS) {
      for (const support of ['guided', 'unguided']) {
        const text = promptFor(itemOf(l), ctx({ step: 1, slot: 'transcript', support })) as string;
        expect(numbers(text), `${l}: ${text}`).toEqual(cellOf(l));
        expect(words(text), `${l}: ${text}`).not.toContain(l);
      }
    }
  });
});

describe('prompts (Req 9.1, 9.8, 10.5, 11.2)', () => {
  it('says the letter and the dots when guided, and only the letter when unguided', () => {
    expect(promptFor(itemOf('c'), ctx({ support: 'guided' }))).toBe('C is dots 1 and 4. Write it. Chord it on the keys, in the air or on the dots.');
    expect(promptFor(itemOf('c'), ctx({ support: 'unguided' }))).toBe('Write the letter c. Chord it on the keys, in the air or on the dots.');
    for (const l of LETTERS) {
      const guided = promptFor(itemOf(l), ctx({ support: 'guided', sessionMistakes: 3 })) as string;
      const free = promptFor(itemOf(l), ctx({ support: 'unguided', sessionMistakes: 3 })) as string;
      expect(numbers(guided)).toEqual(cellOf(l));
      expect(numbers(free)).toEqual([]);
      expect(guided).toContain('keys');
      expect(free).toContain('keys');
    }
  });

  it('ends every prompt with the action expected next', () => {
    for (const l of LETTERS) {
      expect(promptFor(itemOf(l), ctx({ step: 0 }))).toMatch(/Chord it on the keys, in the air or on the dots\.$/);
      expect(promptFor(itemOf(l), ctx({ step: 1 }))).toMatch(/Say the letter, type it, or chord it again\.$/);
    }
  });

  it('opens the first prompt of a session with the greeting, and no other prompt', () => {
    expect((promptFor(itemOf('a'), ctx()) as string).startsWith(GREETING)).toBe(true);
    expect(promptFor(itemOf('a'), ctx({ sessionMistakes: 1 }))?.startsWith(GREETING)).toBe(false);
    expect(promptFor(itemOf('a'), ctx({ step: 1 }))?.startsWith(GREETING)).toBe(false);
    for (const l of LETTERS.filter((x) => x !== 'a')) expect(promptFor(itemOf(l), ctx())?.startsWith(GREETING)).toBe(false);
  });

  it('is null for an Item with no valid dots, so the manifest text is used', () => {
    const base = itemOf('c');
    for (const item of [{ ...base, target: undefined }, { ...base, target: { dots: [] } }, { ...base, target: { dots: [9] } }, { ...base, target: { dots: 'c' } }] as unknown as Item[]) {
      expect(promptFor(item, ctx())).toBeNull();
    }
  });
});

describe('notices (Req 3.10, 9.2, 9.4)', () => {
  const complete = (dots: number[], flagged = false): AppEvent => ({ type: 'chord-complete', payload: { dots, flagged } });

  it('says which dots were read, and the letter when the dots are a letter', () => {
    expect(noticeFor(complete([1, 4]), null)).toBe('I read dots 1 and 4, the letter c.');
    expect(noticeFor(complete([1, 5, 6]), null)).toBe('I read dots 1, 5 and 6.');
    expect(noticeFor(complete([2]), null)).toBe('I read dot 2.');
  });

  it('says it did not see the hands clearly for a flagged chord, and does not name a letter', () => {
    const t = noticeFor(complete([1, 4], true), null) as string;
    expect(t).toContain('dots 1 and 4');
    expect(t).toContain('did not see your hands clearly');
    expect(words(t)).not.toContain('letter');
  });

  it('gives the discard line, the hand guide, and the prompt again for a repeat', () => {
    expect(noticeFor({ type: 'chord-discarded', payload: { reason: 'too-long' } }, null)).toBe(DISCARDED_NOTICE);
    expect(noticeFor({ type: 'hand-guide', payload: {} }, null)).toBe(HAND_GUIDE);
    for (const l of LETTERS) for (const step of [0, 1]) expect(noticeFor({ type: 'repeat', payload: {} }, itemOf(l), ctx({ step }))).toBe(promptFor(itemOf(l), ctx({ step })));
    expect(noticeFor({ type: 'repeat', payload: {} }, null, ctx())).toBeNull();
    expect(noticeFor({ type: 'repeat', payload: {} }, itemOf('c'))).toBeNull();
  });

  it('says nothing for other events and for a chord payload that is not a chord, and never throws', () => {
    expect(noticeFor({ type: 'other', payload: {} }, null)).toBeNull();
    fc.assert(
      fc.property(fc.oneof(fc.constant('chord-complete'), fc.constant('repeat'), fc.string()), fc.jsonValue(), fc.boolean(), (type, dots, hasItem) => {
        const text = noticeFor({ type, payload: { dots, flagged: false } as AppEvent['payload'] }, hasItem ? itemOf('c') : null, ctx());
        expect(text === null || typeof text === 'string').toBe(true);
      }),
    );
  });
});

describe('slow dots (Req 10.6)', () => {
  it('says each dot on its own with a pause, ascending', () => {
    expect(slowDots([4, 1]).map((p) => p.text)).toEqual(['dot 1', 'dot 4']);
    expect(slowDots([1]).every((p) => p.pauseMs > 0)).toBe(true);
    expect(slowLine([1, 4])).toBe("Let's go one dot at a time: dot 1. Dot 4.");
  });
});

describe('P13: wording and tone (Req 9.1, 10.1 to 10.6, 19.14)', () => {
  it('has no banned word in any line the App can say, in any case', () => {
    for (const line of allLines()) expect(bannedWordIn(line), line).toBeNull();
    expect(BANNED_WORDS).toContain('wrong');
  });

  it('finds a banned word only as a whole word', () => {
    expect(bannedWordIn('That is WRONG')).toBe('wrong');
    expect(bannedWordIn("I can't see")).toBe("can't");
    expect(bannedWordIn('You cannot do it')).toBe('cannot');
    expect(bannedWordIn('Slowly does it')).toBeNull();
    expect(bannedWordIn('A badge for you')).toBeNull();
    expect(bannedWordIn('Your hands are not failing')).toBeNull();
  });

  it('never speaks the internal code dot-wrong or any code name', () => {
    for (const line of allLines()) expect(line).not.toMatch(/dot-(wrong|missing|extra)/);
  });

  it('names the dots in every mistake hint, and the hint is the text that is spoken and captioned', () => {
    fc.assert(
      fc.property(arbLetter, fc.integer({ min: 1, max: 63 }), fc.integer({ min: 0, max: 5 }), (l, m, mistakes) => {
        fc.pre(maskOfDots(cellOf(l)) !== m);
        const r = judgeChord(maskOfDots(cellOf(l)), m, { sessionMistakes: mistakes });
        if (r.status !== 'mistake') throw new Error('expected a mistake');
        expect(r.mistake.hint).toMatch(/Dots? \d/);
        expect(r.mistake.hint.length).toBeLessThan(260);
      }),
    );
  });

  it('begins the first hint of a session with a good try, not a correction, and keeps the same tone afterwards', () => {
    const first = judgeChord(maskOfDots(cellOf('c')), 1, { sessionMistakes: 0 });
    expect(first.status === 'mistake' && first.mistake.hint.startsWith(`${FIRST_HINT_OPENER} `)).toBe(true);
    const repeated = judgeChord(maskOfDots(cellOf('c')), 1, { sessionMistakes: REPEAT_MISTAKES_FOR_SLOW });
    expect(repeated.status === 'mistake' && repeated.mistake.hint).toContain('one dot at a time');
  });

  it('is deterministic', () => {
    fc.assert(
      fc.property(arbLetter, fc.integer({ min: 0, max: 5 }), fc.string(), (l, step, junk) => {
        const c = ctx({ step: step % 2 });
        expect(promptFor(itemOf(l), c)).toBe(promptFor(itemOf(l), c));
        const e: AppEvent = { type: 'repeat', payload: { junk } };
        expect(noticeFor(e, itemOf(l), c)).toBe(noticeFor(e, itemOf(l), c));
      }),
    );
  });
});
