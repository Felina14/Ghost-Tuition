import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BEAT_MAX_MS, MAX_RECAP_CHARS } from '../constants';
import type { ClientMessage, RelayMessage } from '../voice/events';
import { beatMs, textBeatLengthMs } from './beat';
import { createChant, textToRead } from './chant';
import { createBeatPlayer, type BeatAudio } from './beatPlayer';

// The chant controller (app-ghostwriter tasks 8.3, 8.5, 8.6) with a fake beat audio, a fake relay link and a fake clock.

function setup(over: { canSpeak?: boolean; sendOk?: boolean; bpm?: number | null; text?: string; audio?: boolean } = {}) {
  let clock = 0;
  let timer: (() => void) | null = null;
  const sent: ClientMessage[] = [];
  const listeners = new Set<(m: RelayMessage) => void>();
  const audioCalls: string[] = [];
  const audio: BeatAudio | null =
    over.audio === false
      ? null
      : { start: async () => (audioCalls.push('start'), true), now: () => clock / 1000, tone: () => undefined, setMuted: () => undefined, stop: () => void audioCalls.push('stop') };
  const player = createBeatPlayer({ audio, timers: { setInterval: (fn) => ((timer = fn), 1), clearInterval: () => void (timer = null) }, now: () => clock });
  let n = 0;
  const state = { text: over.text ?? 'Ghost, ghost, we wrote A.', bpm: over.bpm === undefined ? 90 : over.bpm, canSpeak: over.canSpeak ?? true };
  const chant = createChant({
    player,
    link: {
      send: (m) => (over.sendOk === false ? false : (sent.push(m), true)),
      onMessage: (l) => (listeners.add(l), () => void listeners.delete(l)),
    },
    coach: 'ghost',
    text: () => state.text,
    bpm: () => state.bpm,
    canSpeak: () => state.canSpeak,
    newId: () => `id${++n}`,
  });
  const advance = (ms: number): void => {
    clock += ms;
    timer?.();
  };
  const hear = (m: RelayMessage): void => listeners.forEach((l) => l(m));
  return { chant, player, sent, listeners, advance, hear, state, audioCalls };
}

describe('textToRead', () => {
  it('cuts to MAX_RECAP_CHARS code points and trims, never splitting a character', () => {
    expect(textToRead('  hello  ')).toBe('hello');
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 900 }), (t) => {
        const out = textToRead(t);
        expect(Array.from(out).length).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(out).toBe(out.trim());
        expect(Array.from(t).join('').startsWith(Array.from(out).join('')) || t.includes(out)).toBe(true);
      }),
    );
    expect(Array.from(textToRead('😀'.repeat(500)))).toHaveLength(MAX_RECAP_CHARS);
  });
});

