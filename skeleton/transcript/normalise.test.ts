import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_TRANSCRIPT_CHARS } from '../constants';
import { normaliseTranscript } from './normalise';

const codePoints = (s: string): number => Array.from(s).length;
/** True when the string has no lone surrogate. */
const wellFormed = (s: string): boolean => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

// Plain strings, strings with combining marks and ZWJ sequences, and Tamil and Devanagari text, padded with whitespace.
const tamil = fc.constantFrom('அ', 'ஆ', 'க', 'ங', 'ச', 'ி', 'ு', 'ொ', '்', 'ஃ', 'த', 'மி', 'ழ்');
const devanagari = fc.constantFrom('अ', 'आ', 'क', 'ख', 'ि', 'ी', 'ु', '्', 'ं', 'ँ', 'र', 'ह');
const combining = fc.constantFrom('\u0301', '\u0323', '\u0308', '\u0327', 'e', 'a', 'n', 'o', 'u', 'ñ', 'é');
const zwj = fc.constantFrom('👩‍👩‍👧', '🏳️‍🌈', '👨‍🚀', '😀', '😀😀', '🇮🇳');
const spaces = fc.constantFrom(' ', '\t', '\n', '\u00a0', '\u2003', '\u3000', '\ufeff');
const piece = fc.oneof(fc.string({ unit: 'binary', maxLength: 8 }), tamil, devanagari, combining, zwj, spaces);
const textArb = fc.array(piece, { maxLength: 400 }).map((a) => a.join(''));

describe('P39 transcript normalisation', () => {
  it('is deterministic and idempotent', () => {
    fc.assert(
      fc.property(textArb, (s) => {
        const once = normaliseTranscript(s);
        expect(normaliseTranscript(s)).toBe(once);
        expect(normaliseTranscript(once)).toBe(once);
      }),
    );
  });

  it('is never longer than MAX_TRANSCRIPT_CHARS code points and has no leading or trailing whitespace', () => {
    fc.assert(
      fc.property(textArb, (s) => {
        const out = normaliseTranscript(s);
        expect(codePoints(out)).toBeLessThanOrEqual(MAX_TRANSCRIPT_CHARS);
        expect(out).toBe(out.trim());
      }),
    );
  });

  it('is NFC, and never splits a surrogate pair (the result has no lone surrogates unless the input did)', () => {
    fc.assert(
      fc.property(fc.array(zwj, { minLength: 1, maxLength: 150 }).map((a) => a.join('')), (s) => {
        const out = normaliseTranscript(s);
        expect(out).toBe(out.normalize('NFC'));
        expect(wellFormed(out)).toBe(true);
      }),
    );
  });

  it('keeps everything it should keep: a string within the limit that needs no change comes back as it was', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s === s.trim() && s === s.normalize('NFC')), (s) => {
        expect(normaliseTranscript(s)).toBe(s);
      }),
    );
  });
});

describe('normaliseTranscript (unit)', () => {
  it('trims, composes to NFC and does nothing else', () => {
    expect(normaliseTranscript('  Cat  ')).toBe('Cat'); // case is kept
    expect(normaliseTranscript('e\u0301')).toBe('\u00e9'); // NFC
    expect(normaliseTranscript('Hello, World!')).toBe('Hello, World!'); // punctuation is kept
    expect(normaliseTranscript('\u00a0\u3000x\n')).toBe('x'); // Unicode whitespace
    expect(normaliseTranscript('   ')).toBe('');
    expect(normaliseTranscript('')).toBe('');
  });

  it('keeps Tamil and Hindi text as it is', () => {
    expect(normaliseTranscript(' தமிழ் ')).toBe('தமிழ்');
    expect(normaliseTranscript('नमस्ते')).toBe('नमस्ते');
  });

  it('cuts at the limit by code points, so an emoji is not split, and trims after the cut', () => {
    const long = '😀'.repeat(MAX_TRANSCRIPT_CHARS + 50);
    const out = normaliseTranscript(long);
    expect(codePoints(out)).toBe(MAX_TRANSCRIPT_CHARS);
    expect(wellFormed(out)).toBe(true);
    const spaced = `${'a'.repeat(MAX_TRANSCRIPT_CHARS - 1)} ${'b'.repeat(20)}`;
    expect(normaliseTranscript(spaced)).toBe('a'.repeat(MAX_TRANSCRIPT_CHARS - 1)); // the cut ends on the space, which is trimmed
  });
});
