import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PROMPT_MAX_CHARS } from '../board/constants';
import { readCommittedPrompt, readPrompt } from './read';

const len = (s: string): number => Array.from(s).length;

describe('readPrompt (Req 15.1, 15.5)', () => {
  it('reads { text } and trims it', () => {
    expect(readPrompt({ text: '12 + 13' })).toEqual({ text: '12 + 13' });
    expect(readPrompt({ text: '  Show 7  ' })).toEqual({ text: 'Show 7' });
  });

  it('gives null for anything that is not exactly { text: string } with some text left', () => {
    for (const v of [undefined, null, 0, '', 'x', [], {}, { text: '' }, { text: '   ' }, { text: '\n\t' }, { text: 5 }, { text: null }, { txt: 'x' }, { text: 'x', extra: 1 }, [{ text: 'x' }], () => 1]) expect(readPrompt(v), JSON.stringify(v)).toBeNull();
  });

  it('never throws, is deterministic and never longer than the limit, for any JSON', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (json) => {
        const a = readPrompt(json);
        expect(readPrompt(json)).toEqual(a);
        if (a !== null) expect(len(a.text)).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
      }),
    );
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 200 }), (text) => {
        const r = readPrompt({ text });
        if (r === null) expect(text.trim()).toBe('');
        else {
          expect(len(r.text)).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
          expect(r.text).toBe(r.text.trim());
          // What is kept is the start of the trimmed text.
          expect(Array.from(text.trim()).join('').startsWith(r.text)).toBe(true);
        }
      }),
    );
  });

  it('cuts at the limit in characters, not in UTF-16 units, and never leaves a trailing space', () => {
    expect(len(readPrompt({ text: '😀'.repeat(PROMPT_MAX_CHARS + 10) })?.text ?? '')).toBe(PROMPT_MAX_CHARS);
    expect(readPrompt({ text: 'x'.repeat(PROMPT_MAX_CHARS + 5) })?.text).toBe('x'.repeat(PROMPT_MAX_CHARS));
    const spaced = `${'a'.repeat(PROMPT_MAX_CHARS - 1)} ${'b'.repeat(10)}`;
    expect(readPrompt({ text: spaced })?.text).toBe('a'.repeat(PROMPT_MAX_CHARS - 1));
    expect(readPrompt({ text: 'x'.repeat(PROMPT_MAX_CHARS) })?.text).toHaveLength(PROMPT_MAX_CHARS);
  });

  it('keeps text of any script as it is', () => {
    for (const t of ['தமிழ் 7', '数字 + 3', '١٢ + ٣', 'e\u0301 + 1']) expect(readPrompt({ text: t })?.text).toBe(t);
  });
});

describe('readCommittedPrompt', () => {
  it('reads the prompt out of what an Interpreter committed, and says whether the key was there', () => {
    expect(readCommittedPrompt({ prompt: { text: 'Show 7' }, board: {} })).toEqual({ hasPrompt: true, prompt: { text: 'Show 7' } });
    expect(readCommittedPrompt({ prompt: { text: '' } })).toEqual({ hasPrompt: true, prompt: null });
    expect(readCommittedPrompt({ board: {} })).toEqual({ hasPrompt: false, prompt: null });
    for (const v of [undefined, null, 3, 'x', []] as unknown[]) expect(readCommittedPrompt(v)).toEqual({ hasPrompt: false, prompt: null });
  });

  it('never throws', () => {
    fc.assert(fc.property(fc.jsonValue(), (json) => typeof readCommittedPrompt(json).hasPrompt === 'boolean'));
  });
});
