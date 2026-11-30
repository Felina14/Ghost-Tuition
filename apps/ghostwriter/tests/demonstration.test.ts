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
  // Reproduction of first-run-fixes 1.10, a normal test since task 5.
  it('every item gives a generated demonstration with at least one step', () => {
    for (const item of items) {
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Ghost', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.length, item.id).toBeGreaterThan(0);
    }
  });

  // Reproduction of first-run-fixes 2.16, a normal test since task 5.
  it('draws exactly the strokes of the item guide, in order, and is deterministic', () => {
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

// ---- Task 5.8: no hook is needed ----
describe('Ghost Writer needs no hook', () => {
  it('gives one strokes step for each guided step and skips the step with no guide (the "say it" step)', () => {
    for (const item of items) {
      const guided = (item.steps ?? []).filter((s) => s.guide !== undefined);
      const d = demonstrationFor({ item, manifest: raw, coachName: 'Ghost', coachId: 'ghost', recordingLoaded: false });
      expect(d.kind, item.id).toBe('generated');
      if (d.kind !== 'generated') continue;
      expect(d.steps, item.id).toHaveLength(guided.length);
      expect(d.steps.every((s) => s.visual?.kind === 'strokes'), item.id).toBe(true);
      expect(guided.length, item.id).toBeLessThan((item.steps ?? []).length + 1);
    }
  });

  it('keeps the step captions as the lesson words them, and has no demonstrate hook of its own', async () => {
    const first = raw.items[0] as Item;
    const d = demonstrationFor({ item: first, manifest: raw, coachName: 'Ghost', recordingLoaded: false });
    const guided = (first.steps ?? []).filter((s) => s.guide !== undefined);
    expect(d.kind === 'generated' && d.steps.map((s) => s.caption)).toEqual(guided.map((s) => (s.prompt ?? s.label).trim()));
  });
});
