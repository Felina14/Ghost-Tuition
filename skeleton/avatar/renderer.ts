import { getCoachSkin } from '../coach/skins';
import { GLOW_BLUR_PX, RENDER_MAX_DPR } from '../constants';
import type { CoachSkinId } from '../types/coach';
import type { GateEffect, GateState } from '../gate/gate';
import { pauseStatus } from '../gate/gate';
import type { LiveRegion } from '../a11y/liveRegion';
import { mirrorForPreview } from '../tracker/mirror';
import { normalise } from '../tracker/normalise';
import type { LandmarkFrame, NormalisationMode, NormalisedFrame } from '../types/frame';
import type { CheckResult } from '../types/judging';
import { backingSize, fitView, skeletonGeometry, viewFor, type Geometry, type Projection } from './geometry';
import { glowAlpha, selectOverlay, type Overlay } from './overlay';
import { drawAirTrail, hasTrail, type AirTrail } from './trail';
import { outlineBounds, type Bounds } from './regions';

export interface AvatarColors {
  readonly bone: string;
  readonly accent: string;
  readonly glow: string;
  readonly text: string;
  readonly surface: string;
  readonly border: string;
  readonly mistake: string;
  readonly success: string;
  readonly paused: string;
  readonly uncertain: string;
}

/** The same values as tokens.css. Used when a custom property cannot be read (a test checks they match). */
export const DEFAULT_COLORS: AvatarColors = {
  bone: '#f2eee3',
  accent: '#6ee7c8',
  glow: 'rgba(242, 238, 227, 0.55)',
  text: '#f2eee3',
  surface: '#16162b',
  border: '#3a3a5c',
  mistake: '#ff9d8f',
  success: '#8df0b8',
  paused: '#ffd37a',
  uncertain: '#c7c3e8',
};

/** Reads the shared CSS custom properties (tokens.css), so apps that override decorative tokens still get one learner accent. */
export function readColors(style: { getPropertyValue(name: string): string }): AvatarColors {
  const v = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  const d = DEFAULT_COLORS;
  return {
    bone: v('--bones-bone', d.bone), accent: v('--bones-accent', d.accent), glow: v('--bones-glow', d.glow), text: v('--bones-text', d.text),
    surface: v('--bones-surface', d.surface), border: v('--bones-border', d.border), mistake: v('--bones-label-mistake', d.mistake),
    success: v('--bones-label-success', d.success), paused: v('--bones-label-paused', d.paused), uncertain: v('--bones-label-uncertain', d.uncertain),
  };
}

export interface AvatarOptions {
  readonly canvas: HTMLCanvasElement;
  readonly win: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame' | 'devicePixelRatio'>;
  /** Same clock as the glow timing, in milliseconds. */
  readonly now: () => number;
  readonly live: LiveRegion;
  readonly reducedMotion: () => boolean;
  readonly mode: NormalisationMode;
  /** Mirror the learner's preview (default true). Anatomical sides never change (Req 6.1, 6.2). */
  readonly mirror?: boolean;
  readonly colors?: AvatarColors;
  /** Which coach is drawn on the left. Its display name labels that half (Req 10.5). Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  /**
   * The air-pen trail, read on every frame, or null when the App has no air pen. Reading it each frame keeps the
   * Avatar free of state that would have to be pushed on every fingertip sample.
   */
  readonly airTrail?: () => AirTrail | null;
}

