import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from './constants';

describe('lean-ui constants (task 1.1)', () => {
  it('keeps the ghost budget inside the allowed range', () => {
    expect(c.AMBIENT_GHOST_MAX).toBe(4);
    expect(c.AMBIENT_GHOST_MAX).toBeGreaterThanOrEqual(c.AMBIENT_HUB_GHOSTS);
    expect(c.AMBIENT_GHOST_MAX).toBeGreaterThanOrEqual(c.AMBIENT_STAGE_GHOSTS);
    expect(c.AMBIENT_GHOST_MAX).toBeLessThanOrEqual(c.AMBIENT_MAX_SPRITES);
  });

  it('keeps the corner camera at or under a quarter of the viewport', () => {
    expect(c.LEAN_CAMERA_MAX_FRACTION).toBeLessThanOrEqual(0.25);
    expect(c.LEAN_CAMERA_MAX_FRACTION).toBeGreaterThan(0);
    expect(c.LEAN_CAMERA_ASPECT).toBeGreaterThan(0);
  });

  it('keeps LEAN_PAD_PX equal to the --bones-space-3 token', () => {
    const css = readFileSync(new URL('./ui/tokens.css', import.meta.url), 'utf8');
    const m = /--bones-space-3:\s*(\d+)px/.exec(css);
    expect(m).not.toBeNull();
    expect(c.LEAN_PAD_PX).toBe(Number(m?.[1]));
  });

  it('fits a ghost with its bob inside the top bar strip', () => {
    expect(c.AMBIENT_GHOST_SIZE_PX + 2 * c.AMBIENT_BOB_PX).toBeLessThanOrEqual(c.LEAN_BAR_PX);
  });

  it('holds a 56 px primary button in the action row and has sane sizes', () => {
    expect(c.LEAN_ACTION_ROW_PX).toBeGreaterThanOrEqual(56);
    expect(c.LEAN_WORK_MIN_PX).toBeGreaterThan(0);
    expect(c.LEAN_BUBBLE_MIN_PX).toBeGreaterThan(0);
    expect(c.LEAN_TEACHER_MAX_PX).toBeGreaterThanOrEqual(c.LEAN_PHONE_TEACHER_PX);
    for (const f of [c.LEAN_WIDE_CAMERA_COLUMN_FRACTION, c.LEAN_WIDE_TEACHER_FRACTION]) {
      expect(f).toBeGreaterThan(0);
      expect(f).toBeLessThan(1);
    }
    expect(c.LEAN_MOTION_STORAGE_KEY).toBe('bones.motion');
  });

  it('gives every lean-ui constant a rationale comment of at least a sentence', () => {
    const src = readFileSync(new URL('./constants.ts', import.meta.url), 'utf8');
    const names = ['LEAN_BAR_PX', 'LEAN_ACTION_ROW_PX', 'LEAN_PAD_PX', 'LEAN_TEACHER_ROW_PX', 'LEAN_WORK_MIN_PX', 'LEAN_BUBBLE_MIN_PX', 'LEAN_CAMERA_MAX_FRACTION', 'LEAN_CAMERA_ASPECT', 'LEAN_WIDE_CAMERA_COLUMN_FRACTION', 'LEAN_WIDE_TEACHER_FRACTION', 'LEAN_TEACHER_MAX_PX', 'LEAN_PHONE_TEACHER_PX', 'AMBIENT_BOB_PX', 'AMBIENT_GHOST_MAX', 'AMBIENT_GHOST_SIZE_PX', 'LEAN_MOTION_STORAGE_KEY'];
    for (const n of names) {
      const m = new RegExp(`/\\*\\*([^]*?)\\*/\\s*export const ${n}\\b`).exec(src);
      expect(m, n).not.toBeNull();
      expect((m?.[1] ?? '').trim().length, n).toBeGreaterThan(30);
    }
  });

  it('exports from the public API only the three sizes an App\'s own Look bar layout needs (true-skeleton task 4), and no ambient constant', async () => {
    const api = await import('./index');
    const lean = Object.keys(api).filter((k) => k.startsWith('LEAN_')).sort();
    expect(lean).toEqual(['LEAN_BUBBLE_MIN_PX', 'LEAN_PAD_PX', 'LEAN_PHONE_TEACHER_PX']);
    for (const k of Object.keys(api)) expect(k.startsWith('AMBIENT_')).toBe(false);
  });
});
