import type { LessonEffect } from '../lesson/engine';
import type { CoachSkinId } from '../types/coach';
import type { UnseenFeature } from '../types/judging';
import { eventFromEffect, lessonStartEvent, notVisibleEvent, promptEvent, questionEvent } from './builders';
import { captionFor } from './captions';
import type { VoiceEvent } from './events';

export interface CaptionCoachDeps {
  /** Which coach is talking. It goes on every event. Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  /** Shows a caption: the speech bubble and the captions log. The text is built only from the structured event. */
  showCaption(text: string): void;
}

/** What the session needs from the coach (the session controller's `CoachLike`). `paused` is accepted and not needed: captions never judge. */
export interface CaptionCoach {
  startLesson(lessonId: string, item: string, paused: boolean): void;
  handleEffect(effect: LessonEffect, paused: boolean): void;
  ask(item: string, text: string, paused: boolean): void;
  notifyUnseen(item: string, unseen: readonly UnseenFeature[], paused: boolean): void;
  sayPrompt(item: string, text: string, paused: boolean, slot?: string): void;
}

/**
 * Bones's words, as captions only (lean-skeleton Req 4.6). Every lesson effect Bones speaks about becomes a structured event, and the caption is
 * `captionFor(event)`: a pure function of the event, so the same event always gives the same words. It never calls the lesson engine, a Checker
 * or an Interpreter, and nothing it shows reaches a judgement.
 */
export function createCaptionCoach(deps: CaptionCoachDeps): CaptionCoach {
  const coachId: CoachSkinId = deps.coach ?? 'bones';
  const show = (event: VoiceEvent | undefined): void => {
    if (event) deps.showCaption(captionFor(event));
  };
  return {
    startLesson: (lessonId, item) => show(lessonStartEvent(lessonId, item, coachId)),
    handleEffect: (effect) => show(eventFromEffect(effect, coachId)),
    ask: (item, text) => show(questionEvent(item, text, coachId)),
    notifyUnseen: (item, unseen) => show(notVisibleEvent(item, unseen, coachId)),
    sayPrompt: (item, text) => show(promptEvent(item, text, coachId)),
  };
}
