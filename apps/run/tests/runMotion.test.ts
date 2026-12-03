// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SoundCueName, SoundOutput } from '../../../skeleton/index';
import type { RunAssets } from '../draw/render';
import { mountRun } from '../play/run';
import type { RunScreen } from '../play/run';

const bmp = (): ImageBitmap => ({ width: 10, height: 10, close: () => undefined }) as unknown as ImageBitmap;
const assets: RunAssets = { photo: bmp(), hero: bmp(), monster: bmp(), treasure: bmp() };

interface Call { name: string; args: unknown[]; alpha: number; fill: unknown }
let calls: Call[] = [];
const recordingCtx = (): unknown => {
  const t: Record<string, unknown> = { globalAlpha: 1, fillStyle: '' };
  return new Proxy(t, {
    get: (o, n: string) => (n in o ? o[n] : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : (...args: unknown[]) => void calls.push({ name: n, args, alpha: o.globalAlpha as number, fill: o.fillStyle })),
    set: (o, n: string, v) => ((o[n] = v), true),
  });
};
HTMLCanvasElement.prototype.getContext = (() => recordingCtx()) as unknown as typeof HTMLCanvasElement.prototype.getContext;

beforeEach(() => {
  calls = [];
  Object.defineProperty(document, 'hidden', { value: false, configurable: true });
});
afterEach(() => void (document.body.innerHTML = ''));

/** Runs frames of 50 ms until the first hit, and returns the screen, the root and the frame time of that hit. */
function runToFirstHit(reduced: boolean, sound?: SoundOutput): { root: HTMLElement; screen: RunScreen; hitFrameCalls: Call[] } {
  const root = document.createElement('div');
  document.body.append(root);
  const queue: ((t: number) => void)[] = [];
  const screen = mountRun(document, root, { assets, level: 'L4', seed: 3, reducedMotion: () => reduced, sound, raf: (cb) => (queue.push(cb), queue.length), caf: () => void (queue.length = 0) });
  let now = 0;
  for (let i = 0; i < 4000; i++) {
    const cb = queue.shift();
    if (!cb) break;
    now += 50;
    const livesBefore = screen.state().lives;
    calls = [];
    cb(now);
    if (screen.state().lives < livesBefore) return { root, screen, hitFrameCalls: [...calls] };
  }
  throw new Error('no hit happened');
}

describe('reduced motion and Motion off (Req 4.8)', () => {
  it('shakes and flashes on a hit when motion is allowed (so the check below can catch them)', () => {
    const { hitFrameCalls } = runToFirstHit(false);
    expect(hitFrameCalls.some((c) => c.name === 'translate')).toBe(true);
    expect(hitFrameCalls.some((c) => c.name === 'fillRect' && c.alpha > 0 && c.alpha < 1)).toBe(true);
  });

  it('never shakes or flashes under reduced motion: no translate, no partly see-through fill, on the hit frame', () => {
    const { hitFrameCalls } = runToFirstHit(true);
    expect(hitFrameCalls.some((c) => c.name === 'translate')).toBe(false);
    expect(hitFrameCalls.some((c) => c.name === 'fillRect' && c.alpha > 0 && c.alpha < 1)).toBe(false);
  });

  it('shows a static "Ouch!" caption and fewer hearts instead, with the same rules', () => {
    for (const reduced of [true, false]) {
      const { root, screen } = runToFirstHit(reduced);
      expect(root.querySelector('.run-caption')?.textContent).toContain('Ouch!');
      expect(root.querySelector('.run-header')?.textContent).toContain('Lives: 2 of 3');
      expect(screen.state().lives).toBe(2);
    }
  });

  it('plays out the same run either way (motion changes the drawing, never the rules)', () => {
    const a = runToFirstHit(true).screen.state();
    const b = runToFirstHit(false).screen.state();
    expect(a).toEqual(b);
  });

  it('applies no animation or flash class and no animation rule anywhere in the run screen, in either mode', () => {
    for (const reduced of [true, false]) {
      const { root } = runToFirstHit(reduced);
      expect(root.querySelectorAll('[data-anim]')).toHaveLength(0);
      for (const el of root.querySelectorAll('[class]')) expect(el.className, el.tagName).not.toMatch(/shake|flash|blink|pulse|bounce|spin|anim/i);
      for (const st of root.querySelectorAll('style')) expect(st.textContent).not.toMatch(/@keyframes|animation\s*:|animation-name/i);
    }
  });
});

describe('sound cues in the run (Req 4.7, 4.9)', () => {
  const fakeSound = (): { sound: SoundOutput; played: SoundCueName[] } => {
    const played: SoundCueName[] = [];
    return { played, sound: { play: (n) => void played.push(n), playTone: () => undefined, setEnabled: () => undefined, enabled: () => true, close: () => undefined } };
  };

  it('asks for a cue for each event, and shows its caption', () => {
    const { sound, played } = fakeSound();
    const { root } = runToFirstHit(false, sound);
    expect(played).toContain('hit');
    expect(played.every((p) => ['move', 'grab', 'hit', 'end'].includes(p))).toBe(true);
    expect(root.querySelector('.run-caption span')?.getAttribute('data-cue')).toBe('hit');
  });

  it('shows the same captions with no sound output at all', () => {
    const { root } = runToFirstHit(false, undefined);
    expect(root.querySelector('.run-caption')?.textContent).toContain('Ouch!');
  });
});
