import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor } from '../../../skeleton/index';
import { demonstrate } from '../demonstration';
import type { Item, JsonValue, LessonManifest } from '../../../skeleton/index';
import type { DemoVisual } from '../demo/visual';

// first-run-fixes task 1.6 (P-F13, P-F14): every Phantom Abacus item has a generated demonstration (an animated bead board) with zero recordings.
// The calls pass the App's own `demonstrate` hook, as the lesson screen does through its registration (task 5.6). The lesson file is read as raw JSON; the items
// carry no recordings.

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as { items: Array<Record<string, unknown> & { id: string; target: { answer: number } }> };
const manifest = raw as unknown as LessonManifest;
const items = raw.items.map((i) => ({ ...i }) as unknown as Item & { target: { answer: number } });

/** The number a board stands for, from the counters alone: each column is 5 for the upper counter plus the lower counters, column 0 being the ones. */
function boardValue(raw: JsonValue | undefined): number {
  const visual = raw as DemoVisual | undefined;
  if (visual?.kind !== 'board') throw new Error('the step has no board');
  return visual.board.columns.reduce((sum, c, i) => sum + (c.upper * 5 + c.lower) * 10 ** i, 0);
}

describe('Phantom Abacus demonstrates without any recording', () => {
  // Reproduction of first-run-fixes 1.10, a normal test since task 5.
  it('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // Reproduction of first-run-fixes 2.16, a normal test since task 5.
  it('the last step shows a board whose value is the answer of the item, and the steps are deterministic', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      expect(boardValue(d.steps[d.steps.length - 1]?.visual), item.id).toBe(item.target.answer);
      expect(demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate }), item.id).toEqual(d);
    }
  });
});

// ---- The shape of the hook (task 5.6) ----
const find = (id: string): Item & { target: { answer: number; start: number } } => items.find((i) => i.id === id) as Item & { target: { answer: number; start: number } };
const steps = (item: Item): readonly { caption: string; visual?: DemoVisual }[] => (demonstrate(item) ?? []) as readonly { caption: string; visual?: DemoVisual }[];

describe('the abacus demonstrate hook', () => {
  it('gives one board step for each demo line and a last step that shows the answer', () => {
    for (const item of items) {
      const lines = (item as unknown as { demo: string[] }).demo;
      const out = steps(item);
      expect(out.length, item.id).toBe(lines.length + 1);
      expect(out.slice(0, -1).map((s) => s.caption), item.id).toEqual(lines);
      expect(out[out.length - 1]?.caption, item.id).toBe(`Now the abacus shows ${item.target.answer}`);
      for (const s of out) expect(s.visual?.kind, item.id).toBe('board');
    }
  });

  it('starts at the start value and ends at the answer, moving one bead group at a time, in the order of the demo text', () => {
    for (const item of items) {
      const values = steps(item).map((s) => boardValue(s.visual));
      expect(values[0], item.id).toBe(item.target.start);
      expect(values[values.length - 1], item.id).toBe(item.target.answer);
    }
    // A five-complement: 1 + 4. Push the top bead (+5) to make 6, then pull one bottom bead (-1) to make 5. The line that only explains keeps the board before it.
    expect(steps(find('c-1-plus-4')).map((s) => boardValue(s.visual))).toEqual([1, 1, 6, 5, 5]);
    // 6 is shown with the top bead first, then the bottom bead.
    expect(steps(find('digit-6')).map((s) => boardValue(s.visual))).toEqual([0, 5, 6, 6]);
    // Direct addition, tens before ones: 11 + 22.
    expect(steps(find('p-11-plus-22')).map((s) => boardValue(s.visual))).toEqual([11, 31, 33, 33]);
    // Subtraction: 33 - 21, tens then ones.
    expect(steps(find('p-33-minus-21')).map((s) => boardValue(s.visual))).toEqual([33, 13, 12, 12]);
  });

  it('uses the rods of the item as the columns in use, and highlights the rod of the move', () => {
    const out = steps(find('p-11-plus-22'));
    for (const s of out) expect(s.visual?.kind === 'board' && s.visual.board.inUse).toBe(2);
    expect(out[1]?.visual?.kind === 'board' && out[1].visual.board.highlight).toBe(1); // the tens rod moved first
    expect(out[0]?.visual?.kind === 'board' && out[0].visual.board.highlight).toBeNull();
  });

  it('is pure: the same item gives deep-equal steps, and the steps pass the Skeleton\'s own validation', () => {
    for (const item of items) {
      expect(demonstrate(item)).toEqual(demonstrate(item));
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind, item.id).toBe('generated'); // an invalid board would be dropped, and the item data used instead (no board)
      if (d.kind === 'generated') expect(d.steps.every((s) => (s.visual as DemoVisual | undefined)?.kind === 'board'), item.id).toBe(true);
    }
  });

  it('gives null for an item with no valid target or no demo text, and never throws', () => {
    expect(demonstrate({ id: 'x', label: 'x', pass: { consecutiveCorrect: 1 } })).toBeNull();
    expect(demonstrate({ id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, target: { kind: 'show', answer: 2000, rods: 1 }, demo: ['a'] } as unknown as Item)).toBeNull();
    expect(demonstrate({ id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, target: { kind: 'show', answer: 3, rods: 1 } } as unknown as Item)).toBeNull();
    expect(demonstrate({ id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, target: { kind: 'show', answer: 3, rods: 1 }, demo: [] } as unknown as Item)).toBeNull();
  });
});
