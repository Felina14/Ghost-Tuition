// The free-input session: the glue between "Ask Bones any sum" and the lesson's session. It resolves the text with the App's `resolve`, keeps where the pass is with the
// pure reducer in `model.ts`, and applies the reducer's effects through the small generic session the Skeleton hands to `extras` (start or end a one-off item, say a
// line, show a result). It decides nothing about whether an answer is right: results come from the App's `onAppEvent`, and a free-practice result never reaches the lesson.
import { diagnostic, type ExtrasSession, type Transcript } from '../../../skeleton/index';
import { FREE_INPUT_FAILED_TEXT } from '../constants';
import { FREE_IDLE, freeStep, readFreeInputResult, type FreeEffect, type FreeEvent, type FreeState } from './model';
import type { FreeAskOutcome, FreeInput, FreeInputMessage, FreeInputRequest, FreePracticeView } from './types';

export interface FreeSession {
  /** The learner asked from the field (explicit). Returns what happened, for the field's own text. */
  ask(text: string): FreeAskOutcome;
  /** A final answer (a typed Transcript): the free input hears it first; text it does not recognise goes on to the lesson as before. */
  hearAnswer(transcript: Transcript): ReturnType<ExtrasSession['onTranscript']>;
  /** The learner leaves the pass: the work goes back to the lesson exactly as it was. Does nothing when there is no pass. */
  leave(): void;
  /** What the field and the card show now. */
  view(): { readonly free: FreePracticeView | null; readonly freeMessage: FreeInputMessage | null; readonly paused: boolean };
  dispose(): void;
}

export function createFreeSession(appId: string, session: ExtrasSession, freeInput: FreeInput): FreeSession {
  let state: FreeState = FREE_IDLE;
  let message: FreeInputMessage | null = null;
  let seq = 0;

  function apply(effect: FreeEffect): void {
    switch (effect.kind) {
      case 'enter':
      case 'switch':
        session.startOneOff(effect.item);
        return;
      case 'restore':
        session.endOneOff();
        return;
      case 'message':
        seq += 1;
        message = { text: effect.text, seq };
        session.say(effect.text);
        return;
      case 'show-result':
        session.showResult(effect.result, effect.text);
        return;
      case 'clear-result':
        session.clearResult();
        return;
    }
  }
  function run(event: FreeEvent): boolean {
    const out = freeStep(state, event);
    state = out.state;
    for (const effect of out.effects) apply(effect);
    return out.consumed;
  }
  /** Asks the App's free input. A throw or a bad answer is reported and becomes a plain message. */
  function resolve(req: FreeInputRequest): ReturnType<typeof readFreeInputResult> {
    let raw: unknown;
    try {
      raw = freeInput.resolve(req);
    } catch (error) {
      diagnostic('freeInput', appId, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
      return { kind: 'message', message: FREE_INPUT_FAILED_TEXT };
    }
    const r = readFreeInputResult(raw);
    if (r === null) {
      diagnostic('freeInput', appId, 'returned something that is not an item, a message or ignore');
      return { kind: 'message', message: FREE_INPUT_FAILED_TEXT };
    }
    return r;
  }

  // The events of the one-off item: its results go through the reducer, and a retry puts the pass back at its start.
  const off = session.onOneOff((event) => {
    if (event.kind === 'result') run({ kind: 'result', result: event.result, text: event.text });
    else if (state.kind === 'pass') state = { kind: 'pass', view: { ...state.view, phase: 'practising', lastStatus: null, lastText: null } };
  });

  return {
    ask(text) {
      const ready = session.oneOffState();
      if (ready !== 'ready') return ready;
      const r = resolve({ text, source: 'typed', explicit: true });
      if (r === null) return 'unavailable';
      run({ kind: 'resolved', result: r, fromTranscript: false });
      return r.kind === 'item' ? 'started' : r.kind === 'message' ? 'message' : 'ignored';
    },
    hearAnswer(transcript) {
      if (session.oneOffState() === 'ready') {
        const r = resolve({ text: transcript.text, source: transcript.source, explicit: false });
        if (r !== null && run({ kind: 'resolved', result: r, fromTranscript: true })) return { ignored: null };
      }
      return session.onTranscript(transcript);
    },
    leave() {
      run({ kind: 'leave' });
    },
    view: () => ({ free: state.kind === 'pass' ? state.view : null, freeMessage: message, paused: session.view().paused }),
    dispose: off,
  };
}
