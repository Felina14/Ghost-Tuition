import { describe, expect, it } from 'vitest';
import { holdInterpreter } from '../../tests/fixtures/holdInterpreter';
import { CALIBRATION_HOLD_DURATION_MS, LOSS_DEBOUNCE_WINDOW_MS, RESUME_HOLD_DURATION_MS } from '../constants';
import type { GateEffect, GateState } from '../gate/gate';
import type { LessonEffect } from '../lesson/engine';
import { createGateRunner } from '../tracker/runner';
import type { LandmarkFrame, NormalisedFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { AppEvent, Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { bindChecker, bindInterpreter, createSessionController, type CheckerBinding, type InterpreterBinding } from './controller';
import { lessonControlsModel } from './controls';

// ---- Harness: fake tracker input, fixture checker, recording fakes ----------------------------

const REQUIRED: RequiredPartName[] = ['leftShoulder', 'rightShoulder'];
const WINDOW = 400;

function manifestOf(): LessonManifest {
  const items: Item[] = ['a', 'b'].map((id) => ({ id, label: id, recording: `r/${id}.json`, attemptWindowMs: WINDOW, pass: { consecutiveCorrect: 2 } }));
  return { id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full', 'none'], items, levels: [{ id: 'L1', items: ['a', 'b'] }] };
}

const parts = (d: boolean): Record<RequiredPartName, PartStatus> => ({
  leftShoulder: { detected: d, confidence: d ? 0.9 : 0 }, rightShoulder: { detected: d, confidence: d ? 0.9 : 0 },
  head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 },
});
/** x is the first pose landmark. Normalised x is (x - 0.5) / 0.2: 0.7 gives +1 and 0.3 gives -1. */
function raw(t: number, x = 0.7, good = true): LandmarkFrame {
  const pose = Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.4 : i === 12 ? 0.6 : i === 0 ? x : 0.5, y: 0.5, z: 0, visibility: 0.9 }));
  return { t, aspect: 1, confidence: good ? 0.9 : 0, lowConfidence: !good, parts: parts(good), ...(good ? { pose } : {}) };
}

/** Correct when the frames' mean first-landmark x is above 0, a mistake naming the left hand otherwise. */
function fixtureChecker(calls: { count: number; firstT: number[]; sizes: number[] }): Checker<null> {
  return {
    check(frames: readonly NormalisedFrame[]): CheckResult {
      calls.count++;
      calls.sizes.push(frames.length);
      const first = frames[0];
      if (first) calls.firstT.push(first.t);
      const mean = frames.reduce((s, f) => s + (f.mode === 'body' ? (f.pose[0]?.x ?? 0) : 0), 0) / Math.max(1, frames.length);
      return mean > 0 ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'low', bodyPart: 'left hand', expected: 'high', actual: 'low', hint: 'raise it' } };
    },
  };
}

function harness(opts: { checker?: boolean; interpreter?: InterpreterBinding; onAppEvent?: (e: AppEvent) => CheckResult | null } = {}) {
  const log = {
    coachCalls: [] as string[],
    coachEffects: [] as LessonEffect[],
    asked: [] as { item: string; text: string; paused: boolean }[],
    shown: [] as string[],
    avatarEffects: [] as GateEffect[],
    cleared: 0,
    gateEffects: [] as GateEffect[],
  };
  const checks = { count: 0, firstT: [] as number[], sizes: [] as number[] };
  let clock = 0;
  const m = manifestOf();
  // eslint-free forward reference: the runner calls the controller, the controller reads the runner.
  let controller!: ReturnType<typeof createSessionController>;
  const runner = createGateRunner({
    mode: 'body',
    onDeliver: (f) => controller.onDeliver(f),
    onEffect: (e, s) => {
      log.gateEffects.push(e);
      controller.onGateEffect(e, s);
    },
  });
  const checker: CheckerBinding | undefined = opts.checker === false ? undefined : bindChecker('fixture', fixtureChecker(checks), () => null);
  controller = createSessionController({
    manifest: m,
    gateState: () => runner.state(),
    now: () => clock,
    coach: {
      startLesson: (id, item, paused) => void log.coachCalls.push(`lesson-start:${id}:${item}:${paused}`),
      handleEffect: (e, paused) => void (log.coachEffects.push(e), log.coachCalls.push(`${e.type}:${paused}`)),
      ask: (item, text, paused) => void log.asked.push({ item, text, paused }),
    },
    avatar: {
      showResult: (r) => void log.shown.push(r.status),
      clearResult: () => void log.cleared++,
      onGateEffect: (e: GateEffect, _s: GateState) => void log.avatarEffects.push(e),
    },
    ...(checker ? { checker } : {}),
    ...(opts.interpreter ? { interpreter: opts.interpreter } : {}),
    ...(opts.onAppEvent ? { onAppEvent: opts.onAppEvent } : {}),
  });
  const send = (f: LandmarkFrame): void => {
    clock = f.t;
    runner.frame(f);
  };
  /** Frames every 50 ms from t0 to t1 inclusive. */
  const run = (t0: number, t1: number, x = 0.7, good = true): void => {
    for (let t = t0; t <= t1; t += 50) send(raw(t, x, good));
  };
  runner.dispatch({ kind: 'launch', needsTracking: true, required: REQUIRED, nonCameraPath: false });
  runner.dispatch({ kind: 'cameraGranted' });
  const calibrate = (): void => run(0, CALIBRATION_HOLD_DURATION_MS);
  return { controller, runner, log, checks, send, run, calibrate, setClock: (t: number) => void (clock = t), manifest: m };
}

