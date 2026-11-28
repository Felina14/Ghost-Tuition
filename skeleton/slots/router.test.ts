import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIN_STROKE_EXTENT } from '../constants';
import { setDiagnosticSink } from '../diagnostic';
import type { GatePhase } from '../gate/gate';
import { createHost, type InterpreterHost } from '../interpreter/host';
import { initialLessonState, reduceLesson } from '../lesson/engine';
import { normaliseStrokes } from '../strokes/normalise';
import type { AppEvent, CheckResult, Checker, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { Stroke, StrokeSource } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { deliverDone, deliverStroke, deliverTranscript, type SlotApp, type SlotContext } from './router';

const item: Item = { id: 'a', label: 'a', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } };
const manifest: LessonManifest = {
  id: 'm', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch', 'voice'], supportLevels: ['s'],
  items: [item], levels: [{ id: 'L1', items: ['a'] }],
};

let diag: string[] = [];
let restore: ReturnType<typeof setDiagnosticSink>;
beforeEach(() => {
  diag = [];
  restore = setDiagnosticSink((l) => void diag.push(l));
});
afterEach(() => void setDiagnosticSink(restore));

/** A fixture Interpreter that counts what it sees and emits one event for every input. */
function spyInterpreter() {
  const seen: InterpreterInput[] = [];
  const interpreter: Interpreter<number> = {
    eventTypes: ['got'],
    initial: () => 0,
    step: (s, input) => { seen.push(input); return { state: s + 1, events: [{ type: 'got', payload: { kind: input.kind } } as AppEvent] }; },
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: (s) => s,
  };
  return { seen, interpreter };
}

type Verdict = CheckResult | 'throw' | 'invalid';
function spyChecker<I extends 'stroke' | 'transcript'>(verdict: Verdict) {
  const inputs: unknown[] = [];
  const checker: Checker<never, I> = {
    check: (input) => {
      inputs.push(input);
      if (verdict === 'throw') throw new Error('boom');
      if (verdict === 'invalid') return { status: 'maybe' } as unknown as CheckResult;
      return verdict;
    },
  };
  return { inputs, checker };
}

const verdictArb: fc.Arbitrary<Verdict> = fc.oneof(
  fc.constant<Verdict>({ status: 'correct' }),
  fc.constant<Verdict>({ status: 'uncertain' }),
  fc.constant<Verdict>({ status: 'mistake', mistake: { code: 'c', bodyPart: 'word', expected: 'cat', actual: 'x', hint: 'try again' } }),
  fc.constant<Verdict>('throw'),
  fc.constant<Verdict>('invalid'),
);
const phases: GatePhase[] = ['Idle', 'Explaining', 'Calibrating', 'Active', 'Paused', 'Stopped'];

const speech = fc.constantFrom('', '   ', 'cat', 'CAT', 'தமிழ்', 'नमस्ते', 'cat நமஸ்தே', 'x'.repeat(300));
const transcriptArb: fc.Arbitrary<Transcript> = fc.record({
  text: fc.oneof(speech, fc.string({ unit: 'binary', maxLength: 30 })),
  language: fc.constantFrom('en-IN', 'en-US', 'ta-IN', 'hi-IN' as const),
  source: fc.constantFrom('speech', 'typed' as const),
  timestamp: fc.nat(100000),
});

type AppKind = 'checker' | 'interpreter' | 'both' | 'neither';
const appKindArb = fc.constantFrom<AppKind>('checker', 'interpreter', 'both', 'neither');

function build(kind: AppKind, verdict: Verdict, slot: 'transcript' | 'stroke', phase: GatePhase, withItem: boolean) {
  const checker = spyChecker<'transcript' | 'stroke'>(verdict);
  const interp = spyInterpreter();
  const hasChecker = kind === 'checker' || kind === 'both';
  const hasHost = kind === 'interpreter' || kind === 'both';
  const wrapped = { checker: checker.checker as unknown as Checker<never, typeof slot>, targetFor: (i: Item) => i.target };
  const app: SlotApp = {
    id: 'fixture-app',
    ...(hasChecker ? (slot === 'transcript' ? { transcriptChecker: wrapped as SlotApp['transcriptChecker'] } : { strokeChecker: wrapped as SlotApp['strokeChecker'] }) : {}),
  };
  const host: InterpreterHost<unknown> | null = hasHost ? (createHost('fx', interp.interpreter) as unknown as InterpreterHost<unknown>) : null;
  const ctx: SlotContext = { app, phase, host, item: withItem ? item : null };
  return { ctx, checker, interp, hasChecker, hasHost };
}

