import { SUCCESS_GLOW_MS } from '../constants';
import { PAUSE_MESSAGE } from '../gate/gate';
import type { CheckResult } from '../types/judging';

export type OverlayKind = 'none' | 'paused' | 'success' | 'mistake' | 'uncertain';
/** Shape cues. Every state that is shown has at least one of icon, label or outline besides colour. */
export type OverlayIcon = 'none' | 'pause' | 'check' | 'cross' | 'dots';
export type OutlineStyle = 'none' | 'solid' | 'dotted';

export interface Overlay {
  readonly kind: OverlayKind;
  readonly icon: OverlayIcon;
  /** Text drawn with the state (Req 19.6, 27.4). */
  readonly label: string;
  readonly outline: OutlineStyle;
  /** The body part named by a mistake, so the renderer can outline it. Null outlines the whole learner skeleton. */
  readonly target: string | null;
  /** Draw the paused banner. */
  readonly banner: boolean;
  readonly dimLearner: boolean;
  /**
   * `fade` is the only animated glow and never applies under Reduced_Motion. `steady` is its Reduced_Motion stand-in
   * for a success: a constant glow beside the check icon and text (theme.md, visual-design Req 6.4).
   */
  readonly glow: 'none' | 'fade' | 'steady';
  /** What the ARIA live region says when this overlay appears (Req 27.6). */
  readonly announce: string | null;
}

export interface OverlayInput {
  /** The gate's Pause_Status is Paused. */
  readonly paused: boolean;
  /** The latest Check_Result for the current attempt, or null. */
  readonly result: CheckResult | null;
  readonly reducedMotion: boolean;
}

const NONE: Overlay = { kind: 'none', icon: 'none', label: '', outline: 'none', target: null, banner: false, dimLearner: false, glow: 'none', announce: null };

/**
 * Maps the gate state and the latest Check_Result to what is drawn (Req 19.3 to 19.6). Pure, so
 * every state can be checked without a canvas. Paused wins over any result.
 */
export function selectOverlay(input: OverlayInput): Overlay {
  if (input.paused) {
    return { kind: 'paused', icon: 'pause', label: PAUSE_MESSAGE, outline: 'none', target: null, banner: true, dimLearner: true, glow: 'none', announce: PAUSE_MESSAGE };
  }
  const r = input.result;
  if (!r) return NONE;
  switch (r.status) {
    case 'correct':
      return { kind: 'success', icon: 'check', label: 'Correct', outline: 'none', target: null, banner: false, dimLearner: false, glow: input.reducedMotion ? 'steady' : 'fade', announce: 'Correct' };
    case 'mistake': {
      const text = `${r.mistake.bodyPart}: ${r.mistake.hint}`;
      return { kind: 'mistake', icon: 'cross', label: text, outline: 'solid', target: r.mistake.bodyPart, banner: false, dimLearner: false, glow: 'none', announce: text };
    }
    case 'uncertain':
      return { kind: 'uncertain', icon: 'dots', label: 'Checking…', outline: 'dotted', target: null, banner: false, dimLearner: false, glow: 'none', announce: null };
  }
}

/** The non-colour signals of an overlay: icon, label text and outline style. */
export function nonColourSignals(o: Overlay): string[] {
  const out: string[] = [];
  if (o.icon !== 'none') out.push(`icon:${o.icon}`);
  if (o.label.length > 0) out.push(`label:${o.label}`);
  if (o.outline !== 'none') out.push(`outline:${o.outline}`);
  return out;
}

/**
 * Strength of the success glow, 1 down to 0 over SUCCESS_GLOW_MS: a fade, never a flash (Req 19.8).
 * Under Reduced_Motion the glow is always 0 and the static icon and text stand in for it (Req 19.5).
 */
export function glowAlpha(elapsedMs: number, reducedMotion: boolean): number {
  if (reducedMotion || !(elapsedMs >= 0) || elapsedMs >= SUCCESS_GLOW_MS) return 0;
  return 1 - elapsedMs / SUCCESS_GLOW_MS;
}