describe('Chant', () => {
  it('does nothing until start(): no message, no beat, no listener', () => {
    const s = setup();
    expect(s.sent).toEqual([]);
    expect(s.listeners.size).toBe(0);
    expect(s.chant.state()).toMatchObject({ phase: 'idle', voice: 'none' });
    expect(s.audioCalls).toEqual([]);
  });

  it('is on offer only with a valid tempo', () => {
    for (const bpm of [null, Number.NaN, 10, 500]) {
      const s = setup({ bpm: bpm as number | null });
      expect(s.chant.available()).toBe(false);
      s.chant.start();
      expect(s.sent).toEqual([]);
      expect(s.chant.state().phase).toBe('idle');
    }
    expect(setup().chant.available()).toBe(true);
  });

  it('start() plays the beat and asks for the text to be read: one recap_speak with the coach and the text as shown', () => {
    const s = setup();
    s.chant.start();
    expect(s.sent).toEqual([{ v: 1, type: 'recap_speak', id: 'id1', coach: 'ghost', text: 'Ghost, ghost, we wrote A.' }]);
    expect(s.chant.state()).toMatchObject({ phase: 'playing', voice: 'speaking' });
    expect(s.audioCalls).toEqual(['start']);
  });

  it('sends at most MAX_RECAP_CHARS characters of a long text', () => {
    const s = setup({ text: 'அ'.repeat(900) });
    s.chant.start();
    const m = s.sent[0];
    expect(m?.type).toBe('recap_speak');
    expect(m?.type === 'recap_speak' ? Array.from(m.text).length : 0).toBe(MAX_RECAP_CHARS);
  });

  it('a beat with a voice ends one beat after speech_end for its own id, and ignores another id', () => {
    const s = setup();
    s.chant.start();
    s.hear({ v: 1, type: 'speech_end', id: 'other', utteranceId: 'u1' });
    expect(s.chant.state().voice).toBe('speaking');
    s.advance(4000);
    s.hear({ v: 1, type: 'speech_end', id: 'id1', utteranceId: 'u1' });
    expect(s.chant.state().voice).toBe('done');
    s.advance(beatMs(90) + 100);
    expect(s.chant.state().phase).toBe('ended');
    expect(s.listeners.size).toBe(0); // no listener is left behind
  });

  it('when the Relay says the recap cannot be read (its id, recap scope), the voice is unavailable and the beat plays for the length of the text', () => {
    const s = setup();
    s.chant.start();
    s.advance(500);
    s.hear({ v: 1, type: 'unavailable', reason: 'voice_unavailable', retryable: true, scope: 'recap', id: 'id1' });
    expect(s.chant.state()).toMatchObject({ phase: 'playing', voice: 'unavailable' });
    s.advance(textBeatLengthMs('Ghost, ghost, we wrote A.', 90) + 200);
    expect(s.chant.state().phase).toBe('ended');
  });

  it('an unavailable for another feature, or another id, is not about this reading', () => {
    const s = setup();
    s.chant.start();
    s.hear({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'transcribe', id: 'id1' });
    s.hear({ v: 1, type: 'unavailable', reason: 'x', retryable: true, scope: 'recap', id: 'zzz' });
    s.hear({ v: 1, type: 'unavailable', reason: 'x', retryable: true });
    expect(s.chant.state().voice).toBe('speaking');
    s.hear({ v: 1, type: 'error', code: 'busy', message: 'm', id: 'id1' });
    expect(s.chant.state().voice).toBe('unavailable');
  });

  it('without a voice (voice off, or the Relay not there) nothing is sent and the beat plays for the length of the text', () => {
    const off = setup({ canSpeak: false });
    off.chant.start();
    expect(off.sent).toEqual([]);
    expect(off.chant.state()).toMatchObject({ phase: 'playing', voice: 'none' });
    off.advance(textBeatLengthMs(off.state.text, 90) + 200);
    expect(off.chant.state().phase).toBe('ended');

    const closed = setup({ sendOk: false });
    closed.chant.start();
    expect(closed.chant.state()).toMatchObject({ phase: 'playing', voice: 'none' });
    expect(closed.listeners.size).toBe(0);
    closed.advance(textBeatLengthMs(closed.state.text, 90) + 200);
    expect(closed.chant.state().phase).toBe('ended');
  });

  it('with no sound at all the chant still runs: the text, the visual beat, no error', () => {
    const s = setup({ audio: false });
    s.chant.start();
    expect(s.chant.state()).toMatchObject({ phase: 'playing', sound: 'unavailable', voice: 'speaking' });
    s.advance(beatMs(90) * 2);
    expect(s.chant.state().marker).toBe(2);
  });

  it('stop() ends the beat and the listener; start() while playing does nothing more', () => {
    const s = setup();
    s.chant.start();
    s.chant.start();
    expect(s.sent).toHaveLength(1);
    s.chant.stop();
    expect(s.chant.state().phase).toBe('ended');
    expect(s.listeners.size).toBe(0);
    s.chant.stop();
  });

  it('never runs longer than BEAT_MAX_MS, and can be started again after it ends', () => {
    const s = setup();
    s.chant.start();
    for (let t = 0; t < BEAT_MAX_MS + 2000; t += 1000) s.advance(1000);
    expect(s.chant.state().phase).toBe('ended');
    s.chant.start();
    expect(s.chant.state().phase).toBe('playing');
    expect(s.sent).toHaveLength(2);
  });

  it('subscribers hear every change, and destroy() stops everything', () => {
    const s = setup();
    let heard = 0;
    s.chant.subscribe(() => void heard++);
    s.chant.start();
    expect(heard).toBeGreaterThan(0);
    s.chant.destroy();
    expect(s.chant.state().phase).toBe('ended');
    expect(s.listeners.size).toBe(0);
  });

  it('holds no way to reach the lesson: the controller and the player import nothing about the lesson, a Checker or an Interpreter', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['chant.ts', 'beatPlayer.ts', 'beat.ts', 'webBeatAudio.ts', 'chantView.ts']) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), 'utf8').replace(/\/\/.*$/gmu, '');
      expect(src, f).not.toMatch(/from '\.\.\/(lesson|session|checker|interpreter|slots)\//u);
      expect(src, f).not.toMatch(/LessonState|CheckResult|Interpreter|dispatch|stepSession/u);
    }
  });
});
