// The free-practice pass (task 7.3) and its isolation property S15 (task 7.4): the App's free-input session on top of the Skeleton's session controller, through the
// generic one-off item the controller offers to `extras`. A fixture lesson: a counter the learner moves with keys, judged by value. numRuns comes from the global
// fast-check setup (100).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createSessionController, type SessionController } from '../skeleton/session/controller';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateEffect, GateState } from '../skeleton/gate/gate';
import type { AppEvent, CheckResult, Interpreter, Item, JsonValue, LessonManifest, Transcript } from '../skeleton/index';
import { FREE_INPUT_FAILED_TEXT } from '../apps/abacus/constants';
import { createFreeSession } from '../apps/abacus/freeInput/session';
import type { FreeInput, FreeInputRequest } from '../apps/abacus/freeInput/types';

// ---- the fixture App ----
interface Counter {
  readonly value: number;
  readonly start: number;
  readonly moves: number;
}
const counter: Interpreter<Counter> = {
  eventTypes: ['moved', 'done', 'reset'],
  initial: () => ({ value: 0, start: 0, moves: 0 }),
  step: (s, input) => {
    if (input.kind === 'context') {
      const start = typeof input.target['start'] === 'number' ? input.target['start'] : 0;
      return { state: { value: start, start, moves: 0 }, events: [{ type: 'reset', payload: { value: start } }] };
    }
    if (input.kind !== 'key') return { state: s, events: [] };
    if (input.key === 'u' || input.key === 'd') {
      const value = s.value + (input.key === 'u' ? 1 : -1);
      return { state: { ...s, value, moves: s.moves + 1 }, events: [{ type: 'moved', payload: { value } }] };
    }
    if (input.key === 'Enter') return { state: s, events: [{ type: 'done', payload: { value: s.value } }] };
    return { state: s, events: [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: (s): JsonValue => ({ value: s.value, start: s.start, moves: s.moves }),
};
const answerOf = (item: Item | null): number | null => (typeof item?.target?.['answer'] === 'number' ? (item.target['answer'] as number) : null);
const onAppEvent = (e: AppEvent, item: Item | null): CheckResult | null => {
  if (e.type !== 'done') return null;
  const want = answerOf(item);
  if (want === null) return { status: 'uncertain' };
  return e.payload['value'] === want ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'off', bodyPart: 'counter', expected: String(want), actual: String(e.payload['value']), hint: `Make it ${want}` } };
};
const noticeFor = (e: AppEvent, item: Item | null): string | null => (e.type === 'done' && item?.id.startsWith('free-') === true && e.payload['value'] === answerOf(item) ? 'Free one done' : null);
const freeItem = (start: number, answer: number): Item => ({ id: `free-${start}-${answer}`, label: `${start} to ${answer}`, pass: { consecutiveCorrect: 1 }, target: { start, answer } });
/** "go 2 5": practise counting from 2 to 5. "bad": a message. Anything else: not for the free input. */
const resolve = (req: FreeInputRequest) => {
  const m = /^go (\d) (\d)$/.exec(req.text);
  if (m) return { kind: 'item' as const, item: freeItem(Number(m[1]), Number(m[2])) };
  if (req.text === 'bad' || req.explicit) return { kind: 'message' as const, message: 'Try go 2 5' };
  return { kind: 'ignore' as const };
};
const freeInput: FreeInput = { label: 'Ask', hint: 'Try go 2 5', resolve };

const items: Item[] = ['a', 'b', 'c'].map((id, i) => ({ id, label: id, pass: { consecutiveCorrect: 2 }, target: { start: 0, answer: i + 1 } }));
const manifest: LessonManifest = { id: 'counter', title: 't', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['full', 'none'], items, levels: [{ id: 'L', items: ['a', 'b', 'c'] }] };

const gate = (phase: GateState['phase']): GateState => ({ phase });
const said = (text: string): Transcript => ({ text, language: 'en-US', source: 'speech', timestamp: 1 });

function setup(opts: { free?: FreeInput; interpreter?: boolean } = {}) {
  let g = gate('Active');
  const log: string[] = [];
  const observed: string[] = [];
  const spoken: string[] = [];
  const controller = createSessionController({
    manifest,
    gateState: () => g,
    now: () => 5,
    coach: { startLesson: () => undefined, handleEffect: (e) => void log.push(`effect:${e.type}`), ask: () => undefined, sayPrompt: (_i, text) => void spoken.push(text) },
    avatar: { showResult: (r) => void log.push(`show:${r.status}`), clearResult: () => void log.push('clear'), onGateEffect: (_e: GateEffect, _s: GateState) => undefined },
    ...(opts.interpreter === false ? {} : { interpreter: { create: () => ({ name: 'counter', interpreter: counter as Interpreter<unknown>, phase: 'Fresh' as const, state: counter.initial() }) } }),
    onAppEvent,
    noticeFor,
    observer: {
      attemptStarted: (id) => void observed.push(`start:${id}`),
      trackingLoss: () => void observed.push('loss'),
      result: (id, o) => void observed.push(`result:${id}:${o.verdict}`),
      itemAbandoned: (id) => void observed.push(`skip:${id}`),
    },
  });
  const free = createFreeSession('counter', controller, opts.free ?? freeInput);
  controller.begin();
  const pause = () => {
    g = gate('Paused');
    controller.onGateEffect({ type: 'pause' } as GateEffect, g);
  };
  const resume = () => {
    g = gate('Active');
    controller.onGateEffect({ type: 'resume' } as GateEffect, g);
  };
  return { controller, free, log, observed, spoken, pause, resume };
}
const board = (c: SessionController) => c.committed() as { value: number; start: number; moves: number };
const press = (c: SessionController, ...keys: string[]) => keys.forEach((k) => c.key(k));

describe('the free-practice pass', () => {
  it('starts on an item from the field, sets the board to its start, and judges it by the App rule without touching the lesson', () => {
    const s = setup();
    press(s.controller, 'u'); // the lesson board shows 1
    const before = s.controller.view().lesson;
    expect(s.free.ask('go 2 5')).toBe('started');
    expect(s.free.view().free).toMatchObject({ item: { id: 'free-2-5' }, phase: 'practising', lastStatus: null });
    expect(board(s.controller)).toEqual({ value: 2, start: 2, moves: 0 });
    expect(s.controller.view().currentItem?.id).toBe('a'); // the lesson's item stays current
    press(s.controller, 'u', 'Enter'); // 3: a mistake for the free item
    expect(s.free.view().free).toMatchObject({ phase: 'practising', lastStatus: 'mistake', lastText: 'Make it 5' });
    expect(s.spoken).toContain('Make it 5');
    press(s.controller, 'u', 'u', 'Enter'); // 5: correct
    expect(s.free.view().free).toMatchObject({ phase: 'solved', lastStatus: 'correct', lastText: 'Free one done' });
    expect(s.log.filter((x) => x.startsWith('show:'))).toEqual(['show:mistake', 'show:correct']);
    expect(s.log.some((x) => x.startsWith('effect:'))).toBe(false); // the Lesson_Engine had nothing to do
    expect(s.controller.view().lesson).toEqual(before);
    expect(s.observed.filter((x) => x.startsWith('result'))).toEqual([]);
  });

  it('puts the lesson board back exactly as it was on leave', () => {
    const s = setup();
    press(s.controller, 'u');
    const lessonBoard = board(s.controller);
    s.free.ask('go 2 5');
    press(s.controller, 'u', 'u');
    s.free.leave();
    expect(s.free.view().free).toBeNull();
    expect(board(s.controller)).toEqual(lessonBoard);
    press(s.controller, 'Enter'); // the lesson goes on: 1 is correct for item a
    expect(s.controller.view().lesson.items['a']).toMatchObject({ attempts: 1, mistakes: 0 });
  });

  it('allows any number of retries from the start, with no penalty', () => {
    const s = setup();
    s.free.ask('go 2 5');
    for (let i = 0; i < 5; i++) {
      press(s.controller, 'u', 'Enter');
      expect(s.free.view().free?.lastStatus).toBe('mistake');
      s.controller.retry();
      expect(board(s.controller).value).toBe(2);
      expect(s.free.view().free).toMatchObject({ phase: 'practising', lastStatus: null });
    }
    expect(s.controller.view().lesson.items['a']).toMatchObject({ attempts: 0, mistakes: 0 });
  });

  it('shows a message and changes nothing else', () => {
    const s = setup();
    press(s.controller, 'u');
    const before = { lesson: s.controller.view().lesson, board: board(s.controller) };
    expect(s.free.ask('hello')).toBe('message');
    expect(s.free.view().freeMessage).toEqual({ text: 'Try go 2 5', seq: 1 });
    expect(s.spoken).toContain('Try go 2 5');
    expect(s.free.view().free).toBeNull();
    expect({ lesson: s.controller.view().lesson, board: board(s.controller) }).toEqual(before);
    s.free.ask('nope');
    expect(s.free.view().freeMessage?.seq).toBe(2);
  });

  it('hears a spoken question first; text it ignores goes on to the lesson as before', () => {
    const s = setup();
    expect(s.free.hearAnswer(said('go 1 3'))).toEqual({ ignored: null });
    expect(s.free.view().free?.item.id).toBe('free-1-3');
    s.free.leave();
    // Not for the free input: the lesson's own transcript path runs. The router hands it to the lesson's Interpreter (which ignores transcripts), so nothing is reported ignored.
    expect(s.free.hearAnswer(said('forty two')).ignored).toBeNull();
    expect(s.free.view().free).toBeNull();
    // A spoken "bad" is a message.
    s.free.hearAnswer(said('bad'));
    expect(s.free.view().freeMessage?.text).toBe('Try go 2 5');
  });

  it('switches to a new item asked during a pass, and keeps the lesson board to put back', () => {
    const s = setup();
    press(s.controller, 'u', 'u');
    const lessonBoard = board(s.controller);
    s.free.ask('go 1 3');
    s.free.hearAnswer(said('go 4 6'));
    expect(s.free.view().free?.item.id).toBe('free-4-6');
    expect(board(s.controller).value).toBe(4);
    s.free.leave();
    expect(board(s.controller)).toEqual(lessonBoard);
  });

  it('counts nothing while tracking is lost, keeps the pass, and reports no tracking loss to the practice log', () => {
    const s = setup();
    s.free.ask('go 2 5');
    s.pause();
    press(s.controller, 'u', 'u', 'u', 'Enter'); // the gate drops keys while paused
    expect(s.free.view().free).toMatchObject({ phase: 'practising', lastStatus: null });
    expect(board(s.controller).value).toBe(2);
    expect(s.observed).not.toContain('loss');
    s.resume();
    press(s.controller, 'u', 'u', 'u', 'Enter');
    expect(s.free.view().free?.phase).toBe('solved');
    s.free.leave();
    s.pause();
    expect(s.observed).toContain('loss'); // outside a pass the lesson hears tracking loss as before
  });

  it('starts nothing before the lesson begins or while paused', () => {
    const s = setup();
    s.pause();
    expect(s.free.ask('go 2 5')).toBe('gate');
    expect(s.free.view().free).toBeNull();
  });

  it('keeps the lesson actions for after the pass: undo, redo and skip do nothing during it', () => {
    const s = setup();
    press(s.controller, 'u', 'Enter'); // item a: 1 correct
    const before = s.controller.view().lesson;
    s.free.ask('go 2 5');
    s.controller.undo();
    s.controller.redo();
    s.controller.abandon();
    expect(s.controller.view().lesson).toEqual(before);
    expect(s.observed.filter((x) => x.startsWith('skip'))).toEqual([]);
  });

  it('turns a throw or a bad answer from resolve into a plain message and a diagnostic', () => {
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => void lines.push(l));
    try {
      const throwing = setup({ free: { label: 'Ask', hint: 'h', resolve: () => { throw new Error('boom'); } } });
      expect(throwing.free.ask('go 2 5')).toBe('message');
      expect(throwing.free.view().freeMessage?.text).toBe(FREE_INPUT_FAILED_TEXT);
      const bad = setup({ free: { label: 'Ask', hint: 'h', resolve: () => ({ kind: 'item', item: { id: '' } }) as never } });
      expect(bad.free.ask('go 2 5')).toBe('message');
      expect(bad.free.view().free).toBeNull();
      expect(lines.some((l) => l.includes('freeInput') && l.includes('boom'))).toBe(true);
      expect(lines.some((l) => l.includes('not an item, a message or ignore'))).toBe(true);
    } finally {
      setDiagnosticSink(prev);
    }
  });

  it('is unavailable without an Interpreter, and leaves the lesson transcript path alone', () => {
    const s = setup({ interpreter: false });
    expect(s.free.ask('go 2 5')).toBe('unavailable');
    expect(s.controller.startOneOff(freeItem(2, 5))).toBe('unavailable');
    s.free.hearAnswer(said('go 2 5')); // the lesson's path, as before
    expect(s.free.view().free).toBeNull();
    expect(s.controller.view().oneOff).toBeNull();
  });

  it('keeps the session view in step: the one-off item is on while the pass is, and the lesson item stays current', () => {
    const s = setup();
    s.free.ask('go 2 5');
    expect(s.controller.view().oneOff?.id).toBe('free-2-5');
    expect(s.controller.view().currentItem?.id).toBe('a');
    s.free.leave();
    expect(s.controller.view().oneOff).toBeNull();
  });
});

