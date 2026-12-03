import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from '../constants';

// The constants that moved here from the Skeleton with their code (true-skeleton 3.1 to 3.3) keep their values and their rationale comments.
describe('Photo Run constants that moved from the Skeleton', () => {
  const lines = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8').split('\n');

  it('keep their values', () => {
    expect(c.MEDIAPIPE_VERSION).toBe('1.2.3');
    expect(c.SEGMENTER_DELEGATE).toBe('CPU');
    expect(c.PLAYFIELD_DEFAULT_MAX_WIDTH_PX).toBe(960);
    expect(c.STREAM_ASPECT_FALLBACK).toBeGreaterThan(1);
    expect(c.PLAYFIELD_MAX_DPR).toBe(1.5);
    expect(c.PHOTO_MAX_SIDE_PX).toBe(1280);
  });

  it('give every exported constant a rationale comment of at least a sentence', () => {
    let count = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 60, line).toBe(true);
    });
    expect(count).toBe(6);
  });
});
