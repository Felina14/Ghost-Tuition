import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOME_SOUND_MASTER_GAIN, HOME_SOUND_MASTER_GAIN_MAX } from '../constants';
import { CUE_VISIBLE_EFFECT, createHomeSound, HOME_CUES, type HomeAudioContext } from './homeSound';

/** Requirement 7.5, written here: at most 0.25. */
const MAX_GAIN = 0.25;

/** A stand-in for Web Audio that records every node the sound makes. It has exactly the methods the sound may use, and nothing else to reach for. */
function fakeContext() {
  const made: string[] = [];
  let masterGain = -1;
  let gains = 0;
  let started = 0;
  let stopped = 0;
  const calls: string[] = [];
  const param = () => ({ value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
  const node = () => ({ connect: () => undefined, disconnect: () => undefined });
  const ctx: HomeAudioContext = {
    currentTime: 0,
    destination: { dest: true },
    sampleRate: 8000,
    createOscillator: () => (made.push('oscillator'), { ...node(), type: '', frequency: param(), start: () => void (started += 1), stop: () => void (stopped += 1) }),
    createGain: () => {
      made.push('gain');
      gains += 1;
      const g = { ...node(), gain: param() };
      if (gains === 1) {
        // The first gain made is the master: remember what it is set to.
        Object.defineProperty(g.gain, 'value', { get: () => masterGain, set: (v: number) => void (masterGain = v) });
      }
      return g;
    },
    createBiquadFilter: () => (made.push('filter'), { ...node(), type: '', frequency: param(), Q: param() }),
    createBuffer: (_c, len) => (made.push('buffer'), { getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => (made.push('noise'), { ...node(), buffer: null, loop: false, start: () => void (started += 1), stop: () => void (stopped += 1) }),
    resume: () => (calls.push('resume'), Promise.resolve()),
    suspend: () => (calls.push('suspend'), Promise.resolve()),
    close: () => (calls.push('close'), Promise.resolve()),
  };
  return { ctx, made, calls, master: () => masterGain, started: () => started, stopped: () => stopped };
}
function setup() {
  const f = fakeContext();
  let factoryCalls = 0;
  const sound = createHomeSound({ createContext: () => (factoryCalls += 1, f.ctx) });
  return { f, sound, factoryCalls: () => factoryCalls };
}

describe('the Home sound gate and toggle (P26; Req 7.2, 7.3)', () => {
  it('is off by default, and makes no audio context before the first click or key, even with the toggle on and cues asked for', () => {
    const { sound, factoryCalls, f } = setup();
    expect(sound.isOn()).toBe(false);
    sound.play('pop');
    sound.setOn(true);
    sound.play('creak');
    sound.play('bell');
    expect(factoryCalls()).toBe(0);
    expect(f.made).toEqual([]);
  });

  it('with the gate open and the toggle off it still plays nothing and makes no context', () => {
    const { sound, factoryCalls } = setup();
    sound.openGate();
    sound.play('pop');
    sound.play('rattle');
    expect(factoryCalls()).toBe(0);
  });

  it('with the toggle on after the gate, it makes the context once, starts the night ambience, and plays each cue', () => {
    const { sound, factoryCalls, f } = setup();
    sound.openGate();
    sound.setOn(true);
    expect(factoryCalls()).toBe(1);
    expect(f.started()).toBeGreaterThan(0); // the ambience
    for (const cue of HOME_CUES) {
      const before = f.made.length;
      sound.play(cue);
      expect(f.made.length, cue).toBeGreaterThan(before);
    }
    expect(factoryCalls()).toBe(1);
  });

  it('also starts when the toggle was already on as the gate opens, and the toggle going off stops the ambience and every cue', () => {
    const { sound, factoryCalls, f } = setup();
    sound.setOn(true);
    expect(factoryCalls()).toBe(0);
    sound.openGate();
    expect(factoryCalls()).toBe(1);
    const startedBefore = f.started();
    expect(startedBefore).toBeGreaterThan(0);
    sound.setOn(false);
    expect(f.stopped()).toBeGreaterThan(0);
    const made = f.made.length;
    sound.play('pop');
    expect(f.made.length).toBe(made);
  });
});

describe('what the sounds are made of (P27; Req 7.4, 7.5)', () => {
  it('uses only oscillators, filtered noise and gains, with the master gain at 0.2 (at most 0.25)', () => {
    expect(HOME_SOUND_MASTER_GAIN).toBeLessThanOrEqual(MAX_GAIN);
    expect(HOME_SOUND_MASTER_GAIN_MAX).toBe(MAX_GAIN);
    const { sound, f } = setup();
    sound.openGate();
    sound.setOn(true);
    for (const cue of HOME_CUES) sound.play(cue);
    expect(new Set(f.made)).toEqual(new Set(['oscillator', 'gain', 'filter', 'buffer', 'noise']));
    expect(f.master()).toBe(HOME_SOUND_MASTER_GAIN);
    expect(f.master()).toBeLessThanOrEqual(MAX_GAIN);
  });

  it('loads no audio file: the source has no fetch, Audio element, media element or file URL', () => {
    const src = readFileSync(join(import.meta.dirname, 'homeSound.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/\bfetch\s*\(|new\s+Audio\b|HTMLAudioElement|createMediaElementSource|decodeAudioData|XMLHttpRequest/);
    expect(src).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac|webm)\b/i);
    expect(src).not.toMatch(/https?:\/\//);
  });
});

describe('failures and the hidden tab (P28; Req 7.6, 7.7)', () => {
  it('a missing context is a silent no-op and asks only once', () => {
    let asked = 0;
    const sound = createHomeSound({ createContext: () => (asked += 1, null) });
    sound.openGate();
    sound.setOn(true);
    expect(() => {
      sound.play('pop');
      sound.play('bell');
      sound.suspend();
      sound.resume();
    }).not.toThrow();
    expect(asked).toBe(1);
  });

  it('a context that throws while it is made, while a cue plays or while it suspends never throws out, and then stays silent', () => {
    const making = createHomeSound({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    making.openGate();
    expect(() => making.setOn(true)).not.toThrow();
    expect(() => making.play('pop')).not.toThrow();

    const f = fakeContext();
    let creates = 0;
    const playing = createHomeSound({ createContext: () => (creates += 1, f.ctx) });
    playing.openGate();
    playing.setOn(true);
    f.ctx.createOscillator = () => {
      throw new Error('boom');
    };
    expect(() => playing.play('pop')).not.toThrow();
    const made = f.made.length;
    expect(() => playing.play('creak')).not.toThrow();
    expect(f.made.length).toBe(made);
    expect(creates).toBe(1);

    const g = fakeContext();
    g.ctx.suspend = () => {
      throw new Error('nope');
    };
    const sus = createHomeSound({ createContext: () => g.ctx });
    sus.openGate();
    sus.setOn(true);
    expect(() => sus.suspend()).not.toThrow();
    const h = fakeContext();
    h.ctx.suspend = () => Promise.reject(new Error('async'));
    const sus2 = createHomeSound({ createContext: () => h.ctx });
    sus2.openGate();
    sus2.setOn(true);
    expect(() => sus2.suspend()).not.toThrow();
  });

  it('hidden suspends the context and visible resumes it; before any context they do nothing', () => {
    const { sound, f } = setup();
    expect(() => {
      sound.suspend();
      sound.resume();
    }).not.toThrow();
    sound.openGate();
    sound.setOn(true);
    f.calls.length = 0;
    sound.suspend();
    sound.resume();
    expect(f.calls).toEqual(['suspend', 'resume']);
  });
});

describe('every sound has a visible twin (P29; Req 7.8)', () => {
  it('pairs each cue with what is seen, and the table covers every cue and nothing else', () => {
    expect(Object.keys(CUE_VISIBLE_EFFECT).sort()).toEqual([...HOME_CUES].sort());
    expect([...HOME_CUES].sort()).toEqual(['bell', 'creak', 'pop', 'rattle']);
    for (const cue of HOME_CUES) expect(CUE_VISIBLE_EFFECT[cue].length, cue).toBeGreaterThan(10);
  });
});
