// Where the signing hand is, and whether the two hands touch (design.md "Zone anchors", Req 4.5, 6.2, 6.6).
// Both are read from pose landmarks only, so they work while the hands overlap. Pure.
import { POSE_CONTACT_DISTANCE, POSE_LEFT_ELBOW, POSE_LEFT_SHOULDER, POSE_LEFT_WRIST, POSE_RIGHT_ELBOW, POSE_RIGHT_SHOULDER, POSE_RIGHT_WRIST, UNCERTAIN_MARGIN, contactFromPose, isFeatureVisible } from '../../skeleton/index';
import type { FeatureSpec, NormalisedFrame, PartSpec, Point3 } from '../../skeleton/index';
import { CHEST_BELOW_SHOULDERS, CHIN_BELOW_MOUTH, FOREHEAD_ABOVE_NOSE, LOCATION_MIN_FRACTION, LOCATION_ZONE_TOLERANCE, POSE_MOUTH_LEFT, POSE_MOUTH_RIGHT, POSE_NOSE } from './constants';
import { ZONES, type Zone } from './types';

/** The dominant wrist and elbow, the recorded side (a left-handed attempt is mirrored before it gets here), and what the anchors are drawn from. */
const pose = (name: string, index: number): PartSpec => ({ name, source: 'pose', indices: [index] });

/**
 * The parts a frame needs for `location` to count it: the signing wrist and elbow, and the nose, the mouth and both shoulders that the zone anchors come from.
 * A frame in which any of them is below CONFIDENCE_THRESHOLD has no anchors and does not count (Req 4.5).
 */
export function locationParts(): readonly PartSpec[] {
  return [
    pose('right wrist', POSE_RIGHT_WRIST),
    pose('right elbow', POSE_RIGHT_ELBOW),
    pose('nose', POSE_NOSE),
    pose('left corner of the mouth', POSE_MOUTH_LEFT),
    pose('right corner of the mouth', POSE_MOUTH_RIGHT),
    pose('left shoulder', POSE_LEFT_SHOULDER),
    pose('right shoulder', POSE_RIGHT_SHOULDER),
  ];
}

const LOCATION_FEATURE: FeatureSpec = { name: 'location', bodyPart: 'hand position', parts: locationParts() };

/** The three places a sign can be made, in one frame's coordinates. `neutral` has no anchor: it is everywhere else. */
export interface Anchors {
  readonly forehead: Point3;
  readonly chin: Point3;
  readonly chest: Point3;
}

const mid = (a: Point3, b: Point3): Point3 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
const dist = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** True when the frame has the wrist, elbow, nose, mouth and shoulders, all seen. */
export function hasLocation(frame: NormalisedFrame): boolean {
  return isFeatureVisible(frame, LOCATION_FEATURE);
}

/**
 * Zone anchors from the same frame's nose, mouth and shoulders, so they follow a learner who leans or sits off centre (image y grows downward):
 * forehead is FOREHEAD_ABOVE_NOSE above the nose, chin is CHIN_BELOW_MOUTH below the middle of the mouth, chest is CHEST_BELOW_SHOULDERS below the
 * middle of the shoulders. Null when the frame has no anchors.
 */
export function anchorsOf(frame: NormalisedFrame): Anchors | null {
  if (frame.mode !== 'body' || !hasLocation(frame)) return null;
  const nose = frame.pose[POSE_NOSE] as Point3;
  const mouth = mid(frame.pose[POSE_MOUTH_LEFT] as Point3, frame.pose[POSE_MOUTH_RIGHT] as Point3);
  const shoulders = mid(frame.pose[POSE_LEFT_SHOULDER] as Point3, frame.pose[POSE_RIGHT_SHOULDER] as Point3);
  return {
    forehead: { x: nose.x, y: nose.y - FOREHEAD_ABOVE_NOSE, z: nose.z },
    chin: { x: mouth.x, y: mouth.y + CHIN_BELOW_MOUTH, z: mouth.z },
    chest: { x: shoulders.x, y: shoulders.y + CHEST_BELOW_SHOULDERS, z: shoulders.z },
  };
}

/** Distance from a wrist to each anchor, in the frame's units (3D, as the design says). */
export function distancesTo(wrist: Point3, anchors: Anchors): Readonly<Record<Exclude<Zone, 'neutral'>, number>> {
  return { forehead: dist(wrist, anchors.forehead), chin: dist(wrist, anchors.chin), chest: dist(wrist, anchors.chest) };
}

