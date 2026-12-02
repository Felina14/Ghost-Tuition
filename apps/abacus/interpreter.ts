// The Phantom Abacus Interpreter (design.md "Interpreter", Req 3 to 6). A pure reducer: no clock, no randomness, no DOM.
// Mid-air frames go through the air detector, touch strokes and keys are mapped on the board, and every move meets the same
// rod check, clampCount and applyMove. Tracking loss and flagged hands never change the beads (Req 4).
import { BOARD_COUNTER_H } from '../../skeleton/index';
import type { AppEvent, Interpreter, InterpreterInput, JsonObject, JsonValue, Stroke } from '../../skeleton/index';
import { advance, initialAir } from './airGesture';
import { describeState } from './captions';
import { ROD_SHORT, rodLabel } from './hints';
import type { AirEvent } from './airGesture';
import { ASK_TAG, DIRECTION_MIN_TRAVEL, MAX_TRAIL_LENGTH, TAP_MAX_EXTENT } from './constants';
import { beadAt } from './layout';
import { applyMove, clampCount, stateOf, valueOf } from './soroban';
import { readTargetObject } from './target';
import type { AbacusState, BeadMove, BeadState, ContextInput, RodIndex, SupportLevel } from './types';

export const EVENT_TYPES = ['bead-moved', 'move-rejected', 'attempt-end-input', 'rods-reset'] as const;

const SUPPORT_LEVELS: readonly SupportLevel[] = ['visible', 'faded', 'outline', 'invisible'];

type Step = { readonly state: AbacusState; readonly events: readonly AppEvent[] };

const ZERO: BeadState = stateOf(0);

export function initialState(): AbacusState {
  return { beads: ZERO, start: ZERO, rods: 1, support: 'visible', selected: 0, moves: 0, air: initialAir(), highlight: null, prompt: '', trail: [], lastT: 0 };
}

const none = (state: AbacusState): Step => ({ state, events: [] });

// ---- JSON payloads -------------------------------------------------------------------------------------------------

const moveJson = (m: BeadMove): JsonObject => ({ rod: m.rod, bead: m.bead, direction: m.direction, count: m.count, ...(m.finger !== undefined ? { finger: m.finger } : {}) });
const stateJson = (s: BeadState): JsonValue => s.map((r) => ({ upper: r.upper, lower: r.lower }));
const event = (type: (typeof EVENT_TYPES)[number], payload: JsonObject): AppEvent => ({ type, payload });

// ---- moves ---------------------------------------------------------------------------------------------------------

/**
 * The one path every move takes (air, touch, keys). Rod check first (Req 8.5), then clampCount (Req 2.6), then applyMove.
 * A move that cannot happen emits `move-rejected` and leaves the state alone; a clamped count of 0 emits no `bead-moved`.
 */
function doMove(s: AbacusState, move: BeadMove, t: number): Step {
  if (move.rod >= s.rods) return { state: s, events: [event('move-rejected', { reason: 'wrong-rod', move: moveJson(move), rod: move.rod })] };
  const count = clampCount(s.beads, move);
  const rejected = (): Step => ({ state: s, events: [event('move-rejected', { reason: 'out-of-range', move: moveJson(move) })] });
  if (count === 0) return rejected();
  const applied = { ...move, count };
  const r = applyMove(s.beads, applied);
  if (!r.ok) return rejected();
  const trail = [...s.trail, r.state];
  const next: AbacusState = { ...s, beads: r.state, moves: s.moves + 1, highlight: move.rod, trail: trail.length > MAX_TRAIL_LENGTH ? trail.slice(trail.length - MAX_TRAIL_LENGTH) : trail, lastT: Math.max(s.lastT, t) };
  return { state: next, events: [event('bead-moved', { move: moveJson(applied), state: stateJson(r.state), value: valueOf(r.state) })] };
}

function attemptEnd(s: AbacusState, how: 'enter' | 'button' | 'hold', t: number): Step {
  return { state: { ...s, lastT: Math.max(s.lastT, t) }, events: [event('attempt-end-input', { value: valueOf(s.beads), state: stateJson(s.beads), trail: s.trail.map(stateJson), how })] };
}

function resetRods(s: AbacusState, t: number): Step {
  const next: AbacusState = { ...s, beads: s.start, moves: 0, air: initialAir(), highlight: null, trail: [], lastT: Math.max(s.lastT, t) };
  return { state: next, events: [event('rods-reset', { state: stateJson(next.beads), value: valueOf(next.beads) })] };
}