// ---- 18.3 Integration -------------------------------------------------------------------------

describe('Lesson session: calibrate, attempt, pause on loss, resume', () => {
  it('accepts no attempts or keys while Calibrating, then starts the lesson when calibration completes', () => {
    const h = harness();
    expect(h.runner.state().phase).toBe('Calibrating');
    h.controller.startAttempt();
    h.controller.key('Enter');
    expect(h.controller.view()).toMatchObject({ started: false, canStart: false, attemptInProgress: false });
    h.run(0, CALIBRATION_HOLD_DURATION_MS - 50);
    expect(h.checks.count).toBe(0);
    h.send(raw(CALIBRATION_HOLD_DURATION_MS));
    expect(h.runner.state().phase).toBe('Active');
    expect(h.log.coachCalls).toEqual(['lesson-start:demo:a:false']);
    expect(h.controller.view()).toMatchObject({ started: true, canStart: true });
    expect(h.checks.count).toBe(0);
  });

  it('runs an attempt: the Start press arms it, the window fills, the Checker judges once, the engine, voice and avatar get the result', () => {
    const h = harness();
    h.calibrate();
    h.controller.startAttempt();
    expect(h.controller.view()).toMatchObject({ attemptInProgress: true, canStart: false });
    h.run(1050, 1050 + WINDOW - 50);
    expect(h.checks.count).toBe(0); // never judged mid-window
    h.send(raw(1050 + WINDOW));
    expect(h.checks.count).toBe(1);
    expect(h.checks.sizes[0]).toBeGreaterThanOrEqual(8); // sampled at 20 Hz
    const v = h.controller.view();
    expect(v.lesson.items['a']).toMatchObject({ attempts: 1, streak: 1 });
    expect(h.log.shown).toEqual(['correct']);
    expect(h.log.coachCalls).toContain('success:false');
    expect(v).toMatchObject({ attemptInProgress: false, hasResult: true, canStart: true });
  });

  it('a mistake reaches the engine, the coach and the avatar with the named part', () => {
    const h = harness();
    h.calibrate();
    h.controller.startAttempt();
    h.run(1050, 1050 + WINDOW, 0.3);
    expect(h.log.shown).toEqual(['mistake']);
    expect(h.controller.view().lesson.items['a']).toMatchObject({ attempts: 1, mistakes: 1, mistakeCodes: ['low'] });
    expect(h.log.coachEffects.find((e) => e.type === 'mistake')).toMatchObject({ item: 'a', mistake: { bodyPart: 'left hand', code: 'low' } });
  });

  it('loss pauses: no result, engine and voice untouched; resume restarts the attempt from scratch', () => {
    const h = harness();
    h.calibrate();
    h.controller.startAttempt();
    h.run(1050, 1200); // part of the window
    const before = h.controller.view().lesson;
    const voiceBefore = h.log.coachCalls.length;
    // The learner steps out of view for longer than the debounce window.
    const lostFrom = 1250;
    h.run(lostFrom, lostFrom + LOSS_DEBOUNCE_WINDOW_MS + 150, 0.7, false);
    expect(h.runner.state().phase).toBe('Paused');
    expect(h.log.gateEffects.some((e) => e.type === 'pause')).toBe(true);
    expect(h.log.avatarEffects.some((e) => e.type === 'pause')).toBe(true);
    expect(h.controller.view()).toMatchObject({ paused: true, canStart: false });
    // Still lost for a long time, then a "good" frame run that is too short to resume.
    h.run(2000, 2000 + 2000, 0.7, false);
    expect(h.checks.count).toBe(0);
    expect(h.controller.view().lesson).toBe(before); // the same snapshot: nothing changed during the pause
    expect(h.log.coachCalls.length).toBe(voiceBefore);
    // Back in view for the resume hold.
    const backAt = 5000;
    h.run(backAt, backAt + RESUME_HOLD_DURATION_MS);
    expect(h.runner.state().phase).toBe('Active');
    expect(h.log.gateEffects.some((e) => e.type === 'resume')).toBe(true);
    expect(h.controller.view().lesson).toBe(before);
    // The attempt restarts: it needs a whole new window, and the Checker sees only frames after the resume.
    const resumedAt = backAt + RESUME_HOLD_DURATION_MS;
    h.run(resumedAt + 50, resumedAt + 50 + WINDOW - 50);
    expect(h.checks.count).toBe(0);
    h.send(raw(resumedAt + 50 + WINDOW));
    expect(h.checks.count).toBe(1);
    expect(h.checks.firstT[0]).toBeGreaterThan(resumedAt);
    expect(h.controller.view().lesson.items['a']).toMatchObject({ attempts: 1 });
  });

  it('low-confidence frames, however long, never judge: only the pause happens', () => {
    const h = harness();
    h.calibrate();
    h.controller.startAttempt();
    h.run(1050, 1100);
    h.run(1150, 9000, 0.7, false);
    expect(h.checks.count).toBe(0);
    expect(h.log.shown).toEqual([]);
    expect(h.controller.view().lesson.items['a']).toMatchObject({ attempts: 0, mistakes: 0 });
  });

  it('Start is ignored while Paused, and while an attempt is already running', () => {
    const h = harness();
    h.calibrate();
    h.controller.startAttempt();
    h.run(1050, 1100);
    h.controller.startAttempt(); // already collecting
    h.run(1150, 1150 + WINDOW);
    expect(h.checks.count).toBe(1);
    h.run(1600, 3000, 0.7, false);
    expect(h.runner.state().phase).toBe('Paused');
    h.controller.startAttempt();
    expect(h.controller.view().attemptInProgress).toBe(false);
  });

  it('retry clears the result and starts a new attempt; undo and redo restore snapshots and report empty history', () => {
    const h = harness();
    h.calibrate();
    h.controller.undo();
    expect(h.controller.view().notice).toBe('Nothing to undo');
    h.controller.redo();
    expect(h.controller.view().notice).toBe('Nothing to redo');
    h.controller.startAttempt();
    h.run(1050, 1050 + WINDOW, 0.3);
    expect(h.controller.view().lesson.items['a']?.attempts).toBe(1);
    h.controller.retry();
    expect(h.controller.view()).toMatchObject({ hasResult: false, attemptInProgress: true });
    h.controller.undo();
    expect(h.controller.view().lesson.items['a']?.attempts).toBe(0);
    expect(h.controller.view().notice).toBeNull();
    h.controller.redo();
    expect(h.controller.view().lesson.items['a']?.attempts).toBe(1);
    expect(h.controller.view().attemptInProgress).toBe(false);
  });

  it('an uncertain result is shown but changes nothing in the lesson', () => {
    const calls = { count: 0, firstT: [] as number[], sizes: [] as number[] };
    const h = harness();
    // Use a checker that is never sure.
    const unsure = bindChecker('unsure', { check: (): CheckResult => (calls.count++, { status: 'uncertain' }) }, () => null);
    const c = createSessionController({ manifest: h.manifest, gateState: () => h.runner.state(), now: () => 0, coach: { startLesson() {}, handleEffect() {}, ask() {} }, avatar: { showResult: (r) => h.log.shown.push(r.status), clearResult() {}, onGateEffect() {} }, checker: unsure });
    c.begin();
    h.calibrate();
    const before = c.view().lesson;
    c.startAttempt();
    // Frames must reach this second controller too: deliver them by hand through the same gate.
    for (let t = 1050; t <= 1050 + WINDOW; t += 50) {
      const f = raw(t);
      h.send(f);
      c.onDeliver({ raw: f, normalised: { mode: 'body', t, confidence: 1, pose: [{ x: 1, y: 0, z: 0 }] } });
    }
    expect(calls.count).toBe(1);
    expect(h.log.shown).toContain('uncertain');
    expect(c.view().lesson).toBe(before);
  });

  it('questions go to the coach with the current item and the paused flag, with no microphone involved', () => {
    const h = harness();
    h.calibrate();
    h.controller.ask('what next?');
    expect(h.log.asked).toEqual([{ item: 'a', text: 'what next?', paused: false }]);
    h.run(1050, 3000, 0.7, false);
    h.controller.ask('still there?');
    expect(h.log.asked[1]).toMatchObject({ paused: true });
  });

  it('passing items moves on to the next item, and subscribers are told about every change', () => {
    const h = harness();
    let notified = 0;
    const off = h.controller.subscribe(() => void notified++);
    h.calibrate();
    let t = 1050;
    for (let k = 0; k < 2; k++) {
      h.controller.startAttempt();
      h.run(t, t + WINDOW);
      t += WINDOW + 100;
    }
    expect(h.controller.view().lesson.items['a']?.passed).toBe(true);
    expect(h.controller.view().currentItem?.id).toBe('b');
    expect(notified).toBeGreaterThan(0);
    off();
    const n = notified;
    h.controller.ask('x');
    h.controller.retry();
    expect(notified).toBe(n);
  });
});

