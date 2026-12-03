// lean-skeleton P71 (Req 1.2, correctness.md): with no camera the only pause is the learner's own. While the lesson is manually Paused, no answer,
// counter move or recap commits; after Resume the same input commits. A generic fixture App: a counter moved with keys and answered by Enter, Check or a
// typed number. No App of the repository is imported or named. numRuns comes from the global fast-check setup (100).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateEffect, GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter, JsonValue } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { Transcript } from '../types/transcript';
import { createSessionController, type SessionController } from './controller';

interface Counter {
  readonly value: number;
}
const counter: Interpreter<Counter> = {
  eventTypes: ['moved', 'answer'],
  initial: () => ({ value: 0 }),
  step: (s, input) => {
    if (input.kind === 'key' && (input.key === 'u' || input.key === 'd')) {
      const value = s.value + (input.key === 'u' ? 1 : -1);
      return { state: { value }, events: [{ type: 'moved', payload: { value } }] };
    }
    if (input.kind === 'key' && input.key === 'Enter') return { state: s, events: [{ type: 'answer', payload: { value: s.value } }] };
    if (input.kind === 'attempt-end') return { state: s, events: [{ type: 'answer', payload: { value: s.value } }] };
    if (input.kind === 'transcript') return { state: s, events: [{ type: 'answer', payload: { value: Number(input.transcript.text) } }] };
    return { state: s, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: (s): JsonValue => ({ value: s.value }),
};
const onAppEvent = (e: AppEvent, item: Item | null): CheckResult | null => {
  if (e.type !== 'answer') return null;
  const want = item?.target?.['answer'];
  return e.payload['value'] === want ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'off', bodyPart: 'counter', expected: String(want), actual: String(e.payload['value']), hint: `Make it ${String(want)}` } };
};

/** Two items, each passed by one correct answer, so a run can reach the end of the lesson (the recap). */
const items: Item[] = [1, 2].map((answer) => ({ id: `i${answer}`, label: `Make ${answer}`, pass: { consecutiveCorrect: 1 }, target: { answer } }));
const manifest: LessonManifest = { id: 'counter', title: 't', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['full'], items, levels: [{ id: 'L', items: ['i1', 'i2'] }] };
const typed = (text: string): Transcript => ({ text, language: 'en-US', source: 'typed', timestamp: 1 });

type Op =
  | { readonly k: 'key'; readonly key: 'u' | 'd' | 'Enter' }
  | { readonly k: 'check' }
  | { readonly k: 'typed'; readonly text: string }
  | { readonly k: 'pause' }
  | { readonly k: 'resume' };

function setup() {
  let gate: GateState = { phase: 'Active' };
  const results: string[] = [];
  const controller = createSessionController({
    manifest,
    gateState: () => gate,
    now: () => 3,
    coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined },
    avatar: { showResult: (r) => void results.push(r.status), clearResult: () => undefined, onGateEffect: (_e: GateEffect, _s: GateState) => undefined },
    interpreter: { create: () => ({ name: 'counter', interpreter: counter as Interpreter<unknown>, phase: 'Fresh' as const, state: counter.initial() }) },
    onAppEvent,
    observer: { attemptStarted: () => undefined, trackingLoss: () => undefined, result: (id, o) => void results.push(`${id}:${o.verdict}`), itemAbandoned: () => undefined },
  });
  controller.begin();
  const run = (op: Op): void => {
    if (op.k === 'pause') {
      gate = { phase: 'Paused' };
      controller.onGateEffect({ type: 'pause' }, gate);
    } else if (op.k === 'resume') {
      gate = { phase: 'Active' };
      controller.onGateEffect({ type: 'resume' }, gate);
    } else if (op.k === 'key') controller.key(op.key);
    else if (op.k === 'check') controller.endAttempt();
    else controller.onTranscript(typed(op.text));
  };
  return { controller, results, run, paused: () => gate.phase === 'Paused' };
}
/** What a learner input can commit: the board, the lesson (item results, the current item, the end of the lesson) and the results shown or observed. */
const snapshot = (c: SessionController, results: readonly string[]) => ({ board: c.committed(), lesson: c.view().lesson, results: [...results] });

const learnerOp: fc.Arbitrary<Op> = fc.oneof(
  fc.constantFrom('u', 'd', 'Enter').map((key) => ({ k: 'key' as const, key: key as 'u' | 'd' | 'Enter' })),
  fc.constant({ k: 'check' as const }),
  fc.constantFrom('1', '2', '3', '').map((text) => ({ k: 'typed' as const, text })),
);
const anyOp: fc.Arbitrary<Op> = fc.oneof({ arbitrary: learnerOp, weight: 3 }, { arbitrary: fc.constantFrom<Op>({ k: 'pause' }, { k: 'resume' }), weight: 1 });

describe('P71: a manual pause commits nothing; Resume lets the same input commit', () => {
  it('P71: for any sequence of inputs with Pause and Resume, the result equals the same inputs with the paused ones left out', () => {
    fc.assert(
      fc.property(fc.array(anyOp, { maxLength: 30 }), (ops) => {
        const withPauses = setup();
        const reference = setup(); // an independent run that only ever sees the inputs made while Active
        for (const op of ops) {
          const wasPaused = withPauses.paused();
          const before = snapshot(withPauses.controller, withPauses.results);
          withPauses.run(op);
          if (op.k === 'pause' || op.k === 'resume') continue;
          if (wasPaused) expect(snapshot(withPauses.controller, withPauses.results)).toEqual(before); // nothing commits while Paused
          else reference.run(op);
        }
        expect(snapshot(withPauses.controller, withPauses.results)).toEqual(snapshot(reference.controller, reference.results));
      }),
    );
  });

  it('P71: an input refused while Paused commits once the learner presses Resume', () => {
    fc.assert(
      fc.property(learnerOp, fc.array(learnerOp, { maxLength: 6 }), (op, lead) => {
        const s = setup();
        lead.forEach(s.run);
        s.run({ k: 'pause' });
        const atPause = snapshot(s.controller, s.results);
        s.run(op);
        expect(snapshot(s.controller, s.results)).toEqual(atPause);
        s.run({ k: 'resume' });
        const reference = setup();
        lead.forEach(reference.run);
        reference.run(op);
        expect(snapshot(s.controller, s.results)).toEqual(atPause); // Resume alone commits nothing
        s.run(op);
        expect(snapshot(s.controller, s.results)).toEqual(snapshot(reference.controller, reference.results));
      }),
    );
  });

  it('a paused counter move, answer and end of lesson each wait for Resume', () => {
    const s = setup();
    s.run({ k: 'pause' });
    s.run({ k: 'key', key: 'u' });
    expect(s.controller.committed()).toEqual({ value: 0 });
    s.run({ k: 'resume' });
    s.run({ k: 'key', key: 'u' });
    expect(s.controller.committed()).toEqual({ value: 1 });
    s.run({ k: 'pause' });
    s.run({ k: 'typed', text: '1' });
    expect(s.results).toEqual([]);
    s.run({ k: 'resume' });
    s.run({ k: 'typed', text: '1' });
    expect(s.results).toContain('i1:correct');
    s.run({ k: 'key', key: 'u' });
    s.run({ k: 'pause' });
    s.run({ k: 'check' });
    expect(s.controller.view().lesson.items['i2']?.passed).toBe(false);
    s.run({ k: 'resume' });
    s.run({ k: 'check' });
    expect(s.controller.view().lesson.items['i2']?.passed).toBe(true);
  });
});
