import type { CoachExpression } from '../types/coach';
import type { Geometry, Projection } from './geometry';

/** A rounded rectangle path. Shared by the Avatar's chips and outlines and by the coach skins. */
export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Where the eyes sit, in head radii from the head centre. */
const EYE_DX = 0.36;
const EYE_DY = -0.12;

/**
 * A friendly face centred at `c` with head radius `r` (design.md, "Coach skin"). Every expression smiles or is
 * calm: `friendly` has round eyes and a small smile, `encouraging` adds raised brows, `cheering` has happy
 * closed eyes and an open smile. No expression frowns, glares or looks shocked (Req 10.11, 10.13). Draws with
 * round eyes in `ink`; `highlight`, when given, adds a small shine to round eyes.
 */
export function drawFace(ctx: CanvasRenderingContext2D, c: { readonly x: number; readonly y: number }, r: number, expression: CoachExpression, ink: string, highlight?: string): void {
  ctx.save();
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.lineCap = 'round';
  const line = Math.max(2, r * 0.08);
  if (expression === 'cheering') {
    // Happy eyes: two small arches.
    ctx.lineWidth = line;
    for (const dx of [-EYE_DX, EYE_DX]) {
      ctx.beginPath();
      ctx.arc(c.x + dx * r, c.y + (EYE_DY + 0.06) * r, r * 0.16, 1.1 * Math.PI, 1.9 * Math.PI);
      ctx.stroke();
    }
    // An open smile: a filled half disc.
    ctx.beginPath();
    ctx.arc(c.x, c.y + 0.1 * r, r * 0.38, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
  } else {
    for (const dx of [-EYE_DX, EYE_DX]) {
      ctx.beginPath();
      ctx.arc(c.x + dx * r, c.y + EYE_DY * r, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    if (highlight !== undefined) {
      ctx.fillStyle = highlight;
      for (const dx of [-EYE_DX, EYE_DX]) {
        ctx.beginPath();
        ctx.arc(c.x + dx * r + r * 0.05, c.y + (EYE_DY - 0.05) * r, r * 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (expression === 'encouraging') {
      // Raised brows: small arches above the eyes.
      ctx.lineWidth = Math.max(1.5, r * 0.06);
      for (const dx of [-EYE_DX, EYE_DX]) {
        ctx.beginPath();
        ctx.arc(c.x + dx * r, c.y + (EYE_DY - 0.02) * r, r * 0.24, 1.2 * Math.PI, 1.8 * Math.PI);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = ink;
    ctx.lineWidth = line;
    ctx.beginPath();
    ctx.arc(c.x, c.y + 0.12 * r, r * 0.42, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draws a skeleton: lines, joints and a round head with a face. Two strokes instead of shadowBlur (a wide
 * translucent one, then a thin opaque one); shadowBlur is used only while the success glow is active.
 * The learner skeleton and the `bones` coach both use this.
 */
export function drawGeometry(
  ctx: CanvasRenderingContext2D,
  geo: Geometry,
  proj: Projection,
  color: string,
  alpha: number,
  glow: { alpha: number; color: string; blur: number },
  eye: string,
  expression: CoachExpression = 'friendly',
): void {
  const thin = Math.max(3, proj.scale * 0.055);
  const wide = Math.max(8, proj.scale * 0.16);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const trace = (): void => {
    ctx.beginPath();
    for (const s of geo.segments) {
      const a = proj.project(s.a);
      const b = proj.project(s.b);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    if (geo.head) {
      const c = proj.project(geo.head);
      ctx.moveTo(c.x + geo.head.r * proj.scale, c.y);
      ctx.arc(c.x, c.y, geo.head.r * proj.scale, 0, Math.PI * 2);
    }
  };
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * 0.28;
  ctx.lineWidth = wide;
  trace();
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = thin;
  if (glow.alpha > 0) {
    ctx.shadowColor = glow.color;
    ctx.shadowBlur = glow.blur;
    ctx.globalAlpha = Math.min(1, alpha * (0.6 + 0.4 * glow.alpha));
  }
  trace();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (const j of geo.joints) {
    const p = proj.project(j);
    ctx.beginPath();
    ctx.arc(p.x, p.y, thin * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (geo.head) {
    const c = proj.project(geo.head);
    drawFace(ctx, c, geo.head.r * proj.scale, expression, eye);
  }
  ctx.restore();
}
