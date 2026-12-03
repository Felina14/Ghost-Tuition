// The free-practice pass as a pure reducer (the free-input registration). No clock, no DOM, no Lesson_Engine.
// It decides nothing about whether an answer is right: results come from the App's `onAppEvent`, and this only records where the pass is and what to show.
// The session controller applies the effects (deliver the item to the Interpreter, put the work back) and never sends a free-practice result to the lesson.
import type { CheckResult } from '../types/judging';
import type { FreeInputResult, FreePracticePhase, FreePracticeView } from '../types/freeInput';
import type { Item } from '../types/lesson';

/** No pass, or one pass on one item. */
export type FreeState = { readonly kind: 'idle' } | { readonly kind: 'pass'; readonly view: FreePracticeView };

export const FREE_IDLE: FreeState = { kind: 'idle' };

export type FreeEvent =
  /** The App's `resolve` answered. `fromTranscript`: the text was a final Transcript, not the free-input field. */
  | { readonly kind: 'resolved'; readonly result: FreeInputResult; readonly fromTranscript: boolean }
  /** A result the App's rule gave for an event of the free item, with the text to show for it (or null). */
  | { readonly kind: 'result'; readonly result: CheckResult; readonly text: string | null }
  /** The learner leaves the pass (or a new lesson state takes over). */
  | { readonly kind: 'leave' };

export type FreeEffect =
  /** Remember the lesson's Interpreter state and give the Interpreter this item. */
  | { readonly kind: 'enter'; readonly item: Item }
  /** Give the Interpreter this item instead of the one in the pass (a new item asked for during a pass). The lesson's state stays remembered. */
  | { readonly kind: 'switch'; readonly item: Item }
  /** Put the lesson's Interpreter state back. */
  | { readonly kind: 'restore' }
  /** Show this message in the speech bubble and the live region. Nothing else changes. */
  | { readonly kind: 'message'; readonly text: string }
  /** Show this result on the stage (the outline and label for a mistake). It never reaches the lesson. */
  | { readonly kind: 'show-result'; readonly result: CheckResult; readonly text: string | null }
  /** Clear the result on the stage. */
  | { readonly kind: 'clear-result' };

export interface FreeStep {
  readonly state: FreeState;
  readonly effects: readonly FreeEffect[];
  /** True when the input was for the free input. False for an `ignore`d Transcript outside a pass, which goes on to the lesson as before. */
  readonly consumed: boolean;
}

const view = (item: Item, phase: FreePracticePhase = 'practising'): FreePracticeView => ({ item, phase, lastStatus: null, lastText: null });

/** One step of the pass. Pure: the same state and event always give the same step. */
export function freeStep(state: FreeState, event: FreeEvent): FreeStep {
  switch (event.kind) {
    case 'resolved': {
      const r = event.result;
      if (r.kind === 'message') return { state, effects: [{ kind: 'message', text: r.message }], consumed: true };
      if (r.kind === 'ignore') {
        // Outside a pass an ignored Transcript goes on to the lesson. During a pass the lesson is not the current work, so it is dropped (and so is an
        // ignored field text, which the App should not return, but is harmless).
        return { state, effects: [], consumed: state.kind === 'pass' || !event.fromTranscript };
      }
      if (state.kind === 'pass') return { state: { kind: 'pass', view: view(r.item) }, effects: [{ kind: 'clear-result' }, { kind: 'switch', item: r.item }], consumed: true };
      return { state: { kind: 'pass', view: view(r.item) }, effects: [{ kind: 'clear-result' }, { kind: 'enter', item: r.item }], consumed: true };
    }
    case 'result': {
      // A result outside a pass is the lesson's, never this reducer's. A pass that is solved shows no further results until the learner leaves it.
      if (state.kind !== 'pass' || state.view.phase === 'solved') return { state, effects: [], consumed: false };
      const status = event.result.status;
      const next: FreePracticeView = { ...state.view, phase: status === 'correct' ? 'solved' : 'practising', lastStatus: status, lastText: event.text };
      return { state: { kind: 'pass', view: next }, effects: [{ kind: 'show-result', result: event.result, text: event.text }], consumed: true };
    }
    case 'leave':
      if (state.kind !== 'pass') return { state, effects: [], consumed: false };
      return { state: FREE_IDLE, effects: [{ kind: 'clear-result' }, { kind: 'restore' }], consumed: true };
  }
}

/**
 * Checks what an App's `resolve` returned. Anything that is not one of the three shapes, or an item without a string `id` and `label`, or a message that is
 * not a non-empty string, gives `null` (the caller reports it and shows a plain message).
 */
export function readFreeInputResult(v: unknown): FreeInputResult | null {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as { kind?: unknown; item?: unknown; message?: unknown };
  if (r.kind === 'ignore') return { kind: 'ignore' };
  if (r.kind === 'message') return typeof r.message === 'string' && r.message.trim().length > 0 ? { kind: 'message', message: r.message } : null;
  if (r.kind === 'item') {
    const item = r.item as { id?: unknown; label?: unknown; pass?: unknown } | null;
    if (typeof item !== 'object' || item === null || typeof item.id !== 'string' || item.id.length === 0 || typeof item.label !== 'string') return null;
    return { kind: 'item', item: r.item as Item };
  }
  return null;
}
