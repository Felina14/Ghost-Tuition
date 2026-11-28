import { HAND_HOLD_MS } from '../constants';
import type { HandFlag, HandFlags, HandsOf, Landmark, Side } from '../types/frame';

/** The last live landmarks of one side and when they were seen. */
export interface HeldRecord {
  readonly t: number;
  readonly landmarks: readonly Landmark[];
}

export interface HandHoldState {
  readonly left?: HeldRecord;
  readonly right?: HeldRecord;
}

export const EMPTY_HOLD: HandHoldState = {};

export interface HoldOutput {
  readonly state: HandHoldState;
  /** Live hands plus held ones. */
  readonly hands: HandsOf<Landmark>;
  /** The input flags plus `held` for each held side. */
  readonly flags: HandFlags;
  /** Sides whose landmarks come from the record, not from this frame. */
  readonly heldSides: readonly Side[];
}

const SIDES: readonly Side[] = ['left', 'right'];

/**
 * The hold (design.md, "Hold"). Pure reducer. Every live side, flagged or not, is recorded. A side that is not live is kept for
 * `HAND_HOLD_MS` after its last live frame: its recorded landmarks are returned and flagged `held`. Held frames never refresh the
 * record's time, so a hand is never held for HAND_HOLD_MS or longer. A timestamp that is not after the record's is not held, and the
 * record is cleared (the frame loop forces strictly increasing times, so this is a guard).
 */
export function holdStep(state: HandHoldState, live: HandsOf<Landmark>, flags: HandFlags, t: number): HoldOutput {
  const nextState: { left?: HeldRecord; right?: HeldRecord } = {};
  const hands: { left?: readonly Landmark[]; right?: readonly Landmark[] } = {};
  const outFlags: { left?: HandFlag; right?: HandFlag } = { ...flags };
  const heldSides: Side[] = [];
  for (const side of SIDES) {
    const now = live[side];
    if (now) {
      hands[side] = now;
      nextState[side] = { t, landmarks: now };
      continue;
    }
    const record = state[side];
    if (record && t > record.t && t - record.t < HAND_HOLD_MS) {
      hands[side] = record.landmarks;
      nextState[side] = record; // the time is not refreshed
      outFlags[side] = 'held';
      heldSides.push(side);
    }
  }
  return { state: nextState, hands, flags: outFlags, heldSides };
}
