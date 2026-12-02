import type { GuideKind } from '../game/levels';
import type { HitEffect } from './effects';

/** The pictures the painter draws. It reads them and never changes them; the game rules never see them (Req 3.10). */
export interface RunAssets {
  readonly photo: ImageBitmap | null;
  readonly hero: ImageBitmap;
  readonly monster: ImageBitmap;
  readonly treasure: ImageBitmap;
}

/** Colours, as CSS colour strings from the design tokens and the Photo Run tokens (`theme.ts`). */
export interface Palette {
  /** The night background. */
  readonly bg: string;
  /** Bone-white: speed bands and lane dividers. */
  readonly line: string;
  /** The colour of the hit flash. */
  readonly flash: string;
  /** The colour of the safe-lane arrow. Absent: the line colour. */
  readonly arrow?: string;
  /** The font of the arrow's words. Absent: the browser's sans-serif. */
  readonly font?: string;
  /** Ground at the horizon and at the bottom edge. */
  readonly groundFar: string;
  readonly groundNear: string;
  /** Road at the far end and near the player. */
  readonly roadFar: string;
  readonly roadNear: string;
  /** The amber of the road edges and the treasure glow. */
  readonly edge: string;
  /** The colour of ground shadows (drawn at `SHADOW_ALPHA`). */
  readonly shadow: string;
  /** Hearts and the "Ouch!" pop. */
  readonly danger: string;
  /** The dark outline under the heads-up text and around hearts. */
  readonly hudOutline: string;
}

/** One spark, in stage pixels, with its opacity. */
export interface Spark {
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
}

/** One pop text, in stage pixels (its centre), with its opacity. */
export interface Pop {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly alpha: number;
  readonly kind: 'grab' | 'hit';
}

/** What the overlay shows: the dim start screen, nothing during the run, or the end screen. */
export type OverlayPhase = 'before' | 'running' | 'after';

/**
 * What the painter needs besides the game state. Everything view-only: the stage computes it, and none of it reaches the game rules.
 * `timeS` is a clock value passed in so the painter itself never reads a clock.
 */
export interface RunView {
  readonly effect: HitEffect;
  readonly guide: GuideKind;
  /** The lane as drawn: eased by the stage towards `state.lane`. A number, so the hero can be between two lanes. */
  readonly visualLane: number;
  readonly timeS: number;
  /** True: no bob, sway, lean, sliding bands or parallax. */
  readonly reducedMotion: boolean;
  readonly phase: OverlayPhase;
  /** Already placed by the stage (`play/pops.ts`). Empty under reduced motion for sparks. */
  readonly sparks: readonly Spark[];
  readonly pops: readonly Pop[];
  /** Draws the hearts, score and speed bar. False during Bones's demo, which is not the player's run. */
  readonly hud: boolean;
  /** True after a run that did not pass: the end overlay adds how to try again. Absent: false. */
  readonly canRetry?: boolean;
}
