import { unseenCaption } from '../coach/text';
import type { CoachSkinId, VoiceEvent } from './events';

/**
 * Local caption for a Voice_Event, built only from the event's own fields (Req 21.6, 21.7, 27.2).
 * Used in text-only mode and whenever a prompt cannot be sent. Deterministic and friendly.
 */
export function captionFor(event: VoiceEvent, coach: CoachSkinId = event.coach): string {
  // The wording speaks about the learner's practice and never names the speaker, so it is the same for every
  // skin. The speaker label ("Bones: ", "Ghost: ") is added by the caption panel from the skin's display name
  // (Req 10.5). `coach` is part of the signature so a skin can add its own wording later without a new call site.
  void coach;
  switch (event.type) {
    case 'lesson-start':
      return `Welcome! Let's practise ${event.item}.`;
    case 'mistake':
      return `Almost! ${event.bodyPart}: ${event.hint}. I expected ${event.expected} and saw ${event.actual}.`;
    case 'success':
      return event.streak > 1 ? `Correct! ${event.streak} in a row on ${event.item}.` : `Correct! Nice work on ${event.item}.`;
    case 'not-visible':
      return unseenCaption(event.bodyParts.map((bodyPart) => ({ bodyPart })));
    case 'prompt':
      return event.text;
    case 'question':
      return `You asked: "${event.text}". Spoken answers are not available right now.`;
  }
}
