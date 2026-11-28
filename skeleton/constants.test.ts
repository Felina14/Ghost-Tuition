import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from './constants';

describe('constants', () => {
  it('has the fixed landmark indices and key start values', () => {
    expect([c.POSE_LEFT_SHOULDER, c.POSE_RIGHT_SHOULDER, c.HAND_WRIST, c.HAND_MIDDLE_MCP]).toEqual([11, 12, 0, 9]);
    expect(c.CONFIDENCE_THRESHOLD).toBe(0.5);
    expect(c.RECORDING_FRAME_RATE_HZ).toBe(20);
    expect(c.DTW_MIN_TIME_SCALE).toBe(0.5);
    expect(c.DTW_MAX_TIME_SCALE).toBe(2);
  });

  it('documents every exported constant with a rationale comment', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (line.startsWith('export const ')) expect(lines[i - 1]?.startsWith('/**'), line).toBe(true);
    });
  });
});
