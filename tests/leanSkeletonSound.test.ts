// @vitest-environment jsdom
// lean-skeleton P73 (Req 4.3, 4.6): sound effects stay and play through skeleton/sound on correct and mistake events, and no speech audio path
// exists. With a fake audio context: Photo Run's correct event (a grab) and mistake event (a hit) each play their cue as one sine tone, and the
// Look bar board clicks when a counter moves. The context is a strict fake: anything but a gain or an oscillator (a buffer source for speech, a
// media-stream source for a microphone, a decoder) throws. It lives in the host `tests/` folder because it reads an App's cue table.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cueFor } from '../apps/run/draw/caption';
import type { RunEvent } from '../apps/run/game/types';
import { CUE_TONES, cueCaption } from '../skeleton/sound/cues';
import { createSoundOutput, type AudioContextLike } from '../skeleton/sound/output';
import { mountLookScreen } from './fixtures/lookScreen';

/** An audio context that only knows gains and oscillators, and records every tone. Any other node a speech or microphone path needs throws. */
function strictContext(): { ctx: AudioContextLike; tones: number[]; other: string[] } {
  const tones: number[] = [];
  const other: string[] = [];
  const base: AudioContextLike = {
    state: 'running',
    currentTime: 0,
    destination: {},
    resume: () => Promise.resolve(),
    close: () => Promise.resolve(),
    createGain: () => ({ connect: () => undefined, gain: { value: 1, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined } }) as never,
    createOscillator: () => {
      const i = tones.push(0) - 1;
      return { connect: () => undefined, type: 'sine', frequency: { set value(v: number) { tones[i] = v; } }, start: () => undefined, stop: () => undefined } as never;
    },
  };
  const ctx = new Proxy(base, {
    get(t, name) {
      if (name in t) return t[name as keyof AudioContextLike];
      other.push(String(name));
      throw new Error(`the sound effects used ${String(name)}`);
    },
  });
  return { ctx, tones, other };
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('P73: sound effects play on correct and mistake events, and there is no speech audio', () => {
  it('P73: for any run of correct (grab) and mistake (hit) events, each plays its own cue once, as one tone, with a caption; nothing else is made', () => {
    const eventArb = fc.constantFrom<RunEvent['kind']>('grab', 'hit').map((kind) => ({ kind }) as RunEvent);
    fc.assert(
      fc.property(fc.array(eventArb, { minLength: 1, maxLength: 20 }), (events) => {
        const f = strictContext();
        const out = createSoundOutput({ makeContext: () => f.ctx });
        out.setEnabled(true);
        for (const e of events) out.play(cueFor(e));
        expect(f.tones).toEqual(events.map((e) => CUE_TONES[e.kind === 'grab' ? 'grab' : 'hit'].freqHz));
        expect(f.other).toEqual([]);
        for (const e of events) expect(cueCaption(cueFor(e)).length).toBeGreaterThan(0);
      }),
    );
  });

  it('the correct and the mistake cue are different sounds, so they are told apart by ear as well as by their captions', () => {
    expect(cueFor({ kind: 'grab' } as RunEvent)).toBe('grab');
    expect(cueFor({ kind: 'hit' } as RunEvent)).toBe('hit');
    expect(CUE_TONES.grab.freqHz).not.toBe(CUE_TONES.hit.freqHz);
    expect(cueCaption('grab')).not.toBe(cueCaption('hit'));
  });

  it('the Look bar board clicks when a counter moves', () => {
    const t = mountLookScreen();
    t.frames(200); // the demonstration plays out
    t.key('ArrowUp');
    t.frames(2);
    expect(t.sounds).toContain('click');
    t.mounted.unmount();
  });

  it('no source file has a speech audio path: no decoder, speech synthesis or PCM speech playback (the Hub ambience makes its own noise buffers, which is sound, not speech)', () => {
    const repo = join(import.meta.dirname, '..');
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => (n === 'node_modules' || n === 'dist' ? [] : statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
    const sources = ['skeleton', 'apps', 'src'].flatMap((d) => walk(join(repo, d))).filter((p) => /\.ts$/.test(p) && !/\.test\.ts$/.test(p));
    const SPEECH = /decodeAudioData|speechSynthesis|SpeechSynthesisUtterance|pcm16|pcm_s16le|audio_chunk|playAudio/;
    expect(sources.filter((p) => SPEECH.test(readFileSync(p, 'utf8'))).map((p) => relative(repo, p))).toEqual([]);
  });
});