// ---- S15: a free-practice pass leaves the lesson as if it never happened (Req 5.11) ----
type LessonOp = { kind: 'key'; key: 'u' | 'd' | 'Enter' } | { kind: 'retry' } | { kind: 'undo' } | { kind: 'skip' } | { kind: 'say'; text: string } | { kind: 'blip' };
type FreeOp = { kind: 'key'; key: 'u' | 'd' | 'Enter' } | { kind: 'retry' } | { kind: 'say'; text: string } | { kind: 'ask'; text: string } | { kind: 'undo' } | { kind: 'skip' } | { kind: 'blip' };
type Segment = { kind: 'lesson'; op: LessonOp } | { kind: 'free'; ask: string; spoken: boolean; ops: readonly FreeOp[]; leave: boolean };

const keyOp = fc.constantFrom('u' as const, 'd' as const, 'Enter' as const).map((key) => ({ kind: 'key' as const, key }));
const askText = fc.tuple(fc.integer({ min: 0, max: 9 }), fc.integer({ min: 0, max: 9 })).map(([a, b]) => `go ${a} ${b}`);
const lessonOp: fc.Arbitrary<LessonOp> = fc.oneof(
  { weight: 6, arbitrary: keyOp },
  { weight: 1, arbitrary: fc.constant({ kind: 'retry' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'skip' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'say' as const, text: 'forty two' }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'blip' as const }) },
);
const freeOp: fc.Arbitrary<FreeOp> = fc.oneof(
  { weight: 6, arbitrary: keyOp },
  { weight: 1, arbitrary: fc.constant({ kind: 'retry' as const }) },
  { weight: 1, arbitrary: fc.constantFrom('forty two', 'bad').map((text) => ({ kind: 'say' as const, text })) },
  { weight: 1, arbitrary: askText.map((text) => ({ kind: 'ask' as const, text })) },
  { weight: 1, arbitrary: fc.constantFrom('hello', 'bad').map((text) => ({ kind: 'ask' as const, text })) },
  { weight: 1, arbitrary: fc.constant({ kind: 'undo' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'skip' as const }) },
  { weight: 1, arbitrary: fc.constant({ kind: 'blip' as const }) },
);
const segment: fc.Arbitrary<Segment> = fc.oneof(
  { weight: 3, arbitrary: lessonOp.map((op) => ({ kind: 'lesson' as const, op })) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('free' as const), ask: askText, spoken: fc.boolean(), ops: fc.array(freeOp, { maxLength: 12 }), leave: fc.constant(true) }) },
);

