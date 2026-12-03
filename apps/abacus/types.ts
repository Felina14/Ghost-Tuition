// Phantom Abacus types (design.md "Soroban model", "Interpreter"). All readonly and serialisable, no `any`.
import type { JsonObject } from '../../skeleton/index';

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
  /** The finger that moved, when it is known. Touch and keys never know it, so their moves carry none. */
  readonly finger?: Finger;
}

export type MoveResult =
  | { readonly ok: true; readonly state: BeadState }
  | { readonly ok: false; readonly code: 'out-of-range'; readonly state: BeadState };

/** The four support levels of the manifest, most support first. */
export type SupportLevel = 'visible' | 'faded' | 'outline' | 'invisible';

export interface AbacusState {
  readonly beads: BeadState;
  /** Beads at the start of the attempt, for retry and Backspace. */
  readonly start: BeadState;
  /** Rods in use for this Item. */
  readonly rods: 1 | 2 | 3;
  readonly support: SupportLevel;
  /** Keyboard rod. */
  readonly selected: RodIndex;
  /** Accepted moves in this attempt. */
  readonly moves: number;
  /** Rod of the latest move or key selection, for the board's highlight. Null until one happens in this attempt. */
  readonly highlight: RodIndex | null;
  /** The Problem as the ghost number shows it, built from the Item target at the lesson context. */
  readonly prompt: string;
  /**
   * The Attempt_Trail (abacus-solver): the board after each accepted move since the last reset or new Item, oldest first, at most MAX_TRAIL_LENGTH.
   * Only moves that were accepted are in it, so tracking loss never adds to it. It is read only to tell two kinds of `correct` apart.
   */
  readonly trail: readonly BeadState[];
  readonly lastT: number;
}

/**
 * The lesson context input (Skeleton addition S4, design.md). It is not in the Skeleton's InterpreterInput yet, so the App
 * declares its shape here and the Interpreter recognises it by `kind`. `reason` is `start` (a new Item), `retry` or `support` (a support change).
 */
export interface ContextInput {
  readonly kind: 'context';
  readonly t: number;
  readonly itemId: string;
  readonly target: JsonObject;
  readonly supportLevel: SupportLevel;
  readonly reason: 'start' | 'retry' | 'support';
}

export type ItemKind = 'show' | 'add' | 'subtract' | 'complement';

/** What the transcript Checker needs from an Item. */
export interface AnswerTarget {
  /** The whole number the learner must give, or null when the Item's target is not valid (the Checker then answers `uncertain`). */
  readonly answer: number | null;
}

/** The validated `target` of a manifest Item (design.md "Manifest"). */
export interface ItemTarget extends AnswerTarget {
  readonly answer: number;
  readonly kind: ItemKind;
  readonly operands: readonly number[];
  /** Value shown on the rods before the learner moves anything. */
  readonly start: number;
  readonly rods: 1 | 2 | 3;
  readonly tags: readonly string[];
  /** Described steps of a complement lesson, for the demonstration and captions only. */
  readonly method?: readonly string[];
}

// ---- Solver, parser and judge (abacus-solver design.md "Public types"). All readonly and serialisable, no `any`.

/** The four soroban methods of a Digit_Step. */
export type Method = 'direct' | 'five-complement' | 'ten-complement' | 'combined';
export type Operator = '+' | '-';
export interface Sum {
  readonly start: number;
  readonly operator: Operator;
  readonly operand: number;
}

/** One bead movement of the solver. `place` is the rod of the Digit_Step it belongs to; `rod !== place` marks a carry or borrow. */
export interface Move {
  readonly rod: RodIndex;
  readonly bead: Bead;
  /** 1 for the upper bead, 1 to 4 for lower beads. */
  readonly count: number;
  /** Toward or away from the beam. */
  readonly direction: 'toward' | 'away';
  readonly method: Method;
  readonly place: RodIndex;
}

export type SolverReason = 'overflow' | 'negative' | 'out-of-range';
export type SolverResult =
  | { readonly ok: true; readonly answer: number; readonly moves: readonly Move[]; readonly methods: readonly Method[] }
  | { readonly ok: false; readonly reason: SolverReason; readonly message: string };

export type ParseErrorCode = 'not-a-sum' | 'too-many-digits' | 'unsupported-operator';
export type ParseResult =
  | { readonly ok: true; readonly sum: Sum }
  | { readonly ok: false; readonly code: ParseErrorCode; readonly message: string };

export type SumVerdict =
  | { readonly status: 'correct'; readonly event: { readonly code: 'same-path' | 'different-legal-method'; readonly methods: readonly Method[] } }
  | { readonly status: 'mistake'; readonly event: { readonly code: 'wrong-value'; readonly rod: RodIndex; readonly expected: number; readonly actual: number; readonly hint: string } }
  | { readonly status: 'uncertain'; readonly event: { readonly code: 'tracking-loss' | 'paused' | 'mid-gesture' | 'invalid-board' | 'invalid-target' } };

/** What the judge reads. `beads` and `trail` come from an event payload, so they are validated by the judge. */
export interface JudgeInput {
  readonly sum: Sum;
  readonly beads: unknown;
  readonly trail: unknown;
  readonly tracking: { readonly lost: boolean; readonly paused: boolean; readonly midGesture: boolean };
}
