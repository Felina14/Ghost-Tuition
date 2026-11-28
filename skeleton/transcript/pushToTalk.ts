import { MAX_PUSH_TO_TALK_MS, TRANSCRIPT_WAIT_MS } from '../constants';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { SpeechLanguage, Transcript } from '../types/transcript';
import { normaliseTranscript } from './normalise';

/** Texts shown to the learner. Each also says that typing is possible, so no one is left without a way to answer (Req 6.6). */
export const NOT_CAUGHT_MESSAGE = 'I did not catch that, please try again.';
export const NOTHING_HEARD_MESSAGE = 'I did not hear anything, please try again.';
export const TIMEOUT_MESSAGE = 'The answer took too long to arrive. You can type your answer instead.';
export const UNAVAILABLE_MESSAGE = 'Spoken answers are not available right now. You can type your answer instead.';
export const MIC_DENIED_MESSAGE = 'The microphone is not allowed, so please type your answer instead.';
export const MIC_UNSUPPORTED_MESSAGE = 'The microphone is not available, so please type your answer instead.';
export const ALLOWED_MESSAGE = 'Now hold the talk button to answer.';
export const DECLINED_MESSAGE = 'You can type your answer instead.';

export type PttPhase = 'Idle' | 'Explaining' | 'Recording' | 'Waiting' | 'Failed';
export type PttFailure = 'denied' | 'unsupported' | 'unavailable' | 'timeout';

/**
 * The state of one Push_To_Talk control for spoken answers (design.md, "Push_To_Talk client").
 * `language` is chosen when the capture starts and never changes during it (Req 6.7, 14.1).
 */
export interface PttState {
  readonly phase: PttPhase;
  /** The learner has seen the microphone explanation (Req 6.5). */
  readonly explained: boolean;
  /** The capture in progress or waiting for its transcript, or null. A transcript for any other id is ignored. */
  readonly captureId: string | null;
  readonly language: SpeechLanguage | null;
  /** When the current Recording or Waiting phase began, in milliseconds. */
  readonly since: number;
  /** The session gate is Active. Nothing is recorded or delivered otherwise (Req 6.15). */
  readonly active: boolean;
  readonly failure: PttFailure | null;
}

export type PttInput =
  | { readonly kind: 'press'; readonly t: number; readonly id: string; readonly language: SpeechLanguage }
  | { readonly kind: 'allow' }
  | { readonly kind: 'decline' }
  | { readonly kind: 'release'; readonly t: number }
  | { readonly kind: 'tick'; readonly t: number }
  | { readonly kind: 'gate'; readonly active: boolean }
  /** A partial result from the Relay: a live preview only. */
  | { readonly kind: 'partial'; readonly id: string; readonly text: string }
  /** The final result from the Relay. */
  | { readonly kind: 'final'; readonly t: number; readonly id: string; readonly text: string }
  /** The Relay reported `unavailable` for transcription, or an error for this capture. `id` may be absent. */
  | { readonly kind: 'unavailable'; readonly id?: string }
  | { readonly kind: 'micDenied' }
  | { readonly kind: 'micUnsupported' }
  /** The capture was stopped before any audio was sent, so nothing will come back. */
  | { readonly kind: 'aborted'; readonly id: string }
  | { readonly kind: 'dismiss' };

export type PttEffect =
  | { readonly type: 'startCapture'; readonly id: string; readonly language: SpeechLanguage }
  | { readonly type: 'stopCapture'; readonly id: string }
  | { readonly type: 'showPartial'; readonly text: string }
  | { readonly type: 'clearPartial' }
  | { readonly type: 'deliver'; readonly transcript: Transcript }
  | { readonly type: 'message'; readonly text: string };

export interface PttResult {
  readonly state: PttState;
  readonly effects: readonly PttEffect[];
}

/** A fresh control. `active` is whether the gate is Active at start. */
export function initialPtt(active: boolean): PttState {
  return { phase: 'Idle', explained: false, captureId: null, language: null, since: 0, active, failure: null };
}

const none: readonly PttEffect[] = [];
const same = (state: PttState): PttResult => ({ state, effects: none });
const idle = (s: PttState): PttState => ({ ...s, phase: 'Idle', captureId: null, language: null, failure: null });
const failed = (s: PttState, failure: PttFailure): PttState => ({ ...s, phase: 'Failed', captureId: null, language: null, failure });

/**
 * The Push_To_Talk state machine as a pure reducer (Req 6.7, 6.9, 6.11 to 6.15). Time comes only from the inputs.
 *
 * - One capture at a time. It produces at most one Transcript, and only from the final result for its own id.
 * - Partial results are previews: they produce `showPartial` and never a Transcript.
 * - An empty final (nothing left after normalisation) produces a message and no Transcript, and counts as neither
 *   correct nor a mistake (Req 6.13).
 * - A Recording longer than MAX_PUSH_TO_TALK_MS stops as if released (Req 6.9). A Waiting that lasts TRANSCRIPT_WAIT_MS fails.
 * - When the gate leaves Active a Recording or Waiting capture is dropped: nothing is delivered for it, and its
 *   final, if it comes later, finds no matching capture and is ignored (Req 6.15).
 * - Failures (microphone denied or missing, the Relay unavailable, a timeout) show a message and leave the typed
 *   answer as the way to answer. They never change the Voice_Coach, which is not part of this machine.
 */
