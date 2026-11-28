// The face cue of a sign, for the few signs that have one (design.md "Frame Checker" step 5, Req 4.8). It runs only when a signer confirmed a cue and named
// the landmarks that carry it, so nothing here says what a face should look like. Pure.
import type { NormalisedFrame, Point3 } from '../../skeleton/index';
import { FACE_MARGIN, FACE_TOLERANCE } from './constants';

const dist = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** The mean position of each chosen landmark over the frames that have all of them, or null when no frame has them all. */
export function meanFace(frames: readonly NormalisedFrame[], indices: readonly number[]): readonly Point3[] | null {
  const usable = frames.flatMap((f) => (f.mode === 'body' && f.face && indices.every((i) => f.face?.[i] !== undefined) ? [f.face] : []));
  if (usable.length === 0 || indices.length === 0) return null;
  return indices.map((i) => {
    const sum = usable.reduce((s, face) => ({ x: s.x + (face[i] as Point3).x, y: s.y + (face[i] as Point3).y, z: s.z + (face[i] as Point3).z }), { x: 0, y: 0, z: 0 });
    return { x: sum.x / usable.length, y: sum.y / usable.length, z: sum.z / usable.length };
  });
}

export type FaceJudgement =
  | { readonly status: 'match'; readonly distance: number }
  | { readonly status: 'uncertain'; readonly distance: number | null }
  | { readonly status: 'mismatch'; readonly distance: number };

/**
 * Compares the face cue with the closest take: the mean distance between the mean positions of the chosen landmarks (Req 4.8). At or below FACE_TOLERANCE is a
 * match, above FACE_TOLERANCE + FACE_MARGIN a mismatch, between them uncertain. With no face in the attempt or in the take it is uncertain, never a mistake.
 */
export function faceVerdict(visible: readonly NormalisedFrame[], take: readonly NormalisedFrame[], indices: readonly number[]): FaceJudgement {
  const a = meanFace(visible, indices);
  const t = meanFace(take, indices);
  if (!a || !t) return { status: 'uncertain', distance: null };
  const distance = a.reduce((sum, p, k) => sum + dist(p, t[k] as Point3), 0) / a.length;
  if (distance <= FACE_TOLERANCE) return { status: 'match', distance };
  if (distance <= FACE_TOLERANCE + FACE_MARGIN) return { status: 'uncertain', distance };
  return { status: 'mismatch', distance };
}
