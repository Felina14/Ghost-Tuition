import { readdirSync, readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FALLBACK_SWITCH_TIME_MS, RECONNECT_INTERVAL_MS, VOICE_EVENT_COOLDOWN_MS } from '../constants';
import { createSession, stepSession, type LessonEffect, type LessonSession } from '../lesson/engine';
import type { Action, LessonManifest } from '../types/lesson';
import { eventFromEffect, helloMessage, lessonStartEvent, MIC_EXPLANATION, questionEvent, voiceEventMessage } from './builders';
import { captionFor } from './captions';
import { createVoiceCoach, type CoachDeps } from './coach';
import { cooldownStep, EMPTY_COOLDOWN, type CooldownState } from './cooldown';
import type { ClientMessage, RelayMessage, VoiceEvent } from './events';
import { acceptsAudio, startVoiceMode, voiceModeStep, type VoiceModeInput, type VoiceModeState } from './mode';

const mistake: VoiceEvent = { type: 'mistake', coach: 'bones', item: 'hello', code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'move to chin' };

// ---- Fakes ----------------------------------------------------------------------------------

function fakeWorld(startAt = 0) {
  let t = startAt;
  let n = 0;
  const log = {
    sent: [] as ClientMessage[],
    captions: [] as { text: string; source: 'local' | 'relay' }[],
    notes: [] as string[],
    audio: 0,
    indications: 0,
    connects: 0,
    closes: 0,
  };
  let sendOk = true;
  const deps: CoachDeps = {
    now: () => t,
    send: (m) => {
      if (!sendOk) return false;
      log.sent.push(m);
      return true;
    },
    connect: () => void log.connects++,
    closeSocket: () => void log.closes++,
    newId: () => `id${n++}`,
    showCaption: (text, source) => void log.captions.push({ text, source }),
    showNote: (x) => void log.notes.push(x),
    playAudio: () => void log.audio++,
    onVoiceEventSent: () => void log.indications++,
  };
  return { deps, log, at: (ms: number) => void (t = ms), setSendOk: (b: boolean) => void (sendOk = b) };
}
const audioMsg: RelayMessage = { v: 1, type: 'audio', id: 'x', utteranceId: 'u', seq: 0, format: 'pcm_s16le', sampleRate: 24000, data: 'AAA=' };

// ---- Captions and builders --------------------------------------------------------------------

describe('captionFor', () => {
  it('builds text from the event fields for all four types', () => {
    // screens-look review: an Item id is never shown, and a mistake is one message, the hint, with no part label.
    expect(captionFor({ type: 'lesson-start', coach: 'bones', lessonId: 'demo', item: 'hello' })).toBe("Welcome! Let's practise.");
    const m = captionFor(mistake);
    expect(m).toBe(`Almost. ${mistake.hint.endsWith('.') ? mistake.hint : `${mistake.hint}.`}`);
    expect(m).not.toContain(`${mistake.bodyPart}:`);
    expect(captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 3 })).toBe('Correct! 3 in a row.');
    expect(captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 1 })).toBe('Correct! Nice work.');
    expect(captionFor({ type: 'question', coach: 'bones', item: 'hello', text: 'why?' })).toContain('"why?"');
  });
  it('is deterministic', () => {
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => captionFor({ type: 'question', coach: 'bones', item: a, text: b }) === captionFor({ type: 'question', coach: 'bones', item: a, text: b })));
  });
});

