import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { VOICE_EVENT_COOLDOWN_MS } from '../constants';
import { promptEvent, voiceEventMessage } from './builders';
import { captionFor } from './captions';
import { createVoiceCoach, type CoachDeps } from './coach';
import type { ClientMessage } from './events';

// The lesson's own line for an item (`Item.prompt`): the caption is always shown, the voice event is an extra.
function world() {
  let t = 0;
  let n = 0;
  const log = { sent: [] as ClientMessage[], captions: [] as { text: string; source: 'local' | 'relay' }[] };
  const deps: CoachDeps = {
    now: () => t, send: (m) => (log.sent.push(m), true), connect: () => undefined, closeSocket: () => undefined, newId: () => `id${n++}`,
    showCaption: (text, source) => void log.captions.push({ text, source }), showNote: () => undefined, playAudio: () => undefined, onVoiceEventSent: () => undefined,
  };
  const coach = createVoiceCoach(deps);
  const toVoice = () => {
    coach.socketOpened('client');
    coach.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
    log.sent.length = 0;
  };
  return { coach, log, at: (ms: number) => void (t = ms), toVoice };
}

describe('promptEvent and its caption', () => {
  it('holds the item and the trimmed text, and nothing when the text is empty', () => {
    expect(promptEvent('q1', '  What did I say?  ', 'ghost')).toEqual({ type: 'prompt', coach: 'ghost', item: 'q1', text: 'What did I say?' });
    expect(promptEvent('q1', '   ')).toBeUndefined();
  });

  it('has the text itself as its caption, and travels in a voice_event message', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim().length > 0), (text) => {
        const event = promptEvent('i', text);
        expect(event).toBeDefined();
        expect(captionFor(event!)).toBe(text.trim());
        expect(voiceEventMessage('m', event!)).toEqual({ v: 1, type: 'voice_event', id: 'm', event });
      }),
    );
  });
});

describe('VoiceCoach.sayPrompt', () => {
  it('in text-only mode shows the caption once and sends nothing', () => {
    const w = world();
    w.coach.sayPrompt('q1', 'What did I say?', false);
    expect(w.log.captions).toEqual([{ text: 'What did I say?', source: 'local' }]);
    expect(w.log.sent).toHaveLength(0);
  });

  it('in Voice mode shows the caption, sends the prompt event, and does not repeat the caption', () => {
    const w = world();
    w.toVoice();
    w.coach.sayPrompt('q1', 'What did I say?', false);
    expect(w.log.captions).toHaveLength(1);
    expect(w.log.sent).toHaveLength(1);
    expect(w.log.sent[0]).toMatchObject({ type: 'voice_event', event: { type: 'prompt', coach: 'bones', item: 'q1', text: 'What did I say?' } });
  });

  it('the cooldown drops a repeated voice event for the same item but the caption is still shown', () => {
    const w = world();
    w.toVoice();
    w.coach.sayPrompt('q1', 'What did I say?', false);
    w.at(VOICE_EVENT_COOLDOWN_MS - 1);
    w.coach.sayPrompt('q1', 'What did I say?', false);
    expect(w.log.sent).toHaveLength(1);
    expect(w.log.captions).toHaveLength(2);
    w.at(VOICE_EVENT_COOLDOWN_MS);
    w.coach.sayPrompt('q1', 'What did I say?', false);
    expect(w.log.sent).toHaveLength(2);
    w.coach.sayPrompt('q2', 'And this one?', false);
    expect(w.log.sent).toHaveLength(3);
  });

  it('says nothing for an empty prompt', () => {
    const w = world();
    w.toVoice();
    w.coach.sayPrompt('q1', '  ', false);
    expect(w.log.captions).toHaveLength(0);
    expect(w.log.sent).toHaveLength(0);
  });
});
