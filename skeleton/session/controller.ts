import { collectorStep, IDLE_COLLECTOR, type CollectorState } from '../checker/collector';
import { runChecker } from '../checker/run';
import { DEFAULT_ATTEMPT_WINDOW_MS } from '../constants';
import { pauseStatus, type GateEffect, type GateState } from '../gate/gate';
import { createHost, hostStep, type InterpreterHost } from '../interpreter/host';
import { diagnostic } from '../diagnostic';
import { FREE_INPUT_FAILED_TEXT } from '../constants';
import { FREE_IDLE, freeStep, readFreeInputResult, type FreeEffect, type FreeEvent, type FreeState } from '../freePractice/model';
import type { FreeAskOutcome, FreeInput, FreeInputMessage, FreeInputRequest, FreePracticeView } from '../types/freeInput';
import type { AttemptObserver } from '../practice/types';
import { createSession, stepSession, type LessonEffect, type LessonSession, type SessionNotice } from '../lesson/engine';
import type { DeliveredFrame } from '../tracker/runner';
import type { NormalisedFrame } from '../types/frame';
import type { AppEvent, Checker, CheckResult, Interpreter, InterpreterInput, JsonValue, UnseenFeature } from '../types/judging';
import type { Action, Item, ItemStep, LessonManifest, LessonState, StepContext, StepSlot } from '../types/lesson';
import type { SpeechLanguage } from '../types/transcript';
import type { Stroke } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { noticeText, promptText } from './appText';
import { DEFAULT_STEP_NOUN, INITIAL_STEP_STATE, reduceStep, stepContext, stepDoneText, stepProgressText, stepRules, stepSlots, type StepState } from './steps';
import { deliverAttemptEnd, deliverDone, deliverStroke, deliverTranscript, type SlotApp, type SlotContext, type SlotOutcome } from '../slots/router';

/** What the session needs from the Voice_Coach. */
export interface CoachLike {
  startLesson(lessonId: string, item: string, paused: boolean): void;
  handleEffect(effect: LessonEffect, paused: boolean): void;
  ask(item: string, text: string, paused: boolean): void;
  /**
   * Optional. A checker could not see these features: the coach shows a caption and may speak it. Not a mistake, and it never changes the
   * lesson. A coach that does not implement it simply says nothing.
   */
  notifyUnseen?(item: string, unseen: readonly UnseenFeature[], paused: boolean): void;
  /** Optional. The lesson's own line for an item (`Item.prompt`): the coach shows it as a caption and may speak it. It never changes the lesson. */
  sayPrompt?(item: string, text: string, paused: boolean, slot?: string): void;
}

/** What the session needs from the Avatar. */
export interface AvatarLike {
  showResult(result: CheckResult): void;
  clearResult(): void;
  onGateEffect(effect: GateEffect, state: GateState): void;
}

/** A Checker bound to an App: it judges the frames of one attempt for one item. */
export interface CheckerBinding {
  readonly name: string;
  run(frames: readonly NormalisedFrame[], item: Item): CheckResult;
}

/** Binds a Checker with the function that finds its target for an item. Every call goes through `runChecker`. */
export function bindChecker<TTarget>(name: string, checker: Checker<TTarget>, targetFor: (item: Item) => TTarget): CheckerBinding {
  return { name, run: (frames, item) => runChecker(name, checker, frames, targetFor(item)) };
}

/** An Interpreter bound to an App. `create` makes a fresh host, once per lesson session (Req 12.5). */
export interface InterpreterBinding {
  create(): InterpreterHost<unknown>;
}

export function bindInterpreter<S>(name: string, interpreter: Interpreter<S>): InterpreterBinding {
  return { create: () => createHost(name, interpreter) as unknown as InterpreterHost<unknown> };
}