describe('builders', () => {
  it('maps engine effects to Voice_Events', () => {
    const e: LessonEffect = { type: 'mistake', item: 'hello', mistake: { code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'move to chin' } };
    expect(eventFromEffect(e)).toEqual(mistake);
    expect(eventFromEffect({ type: 'success', item: 'hello', streak: 2 })).toEqual({ type: 'success', coach: 'bones', item: 'hello', streak: 2 });
    expect(eventFromEffect({ type: 'item-passed', item: 'hello' })).toBeUndefined();
    expect(eventFromEffect({ type: 'lesson-complete' })).toBeUndefined();
  });
  it('lesson-start, question and message envelopes', () => {
    expect(lessonStartEvent('demo', 'hello')).toEqual({ type: 'lesson-start', coach: 'bones', lessonId: 'demo', item: 'hello' });
    expect(questionEvent('hello', '  why?  ')).toEqual({ type: 'question', coach: 'bones', item: 'hello', text: 'why?' });
    expect(questionEvent('hello', '   ')).toBeUndefined();
    expect(voiceEventMessage('i', mistake)).toEqual({ v: 1, type: 'voice_event', id: 'i', event: mistake });
    expect(helloMessage('c1')).toEqual({ v: 1, type: 'hello', clientId: 'c1' });
    expect(MIC_EXPLANATION.length).toBeGreaterThan(20);
  });
});

// ---- Mode transitions with fake socket and clock ----------------------------------------------

describe('voice mode transitions', () => {
  const run = (s: VoiceModeState, inputs: VoiceModeInput[]) => inputs.reduce((st, i) => voiceModeStep(st, i).state, s);
  const voice = (): VoiceModeState => run(startVoiceMode(0), [{ kind: 'ready' }]);

  it('Connecting -> Voice on ready', () => {
    expect(startVoiceMode(0).mode).toBe('Connecting');
    expect(voice().mode).toBe('Voice');
  });

  it('socket close or error -> TextOnly from Connecting or Voice', () => {
    for (const kind of ['socketClosed', 'socketError'] as const) {
      expect(run(startVoiceMode(0), [{ kind, t: 5 }]).mode).toBe('TextOnly');
      expect(run(voice(), [{ kind, t: 5 }]).mode).toBe('TextOnly');
    }
  });

  it('no ack: stays Voice just before FALLBACK_SWITCH_TIME_MS, switches at exactly that time and asks to close the socket', () => {
    const sent = run(voice(), [{ kind: 'sent', t: 1000, id: 'a' }]);
    expect(voiceModeStep(sent, { kind: 'tick', t: 1000 + FALLBACK_SWITCH_TIME_MS - 1 }).state.mode).toBe('Voice');
    const r = voiceModeStep(sent, { kind: 'tick', t: 1000 + FALLBACK_SWITCH_TIME_MS });
    expect(r.state.mode).toBe('TextOnly');
    expect(r.effects).toEqual([{ type: 'closeSocket' }]);
  });

  it('an ack clears the wait; one late ack among several still triggers the switch', () => {
    const acked = run(voice(), [{ kind: 'sent', t: 0, id: 'a' }, { kind: 'ack', id: 'a' }, { kind: 'tick', t: 99_999 }]);
    expect(acked.mode).toBe('Voice');
    const two = run(voice(), [{ kind: 'sent', t: 0, id: 'a' }, { kind: 'sent', t: 500, id: 'b' }, { kind: 'ack', id: 'a' }, { kind: 'tick', t: 500 + FALLBACK_SWITCH_TIME_MS }]);
    expect(two.mode).toBe('TextOnly');
  });

  it('unavailable -> TextOnly and closes the socket', () => {
    const r = voiceModeStep(voice(), { kind: 'unavailable', t: 7 });
    expect(r.state.mode).toBe('TextOnly');
    expect(r.effects).toEqual([{ type: 'closeSocket' }]);
  });

  it('a hung connection attempt falls back after FALLBACK_SWITCH_TIME_MS', () => {
    expect(voiceModeStep(startVoiceMode(100), { kind: 'tick', t: 100 + FALLBACK_SWITCH_TIME_MS - 1 }).state.mode).toBe('Connecting');
    expect(voiceModeStep(startVoiceMode(100), { kind: 'tick', t: 100 + FALLBACK_SWITCH_TIME_MS }).state.mode).toBe('TextOnly');
  });

  it('reconnect: one attempt per RECONNECT_INTERVAL_MS counted from the previous attempt, none earlier', () => {
    let s = run(startVoiceMode(0), [{ kind: 'socketError', t: 100 }]);
    expect(voiceModeStep(s, { kind: 'tick', t: RECONNECT_INTERVAL_MS - 1 })).toEqual({ state: s, effects: [] });
    const r = voiceModeStep(s, { kind: 'tick', t: RECONNECT_INTERVAL_MS });
    expect(r.effects).toEqual([{ type: 'connect' }]);
    expect(r.state.mode).toBe('Connecting');
    // The attempt fails again; the next one is a full interval after this one, not after the failure.
    s = voiceModeStep(r.state, { kind: 'socketClosed', t: RECONNECT_INTERVAL_MS + 300 }).state;
    expect(s.mode).toBe('TextOnly');
    expect(voiceModeStep(s, { kind: 'tick', t: 2 * RECONNECT_INTERVAL_MS - 1 }).effects).toEqual([]);
    expect(voiceModeStep(s, { kind: 'tick', t: 2 * RECONNECT_INTERVAL_MS }).effects).toEqual([{ type: 'connect' }]);
    // A successful attempt returns to Voice.
    expect(voiceModeStep(r.state, { kind: 'ready' }).state.mode).toBe('Voice');
  });

  it('ignores ready, ack and sent in TextOnly', () => {
    const t = run(startVoiceMode(0), [{ kind: 'socketError', t: 1 }]);
    expect(voiceModeStep(t, { kind: 'ready' }).state).toBe(t);
    expect(voiceModeStep(t, { kind: 'sent', t: 2, id: 'z' }).state).toBe(t);
  });

  it('voice toggle off discards audio but keeps captions', () => {
    const off = run(voice(), [{ kind: 'toggleVoice', on: false }]);
    expect(acceptsAudio(voice())).toBe(true);
    expect(acceptsAudio(off)).toBe(false);
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    c.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
    c.setVoiceOn(false);
    c.onRelayMessage(audioMsg, false);
    c.onRelayMessage({ v: 1, type: 'caption', id: 'x', utteranceId: 'u', text: 'Hi there', final: true }, false);
    expect(w.log.audio).toBe(0);
    expect(w.log.captions).toEqual([{ text: 'Hi there', source: 'relay' }]);
    c.setVoiceOn(true);
    c.onRelayMessage(audioMsg, false);
    expect(w.log.audio).toBe(1);
  });
});

