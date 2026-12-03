import { describe, expect, it } from 'vitest';
import { liveRegionLabel } from '../coach/text';
import { createLiveRegion, type LiveRegionElement } from '../a11y/liveRegion';
import type { CoachSkinId } from '../types/coach';
import type { GateState } from '../gate/gate';
import type { CheckResult } from '../types/judging';
import { createAvatar, DEFAULT_COLORS } from './renderer';

const gate = (phase: GateState['phase']): GateState => ({ phase });
const mistake: CheckResult = { status: 'mistake', mistake: { code: 'c', bodyPart: 'Left hand', expected: 'chin', actual: 'cheek', hint: 'move to chin' } };
const correct: CheckResult = { status: 'correct' };

function world(coach: CoachSkinId, reduced = true) {
  const calls: { name: string; args: unknown[] }[] = [];
  const sets: { prop: string; value: unknown }[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, name: string) {
      if (name === 'measureText') return (s: string) => ({ width: s.length * 8 });
      return (...args: unknown[]) => void calls.push({ name, args });
    },
    set: (_t, prop: string, value) => (sets.push({ prop, value }), true),
  });
  const canvas = { width: 0, height: 0, clientWidth: 800, clientHeight: 400, getContext: () => ctx } as unknown as HTMLCanvasElement;
  let frameCb: (() => void) | null = null;
  const win = { devicePixelRatio: 1, requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 1), cancelAnimationFrame: () => void (frameCb = null) };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const live = createLiveRegion({ createElement: () => el });
  const heard: string[] = [];
  const speak = live.announce;
  live.announce = (m) => (heard.push(m), speak(m));
  const avatar = createAvatar({ canvas, win, now: () => 0, live, reducedMotion: () => reduced, colors: DEFAULT_COLORS, coach });
  avatar.start();
  const frame = (): void => {
    calls.length = 0;
    sets.length = 0;
    frameCb?.();
  };
  return { avatar, calls, sets, heard, frame };
}
const arcs = (w: ReturnType<typeof world>) => w.calls.filter((c) => c.name === 'arc').map((c) => c.args as number[]);
const texts = (w: ReturnType<typeof world>) => w.calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0]));

describe('the Avatar names the coach through its skin (12.1)', () => {
  it('labels the left half with the coach name, and the right half "You", for both skins', () => {
    for (const [coach, name] of [['bones', 'Bones'], ['ghost', 'Ghost']] as const) {
      const w = world(coach);
      w.frame();
      expect(texts(w)).toContain(name);
      expect(texts(w)).toContain('You');
      expect(texts(w).filter((t) => t === (name === 'Bones' ? 'Ghost' : 'Bones'))).toEqual([]);
    }
  });

  it('draws the paused banner the same way for both skins (Req 10.9)', () => {
    const run = (coach: CoachSkinId) => {
      const w = world(coach);
      w.avatar.onGateEffect({ type: 'pause' }, gate('Paused'));
      w.frame();
      return texts(w).filter((t) => t !== 'Bones' && t !== 'Ghost');
    };
    const a = run('bones');
    expect(run('ghost')).toEqual(a);
    expect(a.join()).toContain('Paused');
  });

  it('the success label is drawn by the Avatar for both skins', () => {
    for (const coach of ['bones', 'ghost'] as const) {
      const w = world(coach, false);
      w.avatar.showResult(correct);
      w.frame();
      expect(texts(w)).toContain('Correct');
    }
  });
});

describe('the live region announces the same states with either skin (12.4)', () => {
  it('the same announcements, in the same order, whichever coach is shown', () => {
    const run = (coach: CoachSkinId): string[] => {
      const w = world(coach);
      w.avatar.showResult(mistake);
      w.avatar.showResult(correct);
      w.avatar.onGateEffect({ type: 'announce', message: 'Paused: come back into view' }, gate('Paused'));
      w.avatar.onGateEffect({ type: 'announce', message: 'Resumed' }, gate('Active'));
      return w.heard;
    };
    expect(run('ghost')).toEqual(run('bones'));
    expect(run('ghost')).toEqual(['Left hand: move to chin', 'Correct', 'Paused: come back into view', 'Resumed']);
  });

  it('the live region is named after the coach', () => {
    expect(liveRegionLabel('Bones')).toBe('Bones updates');
    expect(liveRegionLabel('Ghost')).toBe('Ghost updates');
  });
});