describe('Lesson session with an Interpreter', () => {
  const onEvent = (e: AppEvent): CheckResult | null =>
    e.payload['value'] === 10 ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'right hand', expected: '10', actual: String(e.payload['value']), hint: 'try again' } };

  function interpreterHarness(created: { n: number } = { n: 0 }) {
    const b = bindInterpreter('hold', holdInterpreter(200));
    const binding: InterpreterBinding = { create: () => (created.n++, b.create()) };
    return { h: harness({ checker: false, interpreter: binding, onAppEvent: onEvent }), created };
  }

  it('creates a fresh Interpreter host for each session', () => {
    const created = { n: 0 };
    interpreterHarness(created);
    interpreterHarness(created);
    expect(created.n).toBe(2);
  });

  it('a hold completes an attempt and the App rule turns the event into a result', () => {
    const { h } = interpreterHarness();
    h.calibrate();
    h.run(1050, 1050 + 200);
    expect(h.log.shown).toEqual(['correct']);
    expect(h.controller.view().lesson.items['a']).toMatchObject({ attempts: 1, streak: 1 });
  });

  it('a key press is delivered with its timestamp in Active only', () => {
    const { h } = interpreterHarness();
    h.controller.key('Enter'); // Calibrating: dropped
    h.calibrate();
    h.run(1050, 1100); // starts a candidate
    h.setClock(1234);
    h.controller.key('Enter');
    expect(h.log.shown).toEqual(['correct']);
    h.run(1300, 3000, 0.7, false); // lost: Paused
    const before = h.controller.view().lesson;
    h.controller.key('Enter');
    expect(h.controller.view().lesson).toBe(before);
  });

  it('loss resets the gesture: a hold that was interrupted does not complete from earlier frames', () => {
    const { h } = interpreterHarness();
    h.calibrate();
    h.run(1050, 1150); // 100 ms of a 200 ms hold
    h.run(1200, 1200 + LOSS_DEBOUNCE_WINDOW_MS + 150, 0.7, false);
    expect(h.runner.state().phase).toBe('Paused');
    h.run(4000, 4000 + RESUME_HOLD_DURATION_MS); // resume
    expect(h.runner.state().phase).toBe('Active');
    expect(h.log.shown).toEqual([]); // nothing fired during the pause or from the old gesture
    h.run(4600, 4600 + 100); // only 100 ms of new hold
    expect(h.log.shown).toEqual([]);
    h.run(4750, 4600 + 250);
    expect(h.log.shown).toEqual(['correct']);
  });

  it('an event that does not end an attempt (rule returns null) changes nothing', () => {
    const b = bindInterpreter('hold', holdInterpreter(100));
    const h = harness({ checker: false, interpreter: b, onAppEvent: () => null });
    h.calibrate();
    const before = h.controller.view().lesson;
    h.run(1050, 1300);
    expect(h.controller.view().lesson).toBe(before);
  });
});

