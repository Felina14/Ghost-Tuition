export type Side = 'left' | 'right';

export type Point3 = { readonly x: number; readonly y: number; readonly z: number };

/** visibility is 0..1. */
export type Landmark = Point3 & { readonly visibility: number };

export type NormalisationMode = 'body' | 'hand';

export type LandmarkerName = 'pose' | 'hands' | 'face';

/** Parts whose detection decides whether a frame is good. */
export type RequiredPartName = 'leftShoulder' | 'rightShoulder' | 'head' | 'leftHand' | 'rightHand';

export type PartStatus = {
  readonly detected: boolean;
  /** 0..1 */
  readonly confidence: number;
  /** True for a hand kept from its last live frame (HAND_HOLD_MS). It counts as detected, with the confidence of that frame. */
  readonly held?: true;
};

/**
 * Why a hand's landmarks cannot decide a hand-derived feature such as handshape: `held` (kept from an earlier frame), `overlap`
 * (the hands overlap or just did) or `duplicate-label` (MediaPipe gave both hands the same label).
 */
export type HandFlag = 'held' | 'overlap' | 'duplicate-label';

/** A side that is not listed is live and clear. Present on a frame only when at least one side is flagged. */
export type HandFlags = { readonly left?: HandFlag; readonly right?: HandFlag };

export type HandsOf<T> = { readonly left?: readonly T[]; readonly right?: readonly T[] };

/** The Raw_Frame produced by the tracker. */
export interface LandmarkFrame {
  /** Milliseconds from the video callback metadata. */
  readonly t: number;
  /** width / height of the camera image. */
  readonly aspect: number;
  /** 0..1 */
  readonly confidence: number;
  readonly lowConfidence: boolean;
  /** 33 landmarks. */
  readonly pose?: readonly Landmark[];
  /** 21 landmarks each. */
  readonly hands?: HandsOf<Landmark>;
  /** 478 landmarks. */
  readonly face?: readonly Landmark[];
  /** For the calibration UI. */
  readonly parts: Readonly<Record<RequiredPartName, PartStatus>>;
  /** Hands that are held, overlapping or have a duplicate label. Absent when every hand is live and clear. */
  readonly handFlags?: HandFlags;
}

export type NormalisedFrame =
  | {
      readonly mode: 'body';
      readonly t: number;
      readonly confidence: number;
      readonly pose: readonly Point3[];
      /** The 33 pose landmark visibilities, 0..1, copied from the Raw_Frame. Tells pose-derived features whether a landmark was really seen. */
      readonly poseVisibility?: readonly number[];
      readonly hands?: HandsOf<Point3>;
      readonly face?: readonly Point3[];
      /** Copied from the Raw_Frame. Absent when every hand is live and clear. */
      readonly handFlags?: HandFlags;
    }
  | {
      readonly mode: 'hand';
      readonly t: number;
      readonly confidence: number;
      /** At least one hand. */
      readonly hands: HandsOf<Point3>;
      /** Copied from the Raw_Frame for the sides that are present. Absent when every hand is live and clear. */
      readonly handFlags?: HandFlags;
    };

export type NormaliseResult =
  | { readonly ok: true; readonly frame: NormalisedFrame }
  | { readonly ok: false; readonly reason: 'not-normalisable' };
