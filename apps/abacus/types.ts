// Phantom Abacus types (design.md "Soroban model", "Interpreter"). All readonly and serialisable, no `any`.

/** One rod: upper bead set (0 or 1) and the count of lower beads at the beam (0 to 4). Its value is 5 * upper + lower. */
export type RodState = { readonly upper: 0 | 1; readonly lower: 0 | 1 | 2 | 3 | 4 };
/** Three rods; index 0 is the ones rod (the learner's right). */
export type BeadState = readonly [RodState, RodState, RodState];
export type Bead = 'upper' | 'lower';
export type Direction = 'set' | 'remove';
export type Finger = 'thumb' | 'index' | 'other';
export type RodIndex = 0 | 1 | 2;

export interface BeadMove {
  readonly rod: RodIndex;
  readonly bead: Bead;
  readonly direction: Direction;
  /** 1 for the upper bead, 1 to 4 for lower beads. */
  readonly count: number;
  /** Present only for mid-air moves. */
  readonly finger?: Finger;
}

export type MoveResult =
  | { readonly ok: true; readonly state: BeadState }
  | { readonly ok: false; readonly code: 'out-of-range'; readonly state: BeadState };

/** The four support levels of the manifest, most support first. */
export type SupportLevel = 'visible' | 'faded' | 'outline' | 'invisible';

export type Tip3 = readonly [number, number, number];

/** Tracking of one fingertip inside an open gesture. */
export interface TipTrack {
  /** Normalised (wrist-relative) tip position at gesture start. */
  readonly startNorm: Tip3;
  /** Raw image y at gesture start. */
  readonly startRawY: number;
  /** Largest distance of the normalised tip from startNorm so far. */
  readonly peakDisp: number;
  /** Raw image y at the frame of peakDisp. */
  readonly peakRawY: number;
  /** Latest normalised tip position. */
  readonly lastNorm: Tip3;
}

/** The In_Progress_Gesture of the air detector. Plain JSON. */
export interface AirGesture {
  readonly startT: number;
  readonly lastT: number;
  /** Rod chosen from the raw x of the first moving fingertip. */
  readonly zone: RodIndex;
  /** Time since which every finger has been at rest, or null while one is moving. */
  readonly restSinceT: number | null;
  readonly tips: { readonly thumb: TipTrack; readonly index: TipTrack; readonly other: TipTrack };
}

export interface AbacusState {
  readonly beads: BeadState;
  /** Beads at the start of the attempt, for retry and Backspace. */
  readonly start: BeadState;
  /** Rods in use for this Item. */
  readonly rods: 1 | 2 | 3;
  readonly support: SupportLevel;
  /** Keyboard rod. */
  readonly selected: RodIndex;
  /** Accepted moves in this attempt, for the hold rule. */
  readonly moves: number;
  readonly gesture: AirGesture | null;
  readonly hold: { readonly sinceT: number | null; readonly ref: readonly [number, number] | null };
  readonly lastT: number;
}

export type ItemKind = 'show' | 'add' | 'subtract' | 'complement';

/** What the transcript Checker needs from an Item. */
export interface AnswerTarget {
  readonly answer: number;
}

/** The validated `target` of a manifest Item (design.md "Manifest"). */
export interface ItemTarget extends AnswerTarget {
  readonly kind: ItemKind;
  readonly operands: readonly number[];
  /** Value shown on the rods before the learner moves anything. */
  readonly start: number;
  readonly rods: 1 | 2 | 3;
  readonly tags: readonly string[];
  /** Described steps of a complement lesson, for the demonstration and captions only. */
  readonly method?: readonly string[];
}
