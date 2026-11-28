import type { Stroke } from '../types/stroke';

/** What the Avatar draws for the air pen: the strokes already in the attempt, the stroke in progress and the pen state. */
export interface AirTrail {
  readonly strokes: readonly Stroke[];
  readonly open: Stroke | null;
  readonly penDown: boolean;
}

/** A rectangle on the canvas in CSS pixels. */
export interface TrailArea {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface TrailStyle {
  /** The single learner accent colour (theme.md). */
  readonly color: string;
  readonly reducedMotion: boolean;
}

/** Dash pattern of the trail in CSS pixels. The dashed line is the signal besides colour (Req 3.12, 15.6). */
export const TRAIL_DASH: readonly number[] = [12, 8];

/** True when there is anything to show: the pen is down, or some stroke exists. */
export function hasTrail(trail: AirTrail): boolean {
  return trail.penDown || trail.open !== null || trail.strokes.length > 0;
}

/**
 * Draws the air-pen trail inside `area` (design.md, "Air-pen"). Points are in width units, so x is multiplied by the
 * area's width and y by the same factor; anything below the area is clipped. The line is the learner accent colour,
 * dashed, with round caps and no shadow blur. Without Reduced_Motion a wide translucent underlay gives a soft glow
 * from layered strokes, as the skeletons do; with Reduced_Motion there is only the dashed line, and nothing fades
 * or animates (Req 3.12, 15.7). A one-point stroke is a dot.
 */
export function drawAirTrail(ctx: CanvasRenderingContext2D, trail: AirTrail, area: TrailArea, style: TrailStyle): void {
  const all: Stroke[] = trail.open !== null ? [...trail.strokes, trail.open] : [...trail.strokes];
  if (all.length === 0) return;
  const thin = Math.max(3, area.w * 0.012);
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;
  const at = (p: { x: number; y: number }): [number, number] => [area.x + p.x * area.w, area.y + p.y * area.w];
  const trace = (): void => {
    ctx.beginPath();
    for (const s of all) {
      const first = s.points[0];
      if (first === undefined) continue;
      const [fx, fy] = at(first);
      ctx.moveTo(fx, fy);
      if (s.points.length === 1) ctx.lineTo(fx + 0.01, fy); // a dot: a zero-length round-capped line
      for (const p of s.points.slice(1)) {
        const [x, y] = at(p);
        ctx.lineTo(x, y);
      }
    }
  };
  if (!style.reducedMotion) {
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = thin * 3;
    trace();
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.setLineDash([...TRAIL_DASH]);
  ctx.lineWidth = thin;
  trace();
  ctx.stroke();
  ctx.restore();
}
