// The demonstration of rib-xylophone: P114. Checked with the Skeleton's own `demonstrationFor`, which validates a hook's steps (the public API).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { demonstrationFor, parseManifest } from '../../../skeleton/index';
import type { Item } from '../../../skeleton/index';
import { barOfStep, demonstrate } from '../demonstration';
import { BAR_COUNT, MAX_TUNE_NOTES } from '../constants';

const parsed = parseManifest(readFileSync(join(import.meta.dirname, '..', 'lesson.json'), 'utf8'));
if (!parsed.ok) throw new Error('lesson.json does not parse');
const manifest = parsed.manifest;
const itemOf = (notes: unknown): Item => ({ id: 'x', label: 'X', pass: { consecutiveCorrect: 1 }, target: { kind: 'tune', notes } as never });
const tune = fc.array(fc.integer({ min: 1, max: BAR_COUNT }), { minLength: 1, maxLength: MAX_TUNE_NOTES });

describe('P114: the demonstration', () => {
  it('gives one step per note, in order, with a caption that names the bar and a visual that holds it', () => {
    fc.assert(fc.property(tune, (notes) => {
      const steps = demonstrate(itemOf(notes));
      expect(steps).not.toBeNull();
      expect(steps).toHaveLength(notes.length);
      steps?.forEach((s, i) => {
        expect(s.caption).toBe(`Bar ${notes[i]}`);
        expect(s.caption.trim().length).toBeGreaterThan(0);
        expect(s.caption.length).toBeLessThanOrEqual(160);
        expect(s.visual).toEqual({ bar: notes[i] });
        expect(barOfStep(s)).toBe(notes[i]);
        expect(JSON.parse(JSON.stringify(s.visual))).toEqual(s.visual); // plain JSON
      });
    }));
  });

  it('passes the Skeleton\'s own check of steps for every tune', () => {
    fc.assert(fc.property(tune, (notes) => {
      const item = itemOf(notes);
      const d = demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate });
      expect(d.kind).toBe('generated');
      if (d.kind === 'generated') expect(d.steps.map((s) => s.caption)).toEqual(notes.map((n) => `Bar ${n}`));
    }));
    for (const item of manifest.items) expect(demonstrationFor({ item, manifest, coachName: 'Bones', recordingLoaded: false, hook: demonstrate }).kind).toBe('generated');
  });

  it('gives null for a target that is not a tune the checker can read', () => {
    for (const bad of [undefined, null, 'abc', [], [0], [9], [1.5], ['1'], [1, 2, 3, 4, 5, 6, 7, 8, 1]]) expect(demonstrate(itemOf(bad))).toBeNull();
    expect(demonstrate({ id: 'x', label: 'X', pass: { consecutiveCorrect: 1 } })).toBeNull();
  });

  it('reads a bar from a step, and nothing from a step that has none', () => {
    expect(barOfStep(null)).toBeNull();
    expect(barOfStep({ caption: 'x' })).toBeNull();
    expect(barOfStep({ caption: 'x', visual: [3] })).toBeNull();
    expect(barOfStep({ caption: 'x', visual: { bar: 9 } })).toBeNull();
    expect(barOfStep({ caption: 'x', visual: { bar: 'a' } })).toBeNull();
    expect(barOfStep({ caption: 'x', visual: { bar: 4 } })).toBe(4);
  });
});
