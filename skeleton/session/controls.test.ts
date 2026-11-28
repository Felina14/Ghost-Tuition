import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLAYBACK_SPEED_MIN } from '../constants';
import { initialLessonState } from '../lesson/engine';
import type { Item, LessonManifest } from '../types/lesson';
import type { SessionView } from './controller';
import { lessonControlsModel } from './controls';

// hand-overlap-tracking, task 1.10: P-H10. The demonstration (Bones replaying the recording, with slow motion) is available
// in every session state for an item that has a recording (requirements 1.9, 2.10). Expected failure until task 6.4:
// `lessonControlsModel` has no `demo` field today. Convert `it.fails` to `it` in task 8.1.

const item: Item = { id: 'a', label: 'a', recording: 'r/a.json', pass: { consecutiveCorrect: 2 } };
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full', 'none'],
  items: [item], levels: [{ id: 'L1', items: ['a'] }],
};

interface DemoModel {
  readonly available: boolean;
  readonly speeds: readonly (number | { readonly value: number })[];
}

describe('P-H10: the demonstration is available in every session state', () => {
  it.fails('lessonControlsModel offers the demonstration, with the slowest speed, for any view of an item with a recording', () => {
    fc.assert(
      fc.property(
        fc.record({
          started: fc.boolean(),
          paused: fc.boolean(),
          attemptInProgress: fc.boolean(),
          hasResult: fc.boolean(),
          canStart: fc.boolean(),
          notice: fc.constantFrom(null, 'Nothing to undo' as const, 'Nothing to redo' as const),
        }),
        fc.boolean(),
        (flags, voiceOn) => {
          const view: SessionView = { lesson: initialLessonState(manifest), currentItem: item, ...flags };
          const demo = (lessonControlsModel(view, voiceOn) as unknown as { demo?: DemoModel }).demo;
          expect(demo, 'the controls model has no demo entry').toBeDefined();
          expect(demo?.available).toBe(true);
          const speeds = (demo?.speeds ?? []).map((s) => (typeof s === 'number' ? s : s.value));
          expect(speeds).toContain(PLAYBACK_SPEED_MIN);
        },
      ),
    );
  });
});
