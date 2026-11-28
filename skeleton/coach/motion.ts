import { BONES_SWAY_PERIOD_MS, BONES_SWAY_PX, GHOST_BOB_PERIOD_MS, GHOST_BOB_PX } from '../constants';
import type { CoachSkinId } from '../types/coach';

/**
 * The idle motion of a coach at time `t` (ms): Bones sways sideways, the ghost bobs up and down, each a slow sine of a
 * few pixels. It is exactly zero under Reduced_Motion (Req 15.7), always smooth (no step, no flash) and a pure
 * function of `t` (design.md, "Coach skin").
 */
export function idleOffset(skin: CoachSkinId, t: number, reducedMotion: boolean): { readonly dx: number; readonly dy: number } {
  if (reducedMotion || !Number.isFinite(t)) return { dx: 0, dy: 0 };
  if (skin === 'ghost') return { dx: 0, dy: Math.sin((2 * Math.PI * t) / GHOST_BOB_PERIOD_MS) * GHOST_BOB_PX };
  return { dx: Math.sin((2 * Math.PI * t) / BONES_SWAY_PERIOD_MS) * BONES_SWAY_PX, dy: 0 };
}
