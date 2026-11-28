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
};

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
}

export type NormalisedFrame =
  | {
      readonly mode: 'body';
      readonly t: number;
      readonly confidence: number;
      readonly pose: readonly Point3[];
      readonly hands?: HandsOf<Point3>;
      readonly face?: readonly Point3[];
    }
  | {
      readonly mode: 'hand';
      readonly t: number;
      readonly confidence: number;
      /** At least one hand. */
      readonly hands: HandsOf<Point3>;
    };

export type NormaliseResult =
  | { readonly ok: true; readonly frame: NormalisedFrame }
  | { readonly ok: false; readonly reason: 'not-normalisable' };
