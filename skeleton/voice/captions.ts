import type { VoiceEvent } from './events';

/**
 * Local caption for a Voice_Event, built only from the event's own fields (Req 21.6, 21.7, 27.2).
 * Used in text-only mode and whenever a prompt cannot be sent. Deterministic and friendly.
 */
export function captionFor(event: VoiceEvent): string {
  switch (event.type) {
    case 'lesson-start':
      return `Welcome! Let's practise ${event.item}.`;
    case 'mistake':
      return `Almost! ${event.bodyPart}: ${event.hint}. I expected ${event.expected} and saw ${event.actual}.`;
    case 'success':
      return event.streak > 1 ? `Correct! ${event.streak} in a row on ${event.item}.` : `Correct! Nice work on ${event.item}.`;
    case 'question':
      return `You asked: "${event.text}". Spoken answers are not available right now.`;
  }
}
