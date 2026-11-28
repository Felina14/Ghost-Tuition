import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checker } from '../apps/sign/checker';
import { makeTarget, signFrames } from '../apps/sign/tests/signs';
import { IX } from '../apps/sign/tests/frames';
import { initialLessonState, reduceLesson } from '../skeleton/lesson/engine';
import { parseManifest } from '../skeleton/manifest/parse';
import type { CheckResult, NormalisedFrame } from '../skeleton/index';

// P13 (app-sign spec): a result that says what could not be seen is not an attempt. It crosses two modules, the App's Checker and the Skeleton's
// Lesson_Engine, so it is tested here, outside `apps/`, where a test may import both.
const parsed = parseManifest(readFileSync(new URL('../apps/sign/lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });
if (!parsed.ok) throw new Error('apps/sign/lesson.json does not parse');
const manifest = parsed.manifest;

const mistake: CheckResult = { status: 'mistake', mistake: { code: 'sign.movement', bodyPart: 'right hand', expected: 'the path Bones showed', actual: 'a different path', hint: 'Watch again.' } };
const history: fc.Arbitrary<CheckResult[]> = fc.array(fc.constantFrom<CheckResult>({ status: 'correct' }, mistake), { maxLength: 12 });

/** An attempt in which the signing hand's elbow is never seen: the Checker must say what it could not see. */
const unseenResult = (): CheckResult => {
  const frames = signFrames({ seed: 3 }).map((f) => (f.mode === 'body' ? ({ ...f, poseVisibility: (f.poseVisibility ?? []).map((v, i) => (i === IX.elbowR ? 0 : v)) } as NormalisedFrame) : f));
  return checker.check(frames, makeTarget());
};

describe('P13: an uncertain result with `unseen` changes nothing in the lesson (Req 6.5, 9.5)', () => {
  it('the Checker says what it could not see', () => {
    const r = unseenResult();
    expect(r.status).toBe('uncertain');
    expect(r.status === 'uncertain' && (r.unseen?.length ?? 0) > 0).toBe(true);
  });

  it('P13: after any history, the result leaves attempts, mistakes, streaks, weak status and support exactly as they were, with no effect', () => {
    const unseen = unseenResult();
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 11 }), history, (which, results) => {
        const item = manifest.items[which]?.id as string;
        let state = initialLessonState(manifest);
        for (const result of results) state = reduceLesson({ ...state, currentItem: item }, { type: 'result', item, result }, manifest).state;
        const before = { ...state, currentItem: item };
        const out = reduceLesson(before, { type: 'result', item, result: unseen }, manifest);
        expect(out.state).toEqual(before);
        expect(out.effects).toEqual([]);
      }),
    );
  });
});
