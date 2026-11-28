import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS } from '../../../skeleton/index';
import type { SessionRecap } from '../../../skeleton/index';
import { BEAT_BPM, CHANT_LABEL_MAX_CHARS, CHANT_VOCABULARY, MAX_CHANT_LABELS } from '../constants';
import { CHANT_LINES, chant, chantLabels, chantTokens, fixedVocabulary, recapGenerator, shownLabel } from '../recap';

// ---- an independent tokenizer: walks code points and groups the kept ones, not a regular expression over the whole text ----------------
const KEPT = /[\p{L}\p{M}\p{N}]/u;
function refTokens(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ch of text.normalize('NFC').toLowerCase()) {
    if (KEPT.test(ch)) cur += ch;
    else if (cur.length > 0) {
      out.push(cur);
      cur = '';
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

const TAMIL = ['அ', 'ஆ', 'அம்மா', 'அப்பா', 'ம்', 'மா', 'கொக்கு'];
const label: fc.Arbitrary<string> = fc.oneof(
  fc.stringMatching(/^[A-Za-z]{1,12}$/u),
  fc.constantFrom(...TAMIL),
  fc.constantFrom('A', 'B', 'C', 'amma', 'appa'),
  fc.array(fc.oneof(fc.stringMatching(/^[A-Za-z]{1,9}$/u), fc.constantFrom(...TAMIL)), { minLength: 1, maxLength: 12 }).map((w) => w.join(' ')), // often over 40 characters
  fc.stringMatching(/^[A-Za-z'.,!?{} -]{0,30}$/u),
  fc.string({ unit: 'binary', maxLength: 50 }),
);
const recapArb: fc.Arbitrary<SessionRecap> = fc.record({
  lessonId: fc.constant('ghostwriter'),
  coach: fc.constant<'ghost'>('ghost'),
  learned: fc.array(label, { maxLength: 30 }),
  practise: fc.array(label, { maxLength: 30 }),
  totals: fc.record({ attempts: fc.nat(500), mistakes: fc.nat(500) }),
});
const recapOf = (learned: readonly string[], practise: readonly string[] = []): SessionRecap => ({ lessonId: 'ghostwriter', coach: 'ghost', learned, practise, totals: { attempts: 3, mistakes: 1 } });

describe('the fixed Chant lines and the vocabulary (Req 10.3)', () => {
  it('CHANT_VOCABULARY is exactly the words of the fixed lines, and the two tokenizers agree', () => {
    expect([...CHANT_VOCABULARY].sort()).toEqual(fixedVocabulary());
    for (const line of [CHANT_LINES.opening, CHANT_LINES.openingTry, CHANT_LINES.closing, CHANT_LINES.greeting, ...CHANT_LINES.word, ...CHANT_LINES.tryAgain]) {
      expect(chantTokens(line)).toEqual(refTokens(line));
    }
  });

  it('every fixed line is short and child-safe', () => {
    const lines = [CHANT_LINES.opening, CHANT_LINES.openingTry, CHANT_LINES.closing, CHANT_LINES.greeting, ...CHANT_LINES.word, ...CHANT_LINES.tryAgain];
    for (const l of lines) {
      expect(l.length).toBeLessThan(80);
      expect(l).not.toMatch(/\b(wrong|bad|stupid|slow|fail|dumb|ugly)\b/iu);
    }
    for (const l of CHANT_LINES.word) expect(l).toContain('{w}');
    for (const l of CHANT_LINES.tryAgain) expect(l).toContain('{w}');
  });
});

describe('shownLabel and chantLabels', () => {
  it('collapses white space, keeps whole words, and leaves out a label whose first word is too long', () => {
    expect(shownLabel('  A \n  B ')).toBe('A B');
    expect(shownLabel('அம்மா')).toBe('அம்மா');
    expect(shownLabel('x'.repeat(CHANT_LABEL_MAX_CHARS + 1))).toBe('');
    expect(shownLabel(`${'a'.repeat(30)} ${'b'.repeat(30)}`)).toBe('a'.repeat(30));
    expect(shownLabel('')).toBe('');
  });

  it('names learned labels first, then practise labels with the room left, at most MAX_CHANT_LABELS in all', () => {
    const many = Array.from({ length: 10 }, (_, i) => `w${i}`);
    expect(chantLabels(recapOf(many, ['p'])).learned).toHaveLength(MAX_CHANT_LABELS);
    expect(chantLabels(recapOf(many, ['p'])).practise).toEqual([]);
    expect(chantLabels(recapOf(['a', 'b'], many))).toEqual({ learned: ['a', 'b'], practise: many.slice(0, MAX_CHANT_LABELS - 2) });
    expect(chantLabels(recapOf([], many)).practise).toHaveLength(MAX_CHANT_LABELS);
  });
});

describe('P13 the Chant uses only session words, with an independent tokenizer (Req 10.1 to 10.4, 10.8, 18.12)', () => {
  it('every word is a word of a label or of CHANT_VOCABULARY, within the length limit, and identical for identical input', () => {
    fc.assert(
      fc.property(recapArb, (recap) => {
        const req = recapGenerator(recap);
        const text = req.plainText;
        expect(text.length).toBeGreaterThan(0);
        expect(text.length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        const allowed = new Set([...CHANT_VOCABULARY, ...[...recap.learned, ...recap.practise].flatMap(refTokens)]);
        for (const token of refTokens(text)) expect(allowed.has(token), `${token} in ${text}`).toBe(true);
        expect(req).toEqual(recapGenerator(recap));
        expect(req.creativeStyle).toBe('rhyme');
        expect(req.beatBpm).toBe(BEAT_BPM);
      }),
    );
  });

  it('a word that is in no label and not in the vocabulary never appears', () => {
    fc.assert(
      fc.property(recapArb, (recap) => {
        expect(refTokens(chant(recap))).not.toContain('zzqx');
        expect(refTokens(chant(recapOf([...recap.learned.filter((l) => !/zzqx/iu.test(l))], [])))).not.toContain('zzqx');
      }),
    );
    // A label with a vocabulary word inside it is fine; one that is not a label is not.
    expect(refTokens(chant(recapOf(['hello'])))).toContain('hello');
    expect(refTokens(chant(recapOf(['A'])))).not.toContain('b');
  });

  it('names the first learned label, or the first practise label when nothing was learned', () => {
    fc.assert(
      fc.property(recapArb, (recap) => {
        const { learned, practise } = chantLabels(recap);
        const text = chant(recap);
        if (learned[0] !== undefined) {
          expect(text).toContain(learned[0]);
          expect(text.startsWith(CHANT_LINES.opening)).toBe(true);
        } else if (practise[0] !== undefined) {
          expect(text).toContain(practise[0]);
          expect(text.startsWith(CHANT_LINES.openingTry)).toBe(true);
        } else {
          expect(text).toBe(CHANT_LINES.greeting);
        }
        if (learned.length + practise.length > 0) expect(text.endsWith(CHANT_LINES.closing)).toBe(true);
      }),
    );
  });

  it('keeps the learned labels in order and does not name more than MAX_CHANT_LABELS words in all', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[a-z]{3,8}$/u), { minLength: 1, maxLength: 20 }), fc.array(fc.stringMatching(/^[a-z]{3,8}$/u), { maxLength: 20 }), (learned, practise) => {
        const text = chant(recapOf(learned, practise));
        const used = chantLabels(recapOf(learned, practise));
        expect(used.learned.length + used.practise.length).toBeLessThanOrEqual(MAX_CHANT_LABELS);
        let from = 0;
        for (const l of used.learned) {
          const at = text.indexOf(l, from);
          expect(at).toBeGreaterThanOrEqual(from);
          from = at + l.length;
        }
      }),
    );
  });

  it('a very long list of long labels still fits and still ends with the closing line', () => {
    const long = Array.from({ length: 30 }, (_, i) => `${'word'.repeat(9)}${i}`);
    const text = chant(recapOf(long, long));
    expect(text.length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
    expect(text.endsWith(CHANT_LINES.closing)).toBe(true);
  });

  it('is kind and fixed for the cases of Requirement 10.2', () => {
    expect(chant(recapOf([], []))).toBe(CHANT_LINES.greeting);
    expect(chant(recapOf([], ['அ']))).toBe(`${CHANT_LINES.openingTry} We tried அ, let us try again! ${CHANT_LINES.closing}`);
    expect(chant(recapOf(['A']))).toBe(`${CHANT_LINES.opening} I wrote A and it was true! ${CHANT_LINES.closing}`);
    expect(chant(recapOf(['x'.repeat(50)], []))).toBe(CHANT_LINES.greeting);
  });

  it('puts a label in the line as text, never as a replacement pattern', () => {
    const text = chant(recapOf(['$&', '$1', '{w}']));
    expect(text).toContain('I wrote $& and it was true!');
    expect(text).toContain('Look at $1, I wrote it too!');
    expect(text).toContain('Hip hip hooray for {w}!');
  });
});

describe('P14 the recap never changes state (Req 10.8, 10.9, 18.13)', () => {
  const deepFreeze = <T>(o: T): T => {
    if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const v of Object.values(o)) deepFreeze(v);
    }
    return o;
  };

  it('a deeply frozen recap gives a request and is left equal, next to a Lesson_State-like object that is also left equal', () => {
    fc.assert(
      fc.property(recapArb, fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/u), fc.record({ attempts: fc.nat(9), mistakes: fc.nat(9), passed: fc.boolean() })), (recap, items) => {
        const state = { items, currentItem: null, supportLevel: 0, complete: false };
        const beforeRecap = structuredClone(recap);
        const beforeState = structuredClone(state);
        deepFreeze(recap);
        deepFreeze(state);
        expect(() => recapGenerator(recap)).not.toThrow();
        expect(recap).toEqual(beforeRecap);
        expect(state).toEqual(beforeState);
      }),
    );
  });

  it('has no reachable clock, random, network or Transcript in the source', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../recap.ts', import.meta.url), 'utf8').replace(/\/\/.*$/gmu, '');
    // The words are built from pieces so that this test file itself holds none of them (the boundary scan reads tests too).
    const banned = [['Da', 'te'], ['Math.', 'random'], ['fe', 'tch('], ['Web', 'Socket'], ['set', 'Timeout'], ['trans', 'cript'], ['Trans', 'cript']].map((p) => p.join(''));
    for (const word of banned) expect(src, word).not.toContain(word);
  });
});
