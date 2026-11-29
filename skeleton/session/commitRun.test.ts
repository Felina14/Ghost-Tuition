import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateEffect, GateState } from '../gate/gate';
import type { LessonEffect } from '../lesson/engine';
import { attemptsToCsv, parseAttemptsCsv } from '../practice/csv';
import { attemptsToJson, parseAttemptsJson } from '../practice/json';
import { createPracticeLog } from '../practice/log';
import { tallyOf } from '../practice/tally';
import type { AttemptObserver, AttemptRecord } from '../practice/types';
import type { AppEvent, Checker, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest, StepContext } from '../types/lesson';
import { bindInterpreter, createSessionController } from './controller';

// P23 (browser part) and P17: a fixture lesson whose Items are written then read, with steps that commit their own result. Fixtures use a made-up App, made-up keys and events.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };

const twoStep = (id: string): Item => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 2 },
  steps: [
    { slot: 'event', label: 'Do it', prompt: `Do ${id}`, commit: true },
    { slot: 'transcript', label: 'Say it', prompt: `Say ${id}`, accepts: ['event'], commit: true },
  ],
});
const manifest = (items: Item[]): LessonManifest => ({
  id: 'demo', title: 'Demo', description: 'd', order: 1, landmarkers: [], supportLevels: ['guided', 'unguided'], items, levels: [{ id: 'L', items: items.map((i) => i.id) }],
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

function harness(items: Item[] = [twoStep('i0'), twoStep('i1')], observers: readonly AttemptObserver[] = [], onAppEventSpy?: (ctx: StepContext | undefined) => void) {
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
    onAppEvent: (e, item, ctx) => (onAppEventSpy?.(ctx), item ? rule(e) : null),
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
  return { controller, calls, shown, key, say, pause, resume, state: () => controller.view().lesson, stepIndex: () => controller.view().step?.index ?? null, current: () => controller.view().currentItem?.id ?? null };
}

describe('P23 (browser part): write then read, each its own result (Req 7.8, 11.4, 11.5, 11.6)', () => {
  it('forwards a correct write once and moves to the read step, says the read line, and tells the learner the step is done', () => {
    const t = harness();
    expect(t.stepIndex()).toBe(0);
    t.key('a');
    expect(t.shown).toEqual(['correct']);
    expect(t.state().items['i0']).toMatchObject({ attempts: 1, streak: 1, passed: false });
    expect(t.stepIndex()).toBe(1);
    expect(t.controller.view().step?.progress).toBe('Say it');
    expect(t.controller.view().step?.announce).toContain('Done: Do it.');
    expect(t.calls.filter((c) => c.startsWith('say:'))).toEqual(['say:prompt:i0:Do i0', 'say:prompt:i0:Say i0']);
  });

  it('forwards the correct read, which makes two in a row and passes the Item, and the next Item starts at its first step', () => {
    const t = harness();
    t.key('a');
    t.say('ok');
    expect(t.shown).toEqual(['correct', 'correct']);
    expect(t.state().items['i0']?.passed).toBe(true);
    expect(t.current()).toBe('i1');
    expect(t.stepIndex()).toBe(0);
    expect(t.calls.filter((c) => c.startsWith('say:')).at(-1)).toBe('say:prompt:i1:Do i1');
  });

  it('accepts a chord answer to the read step as the answer, and judges it the same way', () => {
    const t = harness();
    t.key('a');
    t.key('a');
    expect(t.state().items['i0']?.passed).toBe(true);
    expect(t.shown).toEqual(['correct', 'correct']);
    const u = harness();
    u.key('a');
    u.key('b'); // a wrong answer to the read step: a mistake, back to the first step
    expect(u.shown).toEqual(['correct', 'mistake']);
    expect(u.stepIndex()).toBe(0);
    expect(u.state().items['i0']).toMatchObject({ streak: 0, passed: false });
  });

  it('forwards a mistake in the write step, resets to the first step, and lets the learner try again', () => {
    const t = harness();
    t.key('b');
    expect(t.shown).toEqual(['mistake']);
    expect(t.stepIndex()).toBe(0);
    expect(t.state().items['i0']?.mistakes).toBe(1);
    t.key('a');
    expect(t.stepIndex()).toBe(1);
  });

  it('keeps a doubtful result on the step, changes nothing in the engine, and a spoken answer to the write step is ignored with a notice', () => {
    const t = harness();
    t.key('f');
    expect(t.stepIndex()).toBe(0);
    expect(t.state().items['i0']?.attempts ?? 0).toBe(0);
    t.say('ok');
    expect(t.stepIndex()).toBe(0);
    expect(t.state().items['i0']?.attempts ?? 0).toBe(0);
    t.key('a');
    t.say('meh');
    expect(t.stepIndex()).toBe(1);
    expect(t.state().items['i0']?.passed).toBe(false);
    t.key('f');
    expect(t.stepIndex()).toBe(1);
  });

  it('gives no result for an event that has none, and none for a pause', () => {
    const t = harness();
    t.key('d');
    t.key('r');
    expect(t.shown).toEqual([]);
    expect(t.stepIndex()).toBe(0);
    t.key('a');
    t.pause();
    t.key('a'); // nothing is delivered while paused
    t.resume();
    expect(t.shown).toEqual(['correct']);
    expect(t.stepIndex()).toBe(1);
  });

  it('passes the step context, with the support level, as the third argument of the App\'s rule', () => {
    const seen: (StepContext | undefined)[] = [];
    const t = harness(undefined, [], (c) => void seen.push(c));
    t.key('a');
    t.say('ok');
    t.key('a');
    expect(seen[0]).toEqual({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided' });
    expect(seen[1]).toEqual({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided' });
  });

  it('leaves an Item with steps but none taking an event, and an Item with no steps, to be judged at once, as before', () => {
    const stroke: Item = { id: 's', label: 's', pass: { consecutiveCorrect: 2 }, steps: [{ slot: 'stroke', label: 'w' }, { slot: 'transcript', label: 'say' }] };
    const plain: Item = { id: 'p', label: 'p', pass: { consecutiveCorrect: 2 } };
    for (const item of [stroke, plain]) {
      const t = harness([item]);
      t.key('a');
      expect(t.shown).toEqual(['correct']);
      expect(t.state().items[item.id]?.streak).toBe(1);
    }
  });

  it('shows the indicators in the controller view', () => {
    const t = harness();
    expect(t.controller.view().indicators).toBeNull(); // the fixture Interpreter shows none
  });

  it('follows a hand-written model for any mix of events and spoken answers (write, read, mistake, doubt, nothing)', () => {
    const arbStep = fc.constantFrom('a', 'b', 'f', 'd', 'r', 'say-ok', 'say-meh');
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 40 }), (steps) => {
        const t = harness([twoStep('i0'), twoStep('i1')]);
        // the model: which Item, which step, and how many correct in a row
        let item = 0;
        let step = 0;
        let streak = 0;
        let mistakes = 0;
        const results: string[] = [];
        for (const s of steps) {
          if (s === 'say-ok' || s === 'say-meh') t.say(s === 'say-ok' ? 'ok' : 'meh');
          else t.key(s);
          if (item >= 2) continue; // the lesson is over: nothing more counts
          let status: string | null = null;
          if (s === 'a') status = 'correct';
          else if (s === 'b') status = 'mistake';
          else if (s === 'f') status = 'uncertain';
          else if (s === 'say-ok' && step === 1) status = 'correct';
          else if (s === 'say-meh' && step === 1) status = 'uncertain';
          if (status === null) continue;
          results.push(status);
          if (status === 'correct') {
            streak += 1;
            if (streak >= 2) {
              item += 1;
              step = 0;
              streak = 0;
            } else step = Math.min(step + 1, 1);
          } else if (status === 'mistake') {
            mistakes += 1;
            streak = 0;
            step = 0;
          }
        }
        expect(t.shown).toEqual(results);
        expect(t.current()).toBe(item >= 2 ? null : `i${item}`);
        if (item < 2) {
          expect(t.stepIndex()).toBe(step);
          expect(t.state().items[`i${item}`]?.streak ?? 0).toBe(streak);
        }
        expect(Object.values(t.state().items).reduce((n, p) => n + p.mistakes, 0)).toBe(mistakes);
      }),
    );
  });
});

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
          return { lesson: JSON.stringify(t.state()), shown: t.shown, calls: t.calls, step: t.stepIndex() };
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

  it('shows the write and the read of one Item as two rows of the same item id, the mistake code only on a mistake', () => {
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

  it('times the read from the write result, so the duration is the time to read, not the time since the Item began', () => {
    const log = logOf();
    const t = harness(undefined, [log]);
    t.key('a'); // at 100 ms
    t.say('ok'); // at 200 ms
    const rows = log.records();
    expect(rows[1]?.durationMs).toBe(100);
  });
});
