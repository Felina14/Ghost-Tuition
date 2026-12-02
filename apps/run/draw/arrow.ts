import type { DrawSurface } from '../../../skeleton/index';
import { ARROW_FAINT_ALPHA, ARROW_GLOW_BLUR, ARROW_HEIGHT_FRACTION, ARROW_LABEL, ARROW_Z } from './constants';
import { nextRowOf } from './live';
import { laneX, projectScale, projectY } from './road';
import { safeLane } from '../game/spawn';
import type { GuideKind } from '../game/levels';
import type { Lane, RunState } from '../game/types';

/** Where the arrow goes and how strong it is. */
export interface ArrowSpec {
  readonly lane: Lane;
  /** True for the glowing arrow of the first level. */
  readonly glow: boolean;
  readonly alpha: number;
  readonly label: string;
}

/**
 * The arrow for a state (Req 5.3, 5.8): on the safe lane of the next row, glowing for `glowing`, faint for `faint`. `none` gives
 * null: from the third level the arrow is not drawn at all (not dimmed). Also null when no row is coming. Pure.
 */
export function arrowFor(guide: GuideKind, state: RunState): ArrowSpec | null {
  if (guide === 'none') return null;
  const row = nextRowOf(state);
  if (row === null) return null;
  return { lane: safeLane(row), glow: guide === 'glowing', alpha: guide === 'glowing' ? 1 : ARROW_FAINT_ALPHA, label: ARROW_LABEL };
}

/** The colours and font the arrow uses. */
export interface ArrowColors {
  readonly fill: string;
  readonly outline: string;
  readonly font: string;
}

/** Draws the arrow: an up arrow on the lane, with the words "Safe lane" under it. */
export function paintArrow(s: DrawSurface, w: number, h: number, spec: ArrowSpec, c: ArrowColors): void {
  const scale = projectScale(ARROW_Z);
  const ah = ARROW_HEIGHT_FRACTION * h * scale;
  const aw = ah * 0.55;
  const x = laneX(spec.lane, ARROW_Z, w);
  const base = projectY(ARROW_Z, h);
  const tip = base - ah;
  s.save();
  s.globalAlpha = spec.alpha;
  if (spec.glow) {
    s.shadowColor = c.fill;
    s.shadowBlur = ARROW_GLOW_BLUR;
  }
  s.fillStyle = c.fill;
  s.strokeStyle = c.outline;
  s.lineWidth = spec.glow ? 3 : 2;
  s.lineJoin = 'round';
  s.beginPath();
  s.moveTo(x, tip);
  s.lineTo(x + aw, tip + ah * 0.5);
  s.lineTo(x + aw * 0.35, tip + ah * 0.5);
  s.lineTo(x + aw * 0.35, base);
  s.lineTo(x - aw * 0.35, base);
  s.lineTo(x - aw * 0.35, tip + ah * 0.5);
  s.lineTo(x - aw, tip + ah * 0.5);
  s.closePath();
  s.fill();
  s.stroke();
  s.shadowBlur = 0;
  s.fillStyle = c.outline;
  s.font = c.font;
  s.textAlign = 'center';
  s.textBaseline = 'top';
  s.fillText(spec.label, x, base + 4);
  s.restore();
}
