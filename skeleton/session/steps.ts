// Ordered steps of one Item attempt (G1 and G4). Pure: no clock, no random, no DOM.
// The reducer decides which results reach the Lesson_Engine: a `correct` on a step that is not the last moves on and is held back; everything
// else goes through the existing result path. It never judges anything itself.
import type { CheckStatus } from '../types/judging';
import type { Item, ItemStep, LessonState, StepContext, StepSlot } from '../types/lesson';

export interface StepState {
  /** 0-based index of the step the learner is on. */
  readonly step: number;
}

export const INITIAL_STEP_STATE: StepState = { step: 0 };

export type StepInput =
  /** The Checker for the current step returned `status`. `slot` is the slot of the input that was judged. */
  | { readonly kind: 'result'; readonly status: CheckStatus; readonly slot: StepSlot }
  /** Item start, retry or item change: back to the first step. */
  | { readonly kind: 'reset' };

export interface StepOutcome {
  readonly state: StepState;
  /**
   * True when the result goes on to the Lesson_Engine and the observers (the existing path). False for a held-back `correct`. A `correct` on a `commit`
   * step that is not the last is both forwarded and `advanced`.
   */
  readonly forward: boolean;
  /** True when a `correct` moved the Item to its next step. */
  readonly advanced: boolean;
  /** True when the result was for a slot the step does not take and was ignored altogether. */
  readonly ignored: boolean;
}

/** What a step lets through, by index: further slots it accepts besides its own, and whether its `correct` is also committed to the engine. */
export interface StepRule {
  readonly accepts?: readonly StepSlot[];
  readonly commit?: boolean;
}

/** The rules of an Item's steps, in step order, or undefined for an Item without steps. */
export function stepRules(item: Item | null): readonly StepRule[] | undefined {
  const steps = item?.steps;
  if (steps === undefined || steps.length === 0) return undefined;
  return steps.map((s) => ({ ...(s.accepts !== undefined ? { accepts: s.accepts } : {}), ...(s.commit !== undefined ? { commit: s.commit } : {}) }));
}

/**
 * `slots` are the slots of the Item's steps, in order. A result for another slot than the current step's, and not one of its `accepts`, is ignored (the router
 * already keeps such input from the Checkers, so this is a second line of defence). `rules` (same order as `slots`) adds `accepts` and `commit`; without it
 * the reducer behaves as it always did.
 */
export function reduceStep(state: StepState, input: StepInput, slots: readonly StepSlot[], rules?: readonly StepRule[]): StepOutcome {
  if (input.kind === 'reset') return { state: INITIAL_STEP_STATE, forward: false, advanced: false, ignored: false };
  const last = slots.length - 1;
  const at = Math.min(Math.max(0, Math.trunc(state.step)), Math.max(0, last));
  const rule = rules?.[at];
  // An ignored result keeps the step (clamped into the Item's steps, so an out-of-range state never travels on).
  if (slots.length === 0 || (input.slot !== slots[at] && !(rule?.accepts?.includes(input.slot) ?? false))) return { state: { step: at }, forward: false, advanced: false, ignored: true };
  switch (input.status) {
    case 'correct':
      if (at < last) return { state: { step: at + 1 }, forward: rule?.commit === true, advanced: true, ignored: false };
      return { state: INITIAL_STEP_STATE, forward: true, advanced: false, ignored: false };
    case 'uncertain':
      return { state: { step: at }, forward: true, advanced: false, ignored: false };
    case 'mistake':
      return { state: INITIAL_STEP_STATE, forward: true, advanced: false, ignored: false };
  }
}

/** Mistakes in the Lesson_State so far, summed over the Items. Read only. */
export function sessionMistakes(state: LessonState): number {
  let total = 0;
  for (const p of Object.values(state.items)) total += p.mistakes;
  return total;
}

/** The slots of an Item's steps, or null for an Item with no steps. */
export function stepSlots(item: Item | null): readonly StepSlot[] | null {
  const steps = item?.steps;
  return steps !== undefined && steps.length > 0 ? steps.map((s) => s.slot) : null;
}

/** What a Checker is told about the current step, or null for an Item with no steps. */
export function stepContext(item: Item | null, state: StepState, lesson: LessonState, support?: string): StepContext | null {
  const steps = item?.steps;
  if (steps === undefined || steps.length === 0) return null;
  const step = Math.min(Math.max(0, Math.trunc(state.step)), steps.length - 1);
  return { step, steps: steps.length, slot: (steps[step] as ItemStep).slot, sessionMistakes: sessionMistakes(lesson), ...(support !== undefined ? { support } : {}) };
}

/** The default noun of the progress line. */
export const DEFAULT_STEP_NOUN = 'Step';

/**
 * The progress line for the step the learner is on. A `stroke` step reads "<Noun> 2 of 4: m" (counting only the stroke steps); a
 * `transcript` step reads its own label, since it is not one of the counted parts. Text only, so it never depends on colour.
 */
export function stepProgressText(steps: readonly ItemStep[], step: number, noun: string = DEFAULT_STEP_NOUN): string {
  const at = Math.min(Math.max(0, Math.trunc(step)), steps.length - 1);
  const current = steps[at];
  if (current === undefined) return '';
  if (current.slot !== 'stroke') return current.label;
  const total = steps.filter((s) => s.slot === 'stroke').length;
  const n = steps.slice(0, at + 1).filter((s) => s.slot === 'stroke').length;
  return `${noun} ${n} of ${total}: ${current.label}`;
}

/**
 * The text for the live region after a step finishes: "<Noun> 2 of 4. Done: a. Next: m". `done` is the step just completed, `next` the one
 * that follows, or null when there is none.
 */
export function stepDoneText(steps: readonly ItemStep[], doneIndex: number, noun: string = DEFAULT_STEP_NOUN): string {
  const done = steps[doneIndex];
  if (done === undefined) return '';
  const next = steps[doneIndex + 1];
  const strokeSteps = steps.filter((s) => s.slot === 'stroke').length;
  const n = steps.slice(0, doneIndex + 1).filter((s) => s.slot === 'stroke').length;
  const head = done.slot === 'stroke' ? `${noun} ${n} of ${strokeSteps}.` : '';
  return [head, `Done: ${done.label}.`, next ? `Next: ${next.label}.` : ''].filter((t) => t.length > 0).join(' ');
}

/** Why an input was ignored by the step gate, as text for the learner. */
export type StepNotice = 'write-first' | 'say-now';

export const STEP_NOTICE_TEXT: Readonly<Record<StepNotice, string>> = {
  'write-first': "Let's write first!",
  'say-now': "Let's say it now!",
};
