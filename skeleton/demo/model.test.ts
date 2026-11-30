import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Item, LessonManifest } from '../types/lesson';
import { setDiagnosticSink } from '../diagnostic';
import { MAX_DEMO_STEPS, NOTE_MAX_CHARS } from '../constants';
import { instructionText } from './instruction';
import { demonstrationFor, derivedSteps, placeholderText, validateDemoSteps, type DemoStep } from './model';

// first-run-fixes tasks 1.5 and 5.2: P-F12 (the demonstration model) and the P-F15 sample (the instruction order; the full P-F15 is in instruction.test.ts).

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
  // Reproduction of first-run-fixes 1.8, 1.10, a normal test since task 5.2.
  it('returns exactly one of recording, generated (with captions) or placeholder (naming the coach), and a recording that loaded wins', () => {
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
  // Reproduction of first-run-fixes 1.9, a normal test since task 5.5.
  it('is deterministic, never empty, and takes promptFor first, then the item prompt, then the demo step, then the generic line', () => {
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

// ---- Unit tests (task 5.2): the order, the hook failure paths, the validator ----
const board = { columns: [{ upper: 0 as const, lower: 1 as const, value: 1, label: 'Rod 0' }], inUse: 1, selected: null, highlight: null };
const stroke = { points: [[0, 0], [1, 1]] as [number, number][] };
const baseItem: Item = { id: 'x', label: 'x', pass: { consecutiveCorrect: 1 } };
const run = (item: Item, over: Partial<Parameters<typeof demonstrationFor>[0]> = {}) => demonstrationFor({ item, manifest: manifest(), coachName: 'Bones', recordingLoaded: false, ...over });

describe('demonstrationFor: the order', () => {
  let lines: string[] = [];
  let restore: (line: string) => void;
  beforeEach(() => {
    lines = [];
    restore = setDiagnosticSink((l) => lines.push(l));
  });
  afterEach(() => void setDiagnosticSink(restore));

  it('1. a recording that loaded wins over a hook and over the item data', () => {
    const item = { ...baseItem, demo: ['a'] } as Item;
    expect(run(item, { recordingLoaded: true, hook: () => [{ caption: 'hook' }] })).toEqual({ kind: 'recording' });
  });

  it('2. the hook comes before the item data', () => {
    const item = { ...baseItem, demo: ['from the item'] } as Item;
    expect(run(item, { hook: () => [{ caption: 'from the hook' }] })).toEqual({ kind: 'generated', steps: [{ caption: 'from the hook' }] });
  });

  it('3. the item data: guided strokes first, then demo text, then the illustration caption', () => {
    const guided = { ...baseItem, demo: ['text'], steps: [{ slot: 'stroke' as const, label: 'A', prompt: 'Write A', guide: { strokes: [stroke] } }, { slot: 'transcript' as const, label: 'Say it' }] } as Item;
    const d = run(guided);
    expect(d.kind === 'generated' && d.steps).toEqual([{ caption: 'Write A', visual: { kind: 'strokes', strokes: [stroke], drawn: 1 } }]); // the "say it" step has no guide: skipped
    expect(run({ ...baseItem, demo: ['one', 'two'] } as Item)).toEqual({ kind: 'generated', steps: [{ caption: 'one' }, { caption: 'two' }] });
    expect(run({ ...baseItem, illustration: { caption: 'The letter a', shapes: [] } })).toEqual({ kind: 'generated', steps: [{ caption: 'The letter a' }] });
  });

  it('4. with nothing at all, the placeholder: the App wording, else a line naming the coach, "The ghost" for the ghost skin', () => {
    expect(run(baseItem)).toEqual({ kind: 'placeholder', text: "Bones hasn't learned this one yet - record it in Author Mode" });
    expect(run(baseItem, { coachName: 'Ghost', coachId: 'ghost' })).toEqual({ kind: 'placeholder', text: "The ghost hasn't learned this one yet - record it in Author Mode" });
    expect(run(baseItem, { manifest: manifest("Bones hasn't learned this sign yet - record it in Author Mode") })).toEqual({ kind: 'placeholder', text: "Bones hasn't learned this sign yet - record it in Author Mode" });
    expect(placeholderText({ noDemoText: '   ' }, 'Bones')).toBe("Bones hasn't learned this one yet - record it in Author Mode");
  });

  it.each([
    ['a throw', () => { throw new Error('boom'); }],
    ['an empty list', () => []],
    ['an invalid list', () => [{ caption: '   ' }] as unknown as DemoStep[]],
  ])('a hook failure (%s) falls through to the item data and is reported once, naming the App', (_name, hook) => {
    const item = { ...baseItem, demo: ['from the item'] } as Item;
    const d = run(item, { hook, appId: 'fixture-app' });
    expect(d).toEqual({ kind: 'generated', steps: [{ caption: 'from the item' }] });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('fixture-app');
  });

  it('a hook that returns null says nothing and is not reported', () => {
    expect(run({ ...baseItem, demo: ['x'] } as Item, { hook: () => null }).kind).toBe('generated');
    expect(lines).toEqual([]);
  });

  it('a hook failure on an item with no data gives the placeholder, not a crash', () => {
    expect(run(baseItem, { hook: () => { throw new Error('boom'); } }).kind).toBe('placeholder');
  });

  it('derivedSteps is empty for an item with no data', () => {
    expect(derivedSteps(baseItem)).toEqual([]);
  });
});

describe('validateDemoSteps', () => {
  const ok = (steps: unknown): boolean => validateDemoSteps(steps).ok;
  it('accepts 1 to MAX_DEMO_STEPS steps with non-blank captions and drawable visuals, and trims the caption', () => {
    expect(ok([{ caption: 'a' }])).toBe(true);
    expect(ok(Array.from({ length: MAX_DEMO_STEPS }, () => ({ caption: 'a' })))).toBe(true);
    expect(ok([{ caption: 'a', visual: { kind: 'board', board } }, { caption: 'b', visual: { kind: 'strokes', strokes: [stroke], drawn: 1 } }, { caption: 'c', visual: { kind: 'dots', on: [1, 4] } }, { caption: 'd', visual: { kind: 'illustration', illustration: { caption: 'x', shapes: [] } } }])).toBe(true);
    const r = validateDemoSteps([{ caption: '  hello  ' }]);
    expect(r.ok && r.steps[0]?.caption).toBe('hello');
  });

  it('rejects what cannot be shown', () => {
    const bad: unknown[] = [
      'text', [], Array.from({ length: MAX_DEMO_STEPS + 1 }, () => ({ caption: 'a' })), [null], [{ caption: '' }], [{ caption: 5 }], [{ caption: 'x'.repeat(NOTE_MAX_CHARS + 1) }],
      [{ caption: 'a', visual: { kind: 'board', board: { columns: [] } } }],
      [{ caption: 'a', visual: { kind: 'strokes', strokes: [], drawn: 0 } }],
      [{ caption: 'a', visual: { kind: 'strokes', strokes: [{ points: [[0, 'x']] }], drawn: 1 } }],
      [{ caption: 'a', visual: { kind: 'strokes', strokes: [stroke], drawn: 2 } }],
      [{ caption: 'a', visual: { kind: 'dots', on: [0] } }], [{ caption: 'a', visual: { kind: 'dots', on: [7] } }], [{ caption: 'a', visual: { kind: 'dots', on: [1, 1] } }],
      [{ caption: 'a', visual: { kind: 'cat' } }], [{ caption: 'a', visual: 5 }],
    ];
    for (const value of bad) expect(ok(value), JSON.stringify(value)).toBe(false);
  });

  it('never throws, whatever it is given', () => {
    fc.assert(fc.property(fc.anything(), (v) => void validateDemoSteps(v)));
  });
});
