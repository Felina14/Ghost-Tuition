import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import type { Item, StepContext } from '../types/lesson';
import { instructionText, itemContext } from './instruction';

// first-run-fixes P-F15: the instruction text is deterministic, never empty, and follows a fixed order. It never reads a model output.

const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 1, slot: 'event', sessionMistakes: 0, ...over });
const text = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0);
const maybe = <T>(a: fc.Arbitrary<T>): fc.Arbitrary<T | undefined> => fc.option(a, { nil: undefined });

let restore: (line: string) => void;
beforeEach(() => void (restore = setDiagnosticSink(() => undefined)));
afterEach(() => void setDiagnosticSink(restore));

describe('P-F15 instructionText', () => {
  it('follows the order promptFor, item prompt, demo step, generic line, and is never blank', () => {
    fc.assert(
      fc.property(maybe(text), maybe(text), maybe(fc.array(text, { minLength: 1, maxLength: 4 })), text, fc.nat(6), (app, itemPrompt, demo, label, demoStep) => {
        const item = {
          id: 'x', label, pass: { consecutiveCorrect: 1 },
          ...(itemPrompt !== undefined ? { prompt: itemPrompt } : {}),
          ...(demo ? { demo } : {}),
        } as Item;
        const out = instructionText({ item, ctx: ctx(), coachName: 'Bones', demoStep, ...(app !== undefined ? { promptFor: () => app } : {}) });
        // The reference: the first usable of the four, written here from the same rule (not by calling the helper).
        const trimmed = (v: string | undefined): string | undefined => (v !== undefined && v.trim().length > 0 ? v.trim() : undefined);
        const demoLine = demo ? trimmed(demo[Math.min(demoStep, demo.length - 1)]) : undefined;
        const expected = trimmed(app) ?? trimmed(itemPrompt) ?? demoLine ?? `Bones: copy me, ${label.trim()}`;
        expect(out).toBe(expected);
        expect(out.trim().length).toBeGreaterThan(0);
        // Deterministic: the same input gives the same text.
        expect(instructionText({ item, ctx: ctx(), coachName: 'Bones', demoStep, ...(app !== undefined ? { promptFor: () => app } : {}) })).toBe(out);
      }),
    );
  });

  it('falls back when promptFor throws, returns null or returns a blank line (the line is reported, not shown)', () => {
    const item: Item = { id: 'x', label: 'cat', prompt: 'Say cat', pass: { consecutiveCorrect: 1 } };
    for (const promptFor of [() => { throw new Error('boom'); }, () => null, () => '   ', () => 5 as unknown as string]) {
      expect(instructionText({ item, ctx: ctx(), coachName: 'Bones', promptFor })).toBe('Say cat');
    }
  });

  it('uses the current demo step and stays on the last one past the end', () => {
    const item = { id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, demo: ['one', 'two'] } as Item;
    expect([0, 1, 2, 9].map((demoStep) => instructionText({ item, ctx: ctx(), coachName: 'Bones', demoStep }))).toEqual(['one', 'two', 'two', 'two']);
  });

  it('names the coach in the generic line, and the item id when the label is blank', () => {
    expect(instructionText({ item: { id: 'a', label: 'cat', pass: { consecutiveCorrect: 1 } }, ctx: ctx(), coachName: 'Ghost' })).toBe('Ghost: copy me, cat');
    expect(instructionText({ item: { id: 'a-1', label: ' ', pass: { consecutiveCorrect: 1 } }, ctx: ctx(), coachName: 'Bones' })).toBe('Bones: copy me, a-1');
  });

  it('itemContext is one step, sums the mistakes of every item, and carries the support level only when given', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(20), { maxLength: 6 }), fc.option(text, { nil: undefined }), (mistakes, support) => {
        const items = Object.fromEntries(mistakes.map((m, i) => [`i${i}`, { mistakes: m }]));
        const c = itemContext({ items } as never, support);
        expect([c.step, c.steps, c.slot]).toEqual([0, 1, 'event']);
        expect(c.sessionMistakes).toBe(mistakes.reduce((a, b) => a + b, 0));
        expect(c.support).toBe(support);
        expect('support' in c).toBe(support !== undefined);
      }),
    );
  });
});
