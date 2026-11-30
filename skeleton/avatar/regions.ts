import type { NormalisedFrame, Point3 } from '../types/frame';
import { partPoints, type LandmarkSource } from '../checker/landmarks';

interface Region {
  readonly source: LandmarkSource;
  readonly indices: readonly number[];
}

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const HAND = range(21);
const HEAD_POSE = range(11); // nose, eyes, ears and mouth of the pose model

/**
 * Generic anatomy names to the landmarks that make them up. Sides are anatomical: "left hand" is
 * the learner's left hand whatever the preview mirroring does (Req 6.5). Names that are not
 * listed give no region, and the renderer outlines the whole skeleton instead.
 */
const TABLE: readonly (readonly [RegExp, readonly Region[]])[] = [
  [/\bleft hand\b/, [{ source: 'leftHand', indices: HAND }]],
  [/\bright hand\b/, [{ source: 'rightHand', indices: HAND }]],
  [/\bhands\b/, [{ source: 'leftHand', indices: HAND }, { source: 'rightHand', indices: HAND }]],
  [/\bleft shoulder\b/, [{ source: 'pose', indices: [11] }]],
  [/\bright shoulder\b/, [{ source: 'pose', indices: [12] }]],
  [/\bshoulders\b/, [{ source: 'pose', indices: [11, 12] }]],
  [/\bleft elbow\b/, [{ source: 'pose', indices: [13] }]],
  [/\bright elbow\b/, [{ source: 'pose', indices: [14] }]],
  [/\bleft wrist\b/, [{ source: 'pose', indices: [15] }]],
  [/\bright wrist\b/, [{ source: 'pose', indices: [16] }]],
  [/\bleft arm\b/, [{ source: 'pose', indices: [11, 13, 15] }]],
  [/\bright arm\b/, [{ source: 'pose', indices: [12, 14, 16] }]],
  [/\b(chin|mouth)\b/, [{ source: 'pose', indices: [9, 10] }]],
  [/\b(head|face)\b/, [{ source: 'pose', indices: HEAD_POSE }]],
];

/** True when the name is a part of the body the avatar can outline. A column, a zone or an answer is not, so a mistake about it is shown in the status dock instead. */
export function isDrawablePart(bodyPart: string): boolean {
  return regionsFor(bodyPart).length > 0;
}

export function regionsFor(bodyPart: string): readonly Region[] {
  const name = bodyPart.trim().toLowerCase();
  for (const [re, regions] of TABLE) if (re.test(name)) return regions;
  return [];
}

export interface Bounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

function boundsOf(points: readonly Point3[]): Bounds | null {
  if (points.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** All landmarks of a frame that exist. */
export function allPoints(frame: NormalisedFrame): Point3[] {
  return [...(frame.mode === 'body' ? frame.pose : []), ...(frame.hands?.left ?? []), ...(frame.hands?.right ?? []), ...(frame.mode === 'body' ? (frame.face ?? []) : [])];
}

/** Box around the named body part in the drawn frame, or null when none of its landmarks exist. */
export function partBounds(frame: NormalisedFrame, bodyPart: string): Bounds | null {
  const pts: Point3[] = [];
  for (const r of regionsFor(bodyPart)) {
    // Use the landmarks that exist, so a partly detected hand still gets its outline.
    for (const i of r.indices) {
      const p = partPoints(frame, { name: bodyPart, source: r.source, indices: [i] });
      if (p) pts.push(...p);
    }
  }
  return boundsOf(pts);
}

/** Box around the whole drawn skeleton, or null for an empty frame. */
export function frameBounds(frame: NormalisedFrame): Bounds | null {
  return boundsOf(allPoints(frame));
}

/** The box to outline for a mistake: the named part, or the whole skeleton when the part is unknown or missing. */
export function outlineBounds(frame: NormalisedFrame, bodyPart: string | null): Bounds | null {
  return (bodyPart === null ? null : partBounds(frame, bodyPart)) ?? frameBounds(frame);
}
