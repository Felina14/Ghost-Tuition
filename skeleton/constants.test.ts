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

  it('has the skeleton-extensions constants with documented values and ranges', () => {
    // Values from design.md "Named constants".
    expect(c.MIN_STROKE_POINT_DISTANCE).toBe(0.004);
    expect(c.MAX_STROKE_POINTS).toBe(600);
    expect(c.MIN_STROKE_EXTENT).toBe(0.03);
    expect(c.HAND_INDEX_TIP).toBe(8);
    expect(c.MAX_PUSH_TO_TALK_MS).toBe(8000);
    expect(c.TRANSCRIPT_WAIT_MS).toBe(10000);
    expect(c.MAX_TRANSCRIPT_CHARS).toBe(200);
    expect(c.MAX_RECAP_CHARS).toBe(400);
    expect(c.RECAP_TIMEOUT_MS).toBe(8000);
    expect(c.RECAP_MAX_LABELS).toBe(20);
    expect(c.RECAP_LABEL_MAX_CHARS).toBe(40);
    expect(c.GHOST_FILL_ALPHA).toBe(0.9);
    expect(c.GHOST_BOB_PX).toBe(3);
    expect(c.GHOST_BOB_PERIOD_MS).toBe(3000);
    expect(c.PEN_KEY).toBe('p');
    expect(c.TALK_KEY).toBe('t');
    expect(c.BONES_SWAY_PX).toBe(2);
    expect(c.BONES_SWAY_PERIOD_MS).toBe(4000);
    expect(c.BONES_SWAY_PX).toBeLessThanOrEqual(c.GHOST_BOB_PX); // Bones moves no more than the ghost does
    // Relations that matter to behaviour.
    expect(c.MIN_STROKE_EXTENT).toBeGreaterThan(c.MIN_STROKE_POINT_DISTANCE);
    expect(c.GHOST_FILL_ALPHA).toBeGreaterThan(0);
    expect(c.GHOST_FILL_ALPHA).toBeLessThanOrEqual(1);
    expect(c.MAX_TRANSCRIPT_CHARS).toBeLessThanOrEqual(500); // relay MAX_FIELD_CHARS
    expect(c.RECAP_MAX_LABELS * c.RECAP_LABEL_MAX_CHARS * 4).toBeLessThan(16384); // relay MAX_MESSAGE_BYTES, 4 bytes per char worst case
    expect(c.MAX_PUSH_TO_TALK_MS).toBeLessThan(c.TRANSCRIPT_WAIT_MS * 2);
    expect(c.PEN_KEY).not.toBe(c.TALK_KEY);
    for (const k of ['f', 'd', 's', 'j', 'k', 'l']) {
      expect([c.PEN_KEY, c.TALK_KEY]).not.toContain(k); // Air Braille keys
    }
  });

  it('gives every skeleton-extensions constant a rationale comment of at least a sentence', () => {
    const lines = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Input slots, coach skin and recap'));
    expect(start).toBeGreaterThan(0);
    let count = 0;
    lines.slice(start).forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      count += 1;
      const doc = lines[start + i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    });
    expect(count).toBe(18); // the 16 of design.md plus the two sway constants of task 12.3
  });
});
