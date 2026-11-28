import type { NormalisedFrame, Point3 } from '../types/frame';

export type LandmarkSource = 'pose' | 'face' | 'leftHand' | 'rightHand';

/** A named body part: a group of landmarks that is compared as one unit. */
export interface PartSpec {
  /** Body part name used in mistakes and contributions, for example "right hand". */
  readonly name: string;
  readonly source: LandmarkSource;
  readonly indices: readonly number[];
  /** Overrides the default tolerance for this part (comparePose only). */
  readonly tolerance?: number;
}

function groupOf(frame: NormalisedFrame, source: LandmarkSource): readonly Point3[] | undefined {
  switch (source) {
    case 'pose':
      return frame.mode === 'body' ? frame.pose : undefined;
    case 'face':
      return frame.mode === 'body' ? frame.face : undefined;
    case 'leftHand':
      return frame.hands?.left;
    case 'rightHand':
      return frame.hands?.right;
  }
}

/** The part's landmarks, or undefined when the group or any index is missing. */
export function partPoints(frame: NormalisedFrame, part: PartSpec): Point3[] | undefined {
  const group = groupOf(frame, part.source);
  if (!group || part.indices.length === 0) return undefined;
  const out: Point3[] = [];
  for (const i of part.indices) {
    const p = group[i];
    if (!p) return undefined;
    out.push(p);
  }
  return out;
}

export function dist(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