describe('P38 a Transcript never bypasses the checker', () => {
  it('judging and state changes happen only through the registered Checker or Interpreter, and never outside Active', () => {
    fc.assert(
      fc.property(transcriptArb, fc.constantFrom(...phases), appKindArb, verdictArb, fc.boolean(), (transcript, phase, kind, verdict, withItem) => {
        const { ctx, checker, interp, hasChecker, hasHost } = build(kind, verdict, 'transcript', phase, withItem);
        const before = initialLessonState(manifest);
        let state = before;
        const out = deliverTranscript(ctx, transcript);
        // Glue: the only path to the Lesson_Engine is a Check_Result from the router.
        if (out.result !== null) state = reduceLesson(state, { type: 'result', item: 'a', result: out.result }, manifest).state;

        const active = phase === 'Active';
        const checkerShouldRun = active && hasChecker && withItem;
        const hostShouldRun = active && hasHost;
        expect(checker.inputs.length).toBe(checkerShouldRun ? 1 : 0);
        expect(interp.seen.length).toBe(hostShouldRun ? 1 : 0);
        if (checkerShouldRun) expect(checker.inputs[0]).toBe(transcript); // the Checker got exactly this Transcript
        if (hostShouldRun) expect(interp.seen[0]).toEqual({ kind: 'transcript', t: transcript.timestamp, transcript });

        // No Check_Result without the Checker, no App_Event without the Interpreter.
        if (out.result !== null) expect(checker.inputs.length).toBe(1);
        if (out.events.length > 0) expect(interp.seen.length).toBe(1);
        // A result that did come back is valid (the guard turned throws and bad shapes into uncertain).
        if (checkerShouldRun) {
          expect(out.result).not.toBeNull();
          expect(['correct', 'mistake', 'uncertain']).toContain(out.result?.status);
          if (verdict === 'throw' || verdict === 'invalid') expect(out.result).toEqual({ status: 'uncertain' });
        }
        // Not invoked: no change of any kind.
        if (checker.inputs.length + interp.seen.length === 0) {
          expect(out.result).toBeNull();
          expect(out.events).toEqual([]);
          expect(state).toBe(before);
        }
        // Outside Active nothing is judged and the host is untouched.
        if (!active) {
          expect(out.ignored).toBe('gate');
          expect(out.host).toBe(ctx.host);
        }
        // An App with no slot discards the Transcript and says so, naming the App.
        if (active && !hasChecker && !hasHost) {
          expect(out.ignored).toBe('no-slot');
          expect(diag.join('\n')).toContain('"fixture-app"');
        }
      }),
    );
  });

  it('a typed Transcript takes the same path as a spoken one', () => {
    const spoken: Transcript = { text: 'cat', language: 'en-IN', source: 'speech', timestamp: 1 };
    const typed: Transcript = { ...spoken, source: 'typed' };
    const a = build('checker', { status: 'correct' }, 'transcript', 'Active', true);
    const b = build('checker', { status: 'correct' }, 'transcript', 'Active', true);
    expect(deliverTranscript(a.ctx, spoken).result).toEqual(deliverTranscript(b.ctx, typed).result);
    expect(a.checker.inputs).toEqual([spoken]);
    expect(b.checker.inputs).toEqual([typed]);
  });

  it('an empty Transcript still goes to the Checker, which decides (the Skeleton does not judge)', () => {
    const t = build('checker', { status: 'uncertain' }, 'transcript', 'Active', true);
    const out = deliverTranscript(t.ctx, { text: '', language: 'en-US', source: 'speech', timestamp: 0 });
    expect(t.checker.inputs).toHaveLength(1);
    expect(out.result).toEqual({ status: 'uncertain' });
  });
});

// Stroke attempts around the normalisation boundary.
const pt = fc.double({ min: 0, max: 1, noNaN: true });
const strokeArb = (scale: number): fc.Arbitrary<Stroke> =>
  fc.tuple(fc.constantFrom<StrokeSource>('touch', 'air'), fc.array(fc.tuple(pt, pt), { maxLength: 12 })).map(([source, xy]) => ({ source, points: xy.map(([x, y], t) => ({ x: x * scale, y: y * scale, t })) }));
const attemptArb: fc.Arbitrary<Stroke[]> = fc.constantFrom(0.0001, 0.01, MIN_STROKE_EXTENT * 0.9, MIN_STROKE_EXTENT * 3, 0.5, 1).chain((scale) => fc.array(strokeArb(scale), { maxLength: 4 }));

