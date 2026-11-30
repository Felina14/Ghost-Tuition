import type { DemoStep } from '../demo/model';

/** A rectangle in work-area coordinates, each value from 0 to 1 (0,0 is the top left of the Work_Area). */
export interface UnitRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * What an App's `drawDemo` draws onto (immersive-ui Req 5.5). It is a separate transparent layer exactly over the Work_Area,
 * so drawing on it can never change what the Checker sees. There is no handle on the learner's canvas, the camera, the
 * landmarks or any state, and no way to draw outside the layer: the Skeleton clips it.
 */
export interface DemoSurface {
  /** The layer to draw into. Output only. */
  readonly svg: SVGSVGElement;
  /** Work-area size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Maps work-area coordinates (0..1) to the layer's user units. */
  point(nx: number, ny: number): { readonly x: number; readonly y: number };
  /** The Skeleton's own hand art, so an App does not need its own drawing for the common case. `ghost` is the Ghost's hand, `bones` is Bones' bony hand. */
  hand(kind: 'ghost' | 'bones', at: { readonly x: number; readonly y: number }, opts?: { readonly pressing?: boolean }): SVGGElement;
}

/**
 * Optional App-specific stage art (immersive-ui Req 5.5, 11.2). All of it is output only: it never decides a result and
 * the judging code never reads it. A function that throws is reported once and the Skeleton's default drawing is used.
 */
export interface StageArt {
  /** Draws the App's own overlay for one demonstration step. `progress01` runs from 0 to 1 over the step. */
  readonly drawDemo?: (surface: DemoSurface, step: DemoStep, progress01: number) => void;
  /** Where the element named by a mistake is, in work-area coordinates, for the near-miss pointer. `null` when unknown. Pure. */
  readonly locate?: (elementId: string) => UnitRect | null;
  /** A short plain label for an element, used to name the pointer target. `null` when unknown. Pure. */
  readonly label?: (elementId: string) => string | null;
}