// ---- Coach behaviour --------------------------------------------------------------------------

describe('voice coach', () => {
  const ready = (c: ReturnType<typeof createVoiceCoach>) => c.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);

  it('sends lesson-start, mistake, success and question; reports the same generic indication for each', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    c.startLesson('demo', 'hello', false);
    c.handleEffect({ type: 'mistake', item: 'hello', mistake: { code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'h' } }, false);
    c.handleEffect({ type: 'success', item: 'hello', streak: 1 }, false);
    c.ask('hello', 'how?', false);
    expect(w.log.sent.map((m) => (m.type === 'voice_event' ? m.event.type : m.type))).toEqual(['lesson-start', 'mistake', 'success', 'question']);
    expect(w.log.indications).toBe(4);
    expect(w.log.captions).toEqual([]); // spoken prompts get their captions from the Relay
  });

  it('while Paused no mistake event is sent, and it does not use up the cooldown', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    const e: LessonEffect = { type: 'mistake', item: 'hello', mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } };
    c.handleEffect(e, true);
    expect(w.log.sent).toHaveLength(0);
    c.handleEffect(e, false);
    expect(w.log.sent).toHaveLength(1);
  });

  it('cooldown: a second event of the same item and type inside the window is dropped, at exactly the window it goes through', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    const ok: LessonEffect = { type: 'success', item: 'hello', streak: 1 };
    c.handleEffect(ok, false);
    w.at(VOICE_EVENT_COOLDOWN_MS - 1);
    c.handleEffect(ok, false);
    expect(w.log.sent).toHaveLength(1);
    w.at(VOICE_EVENT_COOLDOWN_MS);
    c.handleEffect(ok, false);
    expect(w.log.sent).toHaveLength(2);
    c.handleEffect({ type: 'success', item: 'other', streak: 1 }, false); // another item is independent
    expect(w.log.sent).toHaveLength(3);
  });

  it('a question dropped by the cooldown shows an on-screen note', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    c.ask('hello', 'one', false);
    c.ask('hello', 'two', false);
    expect(w.log.sent).toHaveLength(1);
    expect(w.log.notes).toHaveLength(1);
  });

  it('text-only mode: local captions, nothing sent, no sent indication', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    c.socketError();
    expect(c.mode()).toBe('TextOnly');
    c.handleEffect({ type: 'success', item: 'hello', streak: 2 }, false);
    expect(w.log.sent).toHaveLength(0);
    expect(w.log.indications).toBe(0);
    expect(w.log.captions).toEqual([{ text: captionFor({ type: 'success', coach: 'bones', item: 'hello', streak: 2 }), source: 'local' }]);
  });

  it('a failed send falls back to a local caption', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    w.setSendOk(false);
    c.ask('hello', 'hi', false);
    expect(w.log.captions).toHaveLength(1);
    expect(w.log.indications).toBe(0);
  });

  it('end to end with a fake clock: no ack leads to TextOnly at the boundary and a reconnect later', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    ready(c);
    c.startLesson('demo', 'hello', false);
    w.at(FALLBACK_SWITCH_TIME_MS - 1);
    c.tick();
    expect(c.mode()).toBe('Voice');
    w.at(FALLBACK_SWITCH_TIME_MS);
    c.tick();
    expect(c.mode()).toBe('TextOnly');
    expect(w.log.closes).toBe(1);
    w.at(FALLBACK_SWITCH_TIME_MS + RECONNECT_INTERVAL_MS);
    c.tick();
    expect(w.log.connects).toBe(1);
    expect(c.mode()).toBe('Connecting');
  });

  it('a transcript from push-to-talk becomes a question for the current item; hello is sent on open', () => {
    const w = fakeWorld();
    const c = createVoiceCoach(w.deps);
    c.socketOpened('client-1');
    ready(c);
    c.startLesson('demo', 'hello', false);
    c.onRelayMessage({ v: 1, type: 'user_transcript', id: 'm', text: 'what is next' }, false);
    const last = w.log.sent[w.log.sent.length - 1];
    expect(w.log.sent[0]).toEqual({ v: 1, type: 'hello', clientId: 'client-1' });
    // The transcript is a question, which the cooldown holds back right after lesson-start only if same type: it is not.
    expect(last).toMatchObject({ type: 'voice_event', event: { type: 'question', item: 'hello', text: 'what is next' } });
  });
});

