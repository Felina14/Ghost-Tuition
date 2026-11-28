import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { CheckResult } from '../types/judging';
import type { Action, Item, LessonManifest } from '../types/lesson';
import { createSession, reduceLesson, stepSession, type LessonSession } from './engine';

// hand-overlap-tracking, task 2.6 (requirement 3.11): an `uncertain` result, with or without the new `unseen` list, never
// changes the lesson: no attempt, mistake, streak, support change, undo snapshot or effect. Passes before and after the fix.

const items: Item[] = ['a', 'b', 'c'].map((id) => ({ id, label: id, recording: `r/${id}.json`, pass: { consecutiveCorrect: 2 } }));
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['full', 'guided', 'none'],
  items, levels: [{ id: 'L1', items: ['a', 'b'] }, { id: 'L2', items: ['c'] }],
};

const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'c1', bodyPart: 'hand', expected: 'chin', actual: 'cheek', hint: 'up' } };
/** `unseen` is a field added to the uncertain result by task 3.2; it is built through a cast so that this test compiles before then. */
const withUnseen = (n: number): CheckResult =>
  ({ status: 'uncertain', unseen: Array.from({ length: n }, (_, i) => ({ feature: `f${i}`, bodyPart: `part ${i}` })) }) as unknown as CheckResult;

type Step = { readonly kind: 'correct' | 'mistake' | 'abandon' | 'next' | 'undo' | 'redo' };
const stepArb: fc.Arbitrary<Step> = fc.record({ kind: fc.constantFrom('correct', 'mistake', 'abandon', 'next', 'undo', 'redo') });

function play(steps: readonly Step[]): LessonSession {
  let session = createSession(manifest);
  for (const { kind } of steps) {
    const current = session.state.currentItem ?? 'a';
    const action: Action =
      kind === 'correct' ? { type: 'result', item: current, result: { status: 'correct' } }
      : kind === 'mistake' ? { type: 'result', item: current, result: MISTAKE }
      : kind === 'abandon' ? { type: 'abandon', item: current }
      : kind === 'next' ? { type: 'select-next' }
      : { type: kind };
    session = stepSession(session, action, manifest).session;
  }
  return session;
}

describe('an uncertain result leaves the lesson unchanged', () => {
  it('reduceLesson returns the same state and no effects, with and without unseen features, for any reachable state and any item', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 30 }), fc.constantFrom('a', 'b', 'c', 'unknown'), fc.integer({ min: 0, max: 3 }), (steps, item, unseenCount) => {
        const { state } = play(steps);
        const result: CheckResult = unseenCount === 0 ? { status: 'uncertain' } : withUnseen(unseenCount);
        const out = reduceLesson(state, { type: 'result', item, result }, manifest);
        expect(out.state).toBe(state);
        expect(out.effects).toEqual([]);
      }),
    );
  });

  it('stepSession keeps the whole session, including the undo and redo history', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 30 }), fc.integer({ min: 0, max: 3 }), (steps, unseenCount) => {
        const session = play(steps);
        const current = session.state.currentItem ?? 'a';
        const result: CheckResult = unseenCount === 0 ? { status: 'uncertain' } : withUnseen(unseenCount);
        const out = stepSession(session, { type: 'result', item: current, result }, manifest);
        expect(out.session).toBe(session);
        expect(out.effects).toEqual([]);
        expect(out.notice).toBeUndefined();
      }),
    );
  });
});
