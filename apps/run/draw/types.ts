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
}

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
}
