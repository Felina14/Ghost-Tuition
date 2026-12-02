import { runChecker } from '../checker/run';
import { diagnostic } from '../diagnostic';
import type { GatePhase } from '../gate/gate';
import { hostStep, type InterpreterHost } from '../interpreter/host';
import { normaliseStrokes } from '../strokes/normalise';
import type { AppEvent, CheckResult, Checker, InterpreterInput } from '../types/judging';
import type { Item, StepContext } from '../types/lesson';
import type { StepNotice } from '../session/steps';
import type { Stroke } from '../types/stroke';
import type { Transcript } from '../types/transcript';

/**
 * The slot router (design.md, "Delivery"). It is the only way a Stroke, a stroke attempt or a Transcript
 * reaches an App's Checker or Interpreter. It judges nothing itself: it checks the gate, finds the slot, calls
 * the registered module through the same guards as frames, and hands the validated result back for the existing
 * lesson glue to apply to the Lesson_Engine. It imports no Lesson_Engine code, so a Transcript or a Stroke can
 * change Lesson_State only through a Check_Result or an App_Event (Req 9.1, 9.4).
 */

/** The App's modules for the new slots, as registered (a subset of `AppRegistration`). */
export interface SlotApp {
  readonly id: string;
  readonly strokeChecker?: { readonly checker: Checker<never, 'stroke'>; targetFor(item: Item, ctx?: StepContext): unknown };
  readonly transcriptChecker?: { readonly checker: Checker<never, 'transcript'>; targetFor(item: Item, ctx?: StepContext): unknown };
}

export interface SlotContext {
  readonly app: SlotApp;
  /** The session gate phase. Only `Active` delivers (Req 9.7): Calibrating and Paused never do. */
  readonly phase: GatePhase;
  /** The Interpreter host of this lesson session, or null when the App has no Interpreter. */
  readonly host: InterpreterHost<unknown> | null;
  /** The item being practised, or null between items. */
  readonly item: Item | null;
  /**
   * The step the learner is on, for an Item with ordered steps, or null or absent for an Item without. With it, only the input of the
   * step's slot is judged, and the Checker is asked for its target with this context.
   */
  readonly step?: StepContext | null;
}

/** Why nothing was delivered. */
export type Ignored = 'gate' | 'no-slot' | 'no-item';

export interface SlotOutcome {
  /** The updated Interpreter host (the same object when nothing reached it). */
  readonly host: InterpreterHost<unknown> | null;
  /** The validated Check_Result from a Checker, or null when no Checker was called. */
  readonly result: CheckResult | null;
  /** Valid App_Events from the Interpreter, in order. */
  readonly events: readonly AppEvent[];
  /** Text to show the learner instead of judging, or null. */
  readonly notice: 'write-bigger' | StepNotice | null;
  readonly ignored: Ignored | null;
}

function nothing(ctx: SlotContext, ignored: Ignored | null, notice: SlotOutcome['notice'] = null): SlotOutcome {
  return { host: ctx.host, result: null, events: [], notice, ignored };
}

function toHost(ctx: SlotContext, input: InterpreterInput): { host: InterpreterHost<unknown> | null; events: readonly AppEvent[] } {
  if (ctx.host === null) return { host: null, events: [] };
  const r = hostStep(ctx.host, input);
  return { host: r.host, events: r.events };
}

/**
 * A completed Stroke goes to the App's Interpreter, if it has one (Req 4.6). A Checker never sees a single
 * stroke: it judges the whole attempt at Done. The Stroke is added to the attempt buffer by the caller.
 */
export function deliverStroke(ctx: SlotContext, stroke: Stroke, t: number): SlotOutcome {
  if (ctx.phase !== 'Active') return nothing(ctx, 'gate');
  if (ctx.host === null) return nothing(ctx, 'no-slot');
  const { host, events } = toHost(ctx, { kind: 'stroke', t, stroke });
  return { host, result: null, events, notice: null, ignored: null };
}

/**
 * The learner pressed Done (Req 4.2). The attempt is normalised; an attempt that cannot be normalised produces
 * the "write bigger" notice and calls nothing (Req 4.9). Otherwise the stroke Checker judges the normalised
 * strokes and the Interpreter, if any, receives the end-of-attempt input.
 */
export function deliverDone(ctx: SlotContext, attempt: readonly Stroke[], t: number): SlotOutcome {
  if (ctx.phase !== 'Active') return nothing(ctx, 'gate');
  // Ordered steps: Done only means something in a stroke step. In a transcript step nothing is judged and nothing reaches the Interpreter.
  if (ctx.step && ctx.step.slot !== 'stroke') return nothing(ctx, null, 'say-now');
  const checker = ctx.app.strokeChecker;
  if (checker === undefined && ctx.host === null) return nothing(ctx, 'no-slot');
  const normalised = normaliseStrokes(attempt);
  if (normalised === null) return nothing(ctx, null, 'write-bigger');
  // A Checker needs an item to find its target. Without one it is skipped; the Interpreter still gets the input.
  const result = checker !== undefined && ctx.item !== null ? runChecker(ctx.app.id, checker.checker, normalised, (ctx.step ? checker.targetFor(ctx.item, ctx.step) : checker.targetFor(ctx.item))) : null;
  if (result === null && ctx.host === null) return nothing(ctx, 'no-item');
  const { host, events } = toHost(ctx, { kind: 'attempt-end', t });
  return { host, result, events, notice: null, ignored: null };
}

/**
 * The learner ended the attempt with a button that is not about strokes (the Check of a board screen, screens-look Req 2.11): the App's Interpreter gets the
 * end-of-attempt input, with no strokes to normalise and nothing for a stroke Checker. Nothing happens outside `Active` or outside a stroke step.
 */
export function deliverAttemptEnd(ctx: SlotContext, t: number): SlotOutcome {
  if (ctx.phase !== 'Active') return nothing(ctx, 'gate');
  if (ctx.step && ctx.step.slot !== 'stroke') return nothing(ctx, null, 'say-now');
  if (ctx.host === null) return nothing(ctx, 'no-slot');
  const { host, events } = toHost(ctx, { kind: 'attempt-end', t });
  return { host, result: null, events, notice: null, ignored: null };
}

/**
 * A Transcript, spoken or typed, goes to the App's transcript Checker and/or Interpreter and nowhere else
 * (Req 9.1). With neither registered it is discarded and a diagnostic names the App (Req 9.2). Nothing is
 * judged in `Paused` or `Calibrating` (Req 9.7).
 */
export function deliverTranscript(ctx: SlotContext, transcript: Transcript): SlotOutcome {
  if (ctx.phase !== 'Active') return nothing(ctx, 'gate');
  // Ordered steps: a Transcript only means something in a transcript step. In a stroke step nothing is judged and nothing reaches the Interpreter.
  if (ctx.step && ctx.step.slot !== 'transcript') return nothing(ctx, null, 'write-first');
  const checker = ctx.app.transcriptChecker;
  if (checker === undefined && ctx.host === null) {
    diagnostic('app', ctx.app.id, 'received a transcript but registers no transcript checker and no interpreter; it was discarded');
    return nothing(ctx, 'no-slot');
  }
  const result = checker !== undefined && ctx.item !== null ? runChecker(ctx.app.id, checker.checker, transcript, (ctx.step ? checker.targetFor(ctx.item, ctx.step) : checker.targetFor(ctx.item))) : null;
  if (result === null && ctx.host === null) return nothing(ctx, 'no-item');
  const { host, events } = toHost(ctx, { kind: 'transcript', t: transcript.timestamp, transcript });
  return { host, result, events, notice: null, ignored: null };
}
