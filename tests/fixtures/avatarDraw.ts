// Test-only: draws one learner frame with the real avatar on a recording canvas and says where the learner skeleton landed. No camera, no real canvas.
import { createLiveRegion, type LiveRegionElement } from '../../skeleton/a11y/liveRegion';
import { createAvatar, DEFAULT_COLORS } from '../../skeleton/avatar/renderer';
import type { FrameRect } from '../../skeleton/tracker/convention';
import type { LandmarkFrame, NormalisationMode } from '../../skeleton/types/frame';

export const LEARNER_CANVAS_W = 400;

/** A canvas whose 2D context records the x of every moveTo and lineTo. */
function recordingCanvas(width: number, height: number) {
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
  const canvas = { width: 0, height: 0, clientWidth: width, clientHeight: height, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, xs };
}

/** The mean x of the learner skeleton drawn for `raw`, as a fraction of the learner canvas width (0 is its left edge). */
export function drawnFraction(raw: LandmarkFrame, o: { mirror: boolean; mode?: NormalisationMode; width?: number; height?: number; frameRect?: () => FrameRect }): number {
  const width = o.width ?? LEARNER_CANVAS_W;
  const demo = recordingCanvas(width, 350);
  const learner = recordingCanvas(width, o.height ?? 350);
  let frameCb: (() => void) | null = null;
  const tick = (): void => frameCb?.();
  const win = { devicePixelRatio: 1, requestAnimationFrame: (cb: FrameRequestCallback) => ((frameCb = () => cb(0)), 1), cancelAnimationFrame: () => void (frameCb = null) };
  const el: LiveRegionElement = { setAttribute: () => undefined, textContent: '', className: '' };
  const avatar = createAvatar({ canvas: demo.canvas, layout: 'panels', learnerCanvas: learner.canvas, win, now: () => 0, live: createLiveRegion({ createElement: () => el }), reducedMotion: () => true, mode: o.mode ?? 'hand', colors: DEFAULT_COLORS, mirror: o.mirror, ...(o.frameRect ? { frameRect: o.frameRect } : {}) });
  avatar.start();
  avatar.setLearner(raw);
  tick();
  if (learner.xs.length === 0) throw new Error('the learner skeleton was not drawn');
  return learner.xs.reduce((s, x) => s + x, 0) / learner.xs.length / width;
}