export interface SessionDeps {
  readonly manifest: LessonManifest;
  /** The gate's current state (the Tracker's runner). The session never decides Pause_Status itself. */
  readonly gateState: () => GateState;
  /** Same time base as the frame timestamps. Used only to time key presses. */
  readonly now: () => number;
  readonly coach: CoachLike;
  readonly avatar: AvatarLike;
  readonly checker?: CheckerBinding;
  readonly interpreter?: InterpreterBinding;
  /**
   * The App's stroke and transcript Checkers, as registered. Strokes, Done and Transcripts reach them through the slot
   * router only (Req 9.1). The Checker's target comes from `targetFor(item)`.
   */
  readonly strokeChecker?: SlotApp['strokeChecker'];
  readonly transcriptChecker?: SlotApp['transcriptChecker'];
  /** The App's rule that turns a validated App_Event into a Check_Result, or null when the event does not end an attempt. */
  readonly onAppEvent?: (event: AppEvent, item: Item | null, ctx?: StepContext) => CheckResult | null;
  /** The App's id, for the diagnostics about its own lines. Defaults to the manifest id. */
  readonly appId?: string;
  /** Optional. The App's line for a step (at its start, on a retry): said and captioned in place of the manifest text. Output only; see `promptText`. */
  readonly promptFor?: (item: Item, ctx: StepContext) => string | null;
  /** Optional. The App's line for an App_Event (what was read, a repeat of the prompt, a guide): said and captioned before the event's result. Output only. */
  readonly noticeFor?: (event: AppEvent, item: Item | null, ctx?: StepContext) => string | null;
  /**
   * Read-only observers: practice-test mode and the prompt tokens. Each hears of attempt starts, tracking loss, results and skips after the
   * lesson has taken them and returns nothing. An error in one is logged and reaches neither the lesson nor the other observers.
   */
  readonly observer?: AttemptObserver | readonly AttemptObserver[];
  /**
   * Optional. The App's free input. Each final Transcript is offered to it first; the free-input field asks it directly. An item it returns is
   * practised in a free-practice pass on the App's Interpreter, judged by `onAppEvent`, and never reaches the Lesson_Engine or the observers. Needs an Interpreter.
   */
  readonly freeInput?: FreeInput;
}

/** Where the learner is in an Item that has ordered steps. Text and numbers only. */
export interface StepView {
  /** 0-based index of the current step. */
  readonly index: number;
  readonly count: number;
  readonly slot: StepSlot;
  /** The progress line, for example "Letter 2 of 4: m". */
  readonly progress: string;
  /** The speech language a transcript step starts on, if the step names one. */
  readonly language: SpeechLanguage | null;
  /** The live-region text for the last step that was finished, and a counter that changes each time there is a new one. */
  readonly announce: string;
  readonly seq: number;
}

export interface SessionView {
  readonly lesson: LessonState;
  readonly currentItem: Item | null;
  readonly started: boolean;
  readonly paused: boolean;
  /** An attempt is waiting for its first frame or is collecting frames (Checker apps). */
  readonly attemptInProgress: boolean;
  /** A result is on screen. */
  readonly hasResult: boolean;
  readonly canStart: boolean;
  readonly notice: SessionNotice | null;
  /** The ordered steps of the current Item, or null (or absent) for an Item without steps. */
  readonly step?: StepView | null;
  /** What the App's Interpreter shows as on or off now (its `indicators`), or null when it shows none. Read only, for the live readout. */
  readonly indicators?: Readonly<Record<string, boolean>> | null;
  /** The free-practice pass, or null (or absent) when there is none. `currentItem` and `lesson` stay the lesson's own during a pass. */
  readonly free?: FreePracticeView | null;
  /** The last message from the free input, for the speech bubble and the live region, or null (or absent). */
  readonly freeMessage?: FreeInputMessage | null;
}

