import type { DemoStep } from '../demo/model';
import type { InterpreterInput, JsonValue } from '../types/judging';
import type { Rect } from './rect';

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
  /**
   * Optional. The App's own screen layout (true-skeleton hook (a)). Pure: from the viewport and the bubble's text to the rectangle of every slot, the rectangles
   * the ambient ghosts keep out of, the bubble's font size and the room of the work view. Without it the lesson uses its own lean layout. A throw or a
   * rectangle that is not finite is reported once and the lean layout is used.
   */
  readonly layout?: (input: StageLayoutInput) => StageLayout;
  /** Optional. App-supplied chrome flags (true-skeleton hook (b)). Without them the lesson keeps its lean chrome. */
  readonly chrome?: StageChrome;
}

/** What `StageArt.layout` is given. */
export interface StageLayoutInput {
  /** Viewport width and height in CSS pixels. */
  readonly vw: number;
  readonly vh: number;
  /** The words in Bones's bubble now, so the layout can make room for all of them. */
  readonly bubbleText: string;
}

/** Where each slot of the lesson screen goes, in CSS pixels from the top left of the viewport. */
export interface StageSlots {
  readonly bar: Rect;
  readonly work: Rect;
  readonly teacher: Rect;
  readonly bubble: Rect;
  readonly action: Rect;
  readonly tray: Rect;
  /** The status side: the pause card, the hint card and the free-practice card. */
  readonly side: Rect;
}

/** What `StageArt.layout` returns. */
export interface StageLayout {
  readonly slots: StageSlots;
  /** The ghosts stay out of these. The lesson adds an open tray, an open recap and a status side that shows a message by itself. */
  readonly keepOut: readonly Rect[];
  /** The bubble's font size in px, so its whole text fits. */
  readonly bubbleFontPx: number;
  /** Optional. False when the text does not fit even at the smallest size (the bubble then scrolls inside itself). */
  readonly bubbleFits?: boolean;
  /** The room of the work view, passed to `WorkView.resize`. */
  readonly workSize: { readonly w: number; readonly h: number };
}

/** The Tools tray rows the Skeleton already builds, which an App may ask for. */
export type StageTrayRow = 'pause' | 'motion' | 'keys' | 'demo-controls' | 'retry';

/** App-supplied chrome (true-skeleton hook (b)). Each field is optional and leaves the lean chrome as it is when absent. */
export interface StageChrome {
  /** The top bar shows icon buttons only (each with its name as a tooltip and an accessible name). */
  readonly iconOnlyBar?: boolean;
  /**
   * The one primary button, named by the App. `end-attempt` ends the attempt so the App's Interpreter judges what the work shows. It is disabled, with a
   * reason in words, while the lesson is paused, before it starts and while a demonstration plays; at the end of the lesson it opens the recap.
   */
  readonly primary?: { readonly label: string; readonly action: 'end-attempt' };
  /** Rows for the Tools tray. `pause` and `motion` move there from the top bar; `keys` opens the key list in the info sheet. */
  readonly trayRows?: readonly StageTrayRow[];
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
  /**
   * What to draw instead of `committed`, or null to draw `committed` (true-skeleton hook (c)): the visual of the demonstration step on show, or the value that was
   * right, held under the result banner while the lesson already holds the next state. Display only: the Interpreter and the Checker never see it.
   */
  readonly display: JsonValue | null;
  /** The part a mistake names (its `bodyPart`), to outline and label, or null. Cleared when the item changes. */
  readonly mark: string | null;
  /** True while a correct result is on show. */
  readonly celebrate: boolean;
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
  /**
   * Sends one input to the Interpreter or the slot router, as the lesson's own controls would (true-skeleton hook (c)): a key or key-up, a stroke, the end of an
   * attempt, a typed transcript, a tick or a context. The lesson stamps the time itself, so `t` is ignored. Nothing is delivered while the lesson is paused.
   */
  input(input: InterpreterInput): void;
}

/** The App's own work area, drawn from what its Interpreter commits. Output only: it never decides a result. */
export interface WorkView {
  update(state: WorkState): void;
  /**
   * The size of the room the lesson screen gives the work area, in CSS pixels, from the same pure layout the screen uses. Called when the
   * view is mounted and on every resize, so the view can size its contents to fit without being clipped. Optional.
   */
  resize?(width: number, height: number): void;
  /** Optional. A mistake names this part: shake it once. Called only when motion is allowed. Output only. */
  nudge?(part: string): void;
  /** Optional. A demonstration step is on show (`progress01` from 0 to 1 over the step), or null when the demonstration is over. Output only. */
  showStep?(step: DemoStep | null, progress01: number): void;
  /** Optional. A short value the work shows now, which the lesson announces politely when it changes; null for none. */
  readonly readout?: () => string | null;
  destroy(): void;
}
