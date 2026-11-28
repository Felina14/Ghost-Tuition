/** Where a stroke came from. Metadata only: it never changes the Stroke type (Req 3.4). */
export type StrokeSource = 'touch' | 'air';

/** One sampled point. x and y are in width units; t is a timestamp in milliseconds. */
export interface StrokePoint {
  readonly x: number;
  readonly y: number;
  readonly t: number;
}

/** Points from one pen-down to the following pen-up. Touch and air-pen produce this same type. */
export interface Stroke {
  readonly source: StrokeSource;
  readonly points: readonly StrokePoint[];
}

/** A stroke after normalisation. It has no `source`, so a Checker cannot depend on it. */
export interface NormalisedStroke {
  readonly points: readonly StrokePoint[];
}

/** A whole attempt, normalised together so the relative position of strokes survives. */
export interface NormalisedStrokes {
  readonly strokes: readonly NormalisedStroke[];
}
