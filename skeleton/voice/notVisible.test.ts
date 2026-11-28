import { describe, expect, it } from 'vitest';
import { MAX_UNSEEN_FEATURES, VOICE_EVENT_COOLDOWN_MS } from '../constants';
import { notVisibleEvent, voiceEventMessage } from './builders';
import { captionFor } from './captions';
import { createVoiceCoach, type CoachDeps } from './coach';
import type { ClientMessage } from './events';

// hand-overlap-tracking, task 6.2 and 6.3 (client side): the "could not see" notice. The caption is always shown; the voice event is
// only an extra, so voice trouble costs nothing.
const unseen = [{ feature: 'handshape-right', bodyPart: 'right hand' }];

function world() {
  let t = 0;
  let n = 0;
  const log = { sent: [] as ClientMessage[], captions: [] as { text: string; source: 'local' | 'relay' }[], indications: 0 };
  const deps: CoachDeps = {
    now: () => t,
    send: (m) => (log.sent.push(m), true),
    connect: () => undefined,
    closeSocket: () => undefined,
    newId: () => `id${n++}`,
    showCaption: (text, source) => void log.captions.push({ text, source }),
    showNote: () => undefined,
    playAudio: () => undefined,
    onVoiceEventSent: () => void log.indications++,
  };
  const coach = createVoiceCoach(deps);
  const toVoice = () => {
    coach.socketOpened('client');
    coach.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
    log.sent.length = 0;
  };
  return { coach, log, at: (ms: number) => void (t = ms), toVoice };
}

describe('notVisibleEvent', () => {
  it('lists each body part once and at most MAX_UNSEEN_FEATURES of them', () => {
    expect(notVisibleEvent('hello', [{ feature: 'a', bodyPart: 'hand' }, { feature: 'b', bodyPart: ' hand ' }, { feature: 'c', bodyPart: 'face' }], 'ghost')).toEqual({ type: 'not-visible', coach: 'ghost', item: 'hello', bodyParts: ['hand', 'face'] });
    const many = Array.from({ length: MAX_UNSEEN_FEATURES + 4 }, (_, i) => ({ feature: `f${i}`, bodyPart: `part ${i}` }));
    expect(notVisibleEvent('i', many)).toMatchObject({ bodyParts: many.slice(0, MAX_UNSEEN_FEATURES).map((m) => m.bodyPart) });
  });

  it('is undefined when there is nothing to name', () => {
    expect(notVisibleEvent('i', [])).toBeUndefined();
    expect(notVisibleEvent('i', [{ feature: 'f', bodyPart: '  ' }])).toBeUndefined();
  });

  it('has a caption built only from its fields, and travels in a voice_event message', () => {
    const event = notVisibleEvent('hello', unseen);
    expect(event).toBeDefined();
    expect(captionFor(event!)).toContain('right hand');
    expect(voiceEventMessage('m1', event!)).toEqual({ v: 1, type: 'voice_event', id: 'm1', event });
  });
});

describe('VoiceCoach.notifyUnseen', () => {
  it('in text-only mode shows the caption once, and sends nothing', () => {
    const w = world();
    w.coach.notifyUnseen('hello', unseen, false);
    expect(w.log.captions).toHaveLength(1);
    expect(w.log.captions[0]).toMatchObject({ source: 'local' });
    expect(w.log.captions[0]?.text).toContain('right hand');
    expect(w.log.sent).toHaveLength(0);
  });

  it('in Voice mode shows the caption and sends the not-visible event', () => {
    const w = world();
    w.toVoice();
    expect(w.coach.mode()).toBe('Voice');
    w.coach.notifyUnseen('hello', unseen, false);
    expect(w.log.captions).toHaveLength(1); // not repeated by a fallback
    expect(w.log.sent).toHaveLength(1);
    expect(w.log.sent[0]).toMatchObject({ type: 'voice_event', event: { type: 'not-visible', coach: 'bones', item: 'hello', bodyParts: ['right hand'] } });
    expect(w.log.indications).toBe(1);
  });

  it('the cooldown drops a repeated voice event but the caption is still shown', () => {
    const w = world();
    w.toVoice();
    w.coach.notifyUnseen('hello', unseen, false);
    w.at(VOICE_EVENT_COOLDOWN_MS - 1);
    w.coach.notifyUnseen('hello', unseen, false);
    expect(w.log.sent).toHaveLength(1);
    expect(w.log.captions).toHaveLength(2);
    w.at(VOICE_EVENT_COOLDOWN_MS);
    w.coach.notifyUnseen('hello', unseen, false);
    expect(w.log.sent).toHaveLength(2);
  });

  it('says nothing when there is nothing to name', () => {
    const w = world();
    w.toVoice();
    w.coach.notifyUnseen('hello', [], false);
    expect(w.log.captions).toHaveLength(0);
    expect(w.log.sent).toHaveLength(0);
  });
});
