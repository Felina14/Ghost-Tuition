import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor } from '../../../skeleton/index';
import type { Item, LessonManifest } from '../../../skeleton/index';

// first-run-fixes task 1.6 (P-F13, P-F14): every Air Braille item has a generated demonstration (the six-dot cell) with zero recordings.
// Until task 5.7 gives the App its `demonstrate` hook, the calls pass no hook; task 5.7 passes it here without changing any assertion.

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as LessonManifest;
const items = raw.items.map((i) => ({ ...i, recordings: [] }) as Item);

/** The standard letter table (dots 1 to 6), written here independently of the App's own pattern table. */
const LETTER_DOTS: Readonly<Record<string, readonly number[]>> = {
  a: [1], b: [1, 2], c: [1, 4], d: [1, 4, 5], e: [1, 5], f: [1, 2, 4], g: [1, 2, 4, 5], h: [1, 2, 5], i: [2, 4], j: [2, 4, 5],
  k: [1, 3], l: [1, 2, 3], m: [1, 3, 4], n: [1, 3, 4, 5], o: [1, 3, 5], p: [1, 2, 3, 4], q: [1, 2, 3, 4, 5], r: [1, 2, 3, 5], s: [2, 3, 4], t: [2, 3, 4, 5],
  u: [1, 3, 6], v: [1, 2, 3, 6], w: [2, 4, 5, 6], x: [1, 3, 4, 6], y: [1, 3, 4, 5, 6], z: [1, 3, 5, 6],
};

describe('Air Braille demonstrates without any recording', () => {
  // repro of first-run-fixes 1.10 (P-F13, flipped by task 5.7)
  it.fails('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // repro of first-run-fixes 2.16 (P-F14, flipped by task 5.7): the lit dots are the standard dots of the letter, and the caption names them.
  it.fails('lights the dots of the letter and names them in the caption', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      const cell = d.steps.map((s) => s.visual).find((v) => v?.kind === 'dots');
      const expected = LETTER_DOTS[item.id] ?? [];
      expect(cell?.kind === 'dots' ? [...cell.on] : null, item.id).toEqual(expected);
      for (const dot of expected) expect(d.steps.map((s) => s.caption).join(' '), `${item.id} dot ${dot}`).toMatch(new RegExp(`\\b${dot}\\b`));
      expect(demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false }), item.id).toEqual(d);
    }
  });
});
