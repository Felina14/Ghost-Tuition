import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createLiveRegion, type LiveRegionElement } from '../a11y/liveRegion';
import { GLOW_BLUR_PX, RENDER_MAX_DPR, SUCCESS_GLOW_MS } from '../constants';
import { PAUSE_MESSAGE, RESUME_MESSAGE, type GateState } from '../gate/gate';
import type { LandmarkFrame, NormalisedFrame, Point3 } from '../types/frame';
import type { CheckResult } from '../types/judging';
import { backingSize, fitView, skeletonGeometry, viewFor } from './geometry';
import { glowAlpha, nonColourSignals, selectOverlay, type Overlay } from './overlay';
import { frameBounds, outlineBounds, partBounds, regionsFor } from './regions';
import { createAvatar, DEFAULT_COLORS, readColors } from './renderer';

const mistake = (bodyPart = 'Left hand', hint = 'move to chin'): CheckResult => ({ status: 'mistake', mistake: { code: 'c', bodyPart, expected: 'chin', actual: 'cheek', hint } });
const ok: CheckResult = { status: 'correct' };
const unc: CheckResult = { status: 'uncertain' };

// ---- 16.5 overlay selection -------------------------------------------------------------------

describe('selectOverlay', () => {
  it('nothing is shown without a result and without a pause', () => {
    expect(selectOverlay({ paused: false, result: null, reducedMotion: false }).kind).toBe('none');
  });
  it('mistake: outline and a text label naming the part, with the hint', () => {
    const o = selectOverlay({ paused: false, result: mistake(), reducedMotion: false });
    expect(o).toMatchObject({ kind: 'mistake', icon: 'cross', outline: 'solid', target: 'Left hand', label: 'Left hand: move to chin', announce: 'Left hand: move to chin' });
  });
  it('success: check icon and the word Correct, plus a fading glow', () => {
    expect(selectOverlay({ paused: false, result: ok, reducedMotion: false })).toMatchObject({ kind: 'success', icon: 'check', label: 'Correct', glow: 'fade', announce: 'Correct' });
  });
  it('success under Reduced_Motion: the same icon and text, and a steady glow instead of the fade (visual-design Req 6.4)', () => {
    expect(selectOverlay({ paused: false, result: ok, reducedMotion: true })).toMatchObject({ kind: 'success', icon: 'check', label: 'Correct', glow: 'steady' });
  });
  it('paused: dimmed skeleton, pause icon and the banner text, and it wins over any result', () => {
    for (const result of [null, ok, mistake(), unc]) {
      expect(selectOverlay({ paused: true, result, reducedMotion: false })).toMatchObject({ kind: 'paused', icon: 'pause', banner: true, dimLearner: true, label: PAUSE_MESSAGE });
    }
  });
  it('uncertain: dotted outline and Checking…, announced to nobody', () => {
    expect(selectOverlay({ paused: false, result: unc, reducedMotion: false })).toMatchObject({ kind: 'uncertain', icon: 'dots', outline: 'dotted', label: 'Checking…', announce: null });
  });

  it('every shown state has at least one non-colour signal; none has no signals', () => {
    const result = fc.oneof(fc.constant(null), fc.constant(ok), fc.constant(unc), fc.record({ bodyPart: fc.string({ minLength: 1 }), hint: fc.string({ minLength: 1 }) }).map(({ bodyPart, hint }) => mistake(bodyPart, hint)));
    fc.assert(
      fc.property(fc.boolean(), result, fc.boolean(), (paused, r, reducedMotion) => {
        const o: Overlay = selectOverlay({ paused, result: r, reducedMotion });
        const signals = nonColourSignals(o);
        if (o.kind === 'none') return signals.length === 0;
        // Icon and text for every state; and mistake and uncertain also have an outline.
        return signals.length >= 2 && o.icon !== 'none' && o.label.length > 0 && (o.kind !== 'mistake' || o.outline === 'solid') && (o.kind !== 'uncertain' || o.outline === 'dotted');
      }),
    );
  });

  it('Reduced_Motion never selects an animated glow, whatever the state', () => {
    fc.assert(fc.property(fc.boolean(), fc.constantFrom<CheckResult | null>(null, ok, unc, mistake()), (paused, r) => selectOverlay({ paused, result: r, reducedMotion: true }).glow !== 'fade'));
  });
});