function runLessonOp(s: ReturnType<typeof setup>, op: LessonOp | FreeOp): void {
  const c = s.controller;
  if (op.kind === 'key') c.key(op.key);
  else if (op.kind === 'retry') c.retry();
  else if (op.kind === 'undo') c.undo();
  else if (op.kind === 'skip') c.abandon();
  else if (op.kind === 'say') s.free.hearAnswer(said(op.text));
  else if (op.kind === 'ask') s.free.ask(op.text);
  else {
    s.pause();
    s.resume();
  }
}

describe('S15: a free-practice pass never changes the lesson (Req 5.11)', () => {
  it('Lesson_State, the practice log, the progress and the board equal those of the same run with the passes left out', () => {
    fc.assert(
      fc.property(fc.array(segment, { maxLength: 25 }), (segments) => {
        const withFree = setup();
        const without = setup();
        for (const seg of segments) {
          if (seg.kind === 'lesson') {
            runLessonOp(withFree, seg.op);
            runLessonOp(without, seg.op);
            continue;
          }
          if (seg.spoken) withFree.free.hearAnswer(said(seg.ask));
          else withFree.free.ask(seg.ask);
          expect(withFree.free.view().free).not.toBeNull();
          for (const op of seg.ops) runLessonOp(withFree, op);
          withFree.free.leave();
          expect(withFree.free.view().free).toBeNull();
        }
        const a = withFree.controller.view();
        const b = without.controller.view();
        // Lesson_State holds the progress row (passed items), the attempts the stars come from, the support level and the history for undo.
        expect(a.lesson).toEqual(b.lesson);
        expect(a.currentItem?.id).toEqual(b.currentItem?.id);
        expect(withFree.observed).toEqual(without.observed);
        expect(withFree.log.filter((x) => x.startsWith('effect:'))).toEqual(without.log.filter((x) => x.startsWith('effect:')));
        expect(withFree.controller.committed()).toEqual(without.controller.committed());
      }),
    );
  });
});