export interface SessionController {
  /** From the gate runner: a frame the gate delivered (only while Active). */
  onDeliver(frame: DeliveredFrame): void;
  /** From the gate runner: every effect except deliver. */
  onGateEffect(effect: GateEffect, state: GateState): void;
  /** Starts the lesson (voice lesson-start, Interpreter resumes). Called by `ready` for camera Apps, directly for non-camera Apps. */
  begin(): void;
  /** The learner presses Start for a Checker-based attempt. Ignored unless the gate is Active. */
  startAttempt(): void;
  /** Starts the current attempt again and clears the result. */
  retry(): void;
  /** A key press for the Interpreter, delivered with its timestamp in Active only (Req 12.8). `repeat` marks an auto-repeat of a key that is already down. */
  key(key: string, repeat?: boolean): void;
  /** A key let go (or a held key let up because the window lost focus), delivered with its timestamp in Active only. */
  keyUp(key: string): void;
  /** `dtSeconds` of time passed, for an App with a real-time work view. Delivered to the Interpreter in Active only, like a key. */
  tick(dtSeconds: number): void;
  /** Tells the Interpreter which item and support level are on the stage now (the `context` input). Sent by an App's work view when either changes. */
  context(reason: 'start' | 'retry' | 'support'): void;
  undo(): void;
  redo(): void;
  abandon(): void;
  /** A question from the text box. Needs no microphone (Req 20.9). */
  ask(text: string): void;
  /** A completed Stroke (touch or air-pen) for the App's Interpreter, if it has one (Req 4.6). */
  onStroke(stroke: Stroke): void;
  /**
   * The learner pressed Done with this attempt (Req 4.2). It is normalised and judged by the stroke Checker and/or
   * given to the Interpreter as the end of the attempt. Returns what the controls need to tell the learner.
   */
  onDone(attempt: readonly Stroke[]): Pick<SlotOutcome, 'notice' | 'ignored'>;
  /** The learner ended the attempt with a button that is not about strokes (a board screen's Check): the Interpreter gets the end of the attempt. */
  endAttempt(): Pick<SlotOutcome, 'notice' | 'ignored'>;
  /** A spoken or typed answer. It reaches the App's transcript Checker or Interpreter and nothing else (Req 9.1). */
  onTranscript(transcript: Transcript): Pick<SlotOutcome, 'ignored'> & Partial<Pick<SlotOutcome, 'notice'>>;
  /**
   * The on or off indicators the App's Interpreter shows now (its `indicators`), or null when the App has none or it throws (reported once). Read only: it is
   * for the live readout and never reaches a judgement.
   */
  indicators(): Readonly<Record<string, boolean>> | null;
  /** What the App's Interpreter commits now (its display JSON), or null when the App has no Interpreter or it throws. Read only. */
  committed(): JsonValue | null;
  /** The learner asked from the free-input field (explicit). Needs no microphone. Returns what happened, for the field's own text. */
  askFree(text: string): FreeAskOutcome;
  /** The learner leaves the free-practice pass: the board goes back to the lesson exactly as it was. Does nothing when there is no pass. */
  leaveFree(): void;
  view(): SessionView;
  subscribe(listener: () => void): () => void;
}

/**
 * Connects the gate, attempt collector, Checker, Interpreter host, Lesson_Engine, Avatar and
 * Voice_Coach for one lesson session. It makes no judgement itself: the Checker or the App's event
 * rule produces every Check_Result, and the engine applies it. A result is only accepted while the
 * gate is Active, so Calibrating and Paused never change the lesson (Req 3.4, 7.4, 7.5).
 */