describe('lesson controls model', () => {
  const view = (o: Partial<ReturnType<ReturnType<typeof harness>['controller']['view']>> = {}) => ({ ...harness().controller.view(), ...o });
  it('Start is available only when the session says so; Retry needs a started, unpaused lesson', () => {
    expect(lessonControlsModel(view({ canStart: true, started: true }), true).start).toEqual({ label: 'Start', enabled: true });
    expect(lessonControlsModel(view({ canStart: false, attemptInProgress: true }), true).start).toEqual({ label: 'Attempt in progress', enabled: false });
    expect(lessonControlsModel(view({ started: true, paused: false }), true).retry.enabled).toBe(true);
    expect(lessonControlsModel(view({ started: true, paused: true }), true).retry.enabled).toBe(false);
    expect(lessonControlsModel(view({ started: false }), true).retry.enabled).toBe(false);
  });
  it('undo and redo are always available so empty history can say so; the voice toggle states its state in words', () => {
    const m = lessonControlsModel(view(), false);
    expect(m.undo.enabled && m.redo.enabled).toBe(true);
    expect(m.voice).toEqual({ label: 'Voice: off', pressed: false });
    expect(lessonControlsModel(view(), true).voice).toEqual({ label: 'Voice: on', pressed: true });
    expect(lessonControlsModel(view({ notice: 'Nothing to undo' }), true).notice).toBe('Nothing to undo');
    expect(m.question.label).toMatch(/question/i);
  });
});
