import { describe, expect, it } from 'vitest';
import { liveRegionLabel } from '../coach/text';
import { createLiveRegion, type LiveRegionElement } from '../a11y/liveRegion';
import type { CoachSkinId } from '../types/coach';
import type { GateState } from '../gate/gate';
import type { LandmarkFrame, NormalisedFrame, Point3 } from '../types/frame';
import type { CheckResult } from '../types/judging';
import { createAvatar, DEFAULT_COLORS } from './renderer';

const P = (x: number, y: number): Point3 => ({ x, y, z: 0 });
function body(): NormalisedFrame {
  const pose = Array.from({ length: 33 }, (_, i) => P(((i % 5) - 2) * 0.1, -0.9 + (i % 3) * 0.05));
  Object.assign(pose, { 7: P(-0.4, -0.9), 8: P(0.4, -0.9), 11: P(-0.5, 0), 12: P(0.5, 0), 13: P(-0.8, 0.8), 14: P(0.8, 0.8), 15: P(-0.7, 1.6), 16: P(0.7, 1.6), 23: P(-0.4, 1.9), 24: P(0.4, 1.9) });
  return { mode: 'body', t: 0, confidence: 1, pose };
}
const raw = (): LandmarkFrame => ({
  t: 0, aspect: 4 / 3, confidence: 0.9, lowConfidence: false,
  parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } },
  pose: Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.3 + (i % 5) / 20, z: 0, visibility: 0.9 })),
});
const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });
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
  const avatar = createAvatar({ canvas, win, now: () => 0, live, reducedMotion: () => reduced, mode: 'body', colors: DEFAULT_COLORS, coach });
  avatar.setBones(body());
  avatar.setLearner(raw());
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

describe('the Avatar draws the coach through its skin (12.1)', () => {
  it('Bones draws the skeleton, the ghost draws a sheet with a scalloped hem, from the same frame', () => {
    const b = world('bones');
    b.frame();
    const g = world('ghost');
    g.frame();
    expect(b.calls.some((c) => c.name === 'quadraticCurveTo')).toBe(false);
    expect(g.calls.some((c) => c.name === 'quadraticCurveTo')).toBe(true);
    expect(arcs(g).filter((a) => a[3] === 0 && a[4] === Math.PI).length).toBeGreaterThanOrEqual(5);
  });

  it('labels the left half with the coach name, and the right half "You", for both skins', () => {
    for (const [coach, name] of [['bones', 'Bones'], ['ghost', 'Ghost']] as const) {
      const w = world(coach);
      w.frame();
      expect(texts(w)).toContain(name);
      expect(texts(w)).toContain('You');
      expect(texts(w).filter((t) => t === (name === 'Bones' ? 'Ghost' : 'Bones'))).toEqual([]);
    }
  });

  it('draws the learner skeleton, the mistake outline and label, and the paused banner the same way for both skins (Req 10.9)', () => {
    const run = (coach: CoachSkinId) => {
      const w = world(coach);
      w.avatar.showResult(mistake);
      w.frame();
      const mistakeTexts = texts(w).filter((t) => t !== 'Bones' && t !== 'Ghost');
      const learnerStrokeColours = w.sets.filter((s) => s.prop === 'strokeStyle' && s.value === DEFAULT_COLORS.accent).length;
      const outline = w.sets.filter((s) => s.prop === 'strokeStyle' && s.value === DEFAULT_COLORS.mistake).length;
      w.avatar.onGateEffect({ type: 'pause' }, gate('Paused'));
      w.frame();
      return { mistakeTexts, learnerStrokeColours, outline, paused: texts(w).filter((t) => t !== 'Bones' && t !== 'Ghost') };
    };
    const a = run('bones');
    const b = run('ghost');
    expect(b).toEqual(a);
    expect(a.mistakeTexts).toContain('Left hand: move to chin');
    expect(a.outline).toBeGreaterThan(0);
    expect(a.paused.join()).toContain('Paused');
  });

  it('the success glow and the label are drawn by the Avatar for both skins', () => {
    for (const coach of ['bones', 'ghost'] as const) {
      const w = world(coach, false);
      w.avatar.showResult(correct);
      w.frame();
      expect(texts(w)).toContain('Correct');
      expect(w.sets.some((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toBe(true); // the learner's glow
    }
  });
});

describe('the coach face follows the latest result (12.3)', () => {
  const brows = (w: ReturnType<typeof world>) => arcs(w).filter((a) => a[3] === 1.2 * Math.PI && a[4] === 1.8 * Math.PI).length;
  const happyEyes = (w: ReturnType<typeof world>) => arcs(w).filter((a) => a[3] === 1.1 * Math.PI && a[4] === 1.9 * Math.PI).length;

  for (const coach of ['bones', 'ghost'] as const) {
    it(`${coach}: friendly by default, encouraging after a mistake, cheering after a correct result, friendly again when paused`, () => {
      const w = world(coach);
      w.frame();
      expect([brows(w), happyEyes(w)]).toEqual([0, 0]);
      w.avatar.showResult(mistake);
      w.frame();
      expect([brows(w), happyEyes(w)]).toEqual([2, 0]);
      w.avatar.showResult(correct);
      w.frame();
      expect([brows(w), happyEyes(w)]).toEqual([0, 2]);
      w.avatar.clearResult();
      w.frame();
      expect([brows(w), happyEyes(w)]).toEqual([0, 0]);
      w.avatar.showResult(mistake);
      w.avatar.onGateEffect({ type: 'pause' }, gate('Paused'));
      w.frame();
      expect([brows(w), happyEyes(w)]).toEqual([0, 0]); // while paused the coach is calm, never reacting to an old result
    });
  }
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
