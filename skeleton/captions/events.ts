// Type-only. The structured coach events that captions and the speech bubble are built from (correctness.md: the words come from a structured
// event, never from a model). The name `VoiceEvent` is kept from when the same events also went to the voice relay (lean-skeleton removed it).
import type { CoachSkinId } from '../types/coach';

export type VoiceEvent =
  | { type: 'lesson-start'; coach: CoachSkinId; lessonId: string; item: string }
  | { type: 'mistake'; coach: CoachSkinId; item: string; code: string; bodyPart: string; expected: string; actual: string; hint: string }
  | { type: 'success'; coach: CoachSkinId; item: string; streak: number }
  | { type: 'question'; coach: CoachSkinId; item: string; text: string }
  /** A line the lesson itself has for the learner when an item starts, for example a question the App asks. The coach shows it; it never answers it. */
  | { type: 'prompt'; coach: CoachSkinId; item: string; text: string }
  /**
   * The learner's body parts that a checker could not see during an attempt. Not a mistake and not a judgement: the coach only asks the
   * learner to turn slightly or slow down. 1 to 8 names.
   */
  | { type: 'not-visible'; coach: CoachSkinId; item: string; bodyParts: string[] };