describe('P45 a not-normalisable attempt never reaches a Checker', () => {
  it('Done calls the Checker and the Interpreter only with a normalisable attempt, and gives the write-bigger notice otherwise', () => {
    fc.assert(
      fc.property(attemptArb, fc.constantFrom(...phases), appKindArb, verdictArb, (attempt, phase, kind, verdict) => {
        const { ctx, checker, interp, hasChecker, hasHost } = build(kind, verdict, 'stroke', phase, true);
        const normalised = normaliseStrokes(attempt);
        const before = initialLessonState(manifest);
        let state = before;
        const out = deliverDone(ctx, attempt, 77);
        if (out.result !== null) state = reduceLesson(state, { type: 'result', item: 'a', result: out.result }, manifest).state;

        const active = phase === 'Active';
        const hasSlot = hasChecker || hasHost;
        if (!active || !hasSlot) {
          expect(checker.inputs).toEqual([]);
          expect(interp.seen).toEqual([]);
          expect(out.result).toBeNull();
          expect(state).toBe(before);
          return;
        }
        if (normalised === null) {
          expect(checker.inputs).toEqual([]);
          expect(interp.seen).toEqual([]);
          expect(out.result).toBeNull();
          expect(out.events).toEqual([]);
          expect(out.notice).toBe('write-bigger');
          expect(state).toBe(before);
          return;
        }
        expect(out.notice).toBeNull();
        if (hasChecker) {
          expect(checker.inputs).toEqual([normalised]);
          expect(out.result).not.toBeNull();
          // An uncertain result leaves the Lesson_State exactly as it was.
          if (out.result?.status === 'uncertain') expect(state).toBe(before);
        }
        if (hasHost) expect(interp.seen).toEqual([{ kind: 'attempt-end', t: 77 }]);
      }),
    );
  });

  it('a Checker receives normalised strokes (no source field), never raw ones', () => {
    const t = build('checker', { status: 'correct' }, 'stroke', 'Active', true);
    const raw: Stroke = { source: 'air', points: [{ x: 5, y: 5, t: 0 }, { x: 6, y: 7, t: 1 }] };
    deliverDone(t.ctx, [raw], 1);
    const got = t.checker.inputs[0] as { strokes: { points: { x: number }[] }[] };
    expect(Object.keys(got.strokes[0] ?? {})).toEqual(['points']);
    expect(got.strokes[0]?.points.every((p) => p.x >= 0 && p.x <= 1)).toBe(true);
  });

  it('an empty attempt is not normalisable', () => {
    const t = build('both', { status: 'correct' }, 'stroke', 'Active', true);
    const out = deliverDone(t.ctx, [], 1);
    expect(out.notice).toBe('write-bigger');
    expect(t.checker.inputs).toEqual([]);
    expect(t.interp.seen).toEqual([]);
  });
});

describe('deliverStroke', () => {
  const stroke: Stroke = { source: 'touch', points: [{ x: 0, y: 0, t: 0 }] };

  it('sends a completed Stroke to the Interpreter only, in Active only', () => {
    const t = build('both', { status: 'correct' }, 'stroke', 'Active', true);
    const out = deliverStroke(t.ctx, stroke, 5);
    expect(t.interp.seen).toEqual([{ kind: 'stroke', t: 5, stroke }]);
    expect(t.checker.inputs).toEqual([]); // a Checker judges the whole attempt at Done, never one stroke
    expect(out.events).toEqual([{ type: 'got', payload: { kind: 'stroke' } }]);
    expect(out.result).toBeNull();
  });

  it('does nothing outside Active, or when the App has no Interpreter', () => {
    for (const phase of phases.filter((p) => p !== 'Active')) {
      const t = build('interpreter', { status: 'correct' }, 'stroke', phase, true);
      expect(deliverStroke(t.ctx, stroke, 1).ignored).toBe('gate');
      expect(t.interp.seen).toEqual([]);
    }
    const noHost = build('checker', { status: 'correct' }, 'stroke', 'Active', true);
    expect(deliverStroke(noHost.ctx, stroke, 1).ignored).toBe('no-slot');
  });
});

describe('with no current item', () => {
  it('skips the Checker (it needs an item for its target) but still feeds the Interpreter', () => {
    const t = build('both', { status: 'correct' }, 'transcript', 'Active', false);
    const out = deliverTranscript(t.ctx, { text: 'cat', language: 'en-IN', source: 'typed', timestamp: 1 });
    expect(t.checker.inputs).toEqual([]);
    expect(t.interp.seen).toHaveLength(1);
    expect(out.result).toBeNull();
    const only = build('checker', { status: 'correct' }, 'transcript', 'Active', false);
    expect(deliverTranscript(only.ctx, { text: 'cat', language: 'en-IN', source: 'typed', timestamp: 1 }).ignored).toBe('no-item');
  });
});
