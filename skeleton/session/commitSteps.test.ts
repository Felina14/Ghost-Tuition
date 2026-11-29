import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckStatus } from '../types/judging';
import type { Item, ItemStep, LessonState, StepSlot } from '../types/lesson';
import { INITIAL_STEP_STATE, reduceStep, stepContext, stepRules, type StepRule, type StepState } from './steps';

// P23 (pure part): event steps, `accepts` and `commit`. Fixtures use made-up labels and no App id.

const SLOTS: readonly StepSlot[] = ['stroke', 'transcript', 'event'];
const status = fc.constantFrom<CheckStatus>('correct', 'uncertain', 'mistake');
const slot = fc.constantFrom<StepSlot>(...SLOTS);
const arbSteps = fc
  .array(fc.record({ slot, accepts: fc.option(fc.uniqueArray(slot, { maxLength: 2 }), { nil: undefined }), commit: fc.option(fc.boolean(), { nil: undefined }) }), { minLength: 1, maxLength: 5 })
  .map((steps) => steps.map((s) => ({ slot: s.slot, ...(s.accepts !== undefined ? { accepts: s.accepts } : {}), ...(s.commit !== undefined ? { commit: s.commit } : {}) })));
const arbInputs = fc.array(fc.record({ status, slot }), { maxLength: 40 });

describe('P23: reduceStep with event slots, accepts and commit (Req 7.8, 11.4, 11.6, 15.2)', () => {
  it('follows a hand-written model for any steps and any results', () => {
    fc.assert(
      fc.property(arbSteps, arbInputs, (steps, inputs) => {
        const slots = steps.map((s) => s.slot);
        const rules: StepRule[] = steps.map(({ accepts, commit }) => ({ ...(accepts ? { accepts } : {}), ...(commit !== undefined ? { commit } : {}) }));
        let state: StepState = INITIAL_STEP_STATE;
        let at = 0;
        for (const input of inputs) {
          const out = reduceStep(state, { kind: 'result', status: input.status, slot: input.slot }, slots, rules);
          const step = steps[at] as (typeof steps)[number];
          const takes = input.slot === step.slot || (step.accepts ?? []).includes(input.slot);
          const last = at === steps.length - 1;
          if (!takes) expect(out).toEqual({ state: { step: at }, forward: false, advanced: false, ignored: true });
          else if (input.status === 'correct' && !last) {
            at += 1;
            expect(out).toEqual({ state: { step: at }, forward: step.commit === true, advanced: true, ignored: false });
          } else if (input.status === 'uncertain') expect(out).toEqual({ state: { step: at }, forward: true, advanced: false, ignored: false });
          else {
            at = 0;
            expect(out).toEqual({ state: { step: 0 }, forward: true, advanced: false, ignored: false });
          }
          state = out.state;
        }
      }),
    );
  });

  it('moves from a write step to a read step with the write result forwarded once, and forwards the read result and starts again', () => {
    const slots: StepSlot[] = ['event', 'transcript'];
    const rules: StepRule[] = [{ commit: true }, { accepts: ['event'], commit: true }];
    const write = reduceStep(INITIAL_STEP_STATE, { kind: 'result', status: 'correct', slot: 'event' }, slots, rules);
    expect(write).toEqual({ state: { step: 1 }, forward: true, advanced: true, ignored: false });
    const read = reduceStep(write.state, { kind: 'result', status: 'correct', slot: 'transcript' }, slots, rules);
    expect(read).toEqual({ state: { step: 0 }, forward: true, advanced: false, ignored: false });
    // an event answer to the second step is accepted too
    const viaEvent = reduceStep(write.state, { kind: 'result', status: 'correct', slot: 'event' }, slots, rules);
    expect(viaEvent).toEqual(read);
    // a mistake in the write step resets, a spoken answer to the write step is ignored
    expect(reduceStep(INITIAL_STEP_STATE, { kind: 'result', status: 'mistake', slot: 'event' }, slots, rules).state).toEqual({ step: 0 });
    expect(reduceStep(INITIAL_STEP_STATE, { kind: 'result', status: 'correct', slot: 'transcript' }, slots, rules).ignored).toBe(true);
  });

  it('is exactly the old reducer when no step has accepts or commit, with or without empty rules', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom<StepSlot>('stroke', 'transcript'), { minLength: 1, maxLength: 5 }), arbInputs, (slots, inputs) => {
        let a: StepState = INITIAL_STEP_STATE;
        let b: StepState = INITIAL_STEP_STATE;
        for (const input of inputs) {
          const old = reduceStep(a, { kind: 'result', status: input.status, slot: input.slot }, slots);
          const withRules = reduceStep(b, { kind: 'result', status: input.status, slot: input.slot }, slots, slots.map(() => ({})));
          expect(withRules).toEqual(old);
          // the old invariant: a result is forwarded or it advances, never both, never neither unless it was ignored
          expect(old.forward && old.advanced).toBe(false);
          if (!old.ignored) expect(old.forward || old.advanced).toBe(true);
          a = old.state;
          b = withRules.state;
        }
      }),
    );
  });

  it('clamps a step out of range, as before, and ignores a result for an Item with no steps', () => {
    // a step past the end is the last step: a correct for its slot goes on and starts again, a result for another slot is ignored where it stands
    expect(reduceStep({ step: 9 }, { kind: 'result', status: 'correct', slot: 'transcript' }, ['event', 'transcript'], [{ commit: true }, {}])).toEqual({ state: { step: 0 }, forward: true, advanced: false, ignored: false });
    expect(reduceStep({ step: 9 }, { kind: 'result', status: 'correct', slot: 'event' }, ['event', 'transcript'], [{ commit: true }, {}])).toEqual({ state: { step: 1 }, forward: false, advanced: false, ignored: true });
    expect(reduceStep({ step: 0 }, { kind: 'result', status: 'correct', slot: 'event' }, [], [])).toEqual({ state: { step: 0 }, forward: false, advanced: false, ignored: true });
  });
});

describe('stepRules and the step context', () => {
  const steps: ItemStep[] = [
    { slot: 'event', label: 'Do', commit: true },
    { slot: 'transcript', label: 'Say', accepts: ['event'] },
  ];
  const item = (s?: ItemStep[]): Item => ({ id: 'i', label: 'i', pass: { consecutiveCorrect: 1 }, ...(s ? { steps: s } : {}) });
  const lesson: LessonState = { items: {} } as unknown as LessonState;

  it('reads the rules of an Item in step order, and gives none for an Item without steps', () => {
    expect(stepRules(item(steps))).toEqual([{ commit: true }, { accepts: ['event'] }]);
    expect(stepRules(item())).toBeUndefined();
    expect(stepRules(null)).toBeUndefined();
    expect(stepRules(item([]))).toBeUndefined();
  });

  it('adds the support level to the context only when it is given', () => {
    expect(stepContext(item(steps), { step: 1 }, lesson)).toEqual({ step: 1, steps: 2, slot: 'transcript', sessionMistakes: 0 });
    expect(stepContext(item(steps), { step: 0 }, lesson, 'guided')).toEqual({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided' });
    expect(stepContext(item(), { step: 0 }, lesson, 'guided')).toBeNull();
  });
});
