import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item, LessonManifest } from '../types/lesson';
import { instructionText } from './instruction';
import { demonstrationFor, type DemoStep } from './model';

// first-run-fixes task 1.5: P-F12 and P-F15 against the stubs of `skeleton/demo`. They fail with "not implemented" until task 5 (the stubs throw).

const manifest = (noDemoText?: string): LessonManifest => ({
  id: 'fixture', title: 'Fixture', description: 'd', order: 0, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['s'], items: [], levels: [],
  ...(noDemoText !== undefined ? { noDemoText } : {}),
} as LessonManifest);

const guide = { strokes: [{ points: [[0, 0], [1, 1]] as const }] };
const itemArb: fc.Arbitrary<Item> = fc
  .record({
    recordings: fc.option(fc.constant(['recordings/a.json']), { nil: undefined }),
    demo: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 30 }).filter((s) => s.trim().length > 0), { minLength: 1, maxLength: 4 }), { nil: undefined }),
    guided: fc.boolean(),
    illustrated: fc.boolean(),
  })
  .map((r) => ({
    id: 'x', label: 'x', pass: { consecutiveCorrect: 1 },
    ...(r.recordings ? { recordings: r.recordings } : {}),
    ...(r.demo ? { demo: r.demo } : {}),
    ...(r.guided ? { steps: [{ slot: 'stroke' as const, label: 'x', guide }] } : {}),
    ...(r.illustrated ? { illustration: { caption: 'c', shapes: [] } } : {}),
  }) as Item);

describe('the demonstration model (P-F12)', () => {
  // repro of first-run-fixes 1.8, 1.10 (flipped by task 5.2)
  it.fails('returns exactly one of recording, generated (with captions) or placeholder (naming the coach), and a recording that loaded wins', () => {
    fc.assert(
      fc.property(itemArb, fc.boolean(), fc.boolean(), (item, recordingLoaded, withHook) => {
        const hook = withHook ? (): readonly DemoStep[] => [{ caption: 'hook step' }] : undefined;
        const d = demonstrationFor({ item, manifest: manifest(), coachName: 'Bones', recordingLoaded, ...(hook ? { hook } : {}) });
        expect(['recording', 'generated', 'placeholder']).toContain(d.kind);
        if (recordingLoaded) expect(d.kind).toBe('recording');
        if (d.kind === 'generated') {
          expect(d.steps.length).toBeGreaterThan(0);
          for (const s of d.steps) expect(s.caption.trim().length).toBeGreaterThan(0);
        }
        if (d.kind === 'placeholder') expect(d.text).toContain('Bones');
        if (!recordingLoaded && withHook) expect(d.kind).toBe('generated');
      }),
    );
  });
});

describe('the instruction text (P-F15)', () => {
  // repro of first-run-fixes 1.9 (flipped by task 5.5)
  it.fails('is deterministic, never empty, and takes promptFor first, then the item prompt, then the demo step, then the generic line', () => {
    const ctx = { step: 0, steps: 1, slot: 'event' as const, sessionMistakes: 0 };
    const base: Item = { id: 'x', label: 'cat', pass: { consecutiveCorrect: 1 } };
    const text = (item: Item, promptFor?: () => string | null, demoStep?: number): string => instructionText({ item, ctx, coachName: 'Bones', ...(promptFor ? { promptFor } : {}), ...(demoStep !== undefined ? { demoStep } : {}) });
    const full = { ...base, prompt: 'Item prompt', demo: ['Step one', 'Step two'] } as Item;
    expect(text(full, () => 'App line')).toBe('App line');
    expect(text(full, () => null)).toBe('Item prompt');
    expect(text({ ...full, prompt: undefined } as Item, undefined, 1)).toBe('Step two');
    expect(text(base)).toBe('Bones: copy me, cat');
    fc.assert(fc.property(fc.string(), (label) => text({ ...base, label }) === text({ ...base, label }) && text({ ...base, label }).trim().length > 0));
  });
});
