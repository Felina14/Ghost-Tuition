import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckStatus } from '../types/judging';
import type { Item, ItemStep, LessonState, StepSlot } from '../types/lesson';
import { INITIAL_STEP_STATE, reduceStep, sessionMistakes, stepContext, stepDoneText, stepProgressText, stepSlots, type StepState } from './steps';

// The pure step reducer and its text helpers (app-ghostwriter task 6.2, 6.4). Fixtures use made-up labels.

const status = fc.constantFrom<CheckStatus>('correct', 'uncertain', 'mistake');
const slotsArb = fc
  .tuple(fc.integer({ min: 1, max: 6 }), fc.boolean())
  .map(([n, withSay]): readonly StepSlot[] => [...Array.from({ length: n }, (): StepSlot => 'stroke'), ...(withSay ? (['transcript'] as StepSlot[]) : [])]);

describe('reduceStep (Req 5.1, 5.3, 5.4, 5.5, 5.6, 8.7)', () => {
  it('a correct on a step that is not the last advances by one and is held back', () => {
    const r = reduceStep({ step: 1 }, { kind: 'result', status: 'correct', slot: 'stroke' }, ['stroke', 'stroke', 'stroke', 'transcript']);
    expect(r).toEqual({ state: { step: 2 }, forward: false, advanced: true, ignored: false });
  });

  it('a correct on the last step goes on and resets', () => {
    const r = reduceStep({ step: 1 }, { kind: 'result', status: 'correct', slot: 'transcript' }, ['stroke', 'transcript']);
    expect(r).toEqual({ state: { step: 0 }, forward: true, advanced: false, ignored: false });
  });

  it('an uncertain stays on the step and goes on; a mistake goes on and resets', () => {
    expect(reduceStep({ step: 2 }, { kind: 'result', status: 'uncertain', slot: 'stroke' }, ['stroke', 'stroke', 'stroke', 'transcript'])).toEqual({ state: { step: 2 }, forward: true, advanced: false, ignored: false });
    expect(reduceStep({ step: 2 }, { kind: 'result', status: 'mistake', slot: 'stroke' }, ['stroke', 'stroke', 'stroke', 'transcript'])).toEqual({ state: { step: 0 }, forward: true, advanced: false, ignored: false });
  });

  it('a result for another slot than the step is ignored and changes nothing', () => {
    expect(reduceStep({ step: 0 }, { kind: 'result', status: 'correct', slot: 'transcript' }, ['stroke', 'transcript'])).toEqual({ state: { step: 0 }, forward: false, advanced: false, ignored: true });
  });

  it('reset goes back to the first step', () => {
    expect(reduceStep({ step: 3 }, { kind: 'reset' }, ['stroke', 'stroke', 'stroke', 'stroke'])).toEqual({ state: INITIAL_STEP_STATE, forward: false, advanced: false, ignored: false });
  });

  it('P10 for all result sequences: the step follows an independent model, the Item commits only at the last step or on a mistake', () => {
    fc.assert(
      fc.property(slotsArb, fc.array(status, { maxLength: 40 }), (slots, results) => {
        let state: StepState = INITIAL_STEP_STATE;
        let model = 0; // the independent reference: index of the step, written out by hand
        let streak = 0; // corrects in a row since the attempt began
        for (const st of results) {
          const slot = slots[model] as StepSlot;
          const out = reduceStep(state, { kind: 'result', status: st, slot }, slots);
          const last = model === slots.length - 1;
          if (st === 'correct' && !last) {
            model += 1;
            streak += 1;
            expect(out.forward).toBe(false);
            expect(out.advanced).toBe(true);
          } else {
            expect(out.forward).toBe(true);
            expect(out.advanced).toBe(false);
            if (st === 'correct') {
              // committed `correct` only after every step was correct in order in this attempt
              expect(streak).toBe(slots.length - 1);
              model = 0;
              streak = 0;
            } else if (st === 'mistake') {
              model = 0;
              streak = 0;
            } // uncertain: stays, streak and step kept
          }
          state = out.state;
          expect(state.step).toBe(model);
          expect(state.step).toBeGreaterThanOrEqual(0);
          expect(state.step).toBeLessThan(slots.length);
        }
      }),
    );
  });

  it('an uncertain never advances, and never resets, whatever the step', () => {
    fc.assert(
      fc.property(slotsArb, fc.nat(), (slots, pick) => {
        const step = pick % slots.length;
        const r = reduceStep({ step }, { kind: 'result', status: 'uncertain', slot: slots[step] as StepSlot }, slots);
        expect(r.state).toEqual({ step });
        expect(r.advanced).toBe(false);
      }),
    );
  });

  it('copes with an out-of-range step and with no slots, without throwing', () => {
    fc.assert(
      fc.property(fc.integer({ min: -5, max: 50 }), slotsArb, status, (step, slots, st) => {
        const r = reduceStep({ step }, { kind: 'result', status: st, slot: 'stroke' }, slots);
        expect(r.state.step).toBeGreaterThanOrEqual(0);
        expect(r.state.step).toBeLessThan(Math.max(1, slots.length));
      }),
    );
    expect(reduceStep({ step: 0 }, { kind: 'result', status: 'correct', slot: 'stroke' }, [])).toMatchObject({ ignored: true, forward: false });
    // A result for the wrong slot keeps a valid step as it is.
    fc.assert(
      fc.property(slotsArb, fc.nat(), (slots, pick) => {
        const step = pick % slots.length;
        const other: StepSlot = slots[step] === 'stroke' ? 'transcript' : 'stroke';
        const r = reduceStep({ step }, { kind: 'result', status: 'correct', slot: other }, slots);
        expect(r).toEqual({ state: { step }, forward: false, advanced: false, ignored: true });
      }),
    );
  });
});

