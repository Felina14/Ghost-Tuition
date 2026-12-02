import type { DemoStep } from '../demo/model';
import type { JsonValue } from '../types/judging';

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
  /**
   * The App's own work area, mounted in place of the Skeleton's touch canvas and stroke controls. The lesson calls `update` every time the lesson changes. A
   * throw is reported once and the work area is left empty.
   */
  readonly mountWork?: (host: WorkHost) => WorkView;
}

/** What the lesson tells an App's work view each time something changes. Read only. */
export interface WorkState {
  /** What the App's Interpreter commits now (its display JSON), or null. */
  readonly committed: JsonValue | null;
  /** The item on the stage, or null. `target` is the item's own `target` object. */
  readonly item: { readonly id: string; readonly target: JsonValue } | null;
  /** The support level of the lesson now, one of the manifest's `supportLevels`. */
  readonly supportLevel: string;
  /** True while the lesson is paused, so the view should stop sending ticks. */
  readonly paused: boolean;
}

/** What a work view may do. It reaches the App's Interpreter only through these inputs, never through the lesson's state. */
export interface WorkHost {
  /** Where the view puts its elements. */
  readonly element: HTMLElement;
  /** Sends a key press to the Interpreter, as a declared key would (for example a tap on the left half of a road). */
  press(key: string): void;
  /** Sends `dtSeconds` of time to the Interpreter (the `tick` input), while the lesson is Active. */
  tick(dtSeconds: number): void;
  /** Tells the Interpreter which item and support level are on the stage now. Call it when either changes. */
  context(): void;
  /**
   * Asks the lesson for a fresh attempt at the current item, as the generic "Try again" control would. For a work area that draws its own
   * way to try again (for example with `minimalChrome`). Does nothing while the lesson is paused.
   */
  retry(): void;
}

/** The App's own work area, drawn from what its Interpreter commits. Output only: it never decides a result. */
export interface WorkView {
  update(state: WorkState): void;
  /**
   * The size of the room the lesson screen gives the work area, in CSS pixels, from the same pure layout the screen uses. Called when the
   * view is mounted and on every resize, so the view can size its contents to fit without being clipped. Optional.
   */
  resize?(width: number, height: number): void;
  destroy(): void;
}
