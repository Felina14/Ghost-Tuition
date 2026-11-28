import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS } from '../../../skeleton/index';
import type { SessionRecap } from '../../../skeleton/index';
import { faultOf, NOTHING_YET, recapGenerator, recapText, shownLabel } from '../recap';

const DISCLAIMER = 'Bones Sign is a practice companion, not a replacement for Deaf teachers.';
const BLACKLIST = ['verified', 'reviewed', 'certified', 'fluent', 'sentence', 'correct sign'];
const FAULT_WORDS: Record<string, string> = {
  hand: 'you used the wrong number of hands',
  location: 'your hand was often in the wrong place',
  handshape: 'the shape of your hand often differed',
  movement: 'your movement often differed',
  face: 'your face often differed',
};
const ORDER = ['hand', 'location', 'handshape', 'movement', 'face'];
const cp = (s: string): number => Array.from(s).length;
const clean = (s: string): boolean => !BLACKLIST.some((w) => s.toLowerCase().includes(w));

const GLOSSES = ['hello', 'yes', 'no', 'good', 'thank you', 'please', 'sorry', 'eat', 'drink', 'more', 'help', 'friend'];
const label = fc.oneof(
  fc.constantFrom(...GLOSSES),
  fc.constantFrom(...GLOSSES).map((g) => `What did I say? (${g})`),
  // (No commas or brackets, so that the lists can be read back by splitting on ", ".)
  fc.string({ minLength: 1, maxLength: 70 }).filter((s) => s.trim().length > 0 && clean(s) && !/[,()\n]/u.test(s) && !/and more/u.test(s)),
);
const CODES = ['sign.hand', 'sign.location', 'sign.handshape', 'sign.movement', 'sign.face', 'answer.wrong', 'other'];

/** Recaps with distinct labels in the two lists, as the Lesson_Engine makes them (a sign is either passed or to practise), and detail for some of the second. */
const recapArb = (max: number): fc.Arbitrary<SessionRecap> =>
  fc.uniqueArray(label, { minLength: 0, maxLength: max * 2 }).chain((all) =>
    fc.tuple(fc.integer({ min: 0, max: all.length }), fc.array(fc.array(fc.constantFrom(...CODES), { maxLength: 12 }), { maxLength: all.length })).map(([cut, codes]): SessionRecap => {
      const learned = all.slice(0, Math.min(cut, max));
      const practise = all.slice(Math.min(cut, max), Math.min(cut, max) + max);
      return {
        lessonId: 'sign',
        coach: 'bones',
        learned,
        practise,
        totals: { attempts: learned.length + practise.length, mistakes: practise.length },
        practiseDetail: practise.map((l, i) => ({ label: l, codes: codes[i] ?? [] })),
      };
    }),
  );

const lines = (text: string): string[] => text.split('\n');
const listed = (line: string, head: string): string[] => line.slice(head.length, -1).replace(/, and more$/, '').split(', ');

