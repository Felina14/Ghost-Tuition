import type { ClientMessage, RelayMessage } from '../voice/events';
import type { RelayLike } from './flow';

/** What the recap needs from the voice link: send a message, hear validated messages. The voice client has both. */
export interface VoiceLinkLike {
  send(message: ClientMessage): boolean;
  onMessage(listener: (message: RelayMessage) => void): () => void;
}

/**
 * Narrows the voice link to what the recap may use (Req 13.2): it can send only a `recap_request`, and it hears only
 * `recap_text`, `unavailable` and `error`, the three messages that can answer one. It cannot send a voice event or
 * audio, and it never sees captions, speech audio or transcripts.
 */
export function createRecapRelay(link: VoiceLinkLike): RelayLike {
  return {
    send: (message) => (message.type === 'recap_request' ? link.send(message) : false),
    onMessage: (listener) =>
      link.onMessage((message) => {
        if (message.type === 'recap_text' || message.type === 'unavailable' || message.type === 'error') listener(message);
      }),
  };
}
