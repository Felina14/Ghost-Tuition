import type { DrawSurface } from '../../../skeleton/index';
import { MAX_SPEED, READY_S, START_LIVES } from '../game/constants';
import type { RunState } from '../game/types';
import {
  CAUGHT_TITLE, HEART_GAP_PX, HEART_PX, HUD_FONT_PX, HUD_MARGIN_PX, HUD_OUTLINE_PX, MADE_IT_TITLE, OVERLAY_ALPHA, OVERLAY_TITLE_PX, POP_FONT_PX, PRE_RUN_HINT, PRE_RUN_TITLE,
  SPARK_RADIUS_PX, SPEED_BAR_H, SPEED_BAR_W, TRY_AGAIN_HINT, GO_SHOW_S, GO_WORD, READY_WORD,
} from './constants';
import type { OverlayPhase, Palette, RunView } from './types';

const TAU = Math.PI * 2;
const font = (px: number, p: Palette): string => `800 ${px}px ${p.font ?? 'sans-serif'}`;

/** Bone-white text over a dark outline, so it reads on any photo. */
function outlinedText(s: DrawSurface, text: string, x: number, y: number, p: Palette, fill: string = p.line): void {
  s.lineWidth = HUD_OUTLINE_PX;
  s.lineJoin = 'round';
  s.strokeStyle = p.hudOutline;
  s.strokeText(text, x, y);
  s.fillStyle = fill;
  s.fillText(text, x, y);
}

/** A heart path with its top-left corner at (x, y) and size `size`. */
function heartPath(s: DrawSurface, x: number, y: number, size: number): void {
  const cx = x + size / 2;
  s.beginPath();
  s.moveTo(cx, y + size * 0.95);
  s.quadraticCurveTo(x - size * 0.1, y + size * 0.5, x + size * 0.1, y + size * 0.25);
  s.quadraticCurveTo(x + size * 0.3, y - size * 0.05, cx, y + size * 0.25);
  s.quadraticCurveTo(x + size * 0.7, y - size * 0.05, x + size * 0.9, y + size * 0.25);
  s.quadraticCurveTo(x + size * 1.1, y + size * 0.5, cx, y + size * 0.95);
  s.closePath();
}

/** Which hearts are filled: one per life left, then empty ones up to START_LIVES. Pure. */
export function heartStates(lives: number): readonly boolean[] {
  const left = Math.max(0, Math.min(START_LIVES, Number.isFinite(lives) ? Math.floor(lives) : 0));
  return Array.from({ length: START_LIVES }, (_, i) => i < left);
}

/** The score text at the top right. */
export const scoreText = (score: number): string => `Score: ${score}`;

/**
 * The heads-up display: hearts at the top left (a filled heart for a life left, an outlined empty heart for a life lost, so the shape and
 * not only the colour tells them apart), the score at the top right, and a thin speed bar under the score.
 */
export function paintHud(s: DrawSurface, w: number, state: RunState, p: Palette): void {
  s.save();
  s.globalAlpha = 1;
  s.shadowBlur = 0;
  heartStates(state.lives).forEach((filled, i) => {
    const x = HUD_MARGIN_PX + i * (HEART_PX + HEART_GAP_PX);
    heartPath(s, x, HUD_MARGIN_PX, HEART_PX);
    s.lineJoin = 'round';
    s.lineWidth = HUD_OUTLINE_PX;
    s.strokeStyle = p.hudOutline;
    s.stroke();
    if (filled) {
      s.fillStyle = p.danger;
      s.fill();
    } else {
      s.lineWidth = 2;
      s.strokeStyle = p.danger;
      s.stroke();
    }
  });
  s.font = font(HUD_FONT_PX, p);
  s.textAlign = 'right';
  s.textBaseline = 'top';
  const right = w - HUD_MARGIN_PX;
  outlinedText(s, scoreText(state.score), right, HUD_MARGIN_PX, p);
  const barY = HUD_MARGIN_PX + HUD_FONT_PX + 8;
  const share = Math.max(0, Math.min(1, state.speed / MAX_SPEED));
  s.fillStyle = p.hudOutline;
  s.fillRect(right - SPEED_BAR_W, barY, SPEED_BAR_W, SPEED_BAR_H);
  s.fillStyle = p.edge;
  s.fillRect(right - SPEED_BAR_W, barY, SPEED_BAR_W * share, SPEED_BAR_H);
  s.restore();
}

/** The lines of the overlay for a phase: none during the run. After a run that did not pass, a third line says how to try again. Pure, so the live region can say the same words. */
export function overlayLines(phase: OverlayPhase, state: RunState, canRetry = false): readonly string[] {
  if (phase === 'before') return [PRE_RUN_TITLE, PRE_RUN_HINT];
  if (phase === 'after') return [state.lives <= 0 ? CAUGHT_TITLE : MADE_IT_TITLE, scoreText(state.score), ...(canRetry ? [TRY_AGAIN_HINT] : [])];
  return [];
}

/** The countdown word during "Ready... Go" at the start of a run, or null once rows can come. Pure. */
export function countdownWord(state: RunState): string | null {
  if (state.status !== 'running' || state.elapsed >= READY_S) return null;
  return state.elapsed >= READY_S - GO_SHOW_S ? GO_WORD : READY_WORD;
}

/** The dim overlay with its title and second line, before the run and after it. During the run only the countdown word, with no dim. */
export function paintOverlay(s: DrawSurface, w: number, h: number, state: RunState, p: Palette, phase: OverlayPhase, canRetry = false): void {
  const lines = overlayLines(phase, state, canRetry);
  if (lines.length === 0) {
    const word = phase === 'running' ? countdownWord(state) : null;
    if (word === null) return;
    s.save();
    s.globalAlpha = 1;
    s.textAlign = 'center';
    s.textBaseline = 'middle';
    s.font = font(OVERLAY_TITLE_PX, p);
    outlinedText(s, word, w / 2, h * 0.3, p);
    s.restore();
    return;
  }
  s.save();
  s.globalAlpha = OVERLAY_ALPHA;
  s.fillStyle = p.bg;
  s.fillRect(0, 0, w, h);
  s.globalAlpha = 1;
  s.textAlign = 'center';
  s.textBaseline = 'middle';
  s.font = font(OVERLAY_TITLE_PX, p);
  outlinedText(s, lines[0] as string, w / 2, h / 2 - OVERLAY_TITLE_PX * 0.6, p);
  s.font = font(HUD_FONT_PX, p);
  outlinedText(s, lines[1] as string, w / 2, h / 2 + HUD_FONT_PX, p);
  if (lines[2] !== undefined) outlinedText(s, lines[2], w / 2, h / 2 + HUD_FONT_PX * 2.6, p);
  s.restore();
}

/** Layer 10: the sparks (small amber dots) and pop texts, already placed and faded by the stage. "Ouch!" is red, with the same dark outline. */
export function paintSparksAndPops(s: DrawSurface, p: Palette, view: RunView): void {
  if (view.sparks.length === 0 && view.pops.length === 0) return;
  s.save();
  s.fillStyle = p.edge;
  for (const k of view.sparks) {
    s.globalAlpha = k.alpha;
    s.beginPath();
    s.arc(k.x, k.y, SPARK_RADIUS_PX, 0, TAU);
    s.fill();
  }
  s.font = font(POP_FONT_PX, p);
  s.textAlign = 'center';
  s.textBaseline = 'middle';
  for (const pop of view.pops) {
    s.globalAlpha = pop.alpha;
    outlinedText(s, pop.text, pop.x, pop.y, p, pop.kind === 'hit' ? p.danger : p.edge);
  }
  s.restore();
}
