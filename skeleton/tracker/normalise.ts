import { HAND_MIDDLE_MCP, HAND_WRIST, MIN_SHOULDER_DISTANCE, MIN_WRIST_MCP_DISTANCE, POSE_LEFT_SHOULDER, POSE_RIGHT_SHOULDER } from '../constants';
import type { HandFlags, HandsOf, LandmarkFrame, NormalisationMode, NormaliseResult, Point3, Side } from '../types/frame';

const NOT_NORMALISABLE: NormaliseResult = { ok: false, reason: 'not-normalisable' };

function isFinitePoint(p: Point3 | undefined): p is Point3 {
  return p !== undefined && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
}

function distance(a: Point3, b: Point3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** Multiplies x by the image aspect so distances are isotropic. Drops the visibility field. */
function aspectCorrect(p: Point3, aspect: number): Point3 {
  return { x: p.x * aspect, y: p.y, z: p.z };
}

function transform(points: readonly Point3[], aspect: number, origin: Point3, unit: number): Point3[] {
  return points.map((raw) => {
    const p = aspectCorrect(raw, aspect);
    return { x: (p.x - origin.x) / unit, y: (p.y - origin.y) / unit, z: (p.z - origin.z) / unit };
  });
}

function normaliseHandsBody(hands: HandsOf<Point3>, aspect: number, origin: Point3, unit: number): HandsOf<Point3> | undefined {
  const out: { left?: readonly Point3[]; right?: readonly Point3[] } = {};
  if (hands.left) out.left = transform(hands.left, aspect, origin, unit);
  if (hands.right) out.right = transform(hands.right, aspect, origin, unit);
  return out.left || out.right ? out : undefined;
}

/** The flags of the sides that are still present after normalisation. A side that was dropped no longer has landmarks to flag. */
function flagsFor(flags: HandFlags, hands: HandsOf<Point3> | undefined): HandFlags {
  return { ...(flags.left && hands?.left ? { left: flags.left } : {}), ...(flags.right && hands?.right ? { right: flags.right } : {}) };
}

/**
 * Pure normalisation (Req 5). x is aspect-corrected first so a uniform scale of the frame scales
 * every distance equally. No rotation normalisation: learners are assumed upright (design.md).
 *
 * body: origin is the shoulder midpoint, unit is the 3D shoulder distance. Pose, hands and face
 *   are all transformed; hands and face are included only when present.
 * hand: per hand, origin is the wrist and unit is the wrist to middle-finger MCP distance.
 *   A hand that fails MIN_WRIST_MCP_DISTANCE or lacks either landmark is omitted.
 */
export function normalise(frame: LandmarkFrame, mode: NormalisationMode): NormaliseResult {
  const { aspect } = frame;
  if (!Number.isFinite(aspect) || aspect <= 0) return NOT_NORMALISABLE;

  if (mode === 'body') {
    const l = frame.pose?.[POSE_LEFT_SHOULDER];
    const r = frame.pose?.[POSE_RIGHT_SHOULDER];
    if (!frame.pose || !isFinitePoint(l) || !isFinitePoint(r)) return NOT_NORMALISABLE;
    const a = aspectCorrect(l, aspect);
    const b = aspectCorrect(r, aspect);
    const unit = distance(a, b);
    if (!(unit >= MIN_SHOULDER_DISTANCE)) return NOT_NORMALISABLE;
    const origin: Point3 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
    const pose = transform(frame.pose, aspect, origin, unit);
    const hands = frame.hands ? normaliseHandsBody(frame.hands, aspect, origin, unit) : undefined;
    const face = frame.face ? transform(frame.face, aspect, origin, unit) : undefined;
    return {
      ok: true,
      frame: {
        mode: 'body',
        t: frame.t,
        confidence: frame.confidence,
        pose,
        poseVisibility: frame.pose.map((p) => p.visibility),
        ...(hands ? { hands } : {}),
        ...(face ? { face } : {}),
        ...(frame.handFlags ? { handFlags: flagsFor(frame.handFlags, hands) } : {}),
      },
    };
  }

  const out: { left?: readonly Point3[]; right?: readonly Point3[] } = {};
  for (const side of ['left', 'right'] as const satisfies readonly Side[]) {
    const pts = frame.hands?.[side];
    const wrist = pts?.[HAND_WRIST];
    const mcp = pts?.[HAND_MIDDLE_MCP];
    if (!pts || !isFinitePoint(wrist) || !isFinitePoint(mcp)) continue;
    const w = aspectCorrect(wrist, aspect);
    const unit = distance(w, aspectCorrect(mcp, aspect));
    if (!(unit >= MIN_WRIST_MCP_DISTANCE)) continue;
    out[side] = transform(pts, aspect, w, unit);
  }
  if (!out.left && !out.right) return NOT_NORMALISABLE;
  return { ok: true, frame: { mode: 'hand', t: frame.t, confidence: frame.confidence, hands: out, ...(frame.handFlags ? { handFlags: flagsFor(frame.handFlags, out) } : {}) } };
}
