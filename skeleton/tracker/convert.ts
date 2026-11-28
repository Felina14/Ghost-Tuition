import { CONFIDENCE_THRESHOLD, HAND_OVERLAP_SETTLE_MS, POSE_LEFT_SHOULDER, POSE_LEFT_WRIST, POSE_RIGHT_SHOULDER, POSE_RIGHT_WRIST } from '../constants';
import type { HandFlag, HandFlags, Landmark, LandmarkFrame, LandmarkerName, PartStatus, RequiredPartName, Side } from '../types/frame';
import { frameConfidence, isLowConfidence } from './confidence';
import { EMPTY_HOLD, holdStep, type HandHoldState } from './handHold';
import { resolveHands, type DetectedHand, type HandednessLabel, type ImagePoint, type PreviousHand } from './hands';
import type { FaceResultLike, HandResultLike, NormalizedLandmarkLike, PoseResultLike } from './landmarkers';

export interface ConvertInput {
  /** Milliseconds from the video callback metadata (Req 1.5). */
  readonly t: number;
  /** Camera image width / height. */
  readonly aspect: number;
  readonly declared: readonly LandmarkerName[];
  /** Required_Parts of the active App, from `requiredParts()`. */
  readonly required: readonly RequiredPartName[];
  readonly pose?: PoseResultLike | undefined;
  readonly hands?: HandResultLike | undefined;
  readonly face?: FaceResultLike | undefined;
}

const clamp01 = (x: number | undefined): number => (x === undefined || !(x > 0) ? 0 : x > 1 ? 1 : x);
const absent: PartStatus = { detected: false, confidence: 0 };

function withVisibility(points: readonly NormalizedLandmarkLike[], visibility: (p: NormalizedLandmarkLike) => number): Landmark[] {
  return points.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: visibility(p) }));
}

/**
 * What the converter remembers between frames (design.md, "Conversion"): the held hands, the last live wrist of each side and
 * when hands last overlapped. `toLandmarkFrame` without a state resolves hands from the single result and holds nothing.
 */
export interface HandTrackState {
  readonly hold: HandHoldState;
  readonly previous: { readonly left?: PreviousHand; readonly right?: PreviousHand };
  readonly lastOverlapT: number | null;
}

export const EMPTY_HAND_TRACK: HandTrackState = { hold: EMPTY_HOLD, previous: {}, lastOverlapT: null };

const SIDES: readonly Side[] = ['left', 'right'];

function visiblePoseWrist(pose: readonly Landmark[] | undefined, index: number): ImagePoint | undefined {
  const p = pose?.[index];
  return p && p.visibility >= CONFIDENCE_THRESHOLD ? { x: p.x, y: p.y } : undefined;
}

/**
 * Converts one set of MediaPipe results into the Raw_Frame and the next hand-tracking state (Req 1.4, 1.5, 1.7, 1.8, 4.1, 4.2). Only
 * results of declared landmarkers are read. Visibility: pose uses MediaPipe's `visibility` (missing counts as 0), hands use the
 * handedness score, face is 1.0 when detected. Hand sides come from `resolveHands` (pose wrists, then the previous frame, then the
 * label). Hands that overlap, have a duplicate label or are held from an earlier frame are flagged in `handFlags`; a held hand
 * keeps its last landmarks for HAND_HOLD_MS and counts as detected.
 */
