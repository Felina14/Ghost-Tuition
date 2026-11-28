import { POSE_LEFT_SHOULDER, POSE_RIGHT_SHOULDER } from '../constants';
import type { Landmark, LandmarkFrame, LandmarkerName, PartStatus, RequiredPartName } from '../types/frame';
import { frameConfidence, isLowConfidence } from './confidence';
import { labelHands, type DetectedHand, type HandednessLabel } from './hands';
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
 * Converts MediaPipe results into the Raw_Frame (Req 1.4, 1.5, 1.7, 1.8, 4.1, 4.2). Only results of
 * declared landmarkers are read. Visibility: pose uses MediaPipe's `visibility` (missing counts as
 * 0), hands use the handedness score, face is 1.0 when detected. Hand sides come from
 * `labelHands`, which swaps the MediaPipe label and omits ambiguous hands.
 */
export function toLandmarkFrame(input: ConvertInput): LandmarkFrame {
  const declared = new Set(input.declared);

  const poseRaw = declared.has('pose') ? input.pose?.landmarks[0] : undefined;
  const pose = poseRaw && poseRaw.length > 0 ? withVisibility(poseRaw, (p) => clamp01(p.visibility)) : undefined;

  const faceRaw = declared.has('face') ? input.face?.faceLandmarks[0] : undefined;
  const face = faceRaw && faceRaw.length > 0 ? withVisibility(faceRaw, () => 1) : undefined;

  let hands: LandmarkFrame['hands'];
  if (declared.has('hands') && input.hands) {
    const detected: DetectedHand[] = [];
    input.hands.landmarks.forEach((landmarks, i) => {
      const category = input.hands?.handedness[i]?.[0];
      if (category && (category.categoryName === 'Left' || category.categoryName === 'Right')) {
        detected.push({ label: category.categoryName as HandednessLabel, score: clamp01(category.score), landmarks });
      }
    });
    const labelled = labelHands(detected);
    if (labelled.left || labelled.right) hands = labelled;
  }

  const shoulder = (index: number): PartStatus => {
    const p = pose?.[index];
    return p ? { detected: true, confidence: p.visibility } : absent;
  };
  const hand = (side: 'left' | 'right'): PartStatus => {
    const h = hands?.[side];
    return h && h[0] ? { detected: true, confidence: h[0].visibility } : absent;
  };
  const parts: Record<RequiredPartName, PartStatus> = {
    leftShoulder: shoulder(POSE_LEFT_SHOULDER),
    rightShoulder: shoulder(POSE_RIGHT_SHOULDER),
    head: face ? { detected: true, confidence: 1 } : absent,
    leftHand: hand('left'),
    rightHand: hand('right'),
  };

  const confidence = frameConfidence(parts, input.required);
  return {
    t: input.t,
    aspect: input.aspect,
    confidence,
    lowConfidence: isLowConfidence(confidence),
    parts,
    ...(pose ? { pose } : {}),
    ...(hands ? { hands } : {}),
    ...(face ? { face } : {}),
  };
}
