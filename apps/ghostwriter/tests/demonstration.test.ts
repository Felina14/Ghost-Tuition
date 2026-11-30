import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { demonstrationFor } from '../../../skeleton/index';
import type { Item, LessonManifest } from '../../../skeleton/index';

// first-run-fixes task 1.6 (P-F13, P-F14): every Ghost Writer item has a generated demonstration (the ghost draws the strokes) with zero recordings.
// No hook is expected for this app: the strokes come from the item's own guide (design.md, "Ghost Writer needs no hook").

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as LessonManifest;
const items = raw.items.map((i) => ({ ...i, recordings: [] }) as Item);
const guideStrokes = (item: Item): (readonly (readonly [number, number])[])[] => (item.steps ?? []).flatMap((s) => (s.guide?.strokes ?? []).map((st) => st.points));

describe('Ghost Writer demonstrates without any recording', () => {
  // repro of first-run-fixes 1.10 (P-F13, flipped by task 5.8)
  it.fails('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Ghost', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // repro of first-run-fixes 2.16 (P-F14, flipped by task 5.8): the strokes drawn are the strokes of the item's guide, the same ones the checker uses.
  it.fails('draws exactly the strokes of the item guide, in order, and is deterministic', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Ghost', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      const drawn = d.steps.flatMap((s) => (s.visual?.kind === 'strokes' ? s.visual.strokes.map((st) => st.points) : []));
      expect(drawn, item.id).toEqual(guideStrokes(item));
      expect(demonstrationFor({ item, manifest: raw, coachName: 'Ghost', recordingLoaded: false }), item.id).toEqual(d);
    }
  });
});