export function createSessionController(deps: SessionDeps): SessionController {
  const { manifest, coach, avatar } = deps;
  let lesson: LessonSession = createSession(manifest);
  let collector: CollectorState = IDLE_COLLECTOR;
  let armed = false; // Start pressed; the attempt begins with the next delivered frame
  let needResume = false; // the gate resumed; the collector restarts with the next delivered frame
  let started = false;
  let hasResult = false;
  let unseenNoticed = false; // the "could not see" notice goes out once per attempt
  let notice: SessionNotice | null = null;
  // Ordered steps (G1): the index of the step of the current Item, and the text for the live region when a step is finished.
  let stepState: StepState = INITIAL_STEP_STATE;
  let stepSeq = 0;
  let stepAnnounce = '';
  let stepGlow = false; // a success glow for a finished step is on screen; the next stroke clears it
  const stepNoun = manifest.stepNoun ?? DEFAULT_STEP_NOUN;
  let host: InterpreterHost<unknown> | null = deps.interpreter ? deps.interpreter.create() : null; // a new host per session
  // The free-practice pass. `saved` is the lesson's Interpreter host from before the pass; it is put back, as it was, when the pass ends.
  let free: FreeState = FREE_IDLE;
  let saved: InterpreterHost<unknown> | null = null;
  let freeMessage: FreeInputMessage | null = null;
  let freeSeq = 0;
  const listeners = new Set<() => void>();

  const gate = (): GateState => deps.gateState();
  const active = (): boolean => gate().phase === 'Active';
  const paused = (): boolean => pauseStatus(gate()) === 'Paused';
  const currentItem = (): Item | null => manifest.items.find((i) => i.id === lesson.state.currentItem) ?? null;
  const stepsOf = (): readonly ItemStep[] | null => {
    const steps = currentItem()?.steps;
    return steps !== undefined && steps.length > 0 ? steps : null;
  };
  const notify = (): void => listeners.forEach((l) => l());
  // Observers never reach the lesson: each is called after the lesson has acted, on its own, and a failure is only a diagnostic (Req 21.5).
  const observers: readonly AttemptObserver[] = deps.observer === undefined ? [] : Array.isArray(deps.observer) ? deps.observer : [deps.observer as AttemptObserver];
  const observe = (call: (o: AttemptObserver) => void): void => {
    for (const o of observers) {
      try {
        call(o);
      } catch (error) {
        diagnostic('session', 'observer', `threw an error: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  };
  const observeStart = (): void => {
    const item = lesson.state.currentItem;
    if (item !== null) observe((o) => o.attemptStarted(item, deps.now()));
  };
  const windowFor = (item: Item): number => item.attemptWindowMs ?? DEFAULT_ATTEMPT_WINDOW_MS;

  // The Interpreter is suspended until the gate is Active (Calibrating) and after loss (Paused).
  if (host && !active()) host = hostStep(host, { kind: 'suspend' }).host;

  // The lesson's own line for an item (`Item.prompt`) is said once when the item becomes the current one, and again on a retry. It is output only.
  // The line of a step (`ItemStep.prompt`) is said when the learner reaches the step.
  let promptedItem: string | null = null;
  let promptedStep: string | null = null;
  let indicatorsReported = false;
  const appId = deps.appId ?? manifest.id;
  /** What a hook is told about the step the learner is on, with the current support level; null for an Item without steps. */
  const stepCtx = (): StepContext | null => stepContext(currentItem(), stepState, lesson.state, manifest.supportLevels[lesson.state.supportLevel]);
  function promptStep(): void {
    const item = currentItem();
    const steps = stepsOf();
    if (!started || item === null || steps === null) return;
    const at = Math.min(stepState.step, steps.length - 1);
    const key = `${item.id}#${at}`;
    if (key === promptedStep) return;
    promptedStep = key;
    const fallback = steps[at]?.prompt;
    const ctx = stepCtx();
    const text = ctx === null ? fallback : promptText(deps.promptFor, appId, item, ctx, fallback);
    if (text !== undefined) coach.sayPrompt?.(item.id, text, paused());
  }
  function promptCurrent(): void {
    const id = lesson.state.currentItem;
    if (!started || id === null) return;
    if (id !== promptedItem) {
      promptedItem = id;
      const item = currentItem();
      // An App that words its own step lines has them stand in for the Item's line, so the start of an Item is not said twice.
      const stepsWordedByApp = deps.promptFor !== undefined && stepsOf() !== null;
      if (item?.prompt !== undefined && !stepsWordedByApp) coach.sayPrompt?.(item.id, item.prompt, paused());
    }
    promptStep();
  }

  // What the App says for an App_Event, before its result: output only, through the coach's caption and voice, in its own cooldown slot.
  function sayNotice(event: AppEvent): void {
    if (deps.noticeFor === undefined) return;
    const item = currentItem();
    if (item === null) return;
    const text = noticeText(deps.noticeFor, appId, event, item, stepCtx() ?? undefined);
    if (text !== null) coach.sayPrompt?.(item.id, text, paused(), 'notice');
  }

  // ---- The free-practice pass. Its results go to the stage and the coach only: never to apply(), dispatchResult() or the observers. ----
  const inPass = (): boolean => free.kind === 'pass';
  function runFree(event: FreeEvent): boolean {
    const out = freeStep(free, event);
    free = out.state;
    for (const effect of out.effects) applyFreeEffect(effect);
    return out.consumed;
  }
  /** Gives the free item to the Interpreter as the S4 context input, at the most-support level, so the board starts at the item's start. Works while Suspended too. */
  function deliverContext(item: Item, reason: 'start' | 'retry'): void {
    if (!host) return;
    const phase = host.phase;
    const input: InterpreterInput = { kind: 'context', t: deps.now(), itemId: item.id, target: item.target ?? {}, supportLevel: manifest.supportLevels[0] ?? '', reason };
    const out = hostStep(phase === 'Suspended' ? { ...host, phase: 'Idle' } : host, input);
    host = phase === 'Suspended' ? { ...out.host, phase: 'Suspended' } : out.host;
    handleFreeEvents(out.events);
  }
  /** Puts the lesson's Interpreter state back, with no gesture in progress, in the phase the gate is in now. */
  function restoreHost(): void {
    if (saved === null || host === null) return;
    const suspendedNow = host.phase === 'Suspended';
    // Suspending the saved host drops any gesture it had in progress; resuming it again matches the gate as it is now.
    const quiet = hostStep(saved, { kind: 'suspend' }).host;
    host = suspendedNow ? quiet : hostStep(quiet, { kind: 'resume' }).host;
    saved = null;
  }
  function applyFreeEffect(effect: FreeEffect): void {
    switch (effect.kind) {
      case 'enter':
        // The lesson's attempt (collector, Start) is left exactly as it is; only the Interpreter host is swapped, and it is put back on leave.
        saved = host;
        deliverContext(effect.item, 'start');
        return;
      case 'switch':
        deliverContext(effect.item, 'start');
        return;
      case 'restore':
        restoreHost();
        return;
      case 'message':
        freeSeq += 1;
        freeMessage = { text: effect.text, seq: freeSeq };
        coach.sayPrompt?.(lesson.state.currentItem ?? '', effect.text, paused(), 'notice');
        return;
      case 'show-result':
        avatar.showResult(effect.result);
        if (effect.text !== null && free.kind === 'pass') coach.sayPrompt?.(free.view.item.id, effect.text, paused(), 'notice');
        return;
      case 'clear-result':
        avatar.clearResult();
        return;
    }
  }
  /** Events of the free item: the App's notice, then its rule. A throw in either is reported and counts as `uncertain`. Results only while the gate is Active. */
  function handleFreeEvents(events: readonly AppEvent[]): void {
    for (const event of events) {
      if (free.kind !== 'pass') return;
      const item = free.view.item;
      let note: string | null = null;
      if (deps.noticeFor !== undefined) note = noticeText(deps.noticeFor, appId, event, item, undefined);
      let result: CheckResult | null = null;
      try {
        result = deps.onAppEvent?.(event, item, undefined) ?? null;
      } catch (error) {
        diagnostic('onAppEvent', appId, `threw for a free-practice item: ${error instanceof Error ? error.message : String(error)}`);
        result = { status: 'uncertain' };
      }
      if (result === null) {
        if (note !== null) coach.sayPrompt?.(item.id, note, paused(), 'notice');
        continue;
      }
      if (!active()) continue; // never judged outside Active, as in the lesson
      const text = note ?? (result.status === 'mistake' ? result.mistake.hint : null);
      runFree({ kind: 'result', result, text });
    }
  }
  /** Asks the App's free input. A throw or a bad answer is reported and becomes a plain message. `null` when the App has no free input or no Interpreter. */
  function resolveFree(req: FreeInputRequest): ReturnType<typeof readFreeInputResult> | 'unavailable' {
    if (deps.freeInput === undefined) return 'unavailable';
    if (host === null) {
      diagnostic('freeInput', appId, 'the App has a free input but no Interpreter, so nothing can be practised');
      return 'unavailable';
    }
    let raw: unknown;
    try {
      raw = deps.freeInput.resolve(req);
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
  // Each App_Event is worded, then turned into a result by the App's rule, in order.
  function handleAppEvents(events: readonly AppEvent[]): void {
    if (inPass()) {
      handleFreeEvents(events);
      return;
    }
    for (const event of events) {
      sayNotice(event);
      const result = deps.onAppEvent?.(event, currentItem(), stepCtx() ?? undefined);
      if (!result) continue;
      // An Item with a step that takes a result from an App_Event goes through the step reducer, as the result of that slot; any other Item is judged as before.
      if (stepsTakeEvent()) routeResult(result, 'event');
      else dispatchResult(result);
    }
  }

  function apply(action: Action): void {
    const before = lesson.state.currentItem;
    const out = stepSession(lesson, action, manifest);
    lesson = out.session;
    if (lesson.state.currentItem !== before) stepState = INITIAL_STEP_STATE; // a new item starts at its first step
    notice = out.notice ?? null;
    for (const effect of out.effects) coach.handleEffect(effect, paused());
    promptCurrent();
  }

  function dispatchResult(result: CheckResult): void {
    const item = lesson.state.currentItem;
    if (!active() || item === null) return; // never judged outside Active
    avatar.showResult(result);
    hasResult = true;
    // A result that counts (correct or a mistake) ends the attempt, whichever input it came from: a spoken answer must not leave a signing attempt open to
    // produce a second result for the same item or the next one. An uncertain result changes nothing, so an attempt in progress carries on.
    if (result.status !== 'uncertain') resetAttempt();
    apply({ type: 'result', item, result });
    observe((o) => o.result(item, { verdict: result.status, mistakeCode: result.status === 'mistake' ? result.mistake.code : '' }, deps.now()));
    // An uncertain result that says what could not be seen: tell the learner once per attempt. The engine ignored it above (no attempt,
    // no mistake, no support change), and this notice is output only: it never feeds back into a judgement.
    if (result.status === 'uncertain' && result.unseen !== undefined && result.unseen.length > 0 && !unseenNoticed) {
      unseenNoticed = true;
      coach.notifyUnseen?.(item, result.unseen, paused());
    }
    notify();
  }

  function resetAttempt(): void {
    unseenNoticed = false;
    collector = IDLE_COLLECTOR;
    armed = false;
    needResume = false;
  }

  function resetGesture(): void {
    if (host && host.phase !== 'Suspended') host = hostStep(hostStep(host, { kind: 'suspend' }).host, { kind: 'resume' }).host;
  }

  // Strokes, Done and Transcripts go through the slot router. The router checks the gate and the slot, calls the Checker or
  // the Interpreter through the same guards as frames, and returns what to apply. Only a Check_Result, or an App_Event
  // turned into one by the App's rule, can change the lesson (Req 9.1, 9.4).
  const slotApp: SlotApp = {
    id: manifest.id,
    ...(deps.strokeChecker ? { strokeChecker: deps.strokeChecker } : {}),
    ...(deps.transcriptChecker ? { transcriptChecker: deps.transcriptChecker } : {}),
  };
  const slotContext = (): SlotContext => ({ app: slotApp, phase: gate().phase, host, item: currentItem(), step: stepCtx() });
  // A result from a Checker. With ordered steps a `correct` that is not on the last step moves to the next step and is not sent on to the
  // Lesson_Engine; anything else goes the usual way (G1). The reducer only decides where a result goes: it judges nothing.
  function routeResult(result: CheckResult, from?: StepSlot): void {
    const steps = stepsOf();
    const slots = stepSlots(currentItem());
    if (steps === null || slots === null) {
      dispatchResult(result);
      return;
    }
    const at = Math.min(stepState.step, slots.length - 1);
    const before = lesson.state.currentItem;
    const r = reduceStep(stepState, { kind: 'result', status: result.status, slot: from ?? (slots[at] as StepSlot) }, slots, stepRules(currentItem()));
    stepState = r.state;
    if (r.forward) {
      // A result that ends the attempt starts the Item again from its first step. That step's line is said when the learner retries or the
      // next item starts, not straight after the feedback.
      const item = currentItem();
      if (item !== null && r.state.step === 0) promptedStep = `${item.id}#0`;
      dispatchResult(result); // the engine takes it (and may pass the Item and move on, which starts the next Item at its first step)
      // A step that commits its own result and goes on: tell the learner which step is done and say the next step's line, if the Item did not change.
      if (r.advanced && lesson.state.currentItem === before) {
        stepSeq += 1;
        stepAnnounce = stepDoneText(steps, at, stepNoun);
        promptStep();
        notify();
      }
    } else if (r.advanced) {
      avatar.showResult(result);
      stepGlow = true;
      stepSeq += 1;
      stepAnnounce = stepDoneText(steps, at, stepNoun);
      promptStep();
    }
  }
  /** True when a step of the current Item takes a result made from an App_Event. */
  function stepsTakeEvent(): boolean {
    const item = currentItem();
    return item?.steps?.some((st) => st.slot === 'event' || st.accepts?.includes('event') === true) === true;
  }
  // A key or a key-up for the Interpreter. The events it gives go through the App's rule exactly as the events of a frame do.
  function deliverKey(input: Extract<InterpreterInput, { kind: 'key' | 'key-up' | 'tick' }>): void {
    if (!host) return;
    const out = hostStep(host, input);
    host = out.host;
    handleAppEvents(out.events);
    notify();
  }
  function applyOutcome(out: SlotOutcome): void {
    host = out.host;
    // A Checker judges the lesson's item, so during a free-practice pass its result is not used.
    if (out.result && !inPass()) routeResult(out.result);
    handleAppEvents(out.events);
    notify();
  }

  function stepViewNow(): StepView | null {
    const steps = stepsOf();
    if (steps === null) return null;
    const index = Math.min(stepState.step, steps.length - 1);
    const current = steps[index] as ItemStep;
    return {
      index,
      count: steps.length,
      slot: current.slot,
      progress: stepProgressText(steps, index, stepNoun),
      language: current.language ?? null,
      announce: stepAnnounce,
      seq: stepSeq,
    };
  }

  const controller: SessionController = {
    onStroke(stroke) {
      if (stepGlow) {
        stepGlow = false;
        avatar.clearResult();
      }
      applyOutcome(deliverStroke(slotContext(), stroke, deps.now()));
    },

    onDone(attempt) {
      const out = deliverDone(slotContext(), attempt, deps.now());
      applyOutcome(out);
      return { notice: out.notice, ignored: out.ignored };
    },

    endAttempt() {
      const out = deliverAttemptEnd(slotContext(), deps.now());
      applyOutcome(out);
      return { notice: out.notice, ignored: out.ignored };
    },

    onTranscript(transcript) {
      // The free input hears every final Transcript first (not explicit). Text it does not recognise goes on to the lesson as before, outside a pass.
      if (deps.freeInput !== undefined && started && active()) {
        const r = resolveFree({ text: transcript.text, source: transcript.source, explicit: false });
        if (r !== 'unavailable' && r !== null && runFree({ kind: 'resolved', result: r, fromTranscript: true })) {
          notify();
          return { ignored: null };
        }
      }
      if (inPass()) return { ignored: 'no-slot' }; // the lesson is not the current work during a pass
      const out = deliverTranscript(slotContext(), transcript);
      applyOutcome(out);
      return out.notice === null ? { ignored: out.ignored } : { notice: out.notice, ignored: out.ignored };
    },

    onDeliver(frame) {
      if (!active()) return;
      const { raw, normalised } = frame;
      if (deps.checker && !inPass()) {
        const item = currentItem();
        if (item) {
          const cfg = { windowMs: windowFor(item) };
          if (armed) {
            collector = collectorStep(IDLE_COLLECTOR, { kind: 'start', t: raw.t }, cfg).state;
            armed = false;
          }
          if (needResume && collector.phase === 'paused') {
            collector = collectorStep(collector, { kind: 'resume', t: raw.t }, cfg).state;
          }
          needResume = false;
          if (collector.phase === 'collecting') {
            const out = collectorStep(collector, { kind: 'frame', t: raw.t, frame: normalised }, cfg);
            collector = out.state;
            if (out.complete) dispatchResult(deps.checker.run(out.complete, item));
          }
        }
      }
      if (host && (deps.onAppEvent || deps.noticeFor)) {
        const out = hostStep(host, { kind: 'frame', t: raw.t, normalised, raw });
        host = out.host;
        handleAppEvents(out.events);
      } else if (host) {
        host = hostStep(host, { kind: 'frame', t: raw.t, normalised, raw }).host;
      }
      notify();
    },

    onGateEffect(effect, state) {
      avatar.onGateEffect(effect, state);
      switch (effect.type) {
        case 'ready':
          controller.begin();
          break;
        case 'pause':
          // Clear attempt buffers and reset the Interpreter gesture, with no event (Req 7.6, 12.11).
          collector = collectorStep(collector, { kind: 'pause' }, { windowMs: DEFAULT_ATTEMPT_WINDOW_MS }).state;
          if (host) host = hostStep(host, { kind: 'suspend' }).host;
          // A free-practice pass writes nothing to the practice log, so its tracking loss is not reported to the observers either.
          if (!inPass()) observe((o) => o.trackingLoss(deps.now()));
          break;
        case 'resume':
          needResume = collector.phase === 'paused';
          if (host) host = hostStep(host, { kind: 'resume' }).host;
          break;
        default:
          break;
      }
      notify();
    },

    begin() {
      if (started) return;
      started = true;
      if (host && active()) host = hostStep(host, { kind: 'resume' }).host;
      coach.startLesson(manifest.id, lesson.state.currentItem ?? '', paused());
      promptCurrent();
      observeStart();
      notify();
    },

    startAttempt() {
      if (!deps.checker || !active() || !started || lesson.state.currentItem === null || collector.phase === 'collecting') return;
      avatar.clearResult();
      hasResult = false;
      unseenNoticed = false;
      armed = true;
      observeStart();
      notify();
    },

    retry() {
      if (!active() || !started) return;
      if (free.kind === 'pass') {
        // A retry in a pass starts the free item again from its start, with no limit and no penalty. The lesson is not touched.
        avatar.clearResult();
        free = { kind: 'pass', view: { ...free.view, phase: 'practising', lastStatus: null, lastText: null } };
        deliverContext(free.view.item, 'retry');
        notify();
        return;
      }
      avatar.clearResult();
      hasResult = false;
      resetAttempt();
      stepState = INITIAL_STEP_STATE; // a retry starts the Item again from its first step
      stepGlow = false;
      promptedItem = null; // asked again: a retry repeats the lesson's line
      promptedStep = null;
      promptCurrent();
      if (deps.checker && lesson.state.currentItem !== null) armed = true;
      resetGesture();
      observeStart();
      notify();
    },

    key(key, repeat = false) {
      if (!host || !active()) return;
      deliverKey({ kind: 'key', t: deps.now(), key, ...(repeat ? { repeat: true as const } : {}) });
    },

    keyUp(key) {
      if (!host || !active()) return;
      deliverKey({ kind: 'key-up', t: deps.now(), key });
    },

    tick(dtSeconds) {
      if (!host || !active() || !Number.isFinite(dtSeconds)) return;
      deliverKey({ kind: 'tick', t: deps.now(), dt: Math.max(0, dtSeconds) });
    },

    context(reason) {
      const item = currentItem();
      if (!host || item === null) return;
      const input: InterpreterInput = { kind: 'context', t: deps.now(), itemId: item.id, target: item.target ?? {}, supportLevel: manifest.supportLevels[lesson.state.supportLevel] ?? manifest.supportLevels[0] ?? '', reason };
      const out = hostStep(host.phase === 'Suspended' ? { ...host, phase: 'Idle' } : host, input);
      host = host.phase === 'Suspended' ? { ...out.host, phase: 'Suspended' } : out.host;
      handleAppEvents(out.events);
      notify();
    },

    indicators() {
      const it = host?.interpreter;
      if (!host || !it?.indicators) return null;
      try {
        const states = it.indicators(host.state);
        return typeof states === 'object' && states !== null ? states : null;
      } catch (error) {
        if (!indicatorsReported) {
          indicatorsReported = true;
          diagnostic('indicators', appId, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
        }
        return null;
      }
    },

    undo() {
      if (inPass()) return; // the lesson's own actions wait until the learner leaves the free-practice pass
      apply({ type: 'undo' });
      resetAttempt();
      avatar.clearResult();
      hasResult = false;
      notify();
    },

    redo() {
      if (inPass()) return; // the lesson's own actions wait until the learner leaves the free-practice pass
      apply({ type: 'redo' });
      resetAttempt();
      avatar.clearResult();
      hasResult = false;
      notify();
    },

    abandon() {
      const item = lesson.state.currentItem;
      if (item === null || inPass()) return;
      apply({ type: 'abandon', item });
      stepState = INITIAL_STEP_STATE;
      observe((o) => o.itemAbandoned?.(item, deps.now()));
      resetAttempt();
      avatar.clearResult();
      hasResult = false;
      notify();
    },

    ask(text) {
      coach.ask(lesson.state.currentItem ?? '', text, paused());
    },

    askFree(text) {
      if (deps.freeInput === undefined || host === null) return 'unavailable';
      if (!started || !active()) return 'gate';
      const r = resolveFree({ text, source: 'typed', explicit: true });
      if (r === 'unavailable' || r === null) return 'unavailable';
      runFree({ kind: 'resolved', result: r, fromTranscript: false });
      notify();
      return r.kind === 'item' ? 'started' : r.kind === 'message' ? 'message' : 'ignored';
    },

    leaveFree() {
      if (!runFree({ kind: 'leave' })) return;
      notify();
    },

    committed() {
      if (!host) return null;
      try {
        return host.interpreter.committed(host.state);
      } catch (error) {
        diagnostic('interpreter', host.name, `threw in committed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    },

    view() {
      return {
        lesson: lesson.state,
        currentItem: currentItem(),
        started,
        paused: paused(),
        attemptInProgress: armed || collector.phase === 'collecting' || collector.phase === 'paused',
        hasResult,
        canStart: deps.checker !== undefined && active() && started && lesson.state.currentItem !== null && !(armed || collector.phase === 'collecting'),
        notice,
        step: stepViewNow(),
        indicators: controller.indicators(),
        free: free.kind === 'pass' ? free.view : null,
        freeMessage,
      };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return controller;
}
