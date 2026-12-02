// How far a counter has slid (screens-look, design "Slide and click"). Pure: the caller passes the elapsed time.
import { LOOK_BEAD_SLIDE_MS } from '../constants';

/** Ease-out cubic: fast at the start, soft at the end, like a counter stopping against the beam. 0 at 0 and 1 at 1, never outside. */
export function easeOut(t: number): number {
  const u = 1 - Math.min(1, Math.max(0, t));
  return 1 - u * u * u;
}

/** The position `t` ms into a slide from `from` to `to`. It is `to` from `LOOK_BEAD_SLIDE_MS` on, and at once under reduced motion. A negative `t` is the start. */
export function beadSlide(from: number, to: number, t: number, reducedMotion = false): number {
  if (reducedMotion || !(t < LOOK_BEAD_SLIDE_MS)) return to;
  if (!(t > 0)) return from;
  return from + (to - from) * easeOut(t / LOOK_BEAD_SLIDE_MS);
}