export interface Avatar {
  /** The frame Bones performs, in normalised space (from the Player). */
  setBones(frame: NormalisedFrame | null): void;
  /** The learner's Raw_Frame. Mirroring for the preview is applied here, to a copy. */
  setLearner(raw: LandmarkFrame | null): void;
  /** Shows a result overlay and announces it (Req 19.3, 19.4, 27.6). */
  showResult(result: CheckResult): void;
  clearResult(): void;
  /** Feed gate effects: sets the paused look and announces pause and resume. */
  onGateEffect(effect: GateEffect, state: GateState): void;
  setMirror(mirror: boolean): void;
  /** Call when the canvas changes size. */
  resize(): void;
  start(): void;
  stop(): void;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawIcon(ctx: CanvasRenderingContext2D, icon: Overlay['icon'], cx: number, cy: number, s: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, s * 0.16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  switch (icon) {
    case 'check':
      ctx.moveTo(cx - s * 0.5, cy);
      ctx.lineTo(cx - s * 0.1, cy + s * 0.4);
      ctx.lineTo(cx + s * 0.55, cy - s * 0.4);
      ctx.stroke();
      break;
    case 'cross':
      ctx.moveTo(cx - s * 0.4, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.4, cy + s * 0.4);
      ctx.moveTo(cx + s * 0.4, cy - s * 0.4);
      ctx.lineTo(cx - s * 0.4, cy + s * 0.4);
      ctx.stroke();
      break;
    case 'pause':
      roundRect(ctx, cx - s * 0.45, cy - s * 0.45, s * 0.32, s * 0.9, s * 0.1);
      roundRect(ctx, cx + s * 0.13, cy - s * 0.45, s * 0.32, s * 0.9, s * 0.1);
      ctx.fill();
      break;
    case 'dots':
      for (const dx of [-0.45, 0, 0.45]) {
        ctx.moveTo(cx + dx * s + s * 0.12, cy);
        ctx.arc(cx + dx * s, cy, s * 0.12, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    case 'none':
      break;
  }
  ctx.restore();
}

/** A rounded label with an icon and text. Returns its width. Placed so it stays inside [minX, maxX]. */
function drawChip(ctx: CanvasRenderingContext2D, o: { text: string; icon: Overlay['icon']; x: number; y: number; color: string; bg: string; border: string; minX: number; maxX: number }): number {
  const pad = 10;
  const iconW = o.icon === 'none' ? 0 : 22;
  ctx.font = '600 15px system-ui, sans-serif';
  const w = Math.min(o.maxX - o.minX, iconW + ctx.measureText(o.text).width + pad * 2);
  const h = 30;
  const x = Math.max(o.minX, Math.min(o.x, o.maxX - w));
  const y = Math.max(2, o.y);
  ctx.save();
  ctx.fillStyle = o.bg;
  roundRect(ctx, x, y, w, h, 15);
  ctx.fill();
  ctx.strokeStyle = o.border;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (o.icon !== 'none') drawIcon(ctx, o.icon, x + pad + 6, y + h / 2, 12, o.color);
  ctx.fillStyle = o.color;
  ctx.textBaseline = 'middle';
  ctx.fillText(o.text, x + pad + iconW, y + h / 2 + 1, w - iconW - pad * 2);
  ctx.restore();
  return w;
}

function drawGeometry(ctx: CanvasRenderingContext2D, geo: Geometry, proj: Projection, color: string, alpha: number, glow: { alpha: number; color: string; blur: number }, eye: string): void {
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
  // Two strokes instead of shadowBlur: a wide translucent one, then a thin opaque one.
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * 0.28;
  ctx.lineWidth = wide;
  trace();
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = thin;
  if (glow.alpha > 0) {
    // shadowBlur is used only while the success glow is active.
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
    // A friendly face: two round eyes and a small smile.
    const c = proj.project(geo.head);
    const r = geo.head.r * proj.scale;
    ctx.fillStyle = eye;
    for (const dx of [-0.36, 0.36]) {
      ctx.beginPath();
      ctx.arc(c.x + dx * r, c.y - 0.12 * r, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = eye;
    ctx.lineWidth = Math.max(2, r * 0.08);
    ctx.beginPath();
    ctx.arc(c.x, c.y + 0.12 * r, r * 0.42, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

/** The avatar: Bones on the left, the learner on the right, in one canvas with its own frame loop (design.md). */
export function createAvatar(opts: AvatarOptions): Avatar {
  const { canvas, win, live } = opts;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const colors = opts.colors ?? readColors(getComputedStyle(canvas));
  const view = viewFor(opts.mode);
  const coachName = getCoachSkin(opts.coach ?? 'bones').displayName;
  let mirror = opts.mirror ?? true;
  let bones: NormalisedFrame | null = null;
  let lastRaw: LandmarkFrame | null = null;
  let learner: NormalisedFrame | null = null;
  let paused = false;
  let result: CheckResult | null = null;
  let resultAt = 0;
  let handle: number | null = null;
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;

  const recompute = (): void => {
    const src = lastRaw === null ? null : mirror ? mirrorForPreview(lastRaw) : lastRaw;
    const n = src === null ? null : normalise(src, opts.mode);
    learner = n !== null && n.ok ? n.frame : null;
  };

  const resize = (): void => {
    cssW = canvas.clientWidth || canvas.width;
    cssH = canvas.clientHeight || canvas.height;
    const b = backingSize(cssW, cssH, win.devicePixelRatio, RENDER_MAX_DPR);
    canvas.width = b.width;
    canvas.height = b.height;
    dpr = b.dpr;
  };

  const draw = (): void => {
    const t = opts.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const half = cssW / 2;
    const reduced = opts.reducedMotion();
    const overlay = selectOverlay({ paused, result, reducedMotion: reduced });
    const gAlpha = overlay.glow === 'fade' ? glowAlpha(t - resultAt, reduced) : 0;
    const leftProj = fitView(view, 0, 36, half, cssH - 36);
    const rightProj = fitView(view, half, 36, half, cssH - 36);

    // Divider and titles (text, not colour, says which skeleton is which).
    ctx.strokeStyle = colors.border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(half, 8);
    ctx.lineTo(half, cssH - 8);
    ctx.stroke();
    drawChip(ctx, { text: coachName, icon: 'none', x: 8, y: 4, color: colors.bone, bg: colors.surface, border: colors.border, minX: 0, maxX: half });
    drawChip(ctx, { text: 'You', icon: 'none', x: half + 8, y: 4, color: colors.accent, bg: colors.surface, border: colors.border, minX: half, maxX: cssW });

    if (bones) drawGeometry(ctx, skeletonGeometry(bones), leftProj, colors.bone, 1, { alpha: 0, color: colors.glow, blur: 0 }, colors.surface);
    if (learner) {
      drawGeometry(ctx, skeletonGeometry(learner), rightProj, colors.accent, overlay.dimLearner ? 0.3 : 1, { alpha: gAlpha, color: colors.glow, blur: GLOW_BLUR_PX }, colors.surface);
      const box = (b: Bounds | null): { x: number; y: number; w: number; h: number } | null => {
        if (!b) return null;
        const a = rightProj.project({ x: b.minX, y: b.minY });
        const c = rightProj.project({ x: b.maxX, y: b.maxY });
        const pad = 14;
        return { x: a.x - pad, y: a.y - pad, w: c.x - a.x + pad * 2, h: c.y - a.y + pad * 2 };
      };
      if (overlay.kind === 'mistake' || overlay.kind === 'uncertain') {
        const r = box(outlineBounds(learner, overlay.target));
        if (r) {
          ctx.save();
          ctx.strokeStyle = overlay.kind === 'mistake' ? colors.mistake : colors.uncertain;
          ctx.lineWidth = 3;
          ctx.setLineDash(overlay.outline === 'dotted' ? [2, 7] : []);
          ctx.lineCap = 'round';
          roundRect(ctx, r.x, r.y, r.w, r.h, 14);
          ctx.stroke();
          ctx.restore();
          const color = overlay.kind === 'mistake' ? colors.mistake : colors.uncertain;
          drawChip(ctx, { text: overlay.label, icon: overlay.icon, x: r.x, y: r.y - 34, color, bg: colors.surface, border: color, minX: half + 4, maxX: cssW - 4 });
        }
      }
    }
    const trail = opts.airTrail?.() ?? null;
    if (trail !== null && hasTrail(trail)) {
      // The writing area: the learner half, in width units. A dashed outline and a text label say what it is, so the
      // trail never relies on colour alone (Req 3.12, 15.6).
      const area = { x: half + 8, y: 44, w: cssW - half - 16, h: cssH - 44 - 8 };
      ctx.save();
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      roundRect(ctx, area.x, area.y, area.w, area.h, 14);
      ctx.stroke();
      ctx.restore();
      drawAirTrail(ctx, trail, area, { color: colors.accent, reducedMotion: reduced });
      drawChip(ctx, { text: trail.penDown ? 'Air writing: pen down' : 'Air writing: pen up', icon: 'none', x: area.x + 6, y: area.y + area.h - 36, color: colors.accent, bg: colors.surface, border: colors.accent, minX: half + 4, maxX: cssW - 4 });
    }
    if (overlay.kind === 'success') {
      drawChip(ctx, { text: overlay.label, icon: overlay.icon, x: cssW - 150, y: 4, color: colors.success, bg: colors.surface, border: colors.success, minX: half + 4, maxX: cssW - 4 });
    }
    if (overlay.banner) {
      drawChip(ctx, { text: overlay.label, icon: overlay.icon, x: half + 8, y: cssH / 2 - 15, color: colors.paused, bg: colors.surface, border: colors.paused, minX: 4, maxX: cssW - 4 });
    }
  };

  const loop = (): void => {
    draw();
    handle = win.requestAnimationFrame(loop);
  };

  return {
    setBones: (f) => void (bones = f),
    setLearner(raw) {
      lastRaw = raw;
      recompute();
    },
    showResult(r) {
      result = r;
      resultAt = opts.now();
      const o = selectOverlay({ paused: false, result: r, reducedMotion: opts.reducedMotion() });
      if (o.announce) live.announce(o.announce);
    },
    clearResult: () => void (result = null),
    onGateEffect(effect, state) {
      paused = pauseStatus(state) === 'Paused';
      if (effect.type === 'announce') live.announce(effect.message);
    },
    setMirror(m) {
      mirror = m;
      recompute();
    },
    resize,
    start() {
      if (handle !== null) return;
      resize();
      handle = win.requestAnimationFrame(loop);
    },
    stop() {
      if (handle !== null) win.cancelAnimationFrame(handle);
      handle = null;
    },
  };
}