describe('glowAlpha', () => {
  it('fades from 1 to 0 over SUCCESS_GLOW_MS and never rises (no flashing)', () => {
    expect(glowAlpha(0, false)).toBe(1);
    expect(glowAlpha(SUCCESS_GLOW_MS, false)).toBe(0);
    expect(glowAlpha(SUCCESS_GLOW_MS * 5, false)).toBe(0);
    fc.assert(
      fc.property(fc.double({ min: 0, max: SUCCESS_GLOW_MS * 2, noNaN: true }), fc.double({ min: 0, max: SUCCESS_GLOW_MS, noNaN: true }), (t, dt) => {
        const a = glowAlpha(t, false);
        const b = glowAlpha(t + dt, false);
        return a >= 0 && a <= 1 && b <= a;
      }),
    );
  });
  it('is 0 under Reduced_Motion and for times before the result', () => {
    expect(glowAlpha(100, true)).toBe(0);
    expect(glowAlpha(-5, false)).toBe(0);
  });
});

// ---- Regions, geometry, sizing ----------------------------------------------------------------

const P = (x: number, y: number): Point3 => ({ x, y, z: 0 });
const pose33 = (): Point3[] => Array.from({ length: 33 }, (_, i) => P(i / 10, (i % 7) / 10));
const body = (extra: Partial<Extract<NormalisedFrame, { mode: 'body' }>> = {}): NormalisedFrame => ({ mode: 'body', t: 0, confidence: 1, pose: pose33(), ...extra });

describe('body part regions', () => {
  it('maps generic anatomy names, case-insensitively, with anatomical sides', () => {
    expect(regionsFor('Left hand')[0]).toMatchObject({ source: 'leftHand' });
    expect(regionsFor('RIGHT HAND')[0]).toMatchObject({ source: 'rightHand' });
    expect(regionsFor('hands').map((r) => r.source)).toEqual(['leftHand', 'rightHand']);
    expect(regionsFor('left shoulder')[0]).toMatchObject({ source: 'pose', indices: [11] });
    expect(regionsFor('head')[0]?.indices).toHaveLength(11);
    expect(regionsFor('flux capacitor')).toEqual([]);
  });
  it('bounds the named part, and falls back to the whole skeleton for unknown or missing parts', () => {
    const f = body({ hands: { left: [P(1, 1), P(2, 3)] } });
    expect(partBounds(f, 'left hand')).toEqual({ minX: 1, minY: 1, maxX: 2, maxY: 3 });
    expect(partBounds(f, 'right hand')).toBeNull();
    expect(outlineBounds(f, 'right hand')).toEqual(frameBounds(f));
    expect(outlineBounds(f, 'flux capacitor')).toEqual(frameBounds(f));
    expect(outlineBounds(f, null)).toEqual(frameBounds(f));
    expect(outlineBounds({ mode: 'hand', t: 0, confidence: 1, hands: {} }, 'left hand')).toBeNull();
  });
});

