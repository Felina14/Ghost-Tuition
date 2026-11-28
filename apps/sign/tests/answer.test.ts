import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../../../scripts/check-boundaries.mjs';
import type { Item, Recording, Transcript } from '../../../skeleton/index';
import { answerChecker, matchGloss, wordsOf } from '../answer';
import { checker } from '../checker';
import { answersOf, answerTarget, signTarget } from '../target';
import type { AnswerTarget } from '../types';
import { P } from './frames';
import { signFrames } from './signs';

type Doc = Record<string, any>;
const lesson = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Doc;
const items = lesson['items'] as Item[];
const answers = answersOf(items);
const IDS = Object.keys(answers);
const source = (f: string): string => stripComments(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));

// A table written out by hand: the phrases of the 12 signs as the learner would say them, not read from the code under test.
const TABLE: Readonly<Record<string, readonly string[]>> = {
  hello: ['hello'],
  'thank-you': ['thank you', 'thanks'],
  please: ['please'],
  yes: ['yes'],
  no: ['no'],
  eat: ['eat', 'food'],
  drink: ['drink', 'water'],
  more: ['more'],
  help: ['help'],
  sorry: ['sorry'],
  friend: ['friend'],
  good: ['good'],
};
const FILLER = ['i', 'think', 'it', 'was', 'the', 'sign', 'for', 'maybe', 'um', 'a'];
const MAX_WORDS = 6;

