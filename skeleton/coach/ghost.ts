import { GHOST_FILL_ALPHA } from '../constants';
import { drawFace } from '../avatar/draw';
import { fitView, HAND_LINES, placedHands, skeletonGeometry, viewFor, type Projection } from '../avatar/geometry';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { idleOffset } from './motion';
import type { CoachDrawOptions, CoachTokens, Rect } from './skin';

/** MediaPipe pose landmark indices used by the ghost. The same landmarks the bones skin draws from. */
const L_SHOULDER = 11;
const R_SHOULDER = 12;
const L_ELBOW = 13;
const R_ELBOW = 14;
const L_WRIST = 15;
const R_WRIST = 16;
const L_HIP = 23;
const R_HIP = 24;
/** Hand landmark indices of the palm: wrist and the four finger bases. */
const PALM = [0, 5, 9, 13, 17];
/** Scallops along the hem of the sheet. */
const SCALLOPS = 5;

type P = { readonly x: number; readonly y: number };

/**
 * The `ghost` skin (Req 10.6, 10.7): a friendly ghost drawn from the same Normalised_Frame as Bones. The head sits
 * where Bones' head is, the arms follow the shoulder, elbow and wrist landmarks, and the hands are rounded mitts with
 * finger strokes when hand landmarks exist. The body is a rounded sheet from the head down with a scalloped hem and
 * no legs. Everything is bone-white at GHOST_FILL_ALPHA with a wide translucent outline in the glow colour (layered
 * strokes, never shadowBlur). The eyes are round with a shine, never hollow, and the face only smiles or is calm
 * (Req 10.11). In `hand` mode only the mitts and fingers are drawn, since the frame holds no body.
 */
export function drawGhost(ctx: CanvasRenderingContext2D, frame: NormalisedFrame, box: Rect, opts: CoachDrawOptions): void {
  const proj = fitView(viewFor(frame.mode), box.x, box.y, box.w, box.h);
  const { dx, dy } = idleOffset('ghost', opts.t, opts.reducedMotion);
  const { tokens } = opts;
  ctx.save();
  if (dx !== 0 || dy !== 0) ctx.translate(dx, dy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const geo = skeletonGeometry(frame);
  if (frame.mode === 'body' && frame.pose.length > R_SHOULDER && geo.head) {
    drawSheet(ctx, frame.pose, geo.head, proj, tokens);
    drawArms(ctx, frame.pose, proj, tokens);
  }
  drawMitts(ctx, frame, proj, tokens);
  if (frame.mode === 'body' && geo.head) {
    drawFace(ctx, proj.project(geo.head), geo.head.r * proj.scale, opts.expression, tokens.surface, tokens.bone);
  }
  ctx.restore();
}

/** Fills the current path with the ghost sheet colour, and outlines it with a wide soft stroke and a thin firm one. */
function paintSheet(ctx: CanvasRenderingContext2D, tokens: CoachTokens, scale: number): void {
  ctx.fillStyle = tokens.bone;
  ctx.globalAlpha = GHOST_FILL_ALPHA;
  ctx.fill();
  ctx.strokeStyle = tokens.glow;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(6, scale * 0.14);
  ctx.stroke();
  ctx.strokeStyle = tokens.bone;
  ctx.globalAlpha = 1;
  ctx.lineWidth = Math.max(2, scale * 0.04);
  ctx.stroke();
}

function drawSheet(ctx: CanvasRenderingContext2D, pose: readonly Point3[], head: { x: number; y: number; r: number }, proj: Projection, tokens: CoachTokens): void {
  const h = proj.project(head);
  const r = head.r * proj.scale;
  const ls = pose[L_SHOULDER] as Point3;
  const rs = pose[R_SHOULDER] as Point3;
  const hipY = pose[L_HIP] && pose[R_HIP] ? (pose[L_HIP].y + pose[R_HIP].y) / 2 : Math.max(ls.y, rs.y) + 1.8;
  const hem = proj.project({ x: 0, y: hipY + 0.6 }).y;
  const centre = h.x;
  const shoulderPx = Math.abs(proj.project(ls).x - proj.project(rs).x);
  const half = Math.max(r * 1.35, shoulderPx * 0.8);
  const segW = (2 * half) / SCALLOPS;
  const sideCtl = (half + r) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(centre - r, h.y);
  ctx.arc(centre, h.y, r, Math.PI, 2 * Math.PI); // the dome: the head
  ctx.quadraticCurveTo(centre + sideCtl, h.y + (hem - h.y) * 0.35, centre + half, hem - segW * 0.25);
  for (let i = 0; i < SCALLOPS; i += 1) ctx.arc(centre + half - (i + 0.5) * segW, hem - segW * 0.25, segW / 2, 0, Math.PI); // hem scallops, bulging down
  ctx.quadraticCurveTo(centre - sideCtl, h.y + (hem - h.y) * 0.35, centre - r, h.y);
  ctx.closePath();
  paintSheet(ctx, tokens, proj.scale);
  ctx.restore();
}

function drawArms(ctx: CanvasRenderingContext2D, pose: readonly Point3[], proj: Projection, tokens: CoachTokens): void {
  const arm = (a: number, b: number, c: number): void => {
    const pa = pose[a];
    const pb = pose[b];
    const pc = pose[c];
    if (!pa || !pb || !pc) return;
    const A = proj.project(pa);
    const B = proj.project(pb);
    const C = proj.project(pc);
    ctx.save();
    ctx.lineWidth = Math.max(8, proj.scale * 0.2);
    ctx.globalAlpha = GHOST_FILL_ALPHA;
    ctx.strokeStyle = tokens.bone;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.lineTo(C.x, C.y);
    ctx.stroke();
    ctx.restore();
  };
  arm(L_SHOULDER, L_ELBOW, L_WRIST);
  arm(R_SHOULDER, R_ELBOW, R_WRIST);
}

function centreOf(points: readonly Point3[], idx: readonly number[]): P | null {
  const used = idx.map((i) => points[i]).filter((p): p is Point3 => p !== undefined);
  if (used.length === 0) return null;
  return { x: used.reduce((s, p) => s + p.x, 0) / used.length, y: used.reduce((s, p) => s + p.y, 0) / used.length };
}

/** Rounded mitts at the palms, with finger strokes drawn from the hand landmarks. Without hand landmarks nothing is drawn. */
function drawMitts(ctx: CanvasRenderingContext2D, frame: NormalisedFrame, proj: Projection, tokens: CoachTokens): void {
  const hands = placedHands(frame);
  if (hands.length === 0) return;
  ctx.save();
  ctx.fillStyle = tokens.bone;
  ctx.strokeStyle = tokens.bone;
  ctx.globalAlpha = GHOST_FILL_ALPHA;
  for (const h of hands) {
    const palm = centreOf(h, PALM);
    const wrist = h[0];
    const knuckle = h[9];
    if (!palm || !wrist || !knuckle) continue;
    const c = proj.project(palm);
    const a = proj.project(wrist);
    const b = proj.project(knuckle);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(6, Math.hypot(a.x - b.x, a.y - b.y) * 0.6), 0, Math.PI * 2);
    ctx.fill();
  }
  // Finger strokes: the same lines Bones draws, as thick rounded strokes.
  ctx.lineWidth = Math.max(5, proj.scale * 0.11);
  ctx.beginPath();
  for (const h of hands) {
    for (const [i, j] of HAND_LINES) {
      const p = h[i];
      const q = h[j];
      if (!p || !q) continue;
      const pa = proj.project(p);
      const qa = proj.project(q);
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(qa.x, qa.y);
    }
  }
  ctx.stroke();
  ctx.restore();
}