// ---- P27 --------------------------------------------------------------------------------------

describe('P27 voice cooldown and Paused suppression', () => {
  const eventArb: fc.Arbitrary<VoiceEvent> = fc
    .tuple(fc.constantFrom('a', 'b'), fc.constantFrom('lesson-start', 'mistake', 'success', 'question'))
    .map(([item, type]): VoiceEvent => {
      switch (type) {
        case 'lesson-start': return { type, coach: 'bones', lessonId: 'L', item };
        case 'mistake': return { type, coach: 'bones', item, code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' };
        case 'success': return { type, coach: 'bones', item, streak: 1 };
        default: return { type: 'question', coach: 'bones', item, text: 'q' };
      }
    });
  const stream = fc.array(fc.record({ dt: fc.integer({ min: 0, max: 3000 }), event: eventArb, paused: fc.boolean() }), { maxLength: 80 });

  it('cooldown filter: at most one per (item, type) per window, never a mistake while Paused, and exactly the events a reference allows', () => {
    fc.assert(
      fc.property(stream, (steps) => {
        let state: CooldownState = EMPTY_COOLDOWN;
        let t = 0;
        const sent: { t: number; key: string; type: string; paused: boolean }[] = [];
        for (const s of steps) {
          t += s.dt;
          const d = cooldownStep(state, s.event, t, s.paused);
          const key = `${s.event.item}|${s.event.type}`;
          // Reference: allowed iff not (mistake while paused) and no sent event of this key within the window.
          const recent = sent.some((x) => x.key === key && t - x.t < VOICE_EVENT_COOLDOWN_MS);
          const expected = !(s.event.type === 'mistake' && s.paused) && !recent;
          if (d.send !== expected) return false;
          if (d.send) sent.push({ t, key, type: s.event.type, paused: s.paused });
          state = d.state;
        }
        const byKey = new Map<string, number[]>();
        for (const x of sent) byKey.set(x.key, [...(byKey.get(x.key) ?? []), x.t]);
        for (const times of byKey.values()) for (let i = 1; i < times.length; i++) if ((times[i] as number) - (times[i - 1] as number) < VOICE_EVENT_COOLDOWN_MS) return false;
        return !sent.some((x) => x.type === 'mistake' && x.paused);
      }),
    );
  });

  it('through the coach: the messages that reach the socket obey the same rules', () => {
    fc.assert(
      fc.property(stream, (steps) => {
        const w = fakeWorld();
        const c = createVoiceCoach(w.deps);
        c.onRelayMessage({ v: 1, type: 'ready', sessionId: 's' }, false);
        let t = 0;
        const times: { t: number; key: string; type: string; paused: boolean }[] = [];
        for (const s of steps) {
          t += s.dt;
          w.at(t);
          const before = w.log.sent.length;
          if (s.event.type === 'lesson-start') c.startLesson(s.event.lessonId, s.event.item, s.paused);
          else if (s.event.type === 'question') c.ask(s.event.item, s.event.text, s.paused);
          else if (s.event.type === 'mistake') c.handleEffect({ type: 'mistake', item: s.event.item, mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } }, s.paused);
          else c.handleEffect({ type: 'success', item: s.event.item, streak: 1 }, s.paused);
          if (w.log.sent.length > before) times.push({ t, key: `${s.event.item}|${s.event.type}`, type: s.event.type, paused: s.paused });
          // Acks keep the mode in Voice so every allowed event is really sent.
          const m = w.log.sent[w.log.sent.length - 1];
          if (m && m.type === 'voice_event') c.onRelayMessage({ v: 1, type: 'ack', id: m.id }, s.paused);
        }
        const last = new Map<string, number>();
        for (const x of times) {
          const prev = last.get(x.key);
          if (prev !== undefined && x.t - prev < VOICE_EVENT_COOLDOWN_MS) return false;
          last.set(x.key, x.t);
        }
        return !times.some((x) => x.type === 'mistake' && x.paused);
      }),
    );
  });
});

