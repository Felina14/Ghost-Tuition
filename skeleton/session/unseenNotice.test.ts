import { describe, expect, it } from 'vitest';
import type { GateState } from '../gate/gate';
import type { NormalisedFrame } from '../types/frame';
import type { Checker, CheckResult, UnseenFeature } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { LandmarkFrame } from '../types/frame';
import { bindChecker, createSessionController, type CoachLike } from './controller';

// hand-overlap-tracking, task 6.2: an uncertain result that says what could not be seen gives the learner a notice, once per attempt,
// and changes nothing else.
const WINDOW = 100;
const item: Item = { id: 'a', label: 'a', recording: 'r/a.json', attemptWindowMs: WINDOW, pass: { consecutiveCorrect: 2 } };
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full', 'none'],
  items: [item], levels: [{ id: 'L1', items: ['a'] }],
};
const unseen: UnseenFeature[] = [{ feature: 'handshape-right', bodyPart: 'right hand' }];
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: false, lowSince: null, holdSince: null };

function harness(result: () => CheckResult, withNotify = true) {
  const notices: { item: string; unseen: readonly UnseenFeature[]; paused: boolean }[] = [];
  const effects: string[] = [];
  const coach: CoachLike = {
    startLesson: () => undefined,
    handleEffect: (e) => void effects.push(e.type),
    ask: () => undefined,
    ...(withNotify ? { notifyUnseen: (i: string, u: readonly UnseenFeature[], paused: boolean) => void notices.push({ item: i, unseen: u, paused }) } : {}),
  };
  const shown: CheckResult[] = [];
  const checker: Checker<null> = { occlusionAware: true, check: () => result() };
  let t = 0;
  const controller = createSessionController({
    manifest,
    gateState: () => ACTIVE,
    now: () => t,
    coach,
    avatar: { showResult: (r) => void shown.push(r), clearResult: () => undefined, onGateEffect: () => undefined },
    checker: bindChecker('demo', checker, () => null),
    transcriptChecker: { checker: { check: () => result() }, targetFor: () => null },
  });
  const frame = (at: number): { raw: LandmarkFrame; normalised: NormalisedFrame } => ({
    raw: { t: at, aspect: 1, confidence: 1, lowConfidence: false, parts: {} as LandmarkFrame['parts'] },
    normalised: { mode: 'body', t: at, confidence: 1, pose: [{ x: 0, y: 0, z: 0 }] },
  });
  /** One whole attempt: Start, then frames until the window has elapsed. */
  const attempt = (): void => {
    controller.startAttempt();
    for (const at of [0, 50, WINDOW, WINDOW + 50]) controller.onDeliver(frame((t = at)));
  };
  controller.begin();
  return { controller, notices, effects, shown, attempt };
}

describe('the "could not see" notice', () => {
  it('is given once for an uncertain result with unseen features, with the item and the paused state', () => {
    const h = harness(() => ({ status: 'uncertain', unseen }));
    h.attempt();
    expect(h.notices).toEqual([{ item: 'a', unseen, paused: false }]);
    expect(h.shown).toEqual([{ status: 'uncertain', unseen }]); // the avatar still shows the result
  });

  it('changes nothing in the lesson: no attempt, mistake or streak, and no coach effect', () => {
    const h = harness(() => ({ status: 'uncertain', unseen }));
    const before = h.controller.view().lesson;
    h.attempt();
    expect(h.controller.view().lesson).toBe(before);
    expect(h.effects).toEqual([]);
  });

  it('is given once per attempt: a second result in the same attempt is silent, a new attempt (Start or Retry) gives it again', () => {
    const h = harness(() => ({ status: 'uncertain', unseen }));
    h.attempt();
    h.controller.onTranscript({ text: 'x', language: 'en-US', source: 'typed', timestamp: 1 });
    h.controller.onTranscript({ text: 'y', language: 'en-US', source: 'typed', timestamp: 2 });
    expect(h.notices).toHaveLength(1);
    h.attempt();
    expect(h.notices).toHaveLength(2);
    h.controller.retry();
    h.controller.onTranscript({ text: 'z', language: 'en-US', source: 'typed', timestamp: 3 });
    expect(h.notices).toHaveLength(3);
  });

  it('is not given for a plain uncertain, an empty list, correct, or a mistake', () => {
    for (const result of [
      { status: 'uncertain' } as CheckResult,
      { status: 'uncertain', unseen: [] } as CheckResult,
      { status: 'correct' } as CheckResult,
      { status: 'mistake', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } } as CheckResult,
    ]) {
      const h = harness(() => result);
      h.attempt();
      expect(h.notices, JSON.stringify(result)).toEqual([]);
    }
  });

  it('works with a coach that has no notifyUnseen', () => {
    const h = harness(() => ({ status: 'uncertain', unseen }), false);
    expect(() => h.attempt()).not.toThrow();
    expect(h.notices).toEqual([]);
  });
});
