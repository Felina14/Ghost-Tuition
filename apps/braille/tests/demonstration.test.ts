import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor } from '../../../skeleton/index';
import { demonstrate } from '../demonstration';
import type { Item, LessonManifest } from '../../../skeleton/index';

// first-run-fixes task 1.6 (P-F13, P-F14): every Air Braille item has a generated demonstration (the six-dot cell) with zero recordings.
// The calls pass the App's own `demonstrate` hook, as the lesson screen does through its registration.

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as LessonManifest;
const items = raw.items.map((i) => ({ ...i, recordings: [] }) as Item);

/** The standard letter table (dots 1 to 6), written here independently of the App's own pattern table. */
const LETTER_DOTS: Readonly<Record<string, readonly number[]>> = {
  a: [1], b: [1, 2], c: [1, 4], d: [1, 4, 5], e: [1, 5], f: [1, 2, 4], g: [1, 2, 4, 5], h: [1, 2, 5], i: [2, 4], j: [2, 4, 5],
  k: [1, 3], l: [1, 2, 3], m: [1, 3, 4], n: [1, 3, 4, 5], o: [1, 3, 5], p: [1, 2, 3, 4], q: [1, 2, 3, 4, 5], r: [1, 2, 3, 5], s: [2, 3, 4], t: [2, 3, 4, 5],
  u: [1, 3, 6], v: [1, 2, 3, 6], w: [2, 4, 5, 6], x: [1, 3, 4, 6], y: [1, 3, 4, 5, 6], z: [1, 3, 5, 6],
};

describe('Air Braille demonstrates without any recording', () => {
  // Reproduction of first-run-fixes 1.10, a normal test since task 5.
  it('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // Reproduction of first-run-fixes 2.16, a normal test since task 5.
  it('lights the dots of the letter and names them in the caption', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      const cell = d.steps.map((s) => s.visual).find((v) => v?.kind === 'dots');
      const expected = LETTER_DOTS[item.id] ?? [];
      expect(cell?.kind === 'dots' ? [...cell.on] : null, item.id).toEqual(expected);
      for (const dot of expected) expect(d.steps.map((s) => s.caption).join(' '), `${item.id} dot ${dot}`).toMatch(new RegExp(`\\b${dot}\\b`));
      expect(demonstrationFor({ item, manifest: raw, coachName: 'Bones', recordingLoaded: false, hook: demonstrate }), item.id).toEqual(d);
    }
  });
});

// ---- The shape of the hook (task 5.7) ----
const FINGERS: Readonly<Record<number, string>> = { 1: 'left index finger', 2: 'left middle finger', 3: 'left ring finger', 4: 'right index finger', 5: 'right middle finger', 6: 'right ring finger' };

describe('the braille demonstrate hook', () => {
  it('gives two steps: the cell with the letter and its dots named, then which finger presses each dot', () => {
    for (const item of items) {
      const dots = (item.target as { dots: number[] }).dots;
      const out = demonstrate(item) ?? [];
      expect(out, item.id).toHaveLength(2);
      expect(out[0]?.caption, item.id).toMatch(new RegExp(`^The letter ${item.id} is dots? `));
      for (const dot of dots) expect(out[1]?.caption, `${item.id} dot ${dot}`).toContain(`Dot ${dot}: ${FINGERS[dot]}`);
      expect(out[1]?.caption.match(/Dot \d/g)?.length, item.id).toBe(dots.length); // no finger for a dot that is not raised
      for (const s of out) expect(s.visual).toEqual({ kind: 'dots', on: dots });
    }
  });

  it('is pure, and its words never use a banned word', () => {
    for (const item of items) {
      expect(demonstrate(item)).toEqual(demonstrate(item));
      const text = (demonstrate(item) ?? []).map((s) => s.caption).join(' ').toLowerCase();
      for (const banned of ['wrong', 'bad', 'stupid', 'slow', 'fail', "can't", 'cannot']) expect(text, `${item.id} ${banned}`).not.toMatch(new RegExp(`\\b${banned}\\b`));
    }
  });

  it('gives null for an item with no valid pattern, and never throws', () => {
    const bare = { id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } } as Item;
    expect(demonstrate(bare)).toBeNull();
    for (const dots of [[], [7], ['x'], 'dot 1', null]) expect(demonstrate({ ...bare, target: { dots } } as unknown as Item), JSON.stringify(dots)).toBeNull();
  });
});
