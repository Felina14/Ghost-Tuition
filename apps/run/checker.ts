// The Photo Run Interpreter (design.md, "Skeleton fit"): a pure reducer that moves the run on with each `tick`, takes lane moves from keys, and says when the
// run is over. It reads no clock, no randomness and no picture: the rows come from the seed and the hits from the lane and the row (Req 3.1, 3.10).
// It judges nothing itself. It reports `run_clean` or `run_failed`, and the rules in `rules.ts` turn those into results.
import type { AppEvent, Interpreter, InterpreterInput, JsonValue } from '../../skeleton/index';
import { attemptSeed, hitsOf, outcomeOf, readTarget, rowsPassed } from './game/attempt';
import { writeCommitted } from './game/committed';
import type { RunCommitted } from './game/committed';
import { moveFromKey } from './game/input';
import { runLevelOf } from './game/levels';
import { newRun, step } from './game/step';
import type { RunEvent, RunLevel, RunState } from './game/types';
import type { RunOutcome } from './game/attempt';

export const EVENT_TYPES = ['run_clean', 'run_failed'] as const;

/** Everything the Interpreter remembers. Plain data. */
export interface RunInterpState {
  readonly level: RunLevel;
  /** The item's seed and the rows it asks for. */
  readonly base: number;
  readonly goal: number;
  /** Which try this is; a retry moves it on, so a retry gives new rows. */
  readonly attempt: number;
  readonly run: RunState;
  /** The lane move waiting for the next tick: -1, 0 or 1. */
  readonly pending: -1 | 0 | 1;
  /** True once the first tick has moved the run. */
  readonly started: boolean;
  readonly outcome: RunOutcome | null;
  /** What the last tick produced, for the work view to announce and show. */
  readonly events: readonly RunEvent[];
}

type Step = { readonly state: RunInterpState; readonly events: readonly AppEvent[] };

function fresh(level: RunLevel, base: number, goal: number, attempt: number): RunInterpState {
  return { level, base, goal, attempt, run: newRun(attemptSeed(base, attempt), level), pending: 0, started: false, outcome: null, events: [] };
}

export const initialState = (): RunInterpState => fresh('L1', 1, readTarget(undefined).rows, 0);

const none = (state: RunInterpState): Step => ({ state, events: [] });

/** The App_Event for a finished run, with a payload that says how it went (and nothing about the learner). */
function eventFor(s: RunInterpState, outcome: RunOutcome): AppEvent {
  const payload = { hits: hitsOf(s.run), lives: s.run.lives, score: s.run.score, rows: rowsPassed(s.run), goal: s.goal, level: s.level };
  return outcome.kind === 'clean' ? { type: 'run_clean', payload } : { type: 'run_failed', payload: { ...payload, reason: outcome.reason } };
}

function onTick(s: RunInterpState, dt: number): Step {
  if (s.outcome !== null) return none(s);
  const r = step(s.run, { lane: s.pending }, dt);
  const outcome = outcomeOf(r.state, s.goal);
  const next: RunInterpState = { ...s, run: r.state, pending: 0, started: true, outcome, events: r.events };
  return { state: next, events: outcome === null ? [] : [eventFor(next, outcome)] };
}

function stepRun(state: RunInterpState, input: InterpreterInput): Step {
  switch (input.kind) {
    case 'context': {
      const target = readTarget(input.target);
      return none(fresh(runLevelOf(input.supportLevel), target.seed, target.rows, 0));
    }
    case 'key': {
      if (state.outcome !== null) return none(state);
      const m = moveFromKey(input.key, input.repeat === true);
      return m === null ? none(state) : none({ ...state, pending: m });
    }
    case 'tick':
      return Number.isFinite(input.dt) ? onTick(state, input.dt) : none(state);
    default:
      // Frames, strokes, transcripts and key-ups change nothing: there is no camera and no writing in this game.
      return none(state);
  }
}

export const interpreter: Interpreter<RunInterpState> = {
  eventTypes: EVENT_TYPES,
  initial: initialState,
  step: stepRun,
  inProgress: (s) => s.started && s.outcome === null,
  // A retry, or a pause, drops the run in progress: the next attempt has its own rows. The lesson's result is kept by the lesson, not here.
  resetGesture: (s) => fresh(s.level, s.base, s.goal, s.attempt + 1),
  committed: (s): JsonValue => writeCommitted(commitOf(s)) as JsonValue,
};

/** What the work view reads. */
export function commitOf(s: RunInterpState): RunCommitted {
  return { attempt: s.attempt, goal: s.goal, started: s.started, outcome: s.outcome, state: s.run, events: s.events };
}
