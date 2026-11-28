// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { PLAYBACK_SPEED_MIN } from '../constants';
import { initialLessonState } from '../lesson/engine';
import type { Player } from '../player/player';
import type { Item, LessonManifest } from '../types/lesson';
import type { SessionController, SessionView } from './controller';
import { lessonControlsModel, renderLessonControls } from './controls';

// hand-overlap-tracking, task 6.4: the demonstration is part of the lesson controls whenever the item has a recording.
const withRecording: Item = { id: 'a', label: 'a', recording: 'r/a.json', pass: { consecutiveCorrect: 2 } };
const noRecording: Item = { id: 'b', label: 'b', pass: { consecutiveCorrect: 2 } };
const manifest: LessonManifest = {
  id: 'demo', title: 't', description: 'd', order: 1, landmarkers: [], supportLevels: ['full', 'none'],
  items: [withRecording, noRecording], levels: [{ id: 'L1', items: ['a', 'b'] }],
};
const view = (currentItem: Item | null, over: Partial<SessionView> = {}): SessionView => ({
  lesson: initialLessonState(manifest), currentItem, started: true, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null, ...over,
});

describe('lessonControlsModel demo', () => {
  it('is available for an item with a recording, with the speed choices down to PLAYBACK_SPEED_MIN, also while paused', () => {
    for (const paused of [false, true]) {
      const m = lessonControlsModel(view(withRecording, { paused, started: false }), true);
      expect(m.demo.available).toBe(true);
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

  it('says so when the item has a recording that could not be loaded (no Player)', () => {
    expect(mount(view(withRecording)).textContent).toContain('The demonstration could not be loaded for this item.');
  });

  it('says nothing about the demonstration for an item that has none', () => {
    expect(mount(view(noRecording)).textContent).not.toContain('demonstration');
  });
});