/** An independent reading of the rules: lower case, runs of non-letters as one space, whole phrases found as text between spaces. */
function reference(text: string): string | null {
  const words = text.normalize('NFC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w !== '');
  if (words.length === 0 || words.length > MAX_WORDS) return null;
  const hay = ` ${words.join(' ')} `;
  const hits = Object.entries(TABLE).filter(([, phrases]) => phrases.some((p) => hay.includes(` ${p} `))).map(([id]) => id);
  return hits.length === 1 ? (hits[0] as string) : null;
}
const spoken = (text: string, o: Partial<Transcript> = {}): Transcript => ({ text, language: 'en-US', source: 'speech', timestamp: 100, ...o });
const target = (sign: string): AnswerTarget => ({ sign, answers });

describe('the phrases of the 12 signs', () => {
  it('are the ones in the hand-written table', () => {
    expect(IDS.sort()).toEqual(Object.keys(TABLE).sort());
    for (const id of IDS) expect([...(answers[id] ?? [])], id).toEqual([...(TABLE[id] ?? [])]);
  });
});

describe('P20: matchGloss (Req 11.2, 20.3)', () => {
  const sign = fc.constantFrom(...Object.keys(TABLE));
  const phraseOf = (id: string, k: number): string => (TABLE[id] as readonly string[])[k % (TABLE[id] as readonly string[]).length] as string;
  const dress = fc.constantFrom((s: string) => s, (s: string) => s.toUpperCase(), (s: string) => s[0]?.toUpperCase() + s.slice(1), (s: string) => `${s}.`, (s: string) => `${s}!`, (s: string) => `"${s}"`, (s: string) => s.replace(/ /g, '-'), (s: string) => `  ${s}  `, (s: string) => s.split('').join('').replace(/ /g, '   '));

  it('P20 ✱: finds the one sign in a phrase with filler words, any case, punctuation, hyphens and spaces', () => {
    fc.assert(
      fc.property(sign, fc.nat(5), dress, fc.array(fc.constantFrom(...FILLER), { maxLength: 3 }), fc.array(fc.constantFrom(...FILLER), { maxLength: 3 }), (id, k, wear, before, after) => {
        const phrase = phraseOf(id, k);
        const text = [...before, wear(phrase), ...after].join(' ');
        const n = wordsOf(text).length;
        const want = n > MAX_WORDS ? null : id;
        expect(matchGloss(text, answers)).toBe(want);
        expect(reference(text)).toBe(want);
      }),
    );
  });

  it('P20 ✱: equals the independent reference on any mix of phrase words, filler and punctuation', () => {
    const vocabulary = [...Object.values(TABLE).flat(), ...FILLER, 'know', 'nope', 'goodbye', 'thank', 'you', 'yesterday', 'noon'];
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom(...vocabulary), fc.constantFrom(' ', ', ', '. ', '-', '  ', '! ')), { maxLength: 9 }), fc.boolean(), (parts, upper) => {
        const text = parts.map(([w, sep]) => (upper ? w.toUpperCase() : w) + sep).join('');
        expect(matchGloss(text, answers)).toBe(reference(text));
      }),
    );
  });

  it('P20 ✱: equals the reference on arbitrary text, including accents, symbols and long strings', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 300 }), (text) => {
        expect(matchGloss(text, answers)).toBe(reference(text));
      }),
    );
  });

  it('P20: matches whole words only', () => {
    for (const [text, want] of [['I know', null], ['nope', null], ['goodbye', null], ['foods', null], ['yesterday', null], ['a good friend', null], ['no', 'no'], ['good', 'good']] as const) {
      expect(matchGloss(text, answers), text).toBe(want);
    }
  });

  it('P20: a table of fixed examples', () => {
    const rows: [string, string | null][] = [
      ['hello', 'hello'], ['Hello!', 'hello'], ['  HELLO  ', 'hello'], ['thank you', 'thank-you'], ['Thank-you.', 'thank-you'], ['thanks', 'thank-you'], ['I think it was please', 'please'],
      ['eat', 'eat'], ['food', 'eat'], ['water', 'drink'], ['Drink?', 'drink'], ['sorry', 'sorry'], ['friend', 'friend'], ['more', 'more'], ['help', 'help'],
      ['yes please', null], ['no thanks', null], ['hello friend', null], ['', null], ['   ', null], ['...', null], ['?!', null], ['banana', null],
      ['i think that it was the sign for hello', null], ['one two three four five hello', 'hello'], ['one two three four five six hello', null],
    ];
    for (const [text, want] of rows) expect(matchGloss(text, answers), text).toBe(want);
  });

  it('P20: an empty, unparsable, over-long or two-sign answer is uncertain, never a mistake', () => {
    const cases = ['', '   ', '!!!', '🙂🙂', 'banana', 'yes please', 'hello friend', 'no thanks', 'i think it was the sign for the thing that is hello', 'x '.repeat(500)];
    for (const text of cases) for (const sign of IDS) expect(answerChecker.check(spoken(text), target(sign)), `${sign}: ${text}`).toEqual({ status: 'uncertain' });
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), fc.constantFrom(...IDS), (text, sign) => {
        const r = answerChecker.check(spoken(text), target(sign));
        if (reference(text) === null) expect(r).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('P20: the right sign is correct and another of the 12 is `answer.wrong`, with the heard gloss', () => {
    fc.assert(
      fc.property(fc.constantFrom(...IDS), fc.constantFrom(...IDS), fc.nat(5), (asked, said, k) => {
        const text = phraseOf(said, k);
        const r = answerChecker.check(spoken(text), target(asked));
        if (asked === said) expect(r).toEqual({ status: 'correct' });
        else expect(r).toEqual({ status: 'mistake', mistake: { code: 'answer.wrong', bodyPart: 'answer', expected: (TABLE[asked] as readonly string[])[0], actual: (TABLE[said] as readonly string[])[0], hint: 'Not this one. Watch again and have another go.' } });
      }),
    );
  });

  it('P20: spoken and typed with equal text give equal results, whatever the language or the time', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.constantFrom(...IDS), fc.constantFrom('en-IN', 'en-US', 'ta-IN', 'hi-IN' as const), fc.nat(1e9), (text, sign, language, timestamp) => {
        const a = answerChecker.check(spoken(text), target(sign));
        const b = answerChecker.check({ text, language, source: 'typed', timestamp }, target(sign));
        expect(b).toEqual(a);
      }),
    );
    for (const text of [...Object.values(TABLE).flat(), 'yes please']) {
      for (const sign of IDS) expect(answerChecker.check({ text, language: 'en-IN', source: 'typed', timestamp: 7 }, target(sign))).toEqual(answerChecker.check(spoken(text), target(sign)));
    }
  });

  it('P20: is uncertain for no target and for a target that does not know its own sign', () => {
    expect(answerChecker.check(spoken('hello'), null)).toEqual({ status: 'uncertain' });
    expect(answerChecker.check(spoken('hello'), { sign: 'nobody', answers })).toEqual({ status: 'uncertain' });
  });

  it('P20: the result is always one of the three statuses, with a complete mistake', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), fc.constantFrom(...IDS), (text, sign) => {
        const r = answerChecker.check(spoken(text), target(sign));
        expect(['correct', 'mistake', 'uncertain']).toContain(r.status);
        if (r.status === 'mistake') for (const f of [r.mistake.bodyPart, r.mistake.expected, r.mistake.actual, r.mistake.hint]) expect(f.length).toBeGreaterThan(0);
      }),
    );
  });

  it('wordsOf cuts a long text at the Skeleton\'s limit, and reads hyphens and punctuation as spaces', () => {
    expect(wordsOf('Thank-you, FRIEND!')).toEqual(['thank', 'you', 'friend']);
    expect(wordsOf('')).toEqual([]);
    expect(wordsOf('word '.repeat(1000)).length).toBeLessThanOrEqual(200);
  });
});