/** The zone of a wrist: the nearest anchor if it is within LOCATION_ZONE_TOLERANCE, else `neutral`. A tie goes to the earlier zone (forehead, chin, chest). */
export function zoneOf(wrist: Point3, anchors: Anchors): Zone {
  const d = distancesTo(wrist, anchors);
  let best: Exclude<Zone, 'neutral'> = 'forehead';
  for (const z of ['chin', 'chest'] as const) if (d[z] < d[best]) best = z;
  return d[best] <= LOCATION_ZONE_TOLERANCE ? best : 'neutral';
}

export type LocationJudgement =
  | { readonly status: 'match' }
  | { readonly status: 'uncertain' }
  /** `actual` is the zone the hand was in most of the time (never the expected zone). */
  | { readonly status: 'mismatch'; readonly expected: Zone; readonly actual: Zone };

/**
 * How far a wrist is from being in the expected zone: at or below 0 it is in the zone, above it is outside. For a zone with an anchor this is the distance to
 * the anchor minus LOCATION_ZONE_TOLERANCE. `neutral` has no anchor, so it is the tolerance minus the distance to the nearest anchor (a wrist is neutral when
 * it is farther than the tolerance from every anchor, so that is below 0 only when the wrist is inside a zone's edge).
 */
function slack(wrist: Point3, anchors: Anchors, expected: Zone): number {
  const d = distancesTo(wrist, anchors);
  if (expected !== 'neutral') return d[expected] - LOCATION_ZONE_TOLERANCE;
  return LOCATION_ZONE_TOLERANCE - Math.min(d.forehead, d.chin, d.chest);
}

/**
 * Judges the signing wrist against the zone the sign is made in (Req 4.5), over frames that were seen.
 * - `match`: at least LOCATION_MIN_FRACTION of the frames are in the expected zone.
 * - `uncertain`: not enough frames are in the zone, but some frame is within UNCERTAIN_MARGIN of it (too close to the edge to call).
 * - `mismatch`: no frame is that close; `actual` is the most frequent zone (the most frequent one that is not the expected zone, when the expected one leads).
 * Frames without a wrist or anchors are ignored; with none left the result is `uncertain`.
 */
export function locationVerdict(frames: readonly NormalisedFrame[], expected: Zone): LocationJudgement {
  const counts: Record<Zone, number> = { forehead: 0, chin: 0, chest: 0, neutral: 0 };
  let n = 0;
  let nearest = Number.POSITIVE_INFINITY;
  for (const f of frames) {
    const anchors = anchorsOf(f);
    if (!anchors || f.mode !== 'body') continue;
    const wrist = f.pose[POSE_RIGHT_WRIST] as Point3;
    n += 1;
    counts[zoneOf(wrist, anchors)] += 1;
    nearest = Math.min(nearest, slack(wrist, anchors, expected));
  }
  if (n === 0) return { status: 'uncertain' };
  if (counts[expected] / n >= LOCATION_MIN_FRACTION) return { status: 'match' };
  if (nearest <= UNCERTAIN_MARGIN) return { status: 'uncertain' };
  let actual: Zone | null = null;
  for (const z of ZONES) if (z !== expected && (actual === null || counts[z] > counts[actual])) actual = z;
  return { status: 'mismatch', expected, actual: actual as Zone };
}

export type ContactJudgement = { readonly status: 'match' } | { readonly status: 'uncertain' } | { readonly status: 'mismatch' };

const WRISTS = { a: pose('left wrist', POSE_LEFT_WRIST), b: pose('right wrist', POSE_RIGHT_WRIST) };

/**
 * Whether the two hands touch, from the pose wrists only (Req 6.6), over frames that were seen: `match` if any frame is in contact, `mismatch` if the hands
 * were apart in every frame, `uncertain` otherwise (some frame could not say: a wrist not seen, or a distance inside the margin). `maxDist` defaults to POSE_CONTACT_DISTANCE.
 */
export function contactVerdict(frames: readonly NormalisedFrame[], maxDist: number = POSE_CONTACT_DISTANCE): ContactJudgement {
  let anyUnknown = false;
  for (const f of frames) {
    const state = contactFromPose(f, WRISTS, maxDist);
    if (state === 'contact') return { status: 'match' };
    if (state === 'unknown') anyUnknown = true;
  }
  return anyUnknown || frames.length === 0 ? { status: 'uncertain' } : { status: 'mismatch' };
}
