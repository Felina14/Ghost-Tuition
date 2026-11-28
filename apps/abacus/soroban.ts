// The soroban model (design.md "Soroban model", Req 2). Pure: no clock, no randomness, no DOM.
import type { Bead, BeadMove, BeadState, MoveResult, RodIndex, RodState } from './types';

const LOWER_MAX = 4;
/** Lowest and highest whole number three rods can show. */
const MIN_VALUE = 0;
const MAX_VALUE = 999;

const rodValue = (r: RodState): number => 5 * r.upper + r.lower;

/** `100 * v2 + 10 * v1 + v0`, where a rod's value is `5 * upper + lower` (Req 2.2). */
export function valueOf(s: BeadState): number {
  return 100 * rodValue(s[2]) + 10 * rodValue(s[1]) + rodValue(s[0]);
}

function rodOf(digit: number): RodState {
  const lower = digit % 5;
  return { upper: digit >= 5 ? 1 : 0, lower: lower as RodState['lower'] };
}

/**
 * The state that shows `n`. `5u + l` is canonical (upper is 1 exactly when the digit is 5 or more), so every number has one state
 * (Req 2.3). Throws RangeError unless `n` is an integer 0..999: callers validate first.
 */
export function stateOf(n: number): BeadState {
  if (!Number.isInteger(n) || n < MIN_VALUE || n > MAX_VALUE) throw new RangeError(`stateOf needs an integer 0..999, got ${String(n)}`);
  return [rodOf(n % 10), rodOf(Math.floor(n / 10) % 10), rodOf(Math.floor(n / 100))];
}

const isRod = (r: number): r is RodIndex => r === 0 || r === 1 || r === 2;

/** How many beads of this kind can still move in the move's direction: the upper bead 0 or 1, lower beads 0 to 4. */
function available(rod: RodState, bead: Bead, direction: BeadMove['direction']): number {
  if (bead === 'upper') return direction === 'set' ? 1 - rod.upper : rod.upper;
  return direction === 'set' ? LOWER_MAX - rod.lower : rod.lower;
}

/**
 * The count the interpreter may use for this move: the requested count cut to the beads that can move, 0 when none can
 * (Req 2.6). The upper bead moves one at a time. A bad rod, a non-finite or fractional count gives 0.
 */
export function clampCount(s: BeadState, m: BeadMove): number {
  if (!isRod(m.rod) || !Number.isFinite(m.count)) return 0;
  const room = available(s[m.rod], m.bead, m.direction);
  const wanted = Math.floor(m.count);
  if (wanted < 1) return 0;
  return Math.min(wanted, room, m.bead === 'upper' ? 1 : LOWER_MAX);
}

function withRod(s: BeadState, rod: RodIndex, next: RodState): BeadState {
  return [rod === 0 ? next : s[0], rod === 1 ? next : s[1], rod === 2 ? next : s[2]];
}

/**
 * Applies one move. Never throws. A Set past the beam limit, a Remove past 0, a count below 1, above what is available, fractional
 * or not a number, an upper-bead count other than 1, or a rod outside 0..2 is rejected as `out-of-range` and the state is returned
 * unchanged (Req 2.4, 2.5).
 */
export function applyMove(s: BeadState, m: BeadMove): MoveResult {
  const reject: MoveResult = { ok: false, code: 'out-of-range', state: s };
  if (!isRod(m.rod) || !Number.isInteger(m.count) || m.count < 1) return reject;
  const rod = s[m.rod];
  if (m.bead === 'upper') {
    if (m.count !== 1) return reject;
    const next = m.direction === 'set' ? 1 : 0;
    if (rod.upper === next) return reject;
    return { ok: true, state: withRod(s, m.rod, { upper: next, lower: rod.lower }) };
  }
  if (m.count > available(rod, 'lower', m.direction)) return reject;
  const lower = (m.direction === 'set' ? rod.lower + m.count : rod.lower - m.count) as RodState['lower'];
  return { ok: true, state: withRod(s, m.rod, { upper: rod.upper, lower }) };
}
