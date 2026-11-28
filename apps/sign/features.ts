// The features a sign is judged on, as the Skeleton's FeatureSpec lists (design.md "Feature specs", Req 4.1, 4.2, 6.1 to 6.3), and the movement check.
// A spec says which landmarks a feature rests on; the Skeleton's feature helpers use that to decide which frames the feature was really seen in.
// Pure, and a function of the sign and the orientation only, never of the frames.
import { POSE_LEFT_ELBOW, POSE_LEFT_WRIST, POSE_RIGHT_ELBOW, POSE_RIGHT_WRIST, compareSequence } from '../../skeleton/index';
import type { FeatureSpec, NormalisedFrame, PartSpec } from '../../skeleton/index';
import { HAND_LANDMARKS } from './constants';
import { HAND_FEATURE } from './orientation';
import { locationParts } from './location';
import { movementPartOf } from './hints';
import type { HandUse, Orientation, SignFeatures } from './types';

/** The five features in the order the first mistake is chosen (Req 4.2). */
export const FEATURE_ORDER = ['hand', 'location', 'handshape', 'movement', 'face'] as const;
export type FeatureName = (typeof FEATURE_ORDER)[number];

type Side = 'left' | 'right';

/** The side a spec is written for: the left only for a left-handed attempt that has not been mirrored; everything else is the recorded (right) side. */
const sideOf = (o: Orientation): Side => (o === 'left' ? 'left' : 'right');

const pose = (name: string, index: number): PartSpec => ({ name, source: 'pose', indices: [index] });
/** A wrist stands for the whole hand in a movement, so the hint names the hand ("move your right hand"), and the elbow the arm. */
const wrist = (s: Side): PartSpec => pose(`${s} hand`, s === 'left' ? POSE_LEFT_WRIST : POSE_RIGHT_WRIST);
const elbow = (s: Side): PartSpec => pose(`${s} elbow`, s === 'left' ? POSE_LEFT_ELBOW : POSE_RIGHT_ELBOW);

/**
 * The landmarks a movement is compared on: the pose wrist and elbow of the signing side, and of both sides for a two-handed sign. Pose landmarks stay
 * visible when the hands overlap, so a movement is judged even then (Req 6.2). Used by `closestTake`, the movement check and the confusion check.
 */
export function movementParts(hands: HandUse, orientation: Orientation = 'right'): readonly PartSpec[] {
  const own = sideOf(orientation);
  return hands === 'two' ? [wrist('right'), elbow('right'), wrist('left'), elbow('left')] : [wrist(own), elbow(own)];
}

/** The hand parts of a handshape: all of the signing hand's landmarks, and of both hands for a two-handed sign. */
function handParts(hands: HandUse, orientation: Orientation): readonly PartSpec[] {
  const part = (s: Side): PartSpec => ({ name: `${s} hand`, source: s === 'left' ? 'leftHand' : 'rightHand', indices: Array.from({ length: HAND_LANDMARKS }, (_v, i) => i) });
  return hands === 'two' ? [part('right'), part('left')] : [part(sideOf(orientation))];
}

/**
 * The features of a sign, in priority order (the first mismatch is the mistake):
 * `hand` (both pose wrists), `location` (only when a signer confirmed a zone), `handshape` (the hand landmarks), `movement` (pose wrists and elbows) and
 * `face` (only when a signer confirmed a cue). `orientation` `left` writes the specs for the left side, for a window that has not been mirrored; any other
 * value gives the recorded side. The handshape spec is always listed: whether a take shows the hand clearly is what `gradeability` reports, so a take
 * made with the hands together is flagged to the author instead of silently dropping the check.
 */
export function featureSpecs(sign: { readonly hands: HandUse; readonly features: SignFeatures }, orientation: Orientation = 'right'): readonly FeatureSpec[] {
  const own = sideOf(orientation);
  const specs: FeatureSpec[] = [
    { name: HAND_FEATURE, bodyPart: 'hands', parts: [pose('right wrist', POSE_RIGHT_WRIST), pose('left wrist', POSE_LEFT_WRIST)] },
  ];
  if (sign.features.location) specs.push({ name: 'location', bodyPart: 'hand position', parts: own === 'right' ? locationParts() : locationParts().map((p) => (p.indices[0] === POSE_RIGHT_WRIST ? wrist('left') : p.indices[0] === POSE_RIGHT_ELBOW ? elbow('left') : p)) });
  specs.push({ name: 'handshape', bodyPart: sign.hands === 'two' ? 'hands' : `${own} hand`, parts: handParts(sign.hands, orientation) });
  specs.push({ name: 'movement', bodyPart: 'arm', parts: movementParts(sign.hands, orientation) });
  if (sign.features.face) specs.push({ name: 'face', bodyPart: 'face', parts: [{ name: 'face', source: 'face', indices: sign.features.face.indices }] });
  return specs;
}

export type MovementJudgement =
  | { readonly status: 'match'; readonly distance: number }
  | { readonly status: 'uncertain'; readonly distance: number | null }
  /** `part` is the landmark group that moved least like the take (the one with the largest share of the distance), for the hint. */
  | { readonly status: 'mismatch'; readonly distance: number; readonly part: string };

/**
 * Compares the movement of the attempt with one take (Req 4.6) using the Skeleton's DTW and its constants: at or below DTW_MATCH_THRESHOLD is a match, above it
 * plus UNCERTAIN_MARGIN a mismatch, between them uncertain. A comparison with no distance (too short, a landmark missing, the timing out of range, a part not seen)
 * is uncertain, never a mistake: a different speed is not a different path.
 */
export function movementVerdict(visible: readonly NormalisedFrame[], take: readonly NormalisedFrame[], hands: HandUse, orientation: Orientation = 'right'): MovementJudgement {
  const c = compareSequence(visible, take, { parts: movementParts(hands, orientation) });
  if (c.distance === null) return { status: 'uncertain', distance: null };
  if (c.status === 'match') return { status: 'match', distance: c.distance };
  if (c.status === 'uncertain') return { status: 'uncertain', distance: c.distance };
  return { status: 'mismatch', distance: c.distance, part: movementPartOf(c.contributions) };
}
