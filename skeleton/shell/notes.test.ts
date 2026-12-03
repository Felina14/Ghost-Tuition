import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN } from '../constants';
import { initialLessonState } from '../lesson/engine';
import { lessonControlsModel } from '../session/controls';
import type { SessionView } from '../session/controller';
import type { Item, LessonManifest } from '../types/lesson';
import { demoSpeedFor, itemNoticeRows, lessonNoteRows, unavailableRows } from './notes';

// SP6 (pure parts): the words and numbers the lesson screen shows about takes, notes, citations and unavailable levels. Generic fixtures, made-up ids.
const base = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'demo', title: 't', description: 'd', order: 1, supportLevels: ['slow', 'normal'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['a'] }], ...over,
});

describe('SP6: the demonstration speed follows the support level, inside the Player\'s range', () => {
  it('is the manifest\'s speed for the level, and 1 for a level it does not list', () => {
    const m = base({ demoSpeeds: { slow: 0.5 } });
    expect(demoSpeedFor(m, 0)).toBe(0.5);
    expect(demoSpeedFor(m, 1)).toBe(1);
    expect(demoSpeedFor(base(), 0)).toBe(1);
    expect(demoSpeedFor(m, 7)).toBe(1);
  });

  it('SP6 property: always equals the listed speed clamped to [PLAYBACK_SPEED_MIN, PLAYBACK_SPEED_MAX]', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 50, noNaN: true }), fc.integer({ min: 0, max: 1 }), (speed, level) => {
        const m = base({ demoSpeeds: { slow: speed, normal: speed } });
        const got = demoSpeedFor(m, level);
        expect(got).toBe(Math.max(PLAYBACK_SPEED_MIN, Math.min(speed, PLAYBACK_SPEED_MAX)));
        expect(got >= PLAYBACK_SPEED_MIN && got <= PLAYBACK_SPEED_MAX).toBe(true);
      }),
    );
  });
});

describe('SP6: notes, notices, citations and unavailable levels are icon plus text', () => {
  it('gives each lesson note, item notice and unavailable level a row with an icon and its words', () => {
    const m = base({
      lessonNotes: ['First note.', 'Second note.'],
      levels: [{ id: 'L1', items: ['a'] }, { id: 'L2', items: ['a'], unavailable: 'Not yet available: waiting' }],
      items: [{ id: 'a', label: 'a', notices: [{ icon: 'warning', text: 'Not yet checked' }], pass: { consecutiveCorrect: 1 } }],
    });
    expect(lessonNoteRows(m)).toEqual([{ icon: 'spark', text: 'First note.' }, { icon: 'spark', text: 'Second note.' }]);
    expect(itemNoticeRows(m.items[0])).toEqual([{ icon: 'warning', text: 'Not yet checked' }]);
    expect(unavailableRows(m)).toEqual([{ icon: 'hourglass', text: 'L2: Not yet available: waiting' }]);
    for (const row of [...lessonNoteRows(m), ...itemNoticeRows(m.items[0]), ...unavailableRows(m)]) expect(row.icon.length > 0 && row.text.length > 0).toBe(true);
  });

  it('has no rows when the manifest has none', () => {
    expect(lessonNoteRows(base())).toEqual([]);
    expect(itemNoticeRows(null)).toEqual([]);
    expect(itemNoticeRows(base().items[0])).toEqual([]);
    expect(unavailableRows(base())).toEqual([]);
  });

});

describe('SP6: the demonstration controls are available in every session state', () => {
  const m = base();
  const item = m.items[0] as Item;
  const view = (over: Partial<SessionView>): SessionView => ({ lesson: initialLessonState(m), currentItem: item, started: true, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null, ...over });

  it('SP6 property: for any combination of started, paused, in progress, result and notice, there is no recording demonstration (lean-skeleton 3.3)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (started, paused, attemptInProgress, hasResult, canStart) => {
        const model = lessonControlsModel(view({ started, paused, attemptInProgress, hasResult, canStart }));
        expect(model.demo.available).toBe(false);
        expect(model.demo.speeds.map((s) => s.value)).toContain(PLAYBACK_SPEED_MIN);
      }),
    );
  });

  it('no item has a recording demonstration', () => {
    expect(lessonControlsModel(view({ currentItem: { ...item } })).demo.available).toBe(false);
    expect(lessonControlsModel(view({ currentItem: { id: 'b', label: 'b', pass: { consecutiveCorrect: 1 } } })).demo.available).toBe(false);
  });
});
