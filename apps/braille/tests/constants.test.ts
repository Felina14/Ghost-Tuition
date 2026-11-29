import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from '../constants';

const DESIGN = readFileSync(new URL('../../../.kiro/specs/app-braille/design.md', import.meta.url), 'utf8');

describe('P19: braille constants have a rationale comment and are in the design table (Req 3.11, 19.20)', () => {
  it('has a rationale comment directly above every exported constant', () => {
    const lines = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8').split('\n');
    let seen = 0;
    lines.forEach((line, i) => {
      if (!line.startsWith('export const ')) return;
      seen += 1;
      const above = (lines[i - 1] ?? '').trim();
      expect(above.startsWith('/**') && above.length > 40, line).toBe(true);
    });
    expect(seen).toBe(Object.keys(c).length);
  });

  it('lists every constant in the design table', () => {
    for (const name of Object.keys(c)) expect(DESIGN.includes(`\`${name}\``), name).toBe(true);
  });

  it('has the design starting values', () => {
    expect(c.FINGER_REST_REACH).toEqual({ index: 0.75, middle: 0.85, ring: 0.8 });
    expect([c.TAP_DOWN_DEPTH, c.TAP_UP_DEPTH, c.TAP_DEBOUNCE_MS]).toEqual([0.25, 0.12, 40]);
    expect([c.CHORD_RELEASE_MS, c.CHORD_MAX_MS, c.GAP_FLAG_MS, c.MIN_HAND_LANDMARKS]).toEqual([100, 6000, 150, 21]);
    expect(c.FINGER_JOINTS).toEqual({ index: { mcp: 5, tip: 8 }, middle: { mcp: 9, tip: 12 }, ring: { mcp: 13, tip: 16 } });
    expect([c.REPEAT_SLOW_PAUSE_MS, c.REPEAT_MISTAKES_FOR_SLOW]).toEqual([600, 2]);
  });

  it('keeps the thresholds consistent', () => {
    expect(c.TAP_UP_DEPTH).toBeGreaterThan(0);
    expect(c.TAP_UP_DEPTH).toBeLessThan(c.TAP_DOWN_DEPTH); // hysteresis needs a band
    expect(c.TAP_DOWN_DEPTH).toBeLessThan(1);
    expect(c.TAP_DEBOUNCE_MS).toBeGreaterThan(0);
    expect(c.TAP_DEBOUNCE_MS).toBeLessThan(c.CHORD_RELEASE_MS); // a late finger can still join after a debounced lift
    expect(c.GAP_FLAG_MS).toBeGreaterThanOrEqual(2 * (1000 / 20)); // at least two frames at the 20 fps minimum
    expect(c.CHORD_MAX_MS).toBeGreaterThan(c.CHORD_RELEASE_MS * 10);
    expect(c.MIN_HAND_LANDMARKS).toBe(21);
    for (const f of ['index', 'middle', 'ring'] as const) {
      expect(c.FINGER_REST_REACH[f]).toBeGreaterThan(0);
      expect(c.FINGER_REST_REACH[f]).toBeLessThan(1.2);
      expect(c.FINGER_JOINTS[f].tip).toBeGreaterThan(c.FINGER_JOINTS[f].mcp);
    }
    expect(Number.isInteger(c.REPEAT_MISTAKES_FOR_SLOW) && c.REPEAT_MISTAKES_FOR_SLOW >= 1).toBe(true);
  });

  it('does not redefine the Skeleton recap limit', () => {
    expect('MAX_RECAP_CHARS' in c).toBe(false);
  });
});
