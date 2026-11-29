import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SessionRecap } from '../../../skeleton/index';
import { BANNED_WORDS, GREETING, HINT_LINES, hintFor } from '../hints';
import type { HintKey } from '../hints';
import { CHANT_LINES, chant } from '../recap';
import type { MistakeCode, MistakeDetail } from '../types';
import { loadManifest } from './lessonHelpers';

// The tone test (app-ghostwriter task 10.5; Req 9.3, 9.5, 18.14): everything the App says or shows to a child is playful and never blaming or mocking.

/** The words of Requirement 9.3, as whole words. Written here a second time on purpose, so a change to `BANNED_WORDS` cannot silently weaken the test. */
const REQUIRED_BANNED = ['wrong', 'bad', 'stupid', 'slow', 'fail', 'dumb', 'ugly'];
/** Wording that blames or mocks a child, beyond the single words above. */
const BLAME =
  /\b(?:your fault|you (?:failed|can'?t|cannot|never|always get)|try harder|not good enough|too (?:slow|bad)|what a mess|hopeless|useless|awful|terrible|silly|lazy|careless|stop (?:it|that)|ha ?ha|lol|nope|no no|that is not (?:right|good))\b/iu;

const hits = (text: string): string[] => {
  const out: string[] = [];
  for (const w of REQUIRED_BANNED) if (new RegExp(`\\b${w}\\b`, 'iu').test(text)) out.push(`banned word: ${w}`);
  if (BLAME.test(text)) out.push('blame or mockery');
  return out;
};

const m = loadManifest();
const CODES: readonly { code: MistakeCode; detail: MistakeDetail }[] = [
  { code: 'stroke-order', detail: 'reversed' },
  { code: 'stroke-order', detail: 'swapped' },
  { code: 'stroke-count', detail: 'extra' },
  { code: 'stroke-count', detail: 'missing' },
  { code: 'shape', detail: 'other' },
];

describe('the words the App must not use (Req 9.3)', () => {
  it('BANNED_WORDS holds at least the seven words of the requirement', () => {
    for (const w of REQUIRED_BANNED) expect(BANNED_WORDS).toContain(w);
  });

  it('the scan fires on blame, mockery and every banned word, and not on a word that only contains one', () => {
    for (const w of REQUIRED_BANNED) expect(hits(`That is ${w}!`), w).not.toEqual([]);
    for (const text of ['It is your fault', 'You failed again', "You can't do it", 'Try harder', 'What a mess', 'How silly', 'ha ha ha', 'That is not right']) expect(hits(text), text).not.toEqual([]);
    for (const text of ['Let us trace it slowly together', 'A badge for you', 'Hooray, we are through!', 'Your A looks sleepy']) expect(hits(text), text).toEqual([]);
  });
});

describe('hints (Req 9.1, 9.3, 9.5)', () => {
  const glyphs = ['A', 'B', 'C', 'a', 'm', 'p', 'அ', 'ஆ', 'ம்', 'மா', 'ப்', 'பா'];
  const caps = m.items.flatMap((i) => i.steps ?? []).flatMap((s) => s.guide?.strokes.map((x) => x.says ?? '') ?? []);

  it('every line of the table, in both variants, is kind and playful', () => {
    for (const key of Object.keys(HINT_LINES) as HintKey[]) {
      for (const line of [HINT_LINES[key].normal, HINT_LINES[key].first]) expect(hits(line), line).toEqual([]);
    }
  });

  it('every hint a child can get, for every glyph and stroke caption of the lesson, has no banned word, no blame, and starts as Requirement 9.5 says', () => {
    fc.assert(
      fc.property(fc.constantFrom(...CODES), fc.constantFrom(...glyphs), fc.constantFrom(...caps, ''), fc.boolean(), (c, glyph, says, first) => {
        const hint = hintFor(c.code, c.detail, glyph, says, first);
        expect(hits(hint), hint).toEqual([]);
        if (first) {
          expect(hint.startsWith(GREETING)).toBe(true);
          expect(hint).not.toMatch(/^Boo!/u);
        } else expect(hint.startsWith('Boo!')).toBe(true);
      }),
    );
  });

  it('"Boo!" opens only a hint line, never the first one of a session', () => {
    for (const key of Object.keys(HINT_LINES) as HintKey[]) {
      expect(HINT_LINES[key].normal.startsWith('Boo!')).toBe(true);
      expect(HINT_LINES[key].first.startsWith('Boo!')).toBe(false);
    }
  });
});

describe('the lesson text (Req 9.3, 9.5)', () => {
  const texts = (): { where: string; text: string }[] => {
    const out: { where: string; text: string }[] = [{ where: 'description', text: m.description }, { where: 'audience', text: m.audience ?? '' }, { where: 'title', text: m.title }];
    for (const note of m.lessonNotes ?? []) out.push({ where: 'lessonNote', text: note });
    for (const item of m.items) {
      out.push({ where: `${item.id} label`, text: item.label });
      if (item.prompt !== undefined) out.push({ where: `${item.id} prompt`, text: item.prompt });
      for (const n of item.notices ?? []) out.push({ where: `${item.id} notice`, text: n.text });
      for (const [i, s] of (item.steps ?? []).entries()) {
        out.push({ where: `${item.id} step ${i} label`, text: s.label });
        if (s.prompt !== undefined) out.push({ where: `${item.id} step ${i} prompt`, text: s.prompt });
        for (const [k, st] of (s.guide?.strokes ?? []).entries()) out.push({ where: `${item.id} step ${i} stroke ${k}`, text: st.says ?? '' });
      }
    }
    return out;
  };

  it('finds the texts to scan', () => {
    expect(texts().length).toBeGreaterThan(80);
  });

  it('has no banned word and no blame in any description, prompt, label or caption', () => {
    for (const t of texts()) expect(hits(t.text), `${t.where}: ${t.text}`).toEqual([]);
  });

  it('has no "Boo!" opener in any item prompt, step prompt, caption or description: that opener belongs to hints only', () => {
    for (const t of texts()) expect(t.text, t.where).not.toMatch(/\bBoo!/u);
  });
});

describe('the recap lines (Req 9.3, 9.5, 10)', () => {
  const lines = [CHANT_LINES.opening, CHANT_LINES.openingTry, CHANT_LINES.closing, CHANT_LINES.greeting, ...CHANT_LINES.word, ...CHANT_LINES.tryAgain];

  it('every fixed line is kind, and none starts with the "Boo!" opener', () => {
    for (const l of lines) {
      expect(hits(l), l).toEqual([]);
      expect(l).not.toMatch(/^Boo!/u);
      expect(l).not.toMatch(/\bBoo!/u);
    }
  });

  it('every Chant built from the lesson\'s own labels is kind, and does not begin with "Boo!"', () => {
    const labels = m.items.map((i) => i.label);
    fc.assert(
      fc.property(fc.subarray(labels, { maxLength: 6 }), fc.subarray(labels, { maxLength: 6 }), (learned, practise) => {
        const recap: SessionRecap = { lessonId: 'ghostwriter', coach: 'ghost', learned, practise, totals: { attempts: 4, mistakes: 3 } };
        const text = chant(recap);
        expect(hits(text), text).toEqual([]);
        expect(text).not.toMatch(/^Boo!/u);
        expect(text).not.toMatch(/\bBoo!/u);
      }),
    );
  });

  it('a recap with many mistakes is still gentle: it never counts or names them', () => {
    const text = chant({ lessonId: 'ghostwriter', coach: 'ghost', learned: [], practise: ['A', 'B'], totals: { attempts: 30, mistakes: 30 } });
    expect(text).not.toMatch(/\b\d+\b/u);
    expect(text).not.toMatch(/mistake|error|slips?/iu);
    expect(text).toContain('We tried A');
  });
});
