// @vitest-environment jsdom
// camera-mirror-fix, task 1.3 (P-M1, P-M2 as expected failures): a synthetic hand is converted by the real tracker converter, drawn by the real avatar in both
// preview settings, and the abacus picks its rod from the same raw x. It lives in the host `tests/` folder because it reads Skeleton internals and an App.
// Each case is an expected failure until the fix tasks 3.3 and 4.2: today the label is inverted, so the overlay (placed by label) is on the wrong half.
import { describe, expect, it } from 'vitest';
import { rodAtRawX } from '../apps/abacus/layout';
import { createLiveRegion, type LiveRegionElement } from '../skeleton/a11y/liveRegion';
import { createAvatar, DEFAULT_COLORS } from '../skeleton/avatar/renderer';
import { requiredParts } from '../skeleton/tracker/confidence';
import { toLandmarkFrame } from '../skeleton/tracker/convert';
import { handResultOfSynthetic, syntheticHand } from './arbitraries';

const W = 400;

/** A canvas whose 2D context records the x of every moveTo and lineTo. */
function recordingCanvas() {
  const xs: number[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 8 });
      return (...a: unknown[]) => {
        if ((prop === 'moveTo' || prop === 'lineTo') && typeof a[0] === 'number') xs.push(a[0]);
      };
    },
    set: () => true,
  });
  const canvas = { width: 0, height: 0, clientWidth: W, clientHeight: 350, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, xs };
}

/** Draws one frame with the real avatar and returns the mean x of the learner skeleton, as a fraction of the learner canvas width. */
function drawnFraction(hand: ReturnType<typeof syntheticHand>, mirror: boolean): { fraction: number; label: string } {
  const demo = recordingCanvas();
  const learner = recordingCanvas();
  let frameCb: (() => void) | null = null;
  const tick = (): void => frameCb?.();
  const win = { devicePixelRatio: 1, requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 1), cancelAnimationFrame: () => void (frameCb = null) };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const avatar = createAvatar({ canvas: demo.canvas, layout: 'panels', learnerCanvas: learner.canvas, win, now: () => 0, live: createLiveRegion({ createElement: () => el }), reducedMotion: () => true, mode: 'hand', colors: DEFAULT_COLORS, mirror });
  avatar.start();
  const frame = toLandmarkFrame({ t: 100, aspect: 4 / 3, declared: ['hands'], required: requiredParts(['hands'], ['right'], 'hand'), hands: handResultOfSynthetic(hand) });
  avatar.setLearner(frame);
  tick();
  const label = Object.keys(frame.hands ?? {}).join(',');
  expect(learner.xs.length, 'the learner skeleton was drawn').toBeGreaterThan(0);
  return { fraction: learner.xs.reduce((s, x) => s + x, 0) / learner.xs.length / W, label };
}

describe('camera-mirror-fix: a hand at the learner\'s side is drawn, labelled and mapped to a rod consistently', () => {
  // The mirrored cases pass since task 3.3 (the label is right, so the label-placed overlay is on the right half). The unmirrored cases stay expected
  // failures until task 4.2 anchors the overlay at the wrist: today the overlay is placed by label and ignores the preview setting.
  const caseIt = (mirror: boolean): typeof it => (mirror ? it : (it.fails as typeof it));
  for (const mirror of [true, false]) {
    // repro of camera-mirror-fix 1.1, 1.4 (P-M1): right hand at the learner's right. Mirrored: right half of the overlay. Unmirrored: left half.
    caseIt(mirror)(`P-M1: a right hand at raw x 0.2 (preview mirrored: ${mirror}) is labelled right, drawn on the ${mirror ? 'right' : 'left'} and selects rod 0`, () => {
      const hand = syntheticHand('right', 0.2, 0.6);
      const { fraction, label } = drawnFraction(hand, mirror);
      expect(label).toBe('right');
      expect(mirror ? fraction > 0.5 : fraction < 0.5).toBe(true);
      expect(rodAtRawX(hand.xRaw)).toBe(0);
    });

    // repro of camera-mirror-fix 1.1, 1.4 (P-M2): left hand at the learner's left. Mirrored: left half. Unmirrored: right half. Rod 2 (hundreds).
    caseIt(mirror)(`P-M2: a left hand at raw x 0.8 (preview mirrored: ${mirror}) is labelled left, drawn on the ${mirror ? 'left' : 'right'} and selects rod 2`, () => {
      const hand = syntheticHand('left', 0.8, 0.6);
      const { fraction, label } = drawnFraction(hand, mirror);
      expect(label).toBe('left');
      expect(mirror ? fraction < 0.5 : fraction > 0.5).toBe(true);
      expect(rodAtRawX(hand.xRaw)).toBe(2);
    });
  }
});
