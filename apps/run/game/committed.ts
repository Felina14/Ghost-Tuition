import { hitsOf, rowsPassed } from './attempt';
import type { RunOutcome } from './attempt';
import type { Cell, Lane, Row, RunEvent, RunLevel, RunState } from './types';

/** What the Interpreter commits for the work view to draw: the run, how it stands, and the events of the last step. Plain data. */
export interface RunCommitted {
  readonly attempt: number;
  readonly goal: number;
  readonly started: boolean;
  readonly outcome: RunOutcome | null;
  readonly state: RunState;
  readonly events: readonly RunEvent[];
}

type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };

const rowJson = (r: Row): Json => ({ id: r.id, z: r.z, cells: [...r.cells] });
const eventJson = (e: RunEvent): Json => ({ ...e });

/** The JSON form of a commit. The key is `run`; nothing else in the lesson reads it. */
export function writeCommitted(c: RunCommitted): Json {
  const s = c.state;
  return {
    run: {
      attempt: c.attempt,
      goal: c.goal,
      started: c.started,
      passed: rowsPassed(s),
      hits: hitsOf(s),
      outcome: c.outcome === null ? null : c.outcome.kind === 'clean' ? { kind: 'clean' } : { kind: 'failed', reason: c.outcome.reason },
      state: {
        seed: s.seed, rngState: s.rngState, lane: s.lane, lives: s.lives, invulnerableFor: s.invulnerableFor, score: s.score, speed: s.speed, elapsed: s.elapsed, distance: s.distance, nextRowAt: s.nextRowAt,
        rows: s.rows.map(rowJson), rowsSpawned: s.rowsSpawned, level: s.level, status: s.status,
      },
      events: c.events.map(eventJson),
    },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const LEVELS: readonly string[] = ['L1', 'L2', 'L3', 'L4'];
const CELLS: readonly string[] = ['empty', 'monster', 'treasure'];

function readRow(v: unknown): Row | null {
  if (!isObj(v) || !num(v['id']) || !num(v['z']) || !Array.isArray(v['cells']) || v['cells'].length !== 3) return null;
  if (!v['cells'].every((c) => typeof c === 'string' && CELLS.includes(c))) return null;
  return { id: v['id'], z: v['z'], cells: v['cells'] as unknown as readonly [Cell, Cell, Cell] };
}

function readEvent(v: unknown): RunEvent | null {
  if (!isObj(v)) return null;
  if (v['kind'] === 'ended') return { kind: 'ended' };
  if (v['kind'] === 'lane' && (v['lane'] === -1 || v['lane'] === 0 || v['lane'] === 1)) return { kind: 'lane', lane: v['lane'] };
  if ((v['kind'] === 'hit' || v['kind'] === 'grab') && num(v['rowId'])) return { kind: v['kind'], rowId: v['rowId'] };
  return null;
}

/** Reads what `writeCommitted` wrote. Anything that is not a valid commit gives null, so a bad commit draws nothing instead of throwing. */
export function readCommitted(json: unknown): RunCommitted | null {
  if (!isObj(json) || !isObj(json['run'])) return null;
  const r = json['run'];
  const st = r['state'];
  if (!isObj(st) || !num(r['attempt']) || !num(r['goal']) || typeof r['started'] !== 'boolean') return null;
  const lane = st['lane'];
  if (!(lane === -1 || lane === 0 || lane === 1) || !num(st['lives']) || !num(st['score']) || !num(st['speed']) || !num(st['distance']) || !num(st['nextRowAt'])) return null;
  if (!num(st['seed']) || !num(st['rngState']) || !num(st['rowsSpawned']) || typeof st['level'] !== 'string' || !LEVELS.includes(st['level'])) return null;
  if (st['status'] !== 'running' && st['status'] !== 'ended') return null;
  if (!Array.isArray(st['rows']) || !Array.isArray(r['events'])) return null;
  const rows = st['rows'].map(readRow);
  const events = r['events'].map(readEvent);
  if (rows.some((x) => x === null) || events.some((x) => x === null)) return null;
  const o = r['outcome'];
  let outcome: RunOutcome | null = null;
  if (o !== null) {
    if (isObj(o) && o['kind'] === 'clean') outcome = { kind: 'clean' };
    else if (isObj(o) && o['kind'] === 'failed' && (o['reason'] === 'lives' || o['reason'] === 'hits')) outcome = { kind: 'failed', reason: o['reason'] };
    else return null;
  }
  return {
    attempt: r['attempt'],
    goal: r['goal'],
    started: r['started'],
    outcome,
    state: {
      seed: st['seed'], rngState: st['rngState'], lane: lane as Lane, lives: st['lives'], invulnerableFor: num(st['invulnerableFor']) && st['invulnerableFor'] >= 0 ? st['invulnerableFor'] : 0, score: st['score'], speed: st['speed'], elapsed: num(st['elapsed']) && st['elapsed'] >= 0 ? st['elapsed'] : 0, distance: st['distance'],
      nextRowAt: st['nextRowAt'], rows: rows as Row[], rowsSpawned: st['rowsSpawned'], level: st['level'] as RunLevel, status: st['status'],
    },
    events: events as RunEvent[],
  };
}