const steps = (...slots: StepSlot[]): ItemStep[] => slots.map((slot, i) => ({ slot, label: slot === 'stroke' ? `p${i + 1}` : 'Say it' }));
const lessonWith = (mistakes: readonly number[]): LessonState => ({
  items: Object.fromEntries(mistakes.map((m, i) => [`i${i}`, { attempts: m, mistakes: m, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [] }])),
  currentItem: 'i0',
  supportLevel: 0,
  complete: false,
});

describe('helpers', () => {
  it('sessionMistakes sums the mistakes over the Items', () => {
    expect(sessionMistakes(lessonWith([]))).toBe(0);
    expect(sessionMistakes(lessonWith([2, 0, 3]))).toBe(5);
    fc.assert(
      fc.property(fc.array(fc.nat(9), { maxLength: 8 }), (m) => {
        expect(sessionMistakes(lessonWith(m))).toBe(m.reduce((a, b) => a + b, 0));
      }),
    );
  });

  it('stepSlots and stepContext read an Item with steps, and give null for one without', () => {
    const item = { id: 'i0', label: 'w', pass: { consecutiveCorrect: 1 }, steps: steps('stroke', 'stroke', 'transcript') } as Item;
    expect(stepSlots(item)).toEqual(['stroke', 'stroke', 'transcript']);
    expect(stepContext(item, { step: 1 }, lessonWith([2]))).toEqual({ step: 1, steps: 3, slot: 'stroke', sessionMistakes: 2 });
    expect(stepContext(item, { step: 9 }, lessonWith([]))).toEqual({ step: 2, steps: 3, slot: 'transcript', sessionMistakes: 0 });
    const plain = { id: 'p', label: 'p', pass: { consecutiveCorrect: 1 } } as Item;
    expect(stepSlots(plain)).toBeNull();
    expect(stepContext(plain, { step: 0 }, lessonWith([]))).toBeNull();
    expect(stepSlots(null)).toBeNull();
    expect(stepContext({ ...plain, steps: [] } as Item, { step: 0 }, lessonWith([]))).toBeNull();
  });

  it('the progress line counts only the stroke steps and uses the noun', () => {
    const s = steps('stroke', 'stroke', 'stroke', 'stroke', 'transcript');
    expect(stepProgressText(s, 1)).toBe('Step 2 of 4: p2');
    expect(stepProgressText(s, 1, 'Letter')).toBe('Letter 2 of 4: p2');
    expect(stepProgressText(s, 4, 'Letter')).toBe('Say it');
    expect(stepProgressText(s, 99, 'Letter')).toBe('Say it');
    expect(stepProgressText([], 0)).toBe('');
  });

  it('the live-region text names what is done and what is next, with no colour or position words', () => {
    const s = steps('stroke', 'stroke', 'transcript');
    expect(stepDoneText(s, 0, 'Letter')).toBe('Letter 1 of 2. Done: p1. Next: p2.');
    expect(stepDoneText(s, 1, 'Letter')).toBe('Letter 2 of 2. Done: p2. Next: Say it.');
    expect(stepDoneText(s, 2, 'Letter')).toBe('Done: Say it.');
    expect(stepDoneText(s, 7, 'Letter')).toBe('');
  });
});