export function convertFrame(input: ConvertInput, state: HandTrackState): { readonly frame: LandmarkFrame; readonly state: HandTrackState } {
  const declared = new Set(input.declared);

  const poseRaw = declared.has('pose') ? input.pose?.landmarks[0] : undefined;
  const pose = poseRaw && poseRaw.length > 0 ? withVisibility(poseRaw, (p) => clamp01(p.visibility)) : undefined;

  const faceRaw = declared.has('face') ? input.face?.faceLandmarks[0] : undefined;
  const face = faceRaw && faceRaw.length > 0 ? withVisibility(faceRaw, () => 1) : undefined;

  let hands: LandmarkFrame['hands'];
  let handFlags: HandFlags | undefined;
  let heldSides: readonly Side[] = [];
  let nextState = state;
  if (declared.has('hands')) {
    const detected: DetectedHand[] = [];
    input.hands?.landmarks.forEach((landmarks, i) => {
      const category = input.hands?.handedness[i]?.[0];
      if (category && (category.categoryName === 'Left' || category.categoryName === 'Right')) {
        detected.push({ label: category.categoryName as HandednessLabel, score: clamp01(category.score), landmarks });
      }
    });
    const poseWrists = { left: visiblePoseWrist(pose, POSE_LEFT_WRIST), right: visiblePoseWrist(pose, POSE_RIGHT_WRIST) };
    const resolved = resolveHands(detected, {
      aspect: input.aspect,
      t: input.t,
      poseWrists: { ...(poseWrists.left ? { left: poseWrists.left } : {}), ...(poseWrists.right ? { right: poseWrists.right } : {}) },
      previous: state.previous,
    });

    // Settle: the frames just after an overlap are not clear either (HAND_OVERLAP_SETTLE_MS).
    const flags: { left?: HandFlag; right?: HandFlag } = { ...resolved.flags };
    const settling = state.lastOverlapT !== null && input.t > state.lastOverlapT && input.t - state.lastOverlapT < HAND_OVERLAP_SETTLE_MS;
    if (settling) for (const side of SIDES) if (resolved.hands[side]) flags[side] = 'overlap';

    const held = holdStep(state.hold, resolved.hands, flags, input.t);
    heldSides = held.heldSides;
    if (held.hands.left || held.hands.right) hands = held.hands;
    if (held.flags.left || held.flags.right) handFlags = held.flags;

    const previous: { left?: PreviousHand; right?: PreviousHand } = { ...state.previous };
    for (const side of SIDES) {
      const live = resolved.hands[side]?.[0];
      if (live) previous[side] = { wrist: { x: live.x, y: live.y }, t: input.t };
    }
    nextState = { hold: held.state, previous, lastOverlapT: resolved.overlap ? input.t : state.lastOverlapT };
  }

  const shoulder = (index: number): PartStatus => {
    const p = pose?.[index];
    return p ? { detected: true, confidence: p.visibility } : absent;
  };
  const hand = (side: Side): PartStatus => {
    const h = hands?.[side];
    if (!h || !h[0]) return absent;
    return heldSides.includes(side) ? { detected: true, confidence: h[0].visibility, held: true } : { detected: true, confidence: h[0].visibility };
  };
  const parts: Record<RequiredPartName, PartStatus> = {
    leftShoulder: shoulder(POSE_LEFT_SHOULDER),
    rightShoulder: shoulder(POSE_RIGHT_SHOULDER),
    head: face ? { detected: true, confidence: 1 } : absent,
    leftHand: hand('left'),
    rightHand: hand('right'),
  };

  const confidence = frameConfidence(parts, input.required);
  const frame: LandmarkFrame = {
    t: input.t,
    aspect: input.aspect,
    confidence,
    lowConfidence: isLowConfidence(confidence),
    parts,
    ...(pose ? { pose } : {}),
    ...(hands ? { hands } : {}),
    ...(face ? { face } : {}),
    ...(handFlags ? { handFlags } : {}),
  };
  return { frame, state: nextState };
}

/**
 * The pure single-result conversion. With no `state` it resolves hands from this result alone (pose wrists, then the label or
 * position) and holds nothing; with a state it uses the previous frame and the hold, but the next state is not kept (use
 * `createFrameConverter` for a stream).
 */
export function toLandmarkFrame(input: ConvertInput, state: HandTrackState = EMPTY_HAND_TRACK): LandmarkFrame {
  return convertFrame(input, state).frame;
}

/** A converter for one stream of frames. It owns the hand-tracking state, so a new loop starts clean. */
export function createFrameConverter(): (input: ConvertInput) => LandmarkFrame {
  let state = EMPTY_HAND_TRACK;
  return (input) => {
    const out = convertFrame(input, state);
    state = out.state;
    return out.frame;
  };
}
