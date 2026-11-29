import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BEAT_MAX_BPM, BEAT_MIN_BPM, MAX_RECAP_CHARS, MIN_STROKE_EXTENT } from '../../../skeleton/index';
import * as c from '../constants';

describe('ghostwriter constants (P19)', () => {
  it('has a comment line directly above every exported constant', () => {
    const lines = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8').split('\n');
    let seen = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      seen++;
      const above = (lines[i - 1] ?? '').trim();
      expect(above.startsWith('/**') || above.startsWith('//') || above.endsWith('*/'), line).toBe(true);
      expect(above.length, line).toBeGreaterThan(12);
    });
    expect(seen).toBe(Object.keys(c).length);
  });

  it('has the design starting values', () => {
    expect(c.RESAMPLE_POINTS).toBe(32);
    expect(c.MATCH_MAX_DISTANCE).toBe(0.1);
    expect(c.MISMATCH_MIN_DISTANCE).toBe(0.22);
    expect(c.TEMPLATE_MIN_POINTS).toBe(2);
    expect(c.MAX_TEMPLATE_STROKES).toBe(4);
    expect(c.STROKE_MIN_LENGTH).toBe(MIN_STROKE_EXTENT);
    expect(c.ATTEMPT_MAX_STROKES).toBe(8);
    expect(c.BEAT_BPM).toBe(90);
    expect(c.BEAT_BPM).toBeGreaterThanOrEqual(BEAT_MIN_BPM); // a tempo the Skeleton will play
    expect(c.BEAT_BPM).toBeLessThanOrEqual(BEAT_MAX_BPM);
    expect(c.MAX_CHANT_LABELS).toBe(6);
  });

  it('keeps the thresholds ordered so an uncertain band exists', () => {
    expect(c.MATCH_MAX_DISTANCE).toBeGreaterThan(0);
    expect(c.MISMATCH_MIN_DISTANCE).toBeGreaterThan(c.MATCH_MAX_DISTANCE);
    expect(c.ATTEMPT_MAX_STROKES).toBeGreaterThanOrEqual(2 * c.MAX_TEMPLATE_STROKES);
    expect(Number.isInteger(c.RESAMPLE_POINTS) && c.RESAMPLE_POINTS >= 8).toBe(true);
  });

  it('has a well-formed Chant vocabulary: unique lower-case tokens, with room for the labels', () => {
    expect(new Set(c.CHANT_VOCABULARY).size).toBe(c.CHANT_VOCABULARY.length);
    for (const w of c.CHANT_VOCABULARY) expect(w).toMatch(/^[\p{L}\p{M}\p{N}]+$/u);
    for (const w of c.CHANT_VOCABULARY) expect(w).toBe(w.toLowerCase());
    expect(MAX_RECAP_CHARS).toBeGreaterThanOrEqual(c.MAX_CHANT_LABELS * 40);
  });
});
