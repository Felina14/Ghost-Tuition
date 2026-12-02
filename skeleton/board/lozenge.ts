// The counter outline of a counter board: a flattened hexagon (screens-look, design "Drawing"). Pure.
import { LOOK_LOZENGE_INSET } from '../constants';

export interface PathPoint {
  readonly x: number;
  readonly y: number;
}

/** The six corners of a counter `w` by `h`, clockwise from the left point: left, top-left, top-right, right, bottom-right, bottom-left. The left and right points sit at mid height. */
export function lozengePath(w: number, h: number): readonly PathPoint[] {
  const inset = w * LOOK_LOZENGE_INSET;
  return [
    { x: 0, y: h / 2 },
    { x: inset, y: 0 },
    { x: w - inset, y: 0 },
    { x: w, y: h / 2 },
    { x: w - inset, y: h },
    { x: inset, y: h },
  ];
}
