import { diagnostic } from '../diagnostic';
import { hasHandFlags } from '../types/handFlags';
import type { AppEvent, Interpreter, InterpreterInput } from '../types/judging';
import { validateAppEvent } from './validate';

export type HostPhase = 'Fresh' | 'Idle' | 'InGesture' | 'Suspended' | 'Faulted';

export interface InterpreterHost<S> {
  /** Interpreter name used in diagnostics. */
  readonly name: string;
  readonly interpreter: Interpreter<S>;
  /** `Faulted` is transient and never stored: a throw goes straight back to Idle. */
  readonly phase: Exclude<HostPhase, 'Faulted'>;
  readonly state: S;
}

export type HostInput = InterpreterInput | { readonly kind: 'suspend' } | { readonly kind: 'resume' };

export interface HostResult<S> {
  readonly host: InterpreterHost<S>;
  readonly events: readonly AppEvent[];
  /** True when the Interpreter threw while handling this input. */
  readonly faulted: boolean;
}

/** One host per lesson session, starting from the Interpreter's fresh state (Req 12.5). */
export function createHost<S>(name: string, interpreter: Interpreter<S>): InterpreterHost<S> {
  return { name, interpreter, phase: 'Fresh', state: interpreter.initial() };
}

function safeReset<S>(host: InterpreterHost<S>, state: S): { state: S; faulted: boolean } {
  try {
    return { state: host.interpreter.resetGesture(state), faulted: false };
  } catch (error) {
    diagnostic('interpreter', host.name, `threw in resetGesture: ${error instanceof Error ? error.message : String(error)}`);
    return { state: host.interpreter.initial(), faulted: true };
  }
}

/**
 * The host state machine (design.md, "Host state machine"). The gate decides what is delivered;
 * the host additionally refuses a frame marked low-confidence, and one with a held, overlapping or duplicate-label hand
 * (interpreters have no feature helpers, so they ignore unreliable frames), as a second line of defence.
 *
 * - frame/key while Fresh, Idle or InGesture: `step`, validate events, keep valid ones.
 * - frame/key while Suspended: ignored, no events.
 * - `step` throws: no event, `resetGesture`, diagnostic, back to Idle.
 * - suspend (gate Paused or Calibrating): `resetGesture`, no event, Suspended.
 * - resume (gate Active again): Idle, at the start of the current attempt.
 */
export function hostStep<S>(host: InterpreterHost<S>, input: HostInput): HostResult<S> {
  const { interpreter, name } = host;
  const same = (): HostResult<S> => ({ host, events: [], faulted: false });

  if (input.kind === 'suspend') {
    if (host.phase === 'Suspended') return same();
    const { state, faulted } = safeReset(host, host.state);
    return { host: { ...host, phase: 'Suspended', state }, events: [], faulted };
  }
  if (input.kind === 'resume') {
    return host.phase === 'Suspended' ? { host: { ...host, phase: 'Idle' }, events: [], faulted: false } : same();
  }
  if (host.phase === 'Suspended') return same();
  if (input.kind === 'frame' && (input.raw.lowConfidence || hasHandFlags(input.raw))) return same();

  let stepped: { readonly state: S; readonly events: readonly AppEvent[] };
  try {
    stepped = interpreter.step(host.state, input);
    if (typeof stepped !== 'object' || stepped === null || !Array.isArray(stepped.events)) throw new Error('step must return { state, events }');
  } catch (error) {
    diagnostic('interpreter', name, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
    const { state } = safeReset(host, host.state);
    return { host: { ...host, phase: 'Idle', state }, events: [], faulted: true };
  }

  const events: AppEvent[] = [];
  for (const raw of stepped.events) {
    const outcome = validateAppEvent(raw, interpreter.eventTypes);
    if (outcome.ok) events.push(outcome.event);
    else diagnostic('interpreter', name, `discarded an event: ${outcome.reason}`);
  }

  let phase: 'Idle' | 'InGesture';
  try {
    phase = interpreter.inProgress(stepped.state) ? 'InGesture' : 'Idle';
  } catch (error) {
    diagnostic('interpreter', name, `threw in inProgress: ${error instanceof Error ? error.message : String(error)}`);
    const { state } = safeReset(host, host.state);
    return { host: { ...host, phase: 'Idle', state }, events: [], faulted: true };
  }
  return { host: { ...host, phase, state: stepped.state }, events, faulted: false };
}
