// Mirroring a body frame, for a learner who signs with the left hand (design.md "Orientation and mirroring", Req 8.1, 8.3).
// The body frame's origin is the shoulder midpoint (the Skeleton's normalisation), so negating x is a true reflection. A reflection turns the
// learner's left hand into a right hand, so the sides swap as well: pose pairs, hands, pose visibility and hand flags.
// Face landmarks are only negated, not re-indexed (design.md, Decision 11): a face cue must be chosen to be left-right symmetric.
import type { HandFlags, HandsOf, NormalisedFrame, Point3 } from '../../skeleton/index';
import { POSE_MIRROR_PAIRS } from './constants';

const PARTNER: ReadonlyMap<number, number> = new Map(POSE_MIRROR_PAIRS.flatMap(([a, b]) => [[a, b], [b, a]] as const));

const flip = (p: Point3): Point3 => ({ x: -p.x, y: p.y, z: p.z });

/** The list with each pair swapped. An index whose partner is missing (a short list) stays where it is, so mirroring twice still gives the original. */
function swapped<T>(list: readonly T[]): T[] {
  return list.map((own, i) => {
    const j = PARTNER.get(i) ?? i;
    return j < list.length ? (list[j] as T) : own;
  });
}

function mirrorHands(hands: HandsOf<Point3>): HandsOf<Point3> {
  return { ...(hands.right ? { left: hands.right.map(flip) } : {}), ...(hands.left ? { right: hands.left.map(flip) } : {}) };
}

function mirrorFlags(flags: HandFlags): HandFlags {
  return { ...(flags.right ? { left: flags.right } : {}), ...(flags.left ? { right: flags.left } : {}) };
}

/**
 * The frame as seen in a mirror. Pure; the result never shares a point with the input. A frame in `hand` mode is returned as it is, since only body
 * frames are mirrored. Applying it twice gives back a frame equal to the original.
 */
export function mirrorFrame(frame: NormalisedFrame): NormalisedFrame {
  if (frame.mode !== 'body') return frame;
  return {
    mode: 'body',
    t: frame.t,
    confidence: frame.confidence,
    pose: swapped(frame.pose).map(flip),
    ...(frame.poseVisibility ? { poseVisibility: swapped(frame.poseVisibility) } : {}),
    ...(frame.hands ? { hands: mirrorHands(frame.hands) } : {}),
    ...(frame.face ? { face: frame.face.map(flip) } : {}),
    ...(frame.handFlags ? { handFlags: mirrorFlags(frame.handFlags) } : {}),
  };
}