// ---- context -------------------------------------------------------------------------------------------------------

/** The Problem as a short text for the ghost number. */
function promptOf(kind: string, operands: readonly number[], answer: number, start = 0, tags: readonly string[] = []): string {
  // An asked sum has one operand and shows the start value: the prompt is the sum, never the answer.
  if (tags.includes(ASK_TAG) && (kind === 'add' || kind === 'subtract') && operands.length === 1) return `${start} ${kind === 'subtract' ? '-' : '+'} ${operands[0]}`;
  if ((kind === 'add' || kind === 'complement' || kind === 'subtract') && operands.length >= 2) return `${operands[0]} ${kind === 'subtract' ? '-' : '+'} ${operands[1]}`;
  return `Show ${answer}`;
}

const isSupportLevel = (v: string): v is SupportLevel => (SUPPORT_LEVELS as readonly string[]).includes(v);

/** The lesson context (S4). The Skeleton's `context` input names the support level as a string, so it is checked against the four levels here. */
function onContext(s: AbacusState, input: ContextInput | Extract<InterpreterInput, { kind: 'context' }>): Step {
  const target = readTargetObject(input.target);
  if (target === null || !isSupportLevel(input.supportLevel)) return none(s);
  const c: ContextInput = { ...input, supportLevel: input.supportLevel };
  const start = stateOf(target.start);
  const prompt = promptOf(target.kind, target.operands, target.answer, target.start, target.tags);
  if (c.reason === 'support') return { state: { ...s, start, rods: target.rods, selected: Math.min(s.selected, target.rods - 1) as RodIndex, support: c.supportLevel, air: initialAir(), prompt, lastT: Math.max(s.lastT, c.t) }, events: [] };
  if (c.reason !== 'start' && c.reason !== 'retry') return none(s);
  const next: AbacusState = { ...s, beads: start, start, rods: target.rods, support: c.supportLevel, selected: 0, moves: 0, air: initialAir(), highlight: null, prompt, trail: [], lastT: Math.max(s.lastT, c.t) };
  return { state: next, events: [event('rods-reset', { state: stateJson(start), value: valueOf(start) })] };
}

// ---- frames (mid-air) ----------------------------------------------------------------------------------------------

type FrameInput = Extract<InterpreterInput, { kind: 'frame' }>;

function onFrame(s: AbacusState, input: FrameInput): Step {
  if (s.support === 'invisible') return none(s);
  const raw = input.raw.hands?.right;
  const norm = input.normalised.hands?.right;
  const flagged = input.raw.handFlags?.right !== undefined || input.normalised.handFlags?.right !== undefined;
  // A frame that cannot be trusted is skipped, and the partial gesture is dropped, so a gesture never continues across it (Req 4.1 to 4.3).
  if (input.raw.lowConfidence || flagged || !raw || !norm) return s.air.gesture === null && s.air.prev === null ? none(s) : none({ ...s, air: initialAir() });
  const r = advance(s.air, { t: input.t, norm, raw }, s.moves);
  let state: AbacusState = { ...s, air: r.air };
  const events: AppEvent[] = [];
  for (const ev of r.events) {
    const step = onAirEvent(state, ev, input.t);
    state = step.state;
    events.push(...step.events);
  }
  return { state, events };
}

function onAirEvent(s: AbacusState, ev: AirEvent, t: number): Step {
  if (ev.type === 'move') return doMove(s, ev.move, t);
  if (ev.type === 'hold') return attemptEnd(s, 'hold', t);
  return { state: s, events: [event('move-rejected', { reason: 'ambiguous' })] };
}

// ---- touch ---------------------------------------------------------------------------------------------------------

