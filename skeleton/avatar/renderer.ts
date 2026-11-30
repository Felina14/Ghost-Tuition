import { expressionFor } from '../coach/expression';
import { getCoachSkin } from '../coach/skins';
import { GLOW_BLUR_PX, HAND_ANCHOR_MARGIN_UNITS, HAND_WRIST, MIRRORED_PREVIEW, RENDER_MAX_DPR, STEADY_GLOW_ALPHA } from '../constants';
import type { CoachSkinId } from '../types/coach';
import type { GateEffect, GateState } from '../gate/gate';
import { pauseStatus } from '../gate/gate';
import type { LiveRegion } from '../a11y/liveRegion';
import { rawXToBoxX, type FrameRect } from '../tracker/convention';
import { mirrorForPreview } from '../tracker/mirror';
import { normalise } from '../tracker/normalise';
import type { LandmarkFrame, NormalisationMode, NormalisedFrame } from '../types/frame';
import type { CheckResult } from '../types/judging';
import { backingSize, fitView, skeletonGeometry, viewFor, type Geometry, type HandAnchors, type Projection } from './geometry';
import { glowAlpha, selectOverlay, type Overlay } from './overlay';
import { drawAirTrail, hasTrail, type AirTrail } from './trail';
import { drawGeometry, roundRect } from './draw';
import { isDrawablePart, outlineBounds, type Bounds } from './regions';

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
  bone: '#f4efe4',
  accent: '#5eead4',
  glow: 'rgba(244, 239, 228, 0.55)',
  text: '#f4efe4',
  surface: '#1a1633',
  border: '#3a3a5c',
  mistake: '#ff8a9b',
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
    surface: v('--bones-surface', d.surface), border: v('--bones-border', d.border), mistake: v('--bones-danger', d.mistake),
    success: v('--bones-label-success', d.success), paused: v('--bones-label-paused', d.paused), uncertain: v('--bones-label-uncertain', d.uncertain),
  };
}