export function pttStep(state: PttState, input: PttInput): PttResult {
  switch (input.kind) {
    case 'gate': {
      if (input.active === state.active) return same(state);
      const next = { ...state, active: input.active };
      if (input.active) return { state: next, effects: none };
      if (state.phase === 'Recording' && state.captureId !== null) return { state: idle(next), effects: [{ type: 'stopCapture', id: state.captureId }, { type: 'clearPartial' }] };
      if (state.phase === 'Waiting') return { state: idle(next), effects: [{ type: 'clearPartial' }] };
      return { state: next, effects: none };
    }

    case 'press': {
      if (!state.active) return { state, effects: [{ type: 'message', text: PAUSE_MESSAGE }] };
      if (state.phase === 'Recording' || state.phase === 'Waiting' || state.phase === 'Explaining') return same(state);
      if (state.phase === 'Failed' && (state.failure === 'denied' || state.failure === 'unsupported')) {
        return { state, effects: [{ type: 'message', text: state.failure === 'denied' ? MIC_DENIED_MESSAGE : MIC_UNSUPPORTED_MESSAGE }] };
      }
      if (!state.explained) return { state: { ...idle(state), phase: 'Explaining' }, effects: none };
      return {
        state: { ...state, phase: 'Recording', captureId: input.id, language: input.language, since: input.t, failure: null },
        effects: [{ type: 'clearPartial' }, { type: 'startCapture', id: input.id, language: input.language }],
      };
    }

    case 'allow':
      return state.phase === 'Explaining' ? { state: { ...idle(state), explained: true }, effects: [{ type: 'message', text: ALLOWED_MESSAGE }] } : same(state);
    case 'decline':
      return state.phase === 'Explaining' ? { state: idle(state), effects: [{ type: 'message', text: DECLINED_MESSAGE }] } : same(state);

    case 'release':
      if (state.phase !== 'Recording' || state.captureId === null) return same(state);
      return { state: { ...state, phase: 'Waiting', since: input.t }, effects: [{ type: 'stopCapture', id: state.captureId }] };

    case 'tick':
      if (state.phase === 'Recording' && state.captureId !== null && input.t - state.since >= MAX_PUSH_TO_TALK_MS) {
        return { state: { ...state, phase: 'Waiting', since: input.t }, effects: [{ type: 'stopCapture', id: state.captureId }] };
      }
      if (state.phase === 'Waiting' && input.t - state.since >= TRANSCRIPT_WAIT_MS) {
        return { state: failed(state, 'timeout'), effects: [{ type: 'clearPartial' }, { type: 'message', text: TIMEOUT_MESSAGE }] };
      }
      return same(state);

    case 'partial': {
      const live = (state.phase === 'Recording' || state.phase === 'Waiting') && state.active && input.id === state.captureId;
      if (!live || input.text.trim().length === 0) return same(state);
      return { state, effects: [{ type: 'showPartial', text: input.text }] };
    }

    case 'final': {
      // Only the final result of the capture we are waiting for, and only while the lesson is running.
      if (state.phase !== 'Waiting' || !state.active || input.id !== state.captureId || state.language === null) return same(state);
      const text = normaliseTranscript(input.text);
      const done = idle(state);
      if (text.length === 0) return { state: done, effects: [{ type: 'clearPartial' }, { type: 'message', text: NOT_CAUGHT_MESSAGE }] };
      return { state: done, effects: [{ type: 'clearPartial' }, { type: 'deliver', transcript: { text, language: state.language, source: 'speech', timestamp: input.t } }] };
    }

    case 'unavailable': {
      if (state.phase !== 'Recording' && state.phase !== 'Waiting') return same(state);
      if (input.id !== undefined && input.id !== state.captureId) return same(state);
      const stop: PttEffect[] = state.phase === 'Recording' && state.captureId !== null ? [{ type: 'stopCapture', id: state.captureId }] : [];
      return { state: failed(state, 'unavailable'), effects: [...stop, { type: 'clearPartial' }, { type: 'message', text: UNAVAILABLE_MESSAGE }] };
    }

    case 'micDenied':
    case 'micUnsupported': {
      if (state.phase !== 'Recording' && state.phase !== 'Waiting') return same(state);
      const denied = input.kind === 'micDenied';
      return { state: failed(state, denied ? 'denied' : 'unsupported'), effects: [{ type: 'clearPartial' }, { type: 'message', text: denied ? MIC_DENIED_MESSAGE : MIC_UNSUPPORTED_MESSAGE }] };
    }

    case 'aborted':
      if ((state.phase !== 'Recording' && state.phase !== 'Waiting') || input.id !== state.captureId) return same(state);
      return { state: idle(state), effects: [{ type: 'clearPartial' }, { type: 'message', text: NOTHING_HEARD_MESSAGE }] };

    case 'dismiss':
      return state.phase === 'Failed' ? { state: idle(state), effects: none } : same(state);
  }
}
