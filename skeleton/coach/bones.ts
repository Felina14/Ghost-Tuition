import { drawGeometry } from '../avatar/draw';
import { fitView, skeletonGeometry, viewFor } from '../avatar/geometry';
import type { NormalisedFrame } from '../types/frame';
import { idleOffset } from './motion';
import type { CoachDrawOptions, Rect } from './skin';

/**
 * The `bones` skin: the skeleton drawing that the Avatar always had, now behind `CoachSkin.draw`. The skeleton is
 * drawn in bone-white with the same two layered strokes and no glow, so it looks as before; the only additions are
 * the expressions and a tiny idle sway that is zero under Reduced_Motion.
 */
export function drawBones(ctx: CanvasRenderingContext2D, frame: NormalisedFrame, box: Rect, opts: CoachDrawOptions): void {
  const proj = fitView(viewFor(frame.mode), box.x, box.y, box.w, box.h);
  const { dx, dy } = idleOffset('bones', opts.t, opts.reducedMotion);
  ctx.save();
  if (dx !== 0 || dy !== 0) ctx.translate(dx, dy);
  drawGeometry(ctx, skeletonGeometry(frame), proj, opts.tokens.bone, 1, { alpha: 0, color: opts.tokens.glow, blur: 0 }, opts.tokens.surface, opts.expression);
  ctx.restore();
}