// ---- P28 --------------------------------------------------------------------------------------

describe('P28 voice output never affects judgement', () => {
  const m: LessonManifest = {
    id: 'm', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['s0', 's1', 's2'],
    items: ['a', 'b', 'c'].map((id) => ({ id, label: id, recording: `r/${id}.json`, pass: { consecutiveCorrect: 2 } })),
    levels: [{ id: 'L1', items: ['a', 'b'] }, { id: 'L2', items: ['c'] }],
  };
  const bad = { status: 'mistake' as const, mistake: { code: 'c', bodyPart: 'b', expected: 'e', actual: 'a', hint: 'h' } };
  const relayArb: fc.Arbitrary<RelayMessage> = fc.oneof(
    fc.constant<RelayMessage>({ v: 1, type: 'ready', sessionId: 's' }),
    fc.string().map((id): RelayMessage => ({ v: 1, type: 'ack', id })),
    fc.string().map((text): RelayMessage => ({ v: 1, type: 'caption', id: 'x', utteranceId: 'u', text, final: true })),
    fc.constant<RelayMessage>(audioMsg),
    fc.string().map((text): RelayMessage => ({ v: 1, type: 'user_transcript', id: 'x', text })),
    fc.boolean().map((retryable): RelayMessage => ({ v: 1, type: 'unavailable', reason: 'down', retryable })),
    fc.string().map((message): RelayMessage => ({ v: 1, type: 'error', code: 'e', message })),
    fc.constant<RelayMessage>({ v: 1, type: 'pong', t: 0 }),
    fc.constant<RelayMessage>({ v: 1, type: 'speech_end', id: 'x', utteranceId: 'u' }),
  );
  type Noise = { relay: RelayMessage[]; close: boolean; error: boolean; tickBy: number };
  const noiseArb: fc.Arbitrary<Noise> = fc.record({ relay: fc.array(relayArb, { maxLength: 3 }), close: fc.boolean(), error: fc.boolean(), tickBy: fc.integer({ min: 0, max: 15_000 }) });
  const stepArb = fc.record({ kind: fc.constantFrom('ok', 'bad', 'unc', 'abandon', 'undo', 'redo'), noise: noiseArb });

  const toAction = (kind: string, s: LessonSession): Action => {
    const cur = s.state.currentItem ?? 'a';
    switch (kind) {
      case 'ok': return { type: 'result', item: cur, result: { status: 'correct' } };
      case 'bad': return { type: 'result', item: cur, result: bad };
      case 'unc': return { type: 'result', item: cur, result: { status: 'uncertain' } };
      case 'abandon': return { type: 'abandon', item: cur };
      case 'undo': return { type: 'undo' };
      default: return { type: 'redo' };
    }
  };

  it('Lesson_State and effects are identical with and without arbitrary relay traffic, disconnects and errors', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 40 }), (steps) => {
        // Run 1: the lesson alone.
        let alone = createSession(m);
        const aloneTrace: unknown[] = [];
        for (const s of steps) {
          const o = stepSession(alone, toAction(s.kind, alone), m);
          alone = o.session;
          aloneTrace.push({ state: alone.state, effects: o.effects });
        }
        // Run 2: the same lesson with a coach consuming its effects and arbitrary noise from the Relay.
        const w = fakeWorld();
        const coach = createVoiceCoach(w.deps);
        let t = 0;
        let withVoice = createSession(m);
        const voiceTrace: unknown[] = [];
        coach.startLesson('m', withVoice.state.currentItem ?? 'a', false);
        for (const s of steps) {
          t += 700;
          w.at(t);
          for (const msg of s.noise.relay) coach.onRelayMessage(msg, false);
          if (s.noise.close) coach.socketClosed();
          if (s.noise.error) coach.socketError();
          t += s.noise.tickBy;
          w.at(t);
          coach.tick();
          const o = stepSession(withVoice, toAction(s.kind, withVoice), m);
          withVoice = o.session;
          for (const e of o.effects) coach.handleEffect(e, false);
          voiceTrace.push({ state: withVoice.state, effects: o.effects });
        }
        expect(voiceTrace).toEqual(aloneTrace);
        return true;
      }),
    );
  });

  it('the voice module does not import the lesson engine, checkers or interpreters at runtime', () => {
    const dir = new URL('.', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) {
      const text = readFileSync(new URL(f, dir), 'utf8');
      const imports = text.split('\n').filter((l) => /^import\s/.test(l));
      for (const line of imports) {
        if (/from '\.\.\/(lesson|checker|interpreter|gate)\//.test(line)) expect(line, `${f}: ${line}`).toMatch(/^import type /);
      }
      expect(text).not.toMatch(/@aws-sdk|AWS_/);
    }
  });
});

describe('sentence (screens-look review: no doubled full stop)', () => {
  it('ends once, never with ".." and keeps "!", "?" and an ellipsis', async () => {
    const { sentence } = await import('./captions');
    expect(sentence('Try again')).toBe('Try again.');
    expect(sentence('Try again.')).toBe('Try again.');
    expect(sentence('Try again..')).toBe('Try again.');
    expect(sentence('Well done!')).toBe('Well done!');
    expect(sentence('Wait...')).toBe('Wait...');
    expect(sentence('One.. two.')).toBe('One. two.');
    expect(sentence('  ')).toBe('');
    fc.assert(
      fc.property(fc.array(fc.constantFrom('a', 'b', ' ', '.', '!'), { maxLength: 30 }), (cs) => {
        const out = sentence(cs.join(''));
        expect(/(?<!\.)\.\.(?!\.)/.test(out), out).toBe(false);
      }),
    );
  });
});