function onStroke(s: AbacusState, stroke: Stroke, t: number): Step {
  if (s.support === 'invisible' || stroke.source !== 'touch' || stroke.points.length === 0) return none(s);
  const first = stroke.points[0];
  const last = stroke.points[stroke.points.length - 1];
  if (!first || !last) return none(s);
  const xs = stroke.points.map((p) => p.x);
  const ys = stroke.points.map((p) => p.y);
  if (![...xs, ...ys].every(Number.isFinite)) return none(s);
  const extent = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const hit = beadAt(s.beads, first.x, first.y);
  if (hit === null) return none(s);
  const rod = s.beads[hit.rod];
  if (extent < TAP_MAX_EXTENT) {
    // A tap toggles the bead and every bead between it and the beam, as on a real soroban.
    if (hit.bead === 'upper') return doMove(s, { rod: hit.rod, bead: 'upper', direction: rod.upper === 0 ? 'set' : 'remove', count: 1 }, t);
    const move: BeadMove = hit.index <= rod.lower ? { rod: hit.rod, bead: 'lower', direction: 'remove', count: rod.lower - hit.index + 1 } : { rod: hit.rod, bead: 'lower', direction: 'set', count: hit.index - rod.lower };
    return doMove(s, move, t);
  }
  const dy = last.y - first.y;
  if (Math.abs(dy) < DIRECTION_MIN_TRAVEL) return none(s);
  // Image y grows downward: a lower bead dragged up goes toward the beam, an upper bead dragged down does.
  if (hit.bead === 'upper') return doMove(s, { rod: hit.rod, bead: 'upper', direction: dy > 0 ? 'set' : 'remove', count: 1 }, t);
  return doMove(s, { rod: hit.rod, bead: 'lower', direction: dy < 0 ? 'set' : 'remove', count: Math.max(1, Math.round(Math.abs(dy) / BOARD_COUNTER_H)) }, t);
}

// ---- keys ----------------------------------------------------------------------------------------------------------

function onKey(s: AbacusState, key: string, t: number): Step {
  if (s.support === 'invisible') return none(s);
  const sel = s.selected;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      // Rod 2 is drawn leftmost, so Left goes to a higher rod.
      const next = (key === 'ArrowLeft' ? Math.min(s.rods - 1, sel + 1) : Math.max(0, sel - 1)) as RodIndex;
      return none({ ...s, selected: next, highlight: next });
    }
    case 'ArrowUp':
      return doMove(s, { rod: sel, bead: 'lower', direction: 'set', count: 1 }, t);
    case 'ArrowDown':
      return doMove(s, { rod: sel, bead: 'lower', direction: 'remove', count: 1 }, t);
    case 'b':
    case 'B':
      return doMove(s, { rod: sel, bead: 'upper', direction: (s.beads[sel]?.upper ?? 0) === 0 ? 'set' : 'remove', count: 1 }, t);
    case 'Enter':
      return attemptEnd(s, 'enter', t);
    case 'Backspace':
      return resetRods(s, t);
    default:
      return none(s);
  }
}

// ---- the Interpreter -----------------------------------------------------------------------------------------------

function step(state: AbacusState, input: InterpreterInput): Step {
  // `context` is Skeleton addition S4. The Skeleton sends it for a free-practice pass; the App's own ContextInput type is the same shape with a checked support level.
  const any = input as InterpreterInput | ContextInput;
  switch (any.kind) {
    case 'context':
      return onContext(state, any);
    case 'frame':
      return onFrame(state, any);
    case 'stroke':
      return onStroke(state, any.stroke, any.t);
    case 'key':
      return onKey(state, any.key, any.t);
    case 'attempt-end':
      return state.support === 'invisible' ? none(state) : attemptEnd(state, 'button', any.t);
    default:
      // `transcript` is judged by the Checker, never here (design.md "Interpreter"). Unknown kinds change nothing.
      return none(state);
  }
}

/** The JSON the Skeleton draws from: the beads, their value, the board, the ghost number text and the live-region text. */
function committed(s: AbacusState): JsonValue {
  const rods = s.beads.map((r) => ({ upper: r.upper, lower: r.lower }));
  // The board in the Skeleton's words: a column per rod, with the number it stands for and its name (Skeleton counter board, tasks.md 15).
  const columns = s.beads.map((r, i) => ({ upper: r.upper, lower: r.lower, value: 5 * r.upper + r.lower, label: rodLabel(i as RodIndex), short: ROD_SHORT[i as RodIndex] }));
  return {
    beads: rods,
    value: valueOf(s.beads),
    // `total`: the columns give digits, so the number the board shows is their place-value sum (screens-look: the value above the board).
    board: { columns, inUse: s.rods, selected: s.selected, highlight: s.highlight, total: valueOf(s.beads) },
    prompt: { text: s.prompt },
    // For the live region after each move. Empty in invisible mode, where the abacus is imagined and must not be told (Req 14.1, 18.8).
    live: { text: s.support === 'invisible' ? '' : describeState(s) },
  };
}

export const interpreter: Interpreter<AbacusState> = {
  eventTypes: EVENT_TYPES,
  initial: initialState,
  step,
  inProgress: (s) => s.air.gesture !== null,
  resetGesture: (s) => ({ ...s, air: initialAir() }),
  committed,
};
