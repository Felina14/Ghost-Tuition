import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateEffect, GateState } from '../skeleton/gate/gate';
import type { LessonEffect } from '../skeleton/lesson/engine';
import { attemptsToCsv, parseAttemptsCsv } from '../apps/abacus/practice/csv';
import { attemptsToJson, parseAttemptsJson } from '../apps/abacus/practice/json';
import { createPracticeLog } from '../apps/abacus/practice/log';
import { tallyOf } from '../apps/abacus/practice/tally';
import type { AttemptObserver, AttemptRecord } from '../apps/abacus/practice/types';
import type { AppEvent, Checker, CheckResult, Interpreter, InterpreterInput } from '../skeleton/types/judging';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import { bindInterpreter, createSessionController } from '../skeleton/session/controller';

// P17: a fixture lesson whose Items are judged from key events and typed answers. Fixtures use a made-up App, made-up keys and events.

const ACTIVE: GateState = { phase: 'Active' };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };

const plain = (id: string): Item => ({ id, label: id, pass: { consecutiveCorrect: 2 } });
const manifest = (items: Item[]): LessonManifest => ({
  id: 'demo', title: 'Demo', description: 'd', order: 1, supportLevels: ['guided', 'unguided'], items, levels: [{ id: 'L', items: items.map((i) => i.id) }],
});

/** Keys: a is a right answer, b a wrong one that names a part, f a doubtful one, d a thing thrown away (no result), r a repeat. */
const interpreter: Interpreter<null> = {
  eventTypes: ['ev', 'thrown-away', 'repeat'],
  initial: () => null,
  step: (s, i: InterpreterInput) => {
    if (i.kind !== 'key') return { state: s, events: [] };
    const events: Record<string, AppEvent> = {
      a: { type: 'ev', payload: { n: 1 } },
      b: { type: 'ev', payload: { n: 2 } },
      f: { type: 'ev', payload: { n: 3 } },
      d: { type: 'thrown-away', payload: {} },
      r: { type: 'repeat', payload: {} },
    };
    const e = events[i.key];
    return { state: s, events: e ? [e] : [] };
  },
  inProgress: () => false,
  resetGesture: (s) => s,
  committed: () => null,
};
const rule = (event: AppEvent): CheckResult | null =>
  event.type !== 'ev' ? null : event.payload['n'] === 1 ? { status: 'correct' } : event.payload['n'] === 2 ? { status: 'mistake', mistake: { code: 'wrong-part', bodyPart: 'part x', expected: 'e', actual: 'a', hint: 'h' } } : { status: 'uncertain' };
const sayChecker: Checker<null, 'transcript'> = { check: (t) => (t.text === 'ok' ? { status: 'correct' } : { status: 'uncertain' }) };

function harness(items: Item[] = [plain('i0'), plain('i1')], observers: readonly AttemptObserver[] = []) {
  let gate = ACTIVE;
  let clock = 0;
  const calls: string[] = [];
  const shown: string[] = [];
  const m = manifest(items);
  const controller = createSessionController({
    manifest: m,
    gateState: () => gate,
    now: () => clock,
    coach: {
      startLesson: () => void calls.push('start'),
      handleEffect: (e: LessonEffect) => void calls.push(`effect:${e.type}`),
      ask: () => undefined,
      sayPrompt: (item, text, _p, slot) => void calls.push(`say:${slot ?? 'prompt'}:${item}:${text}`),
    },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => undefined, onGateEffect: () => undefined },
    interpreter: bindInterpreter('demo', interpreter),
    onAppEvent: (e, item) => (item ? rule(e) : null),
    transcriptChecker: { checker: sayChecker, targetFor: () => null },
    observer: observers,
  });
  controller.begin();
  const key = (k: string): void => {
    clock += 100;
    controller.key(k);
  };
  const say = (text: string): void => {
    clock += 100;
    controller.onTranscript({ text, language: 'en-US', source: 'typed', timestamp: clock });
  };
  const pause = (): void => {
    gate = PAUSED;
    controller.onGateEffect({ type: 'pause' } as GateEffect, PAUSED);
  };
  const resume = (): void => {
    gate = ACTIVE;
    controller.onGateEffect({ type: 'resume' } as GateEffect, ACTIVE);
  };
  return { controller, calls, shown, key, say, pause, resume, state: () => controller.view().lesson, current: () => controller.view().currentItem?.id ?? null };
}