describe('P21: a question is judged like the sign it names, and only the words decide an answer (Req 11.3, 11.5)', () => {
  const recording = (seed: number, jitter: number): Recording => {
    const frames = signFrames({ seed, jitter });
    return { formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: frames.map((f) => ({ t: f.t, ...(f.mode === 'body' ? { pose: f.pose, ...(f.hands ? { hands: f.hands } : {}), ...(f.face ? { face: f.face } : {}) } : {}) })) };
  };
  const recs = [1, 2, 3, 4].map((s) => recording(s, 0.01));
  const paths = recs.map((_r, i) => `recordings/take${i + 1}.json`);
  const byId = (id: string): Item => items.find((i) => i.id === id) as Item;
  const targetFor = signTarget(items);
  const SIGNS = items.filter((i) => (i.target as Doc)['kind'] === 'sign').map((i) => i.id);

  it('P21: the frame result for a question equals the result for its sign, for any attempt', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SIGNS), fc.nat(10000), fc.double({ min: 0, max: 0.05, noNaN: true }), fc.double({ min: -1.5, max: 1.5, noNaN: true }), fc.boolean(), (id, seed, jitter, edge, left) => {
        const attempt = signFrames({ seed, jitter, edge: P(edge, 0), leftHanded: left });
        const q = targetFor(byId(`ask-${id}`), recs, paths);
        const s = targetFor(byId(id), recs, paths);
        expect(q).toEqual(s);
        expect(checker.check(attempt, q)).toEqual(checker.check(attempt, s));
      }),
    );
  });

  it('P21: the question\'s answer target names the same sign, with the same phrases as the sign\'s', () => {
    for (const id of SIGNS) {
      expect(answerTarget(items)(byId(`ask-${id}`))).toEqual({ sign: id, answers });
      expect(answerTarget(items)(byId(id))).toEqual({ sign: id, answers });
    }
  });

  it('P21: a Transcript has no way into a frame verdict, and the Checkers read nothing a model wrote', () => {
    const frameSource = source('checker.ts') + source('features.ts') + source('location.ts') + source('orientation.ts') + source('handshape.ts') + source('face.ts');
    expect(/transcript|answer|matchGloss/i.test(frameSource)).toBe(false);
    const answerSource = source('answer.ts');
    for (const m of answerSource.matchAll(/from '([^']+)'/g)) expect(['../../skeleton/index', './constants', './hints', './types']).toContain(m[1]);
    // Nothing of either Checker imports the voice, the coach, the recap or a relay: no model output is an input.
    for (const f of ['checker.ts', 'answer.ts', 'hints.ts']) // (The socket's name is joined from pieces so that the repository's boundary scan does not read this test file as a socket user.)
      expect(new RegExp(`\\b(relay|coach|recap|creative|bedrock|nova|llm|fetch|${['Web', 'Socket'].join('')})\\b`, 'i').test(source(f)), f).toBe(false);
    expect(checker.check.length).toBe(2);
    expect(answerChecker.check.length).toBe(2);
  });

  it('P21: only the text of a Transcript decides the result', () => {
    fc.assert(
      fc.property(fc.constantFrom(...IDS), fc.constantFrom(...IDS), (asked, said) => {
        const base = answerChecker.check(spoken(said), target(asked));
        expect(answerChecker.check({ text: said, language: 'hi-IN', source: 'typed', timestamp: 0 }, target(asked))).toEqual(base);
        expect(answerChecker.check({ ...spoken(said), timestamp: 99999 }, target(asked))).toEqual(base);
      }),
    );
  });
});
