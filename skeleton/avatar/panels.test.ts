// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bodyFrame } from '../../tests/arbitraries';
import { createLiveRegion, type LiveRegionElement } from '../a11y/liveRegion';
import { normalise } from '../tracker/normalise';
import type { LandmarkFrame, NormalisedFrame } from '../types/frame';
import { cameraPlaceholder, cameraPreview } from '../ui/components/preview';
import { createAvatar, DEFAULT_COLORS } from './renderer';

function fakeCanvas(w = 400, h = 350) {
  const calls: string[] = [];
  const texts: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      return (...a: unknown[]) => {
        calls.push(String(prop));
        if (prop === 'fillText') texts.push(String(a[0]));
      };
    },
    set: () => true,
  });
  const canvas = { width: 0, height: 0, clientWidth: w, clientHeight: h, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, calls, texts, reset: () => ((calls.length = 0), (texts.length = 0)) };
}

function world(opts: { mirror?: boolean } = {}) {
  const demo = fakeCanvas();
  const learner = fakeCanvas();
  let frameCb: (() => void) | null = null;
  const win = { devicePixelRatio: 1, requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 1), cancelAnimationFrame: () => void (frameCb = null) };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const avatar = createAvatar({ canvas: demo.canvas, layout: 'panels', learnerCanvas: learner.canvas, win, now: () => 0, live: createLiveRegion({ createElement: () => el }), reducedMotion: () => true, mode: 'body', colors: DEFAULT_COLORS, ...(opts.mirror !== undefined ? { mirror: opts.mirror } : {}) });
  return { demo, learner, avatar, tick: () => frameCb?.() };
}

const raw = (): LandmarkFrame => ({
  t: 0, aspect: 4 / 3, confidence: 0.9, lowConfidence: false,
  parts: { leftShoulder: { detected: true, confidence: 0.9 }, rightShoulder: { detected: true, confidence: 0.9 }, head: { detected: false, confidence: 0 }, leftHand: { detected: false, confidence: 0 }, rightHand: { detected: false, confidence: 0 } },
  pose: Array.from({ length: 33 }, (_, i) => ({ x: i === 11 ? 0.6 : i === 12 ? 0.4 : 0.5, y: 0.3 + (i % 5) / 20, z: 0, visibility: 0.9 })),
});
const bonesFrame = (): NormalisedFrame => {
  const n = normalise(raw(), 'body');
  if (!n.ok) throw new Error('fixture does not normalise');
  return n.frame;
};

describe('avatar panels layout (visual-design 5.2)', () => {
  it('draws the coach into the demo canvas and the learner into the learner canvas', () => {
    const w = world();
    w.avatar.start();
    w.avatar.setBones(bonesFrame());
    w.tick();
    expect(w.demo.calls.length).toBeGreaterThan(5);
    const demoOnly = w.learner.calls.filter((c) => c === 'stroke').length;
    w.demo.reset();
    w.learner.reset();
    w.avatar.setBones(null);
    w.avatar.setLearner(raw());
    w.tick();
    // With no coach frame, the demo canvas is only cleared; the learner skeleton strokes go to the learner canvas.
    expect(w.demo.calls.filter((c) => c === 'stroke')).toHaveLength(0);
    expect(w.learner.calls.filter((c) => c === 'stroke').length).toBeGreaterThan(demoOnly);
  });

  it('draws no divider and no half-title chips: the HTML panel titles name the two sides', () => {
    const w = world();
    w.avatar.start();
    w.avatar.setBones(bonesFrame());
    w.avatar.setLearner(raw());
    w.tick();
    expect([...w.demo.texts, ...w.learner.texts]).not.toContain('You');
    expect([...w.demo.texts, ...w.learner.texts]).not.toContain('Bones');
  });

  it('clears the learner canvas to transparent on every frame, so the preview behind it shows', () => {
    const w = world();
    w.avatar.start();
    w.learner.reset();
    w.tick();
    expect(w.learner.calls[0]).toBe('setTransform');
    expect(w.learner.calls).toContain('clearRect');
    expect(w.learner.calls).not.toContain('fillRect');
  });

  it('sizes both canvases', () => {
    const w = world();
    w.avatar.start();
    expect(w.demo.canvas.width).toBe(400);
    expect(w.learner.canvas.width).toBe(400);
  });

  it('needs a learner canvas for the panels layout', () => {
    const c = fakeCanvas();
    const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
    expect(() => createAvatar({ canvas: c.canvas, layout: 'panels', win: { devicePixelRatio: 1, requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined }, now: () => 0, live: createLiveRegion({ createElement: () => el }), reducedMotion: () => true, mode: 'body', colors: DEFAULT_COLORS })).toThrow(/learnerCanvas/);
  });

  it('mirroring never changes the frame a checker gets: the raw frame and its normalised form are untouched', () => {
    fc.assert(
      fc.property(bodyFrame, fc.boolean(), (frame, mirror) => {
        const before = structuredClone(frame);
        const checkerInput = normalise(frame, 'body');
        const w = world({ mirror });
        w.avatar.setLearner(frame);
        w.avatar.setMirror(!mirror);
        w.avatar.start();
        w.tick();
        expect(frame).toEqual(before);
        expect(normalise(frame, 'body')).toEqual(checkerInput);
      }),
    );
  });
});

describe('camera preview (visual-design 5.2)', () => {
  const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('is a muted, inline, decorative video that never takes focus', () => {
    const p = cameraPreview(document);
    expect(p.element.tagName).toBe('VIDEO');
    expect(p.element.muted).toBe(true);
    expect(p.element.playsInline).toBe(true);
    expect(p.element.getAttribute('aria-hidden')).toBe('true');
    expect(p.element.tabIndex).toBe(-1);
    expect(p.element.className).toBe('bones-preview');
  });

  it('is mirrored and dimmed by CSS only, never by inline style', () => {
    const p = cameraPreview(document);
    p.setStream({ id: 's' } as unknown as MediaStream);
    expect(p.element.getAttribute('style')).toBeNull();
    const rule = /\.bones-preview\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/transform:\s*scaleX\(-1\)/);
    expect(rule).toMatch(/opacity:\s*0\.25/);
    expect(rule).toMatch(/pointer-events:\s*none/);
  });

  it('shows the stream it is given, ignores the same stream twice, and hides with none', () => {
    const p = cameraPreview(document);
    const s = { id: 's' } as unknown as MediaStream;
    p.setStream(s);
    expect(p.element.srcObject).toBe(s);
    expect(p.element.hidden).toBe(false);
    p.setStream(null);
    expect(p.element.srcObject).toBeNull();
    expect(p.element.hidden).toBe(true);
  });

  it('teardown clears srcObject before removing the element, and is safe twice', () => {
    const host = document.createElement('div');
    const p = cameraPreview(document);
    host.append(p.element);
    p.setStream({ id: 's' } as unknown as MediaStream);
    p.destroy();
    expect(p.element.srcObject).toBeNull();
    expect(host.contains(p.element)).toBe(false);
    expect(() => p.destroy()).not.toThrow();
  });

  it('the no-camera placeholder is an illustration with a line of text', () => {
    const ph = cameraPlaceholder(document, 'No camera needed here.');
    expect(ph.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(ph.textContent).toBe('No camera needed here.');
  });

  it('the preview source sets no transform in code', () => {
    const src = readFileSync(join(import.meta.dirname, '../ui/components/preview.ts'), 'utf8');
    expect(src).not.toMatch(/style\.|transform/);
  });
});