describe('P17: practice-test mode never changes judging, and records what it should (Req 17.1 to 17.9, 19.18)', () => {
  const logOf = () => createPracticeLog({ now: () => 0, epoch: () => 1_700_000_000_000 }, 1000);
  const throwing: AttemptObserver = {
    attemptStarted: () => { throw new Error('recorder broke'); },
    trackingLoss: () => { throw new Error('recorder broke'); },
    result: () => { throw new Error('recorder broke'); },
  };
  const arbStep = fc.constantFrom('a', 'b', 'f', 'd', 'r', 'say-ok', 'say-meh', 'pause');

  function play(steps: readonly string[], observers: readonly AttemptObserver[]) {
    const t = harness(undefined, observers);
    for (const s of steps) {
      if (s === 'say-ok') t.say('ok');
      else if (s === 'say-meh') t.say('meh');
      else if (s === 'pause') {
        t.pause();
        t.key('a');
        t.resume();
      } else t.key(s);
    }
    return t;
  }

  it('leaves the lesson state, the results shown, the captions and the voice events exactly as they are with the mode off, on, or on with a recorder that throws', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 40 }), (steps) => {
        const outcome = (observers: readonly AttemptObserver[]) => {
          const t = play(steps, observers);
          return { lesson: JSON.stringify(t.state()), shown: t.shown, calls: t.calls };
        };
        const off = outcome([]);
        expect(outcome([logOf()])).toEqual(off);
        expect(outcome([throwing])).toEqual(off);
        expect(outcome([throwing, logOf()])).toEqual(off);
      }),
    );
  });

  it('records one row for each result that reaches the engine, and the tally equals the counts of the rows', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 40 }), (steps) => {
        const log = logOf();
        const t = play(steps, [log]);
        const rows = log.records();
        expect(rows.map((r) => r.verdict)).toEqual(t.shown);
        const tally = tallyOf(rows);
        expect(tally.attempts).toBe(t.shown.length);
        expect(tally.correct).toBe(t.shown.filter((s) => s === 'correct').length);
        expect(tally.mistake).toBe(t.shown.filter((s) => s === 'mistake').length);
        expect(tally.uncertain).toBe(t.shown.filter((s) => s === 'uncertain').length);
        for (const r of rows) {
          expect(r.mistakeCode).toBe(r.verdict === 'mistake' ? 'wrong-part' : '');
          expect(['i0', 'i1']).toContain(r.itemId);
        }
      }),
    );
  });

  it('exports CSV and JSON that parse back to the rows, with the App id in the JSON', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 40 }), (steps) => {
        const log = logOf();
        play(steps, [log]);
        const rows = log.records();
        const csv = parseAttemptsCsv(attemptsToCsv(rows));
        expect(csv.ok && csv.value).toEqual(rows);
        const json = parseAttemptsJson(attemptsToJson('demo', rows));
        expect(json.ok && json.value).toEqual({ version: 1, appId: 'demo', records: rows });
      }),
    );
  });

  it('shows two results of one Item as two rows of the same item id, the mistake code only on a mistake', () => {
    const log = logOf();
    const t = harness(undefined, [log]);
    t.key('b');
    t.key('a');
    t.say('ok');
    const rows: readonly AttemptRecord[] = log.records();
    expect(rows.map((r) => [r.itemId, r.verdict, r.mistakeCode])).toEqual([['i0', 'mistake', 'wrong-part'], ['i0', 'correct', ''], ['i0', 'correct', '']]);
  });

  it('gives no row for a pause or for something thrown away, counts the loss in the next row, and keeps the six fields only', () => {
    const log = logOf();
    const t = harness(undefined, [log]);
    t.key('d');
    t.pause();
    t.resume();
    expect(log.records()).toEqual([]);
    t.key('a');
    const [row] = log.records();
    expect(row?.trackingLossCount).toBe(1);
    expect(Object.keys(row ?? {}).sort()).toEqual(['durationMs', 'itemId', 'mistakeCode', 'timestamp', 'trackingLossCount', 'verdict']);
    expect(t.shown).toEqual(['correct']);
  });

  it('times a result from the result before it, so the duration is the time of that attempt, not the time since the Item began', () => {
    const log = logOf();
    const t = harness(undefined, [log]);
    t.key('a'); // at 100 ms
    t.say('ok'); // at 200 ms
    const rows = log.records();
    expect(rows[1]?.durationMs).toBe(100);
  });
});
