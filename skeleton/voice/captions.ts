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
    // `event.item` is an Item id for the Relay. It is never shown: no learner-facing text contains an id (Felina's review after task 7).
    case 'lesson-start':
      return "Welcome! Let's practise.";
    case 'mistake':
      // One message: the App's hint says what to do (an App words it with the values when they help). No part label, no second sentence.
      return `Almost. ${sentence(event.hint) || 'Try again.'}`;
    case 'success':
      return event.streak > 1 ? `Correct! ${event.streak} in a row.` : 'Correct! Nice work.';
    case 'not-visible':
      return unseenCaption(event.bodyParts.map((bodyPart) => ({ bodyPart })));
    case 'prompt':
      return event.text;
    case 'question':
      return `You asked: "${event.text}". Spoken answers are not available right now.`;
  }
}

/**
 * A piece of text as one or more sentences that end once: trimmed, any run of full stops at the end made one, and a full stop added when it has no
 * end mark. Inside it, a doubled full stop becomes one (an ellipsis "..." is kept). Pure.
 */
export function sentence(text: string): string {
  const t = text.trim().replace(/(?<!\.)\.\.(?!\.)/g, '.');
  if (t === '') return '';
  if (/[.!?…]$/.test(t)) return t.replace(/\.{2,}$/, (m) => (m.length === 3 ? m : '.'));
  return `${t}.`;
}