describe('skeleton geometry and layout', () => {
  it('body mode: torso, arms, legs, a round head, and hands when present', () => {
    const g = skeletonGeometry(body());
    expect(g.segments.length).toBeGreaterThan(20);
    expect(g.head).not.toBeNull();
    const withHand = skeletonGeometry(body({ hands: { right: Array.from({ length: 21 }, (_, i) => P(i / 10, 0)) } }));
    expect(withHand.segments.length).toBe(g.segments.length + 21);
  });
  it('missing landmarks are skipped, not drawn to nowhere', () => {
    const g = skeletonGeometry(body({ pose: [P(0, 0)] }));
    expect(g.segments).toEqual([]);
    expect(g.head).toMatchObject({ r: 0.45 });
  });
  it('hand mode places each hand in its own slot', () => {
    const hand = Array.from({ length: 21 }, (_, i) => P(0, -i / 10));
    const g = skeletonGeometry({ mode: 'hand', t: 0, confidence: 1, hands: { left: hand, right: hand } });
    expect(g.head).toBeNull();
    const xs = g.segments.map((s) => s.a.x);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(0);
  });
  it('both halves fit the same view with the same scale, so sizes match', () => {
    const v = viewFor('body');
    const a = fitView(v, 0, 36, 400, 300);
    const b = fitView(v, 400, 36, 400, 300);
    expect(a.scale).toBe(b.scale);
    const pa = a.project({ x: 0, y: 0 });
    const pb = b.project({ x: 0, y: 0 });
    expect(pb.x - pa.x).toBeCloseTo(400);
    expect(pb.y).toBeCloseTo(pa.y);
  });
  it('caps the backing store at RENDER_MAX_DPR', () => {
    expect(backingSize(800, 400, 3, RENDER_MAX_DPR)).toEqual({ width: 1200, height: 600, dpr: RENDER_MAX_DPR });
    expect(backingSize(800, 400, 1, RENDER_MAX_DPR)).toEqual({ width: 800, height: 400, dpr: 1 });
    expect(backingSize(800, 400, 0, RENDER_MAX_DPR).dpr).toBe(1);
    fc.assert(fc.property(fc.double({ min: 0.5, max: 8, noNaN: true }), (d) => backingSize(100, 100, d, RENDER_MAX_DPR).dpr <= RENDER_MAX_DPR));
  });
});

describe('colours', () => {
  const css = readFileSync(new URL('../ui/tokens.css', import.meta.url), 'utf8');
  const token = (n: string): string => new RegExp(`${n}:\\s*([^;]+);`).exec(css)?.[1]?.trim() ?? '';
  it('the fallback colours match tokens.css', () => {
    expect(DEFAULT_COLORS).toEqual({
      bone: token('--bones-bone'), accent: token('--bones-accent'), glow: token('--bones-glow'), text: token('--bones-text'), surface: token('--bones-surface'),
      border: token('--bones-border'), mistake: token('--bones-danger'), success: token('--bones-label-success'), paused: token('--bones-label-paused'), uncertain: token('--bones-label-uncertain'),
    });
  });
  it('readColors uses CSS custom properties when present and the defaults otherwise', () => {
    const c = readColors({ getPropertyValue: (n) => (n === '--bones-accent' ? ' #123456 ' : '') });
    expect(c.accent).toBe('#123456');
    expect(c.bone).toBe(DEFAULT_COLORS.bone);
  });
});

// ---- The avatar with a fake canvas ------------------------------------------------------------

function fakeCanvas() {
  const sets: { prop: string; value: unknown }[] = [];
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      return (...a: unknown[]) => void calls.push(`${prop}(${a.map((x) => (typeof x === 'number' ? Math.round(x) : String(x))).join(',')})`);
    },
    set(_t, prop: string, value) {
      sets.push({ prop, value });
      return true;
    },
  });
  const canvas = { width: 0, height: 0, clientWidth: 800, clientHeight: 400, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, sets, calls };
}

function fakeWorld(reduced = false) {
  const c = fakeCanvas();
  let now = 0;
  let frameCb: (() => void) | null = null;
  const win = {
    devicePixelRatio: 2,
    requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 7),
    cancelAnimationFrame: () => void (frameCb = null),
  };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const live = createLiveRegion({ createElement: () => el });
  const heard: string[] = [];
  const speak = live.announce;
  live.announce = (m) => (heard.push(m), speak(m));
  const avatar = createAvatar({ canvas: c.canvas, win, now: () => now, live, reducedMotion: () => reduced, mode: 'body', colors: DEFAULT_COLORS });
  const tick = (t: number): void => {
    now = t;
    frameCb?.();
  };
  return { ...c, avatar, tick, heard, win };
}

const rawFrame = (): LandmarkFrame => ({
  t: 0, aspect: 4 / 3, confidence: 0.9, lowConfidence: false,
  parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } },
  pose: Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.3 + (i % 5) / 20, z: 0, visibility: 0.9 })),
});
const gateState = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });

describe('avatar renderer with a fake canvas', () => {
  it('caps the backing store and runs its own frame loop', () => {
    const w = fakeWorld();
    w.avatar.start();
    expect(w.canvas.width).toBe(Math.round(800 * RENDER_MAX_DPR));
    w.tick(0);
    w.tick(16);
    expect(w.calls.filter((c) => c.startsWith('clearRect')).length).toBe(2);
    w.avatar.stop();
    const before = w.calls.length;
    w.tick(32);
    expect(w.calls.length).toBe(before);
  });

  it('draws Bones and the learner in two strokes, and shadowBlur only while the success glow is active', () => {
    const w = fakeWorld();
    w.avatar.setBones(body());
    w.avatar.setLearner(rawFrame());
    w.avatar.start();
    w.tick(0);
    expect(w.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toHaveLength(0);
    w.avatar.showResult(ok);
    w.sets.length = 0;
    w.tick(100);
    expect(w.sets.some((s) => s.prop === 'shadowBlur' && s.value === GLOW_BLUR_PX)).toBe(true);
    w.sets.length = 0;
    w.tick(100 + SUCCESS_GLOW_MS + 1);
    expect(w.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toHaveLength(0);
  });

  // visual-design Req 6.4 (theme.md wins over skeleton-core Req 19.5): under Reduced_Motion a success shows a steady glow,
  // the same on every frame, beside the check icon and text. It never fades or pulses.
  it('under Reduced_Motion the success glow is steady, never animated, and the icon and text are still drawn', () => {
    const w = fakeWorld(true);
    w.avatar.setLearner(rawFrame());
    w.avatar.start();
    w.avatar.showResult(ok);
    const glowAt = (t: number): unknown[] => {
      w.sets.length = 0;
      w.tick(t);
      return w.sets.filter((s) => s.prop === 'shadowBlur' || s.prop === 'globalAlpha').map((s) => s.value);
    };
    const early = glowAt(10);
    expect(w.sets.some((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toBe(true);
    expect(glowAt(SUCCESS_GLOW_MS / 2)).toEqual(early);
    expect(glowAt(SUCCESS_GLOW_MS * 10)).toEqual(early);
    expect(w.calls.some((c) => c.startsWith('fillText(Correct'))).toBe(true);
  });

  it('draws the mistake label and the paused banner as text', () => {
    const w = fakeWorld();
    w.avatar.setLearner(rawFrame());
    w.avatar.start();
    w.avatar.showResult(mistake('left shoulder', 'lift it'));
    w.tick(10);
    expect(w.calls.some((c) => c.startsWith('fillText(left shoulder: lift it'))).toBe(true);
    w.avatar.onGateEffect({ type: 'pause' }, gateState('Paused'));
    w.calls.length = 0;
    w.tick(20);
    expect(w.calls.some((c) => c.startsWith(`fillText(${PAUSE_MESSAGE}`))).toBe(true);
  });

  it('16.4 announces mistake and success results, and pause and resume from the gate', () => {
    const w = fakeWorld();
    w.avatar.showResult(mistake('left hand', 'move to chin'));
    w.avatar.showResult(ok);
    w.avatar.showResult(unc); // nothing to say
    w.avatar.onGateEffect({ type: 'announce', message: PAUSE_MESSAGE }, gateState('Paused'));
    w.avatar.onGateEffect({ type: 'announce', message: RESUME_MESSAGE }, gateState('Active'));
    w.avatar.onGateEffect({ type: 'ready' }, gateState('Active')); // not announced
    expect(w.heard).toEqual(['left hand: move to chin', 'Correct', PAUSE_MESSAGE, RESUME_MESSAGE]);
  });

  it('mirroring changes only the drawing: toggling it redraws a copy and never touches the raw frame', () => {
    const w = fakeWorld();
    const raw = rawFrame();
    const before = JSON.stringify(raw);
    w.avatar.setLearner(raw);
    w.avatar.setMirror(false);
    w.avatar.setMirror(true);
    expect(JSON.stringify(raw)).toBe(before);
  });
});
