import type { CoachExpression, CoachSkinId } from '../types/coach';
import type { NormalisedFrame } from '../types/frame';

/** A rectangle on the canvas, in CSS pixels. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The colours a skin draws with. They come from the shared CSS tokens, so an App theme overrides only the allowed accents. */
export interface CoachTokens {
  readonly bone: string;
  readonly glow: string;
  readonly surface: string;
  readonly text: string;
}

export interface CoachDrawOptions {
  readonly expression: CoachExpression;
  readonly reducedMotion: boolean;
  /** Milliseconds, used for idle motion only (bone sway, ghost bob). */
  readonly t: number;
  readonly tokens: CoachTokens;
}

/**
 * A coach character (design.md, "Coach skin"). A skin changes how the coach looks and what it is called.
 * It changes nothing else: the Player, Recordings, Check_Result handling, captions, Voice_Events and the
 * Lesson_Engine take no skin argument (Req 10.4).
 */
export interface CoachSkin {
  readonly id: CoachSkinId;
  /** What captions, labels and ARIA text call the coach, for example "Bones" or "Ghost" (Req 10.5). */
  readonly displayName: string;
  /**
   * Draws the demonstrating coach for one Normalised_Frame inside `box`. Pure drawing: no state, no network.
   * A stub until task 12 moves the existing Bones drawing here and adds the ghost.
   */
  draw(ctx: CanvasRenderingContext2D, frame: NormalisedFrame, box: Rect, opts: CoachDrawOptions): void;
}