describe('P23: the recap (Req 13.1, 13.4, 17.1 to 17.6, 20.2)', () => {
  it('P23: the same recap gives the same text, with only `plainText` and no creative style', () => {
    fc.assert(
      fc.property(recapArb(14), (recap) => {
        const a = recapGenerator(recap);
        expect(recapGenerator(recap)).toEqual(a);
        expect(Object.keys(a)).toEqual(['plainText']);
        expect(recapText(recap)).toBe(a.plainText);
      }),
    );
  });

  it('P23: the text is never empty, never over MAX_RECAP_CHARS, and always ends with the practice-companion sentence, once', () => {
    fc.assert(
      fc.property(recapArb(14), (recap) => {
        const text = recapText(recap);
        expect(text.trim().length).toBeGreaterThan(0);
        expect(cp(text)).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(text.endsWith(DISCLAIMER)).toBe(true);
        expect(text.split(DISCLAIMER).length - 1).toBe(1);
        expect(lines(text).at(-1)).toBe(DISCLAIMER);
      }),
    );
  });

  it('P23: the disclaimer is never cut, even when the labels are as long as they can be', () => {
    const long = 'x'.repeat(500);
    const recap: SessionRecap = {
      lessonId: 'sign', coach: 'bones', learned: Array.from({ length: 12 }, (_v, i) => `${long}${i}`), practise: Array.from({ length: 12 }, (_v, i) => `y${long}${i}`),
      totals: { attempts: 99, mistakes: 50 }, practiseDetail: Array.from({ length: 12 }, (_v, i) => ({ label: `y${long}${i}`, codes: ['sign.hand'] })),
    };
    const text = recapText(recap);
    expect(cp(text)).toBeLessThanOrEqual(MAX_RECAP_CHARS);
    expect(text.endsWith(DISCLAIMER)).toBe(true);
  });

  it('P23: every passed sign is under "You practised" and none is under "Keep practising"; the lists keep manifest order and a cut list says "and more"', () => {
    fc.assert(
      fc.property(recapArb(14), (recap) => {
        const ls = lines(recapText(recap));
        const first = ls.find((l) => l.startsWith('You practised'));
        const second = ls.find((l) => l.startsWith('Keep practising'));
        const learnedShown = recap.learned.map(shownLabel);
        const practiseShown = recap.practise.map(shownLabel);
        if (recap.learned.length === 0) expect(first).toBeUndefined();
        else {
          expect(first).toBeDefined();
          if (first?.startsWith('You practised:')) {
            const names = listed(first, 'You practised: ');
            expect(names).toEqual(learnedShown.slice(0, names.length));
            expect(first.endsWith(', and more.')).toBe(names.length < learnedShown.length);
          } else expect(first).toBe(`You practised ${recap.learned.length} sign${recap.learned.length === 1 ? '' : 's'}.`);
        }
        if (recap.practise.length === 0) expect(second).toBeUndefined();
        else if (second?.startsWith('Keep practising:')) {
          const names = listed(second, 'Keep practising: ').map((n) => n.replace(/ \([^)]*\)$/u, ''));
          expect(names).toEqual(practiseShown.slice(0, names.length));
        }
        // A passed sign is never in the second line (compared by whole names, so "good question" is not "good").
        if (second?.startsWith('Keep practising:')) {
          const names = listed(second, 'Keep practising: ').map((n) => n.replace(/ \([^)]*\)$/u, ''));
          for (const l of recap.learned) if (!recap.practise.includes(l)) expect(names).not.toContain(shownLabel(l));
        }
      }),
    );
  });

  it('P23: when the lists are short every sign is named, passed ones first and in order', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...GLOSSES), { minLength: 0, maxLength: 12 }), fc.nat(12), (all, cut) => {
        const learned = all.slice(0, Math.min(cut, 3));
        const practise = all.slice(Math.min(cut, 3), Math.min(cut, 3) + 3);
        const text = recapText({ lessonId: 'sign', coach: 'bones', learned, practise, totals: { attempts: 1, mistakes: 0 } });
        if (learned.length > 0) expect(text).toContain(`You practised: ${learned.join(', ')}.`);
        if (practise.length > 0) expect(text).toContain(`Keep practising: ${practise.join(', ')}.`);
        expect(text).not.toContain('and more');
      }),
    );
  });

  it('P23: a sign that is in both lists is named as passed only', () => {
    const text = recapText({ lessonId: 'sign', coach: 'bones', learned: ['hello', 'yes'], practise: ['yes', 'no'], totals: { attempts: 3, mistakes: 1 } });
    expect(text).toBe(`You practised: hello, yes.\nKeep practising: no.\n${DISCLAIMER}`);
  });

  it('P23: the words that would claim too much never appear', () => {
    fc.assert(
      fc.property(recapArb(14), (recap) => {
        expect(clean(recapText(recap))).toBe(true);
      }),
    );
    expect(clean(NOTHING_YET) && clean(DISCLAIMER) && Object.values(FAULT_WORDS).every(clean)).toBe(true);
  });

  it('P23: nothing passed gives the kind line, and it is the only thing said about the passed list', () => {
    fc.assert(
      fc.property(recapArb(8), (recap) => {
        const text = recapText({ ...recap, learned: [] });
        expect(text.startsWith(NOTHING_YET)).toBe(true);
        expect(text).not.toContain('You practised');
      }),
    );
    expect(recapText({ lessonId: 'sign', coach: 'bones', learned: [], practise: [], totals: { attempts: 0, mistakes: 0 } })).toBe(`${NOTHING_YET}\n${DISCLAIMER}`);
  });

  it('P23 ✱: the fault named for a sign is its most common one, a tie going to hand, location, handshape, movement, face; other codes name none', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...CODES), { maxLength: 30 }), (codes) => {
        // Independent: count each fault's code and take the largest, the earlier one first.
        const counts = ORDER.map((f) => codes.filter((c) => c === `sign.${f}`).length);
        const top = Math.max(...counts);
        const want = top === 0 ? null : ORDER[counts.indexOf(top)];
        expect(faultOf(codes)).toBe(want);
        const text = recapText({ lessonId: 'sign', coach: 'bones', learned: [], practise: ['hello'], totals: { attempts: 1, mistakes: 1 }, practiseDetail: [{ label: 'hello', codes }] });
        expect(text).toContain(want ? `Keep practising: hello (${FAULT_WORDS[want]}).` : 'Keep practising: hello.');
      }),
    );
  });

  it('P23: a fault is only named for the sign it belongs to, and a sign with no detail is named plainly', () => {
    const text = recapText({
      lessonId: 'sign', coach: 'bones', learned: [], practise: ['hello', 'yes', 'no'], totals: { attempts: 6, mistakes: 6 },
      practiseDetail: [{ label: 'hello', codes: ['sign.location', 'sign.location', 'sign.face'] }, { label: 'no', codes: ['answer.wrong'] }],
    });
    expect(text).toContain('Keep practising: hello (your hand was often in the wrong place), yes, no.');
  });

  it('P23: names a question item as a question, so it is not taken for the sign', () => {
    expect(shownLabel('What did I say? (thank you)')).toBe('thank you question');
    expect(shownLabel('  thank   you ')).toBe('thank you');
    expect(Array.from(shownLabel('x'.repeat(100))).length).toBe(24);
    expect(shownLabel('x'.repeat(100)).endsWith('…')).toBe(true);
    expect(recapText({ lessonId: 'sign', coach: 'bones', learned: ['hello', 'What did I say? (hello)'], practise: [], totals: { attempts: 2, mistakes: 0 } })).toContain('You practised: hello, hello question.');
  });

  it('P23: never throws and never changes its input, whatever the lists hold', () => {
    const deepFreeze = <T,>(o: T): T => {
      if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) {
        Object.freeze(o);
        for (const v of Object.values(o)) deepFreeze(v);
      }
      return o;
    };
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 80 }), { maxLength: 20 }), fc.array(fc.string({ maxLength: 80 }), { maxLength: 20 }), fc.array(fc.record({ label: fc.string({ maxLength: 20 }), codes: fc.array(fc.string({ maxLength: 12 }), { maxLength: 8 }) }), { maxLength: 10 }), (learned, practise, detail) => {
        const recap = deepFreeze<SessionRecap>({ lessonId: 'sign', coach: 'bones', learned, practise, totals: { attempts: 0, mistakes: 0 }, practiseDetail: detail });
        const text = recapText(recap);
        expect(cp(text)).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(text.endsWith(DISCLAIMER)).toBe(true);
      }),
    );
  });

  it('P23: holds no identity, landmark or answer text: only the labels of the lists and fixed sentences', () => {
    const text = recapText({ lessonId: 'secret-lesson-id', coach: 'bones', learned: ['hello'], practise: [], totals: { attempts: 123456, mistakes: 654321 } });
    expect(text).not.toContain('secret-lesson-id');
    expect(text).not.toContain('123456');
    expect(text).toBe(`You practised: hello.\n${DISCLAIMER}`);
  });
});
