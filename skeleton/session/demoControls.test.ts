// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PLAYBACK_SPEED_MIN } from '../constants';
import { initialLessonState } from '../lesson/engine';
import type { Player } from '../player/player';
import type { Item, LessonManifest } from '../types/lesson';
import type { SessionController, SessionView } from './controller';
import { lessonControlsModel, renderLessonControls } from './controls';

// hand-overlap-tracking, task 6.4: the demonstration is part of the lesson controls whenever the item has a recording.
const withRecording: Item = { id: 'a', label: 'a', pass: { consecutiveCorrect: 2 } };
const noRecording: Item = { id: 'b', label: 'b', pass: { consecutiveCorrect: 2 } };
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, supportLevels: ['full', 'none'],
  items: [withRecording, noRecording], levels: [{ id: 'L1', items: ['a', 'b'] }],
};
const view = (currentItem: Item | null, over: Partial<SessionView> = {}): SessionView => ({
  lesson: initialLessonState(manifest), currentItem, started: true, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null, ...over,
});

describe('lessonControlsModel demo', () => {
  it('is not available even for an item that once had a recording (lean-skeleton 3.3), and keeps the speed choices down to PLAYBACK_SPEED_MIN', () => {
    for (const paused of [false, true]) {
      const m = lessonControlsModel(view(withRecording, { paused, started: false }), true);
      expect(m.demo.available).toBe(false);
      expect(m.demo.speeds.map((s) => s.value)).toContain(PLAYBACK_SPEED_MIN);
      expect(m.demo.speeds.every((s) => s.label.length > 0)).toBe(true);
    }
  });

  it('is not available for an item without a recording, or when there is no item', () => {
    expect(lessonControlsModel(view(noRecording), true).demo.available).toBe(false);
    expect(lessonControlsModel(view(null), true).demo.available).toBe(false);
  });
});

describe('renderLessonControls and the demonstration', () => {
  const controller = (v: SessionView): SessionController =>
    ({ view: () => v, subscribe: () => () => undefined, startAttempt: () => undefined, retry: () => undefined, undo: () => undefined, redo: () => undefined, ask: () => undefined }) as unknown as SessionController;
  const mount = (v: SessionView, player?: Player) => {
    const root = document.createElement('div');
    renderLessonControls(document, root, { controller: controller(v), ...(player ? { player } : {}), toggleVoice: () => true, initialVoiceOn: true });
    return root;
  };

  it('never says a recording could not be loaded, since there are no recordings (lean-skeleton 3.3)', () => {
    expect(mount(view(withRecording)).textContent).not.toContain('The demonstration could not be loaded for this item.');
  });

  it('says nothing about the demonstration for an item that has none', () => {
    expect(mount(view(noRecording)).textContent).not.toContain('demonstration');
  });
});
