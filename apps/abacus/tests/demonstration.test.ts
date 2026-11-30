import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor } from '../../../skeleton/index';
import type { DemoVisual, Item, LessonManifest } from '../../../skeleton/index';

// first-run-fixes task 1.6 (P-F13, P-F14): every Phantom Abacus item has a generated demonstration (an animated bead board) with zero recordings.
// The lesson file is read as raw JSON because the registry cannot load it until task 3. Until task 5.6 gives the App its `demonstrate` hook, the
// calls below pass no hook; task 5.6 passes the App's hook here without changing any assertion.

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as { items: Array<Record<string, unknown> & { id: string; target: { answer: number } }> };
const manifest = raw as unknown as LessonManifest;
const items = raw.items.map((i) => ({ ...i, recordings: [] }) as unknown as Item & { target: { answer: number } });

/** The number a board stands for, from the counters alone: each column is 5 for the upper counter plus the lower counters, column 0 being the ones. */
function boardValue(visual: DemoVisual | undefined): number {
  if (visual?.kind !== 'board') throw new Error('the step has no board');
  return visual.board.columns.reduce((sum, c, i) => sum + (c.upper * 5 + c.lower) * 10 ** i, 0);
}

describe('Phantom Abacus demonstrates without any recording', () => {
  // repro of first-run-fixes 1.10 (P-F13, flipped by task 5.6)
  it.fails('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // repro of first-run-fixes 2.16 (P-F14, flipped by task 5.6): the last step shows the answer of the item, and the same input gives the same steps.
  it.fails('the last step shows a board whose value is the answer of the item, and the steps are deterministic', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      expect(boardValue(d.steps[d.steps.length - 1]?.visual), item.id).toBe(item.target.answer);
      expect(demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false }), item.id).toEqual(d);
    }
  });
});
