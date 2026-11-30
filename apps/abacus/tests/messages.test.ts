import { describe, expect, it } from 'vitest';
import { METHOD_NAMES } from '../constants';
import { CORRECT_SAME_MESSAGE, correctDifferentMessage, methodList, PARSE_MESSAGES, SOLVER_MESSAGES, TRACKING_LOSS_MESSAGE, wrongValueMessage } from '../messages';
import type { RodIndex } from '../types';

const BANNED = /wrong|error|incorrect/i;

describe('abacus-solver messages (Req 1.6, 6.3 to 6.7)', () => {
  const all = (): string[] => {
    const out = [...Object.values(SOLVER_MESSAGES), ...Object.values(PARSE_MESSAGES), TRACKING_LOSS_MESSAGE, CORRECT_SAME_MESSAGE, correctDifferentMessage([])];
    for (const m of METHOD_NAMES) out.push(correctDifferentMessage([m]));
    out.push(correctDifferentMessage(['five-complement', 'ten-complement']));
    for (const rod of [0, 1, 2] as const) for (const a of [0, 4, 9]) out.push(wrongValueMessage(rod, a, (a + 1) % 10));
    return out;
  };

  it('never uses "wrong", "error" or "incorrect" in any output text', () => {
    for (const text of all()) expect(text, text).not.toMatch(BANNED);
  });

  it('gives non-empty plain text for every reason and code', () => {
    for (const text of all()) expect(text.trim().length, text).toBeGreaterThan(0);
    expect(Object.keys(SOLVER_MESSAGES).sort()).toEqual(['negative', 'out-of-range', 'overflow']);
    expect(Object.keys(PARSE_MESSAGES).sort()).toEqual(['not-a-sum', 'too-many-digits', 'unsupported-operator']);
  });

  it('names the limit for overflow and negative', () => {
    expect(SOLVER_MESSAGES.overflow).toContain('999');
    expect(SOLVER_MESSAGES.negative).toContain('negative');
  });

  it('names the method in the note, in order, joined by "and"', () => {
    expect(correctDifferentMessage(['direct'])).toBe('Correct - we are practising the direct method');
    expect(correctDifferentMessage(['five-complement', 'ten-complement'])).toBe('Correct - we are practising the five-complement and ten-complement method');
    expect(methodList(['direct', 'combined'])).toBe('direct and combined');
    expect(correctDifferentMessage([])).toBe('Correct!');
  });

  it('names the rod in words in a wrong-value hint', () => {
    const names: Record<RodIndex, string> = { 0: 'ones', 1: 'tens', 2: 'hundreds' };
    for (const rod of [0, 1, 2] as const) expect(wrongValueMessage(rod, 3, 4)).toBe(`Your ${names[rod]} rod shows 3, I expected 4. Try again, or reset to the start.`);
  });

  it('does not describe tracking loss as a mistake', () => {
    expect(TRACKING_LOSS_MESSAGE).toContain("can't see");
    expect(TRACKING_LOSS_MESSAGE).toContain('Nothing counts');
  });
});