export interface AvatarOptions {
  /** The single canvas of the `split` layout, or the demonstration canvas of the `panels` layout. */
  readonly canvas: HTMLCanvasElement;
  /**
   * `split` (default): Bones and the learner in one canvas, with a divider and a title chip on each half.
   * `panels`: the coach in `canvas` and the learner, its overlays and the air trail in `learnerCanvas`, which is
   * cleared to transparent so a camera preview behind it shows through. No divider or half chips: the HTML panel
   * titles name the two sides (visual-design Req 9.9).
   */
  readonly layout?: 'split' | 'panels';
  /** Required for the `panels` layout. */
  readonly learnerCanvas?: HTMLCanvasElement;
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
  /**
   * Where the camera frame sits inside the learner canvas (default: the whole canvas), read on every frame. In hand mode each hand is drawn at
   * the wrist's place in the picture, found through this rectangle and the one coordinate convention.
   */
  readonly frameRect?: () => FrameRect;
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


/** The avatar: Bones on the left, the learner on the right, in one canvas with its own frame loop (design.md). */
export function createAvatar(opts: AvatarOptions): Avatar {
  const { canvas, win, live } = opts;
  const panels = opts.layout === 'panels';
  if (panels && !opts.learnerCanvas) throw new Error('the panels layout needs a learnerCanvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is not available');
  const learnerCanvas = panels ? (opts.learnerCanvas as HTMLCanvasElement) : canvas;
  const lctx = panels ? learnerCanvas.getContext('2d') : ctx;
  if (!lctx) throw new Error('2D canvas is not available');
  const colors = opts.colors ?? readColors(getComputedStyle(canvas));
  const view = viewFor(opts.mode);
  const skin = getCoachSkin(opts.coach ?? 'bones');
  const coachName = skin.displayName;
  let mirror = opts.mirror ?? MIRRORED_PREVIEW;
  let bones: NormalisedFrame | null = null;
  let lastRaw: LandmarkFrame | null = null;
  let learner: NormalisedFrame | null = null;
  /** The raw x of each hand's wrist in the last learner frame, for the hand-mode overlay anchor. */
  let wristRawX: { left?: number; right?: number } = {};
  let paused = false;
  let result: CheckResult | null = null;
  let resultAt = 0;
  let handle: number | null = null;
  let cssW = 0;
  let cssH = 0;
  let dpr = 1;
  let lW = 0;
  let lH = 0;
  let lDpr = 1;

  const recompute = (): void => {
    const src = lastRaw === null ? null : mirror ? mirrorForPreview(lastRaw) : lastRaw;
    const n = src === null ? null : normalise(src, opts.mode);
    learner = n !== null && n.ok ? n.frame : null;
    wristRawX = {};
    for (const side of ['left', 'right'] as const) {
      const wrist = lastRaw?.hands?.[side]?.[HAND_WRIST];
      if (wrist && Number.isFinite(wrist.x)) wristRawX[side] = wrist.x;
    }
  };

  /**
   * The horizontal anchor of each hand's wrist in view units: where the hand is in the picture, not a slot chosen by its label. The box position comes
   * from the convention (`rawXToBoxX`, which does the mirror flip) and is turned into view units through the projection, so it holds for any box shape.
   * The hand is kept HAND_ANCHOR_MARGIN_UNITS inside the learner area.
   */
  const anchorsFor = (proj: Projection, area: { x: number; w: number }): HandAnchors => {
    const rect = opts.frameRect?.() ?? { x: 0, y: 0, w: 1, h: 1 };
    const origin = proj.project({ x: 0, y: 0 }).x;
    const toView = (px: number): number => (px - origin) / proj.scale;
    const lo = toView(area.x) + HAND_ANCHOR_MARGIN_UNITS;
    const hi = toView(area.x + area.w) - HAND_ANCHOR_MARGIN_UNITS;
    const out: { left?: number; right?: number } = {};
    for (const side of ['left', 'right'] as const) {
      const x = wristRawX[side];
      if (x === undefined) continue;
      const v = toView(area.x + rawXToBoxX(x, rect, mirror) * area.w);
      out[side] = lo <= hi ? Math.min(hi, Math.max(lo, v)) : (lo + hi) / 2;
    }
    return out;
  };

  const sizeOf = (c: HTMLCanvasElement): { w: number; h: number; dpr: number } => {
    const w = c.clientWidth || c.width;
    const h = c.clientHeight || c.height;
    const b = backingSize(w, h, win.devicePixelRatio, RENDER_MAX_DPR);
    c.width = b.width;
    c.height = b.height;
    return { w, h, dpr: b.dpr };
  };
  const resize = (): void => {
    const d = sizeOf(canvas);
    cssW = d.w;
    cssH = d.h;
    dpr = d.dpr;
    if (panels) {
      const l = sizeOf(learnerCanvas);
      lW = l.w;
      lH = l.h;
      lDpr = l.dpr;
    }
  };

  const draw = (): void => {
    const t = opts.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    if (panels) {
      lctx.setTransform(lDpr, 0, 0, lDpr, 0, 0);
      lctx.clearRect(0, 0, lW, lH); // transparent: the camera preview behind it shows through
    }
    const reduced = opts.reducedMotion();
    const overlay = selectOverlay({ paused, result, reducedMotion: reduced });
    const gAlpha = overlay.glow === 'fade' ? glowAlpha(t - resultAt, reduced) : overlay.glow === 'steady' ? STEADY_GLOW_ALPHA : 0;
    // The learner area: the right half of the one canvas (split), or the whole learner canvas (panels).
    const half = panels ? 0 : cssW / 2;
    const top = panels ? 8 : 36;
    const area = panels ? { x: 0, y: 0, w: lW, h: lH } : { x: half, y: 0, w: cssW - half, h: cssH };
    const coachBox = panels ? { x: 0, y: 8, w: cssW, h: cssH - 16 } : { x: 0, y: 36, w: half, h: cssH - 36 };
    const rightProj = fitView(view, area.x, top, area.w, area.h - top - (panels ? 8 : 0));
    const lc = lctx;

    if (!panels) {
      // Divider and titles (text, not colour, says which skeleton is which).
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(half, 8);
      ctx.lineTo(half, cssH - 8);
      ctx.stroke();
      drawChip(ctx, { text: coachName, icon: 'none', x: 8, y: 4, color: colors.bone, bg: colors.surface, border: colors.border, minX: 0, maxX: half });
      drawChip(ctx, { text: 'You', icon: 'none', x: half + 8, y: 4, color: colors.accent, bg: colors.surface, border: colors.border, minX: half, maxX: cssW });
    }

    // The coach is drawn by its skin. The learner skeleton, the mistake outline and label, the success glow and the
    // paused banner below are drawn here for both skins, so every skin shows the same feedback (Req 10.4, 10.9).
    if (bones) {
      skin.draw(ctx, bones, coachBox, { expression: expressionFor(paused ? null : result), reducedMotion: reduced, t, tokens: { bone: colors.bone, glow: colors.glow, surface: colors.surface, text: colors.text } });
    }
    const minX = area.x + 4;
    const maxX = area.x + area.w - 4;
    if (learner) {
      drawGeometry(lc, skeletonGeometry(learner, learner.mode === 'hand' ? anchorsFor(rightProj, area) : undefined), rightProj, colors.accent, overlay.dimLearner ? 0.3 : 1, { alpha: gAlpha, color: colors.glow, blur: GLOW_BLUR_PX }, colors.surface);
      const box = (b: Bounds | null): { x: number; y: number; w: number; h: number } | null => {
        if (!b) return null;
        const a = rightProj.project({ x: b.minX, y: b.minY });
        const c = rightProj.project({ x: b.maxX, y: b.maxY });
        const pad = 14;
        return { x: a.x - pad, y: a.y - pad, w: c.x - a.x + pad * 2, h: c.y - a.y + pad * 2 };
      };
      // A mistake with no body part to point at (a column, a zone) is told in the status dock below the work area, not drawn over the camera picture.
      if ((overlay.kind === 'mistake' && isDrawablePart(overlay.target ?? '')) || overlay.kind === 'uncertain') {
        const r = box(outlineBounds(learner, overlay.target));
        if (r) {
          lc.save();
          lc.strokeStyle = overlay.kind === 'mistake' ? colors.mistake : colors.uncertain;
          lc.lineWidth = 3;
          lc.setLineDash(overlay.outline === 'dotted' ? [2, 7] : []);
          lc.lineCap = 'round';
          roundRect(lc, r.x, r.y, r.w, r.h, 14);
          lc.stroke();
          lc.restore();
          const color = overlay.kind === 'mistake' ? colors.mistake : colors.uncertain;
          drawChip(lc, { text: overlay.label, icon: overlay.icon, x: r.x, y: r.y - 34, color, bg: colors.surface, border: color, minX, maxX });
        }
      }
    }
    const trail = opts.airTrail?.() ?? null;
    if (trail !== null && hasTrail(trail)) {
      // The writing area: the learner half, in width units. A dashed outline and a text label say what it is, so the
      // trail never relies on colour alone (Req 3.12, 15.6).
      const box = { x: area.x + 8, y: top + 8, w: area.w - 16, h: area.h - top - 16 };
      lc.save();
      lc.strokeStyle = colors.border;
      lc.lineWidth = 2;
      lc.setLineDash([4, 6]);
      roundRect(lc, box.x, box.y, box.w, box.h, 14);
      lc.stroke();
      lc.restore();
      drawAirTrail(lc, trail, box, { color: colors.accent, reducedMotion: reduced });
      drawChip(lc, { text: trail.penDown ? 'Air writing: pen down' : 'Air writing: pen up', icon: 'none', x: box.x + 6, y: box.y + box.h - 36, color: colors.accent, bg: colors.surface, border: colors.accent, minX, maxX });
    }
    if (overlay.kind === 'success') {
      drawChip(lc, { text: overlay.label, icon: overlay.icon, x: area.x + area.w - 150, y: 4, color: colors.success, bg: colors.surface, border: colors.success, minX, maxX });
    }
    if (overlay.banner) {
      drawChip(lc, { text: overlay.label, icon: overlay.icon, x: area.x + 8, y: area.h / 2 - 15, color: colors.paused, bg: colors.surface, border: colors.paused, minX: panels ? minX : 4, maxX: panels ? maxX : cssW - 4 });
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
