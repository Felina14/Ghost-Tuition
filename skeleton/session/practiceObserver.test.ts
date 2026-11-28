import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateState } from '../gate/gate';
import type { LessonEffect } from '../lesson/engine';
import { createPracticeLog } from '../practice/log';
import type { AttemptObserver, PracticeClock } from '../practice/types';
import { setDiagnosticSink } from '../diagnostic';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { createSessionController } from './controller';

// A21: practice-test mode never changes judging (app-abacus Req 21.5, 21.11, 20.17). The same operations go through the real
// session controller with no observer, with the practice log, and with an observer that throws on every call.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const ids = ['a', 'b', 'c', 'd'];
const items: Item[] = ids.map((id) => ({ id, label: id, pass: { consecutiveCorrect: 2 }, target: null as never }));
const manifest: LessonManifest = { id: 'fixture', title: 't', description: 'd', order: 1, landmarkers: [], supportLevels: ['full', 'mid', 'none'], inputs: ['voice'], items, levels: [{ id: 'L1', items: ids }] };

/** correct for "c", a mistake for "m", uncertain for anything else. */
const checker: Checker<never, 'transcript'> = {
  check: (t) => (t.text === 'c' ? { status: 'correct' } : t.text === 'm' ? { status: 'mistake', mistake: { code: 'wrong', bodyPart: 'answer', expected: 'c', actual: 'm', hint: 'again' } } : { status: 'uncertain' }),
};

type Op = 'begin' | 'retry' | 'start' | 'correct' | 'mistake' | 'uncertain' | 'loss' | 'resume' | 'undo' | 'abandon';
const arbOps = fc.array(fc.constantFrom<Op>('begin', 'retry', 'start', 'correct', 'mistake', 'uncertain', 'loss', 'resume', 'undo', 'abandon', 'correct', 'mistake'), { maxLength: 50 });

function run(ops: readonly Op[], observer: AttemptObserver | readonly AttemptObserver[] | undefined) {
  const out = { views: [] as unknown[], coach: [] as string[], shown: [] as string[], cleared: 0, effects: [] as LessonEffect[] };
  let t = 0;
  const controller = createSessionController({
    manifest,
    gateState: () => ACTIVE,
    now: () => t,
    coach: {
      startLesson: (id, item, paused) => void out.coach.push(`start:${id}:${item}:${paused}`),
      handleEffect: (e, paused) => void (out.effects.push(e), out.coach.push(`${e.type}:${paused}`)),
      ask: () => undefined,
    },
    avatar: { showResult: (r) => void out.shown.push(r.status), clearResult: () => void out.cleared++, onGateEffect: () => undefined },
    transcriptChecker: { checker: checker as never, targetFor: () => null },
    ...(observer ? { observer } : {}),
  });
  for (const op of ops) {
    t += 100;
    switch (op) {
      case 'begin': controller.begin(); break;
      case 'retry': controller.retry(); break;
      case 'start': controller.startAttempt(); break;
      case 'correct': controller.onTranscript({ text: 'c', language: 'en-US', source: 'typed', timestamp: t }); break;
      case 'mistake': controller.onTranscript({ text: 'm', language: 'en-US', source: 'typed', timestamp: t }); break;
      case 'uncertain': controller.onTranscript({ text: 'x', language: 'en-US', source: 'typed', timestamp: t }); break;
      case 'loss': controller.onGateEffect({ type: 'pause' }, ACTIVE); break;
      case 'resume': controller.onGateEffect({ type: 'resume' }, ACTIVE); break;
      case 'undo': controller.undo(); break;
      case 'abandon': controller.abandon(); break;
    }
    out.views.push(JSON.parse(JSON.stringify(controller.view())));
  }
  return out;
}

const clock = (): PracticeClock => ({ now: () => 0, epoch: () => 1_700_000_000_000 });
const throwing: AttemptObserver = {
  attemptStarted: () => { throw new Error('boom'); },
  trackingLoss: () => { throw new Error('boom'); },
  result: () => { throw new Error('boom'); },
};

describe('A21: practice-test mode never changes judging (Req 21.5, 21.11, 20.17)', () => {
  it('gives identical lesson states, support changes, captions and effects with the mode off, on, and on with a recorder that throws', () => {
    fc.assert(
      fc.property(arbOps, (ops) => {
        const lines: string[] = [];
        const before = setDiagnosticSink((l) => void lines.push(l));
        try {
          const off = run(ops, undefined);
          const log = createPracticeLog(clock(), 1000);
          const on = run(ops, log);
          const broken = run(ops, throwing);
          expect(on).toEqual(off);
          expect(broken).toEqual(off);
          // Whatever the recorder reported, it never reached the lesson, and every line names it.
          expect(lines.every((l) => l.includes('observer'))).toBe(true);
        } finally {
          setDiagnosticSink(before);
        }
      }),
    );
  });

  it('still holds with two observers, one of which throws: the lesson is unchanged and the other still hears everything, in either order', () => {
    fc.assert(
      fc.property(arbOps, (ops) => {
        const before = setDiagnosticSink(() => undefined);
        try {
          const off = run(ops, undefined);
          const first = createPracticeLog(clock(), 1000);
          const second = createPracticeLog(clock(), 1000);
          expect(run(ops, [first, throwing])).toEqual(off);
          expect(run(ops, [throwing, second])).toEqual(off);
          // The one that works records exactly what the lesson judged, whichever place the broken one has.
          expect(first.records().map((r) => r.verdict)).toEqual(off.shown);
          expect(second.records().map((r) => r.verdict)).toEqual(off.shown);
        } finally {
          setDiagnosticSink(before);
        }
      }),
    );
  });

  it('tells every observer about a skip, and an observer that does not care about skips can leave it out', () => {
    const heard: string[] = [];
    const a: AttemptObserver = { attemptStarted: () => undefined, trackingLoss: () => undefined, result: () => undefined, itemAbandoned: (item) => void heard.push(`a:${item}`) };
    const b: AttemptObserver = { attemptStarted: () => undefined, trackingLoss: () => undefined, result: () => undefined };
    const off = run(['begin', 'abandon'], undefined);
    const on = run(['begin', 'abandon'], [a, b]);
    expect(on).toEqual(off);
    expect(heard).toEqual(['a:a']);
  });

  it('records one row per result that reached the lesson, with the verdict and the item the lesson judged', () => {
    fc.assert(
      fc.property(arbOps, (ops) => {
        const log = createPracticeLog(clock(), 1000);
        const out = run(ops, log);
        expect(log.records().map((r) => r.verdict)).toEqual(out.shown);
        for (const r of log.records()) {
          expect(ids).toContain(r.itemId);
          expect(r.verdict === 'mistake' ? r.mistakeCode : '').toBe(r.mistakeCode);
        }
        // A mistake carries the Mistake_Event code and nothing else.
        for (const r of log.records().filter((x) => x.verdict === 'mistake')) expect(r.mistakeCode).toBe('wrong');
      }),
    );
  });

  it('counts the tracking losses of an attempt and still judges the same', () => {
    const log = createPracticeLog(clock(), 10);
    const ops: Op[] = ['begin', 'loss', 'resume', 'loss', 'resume', 'mistake', 'correct'];
    const off = run(ops, undefined);
    const on = run(ops, log);
    expect(on).toEqual(off);
    expect(log.records().map((r) => [r.verdict, r.trackingLossCount])).toEqual([['mistake', 2], ['correct', 0]]);
  });

  it('writes a diagnostic naming the observer when it throws, and carries on', () => {
    const lines: string[] = [];
    const before = setDiagnosticSink((l) => void lines.push(l));
    try {
      const out = run(['begin', 'mistake', 'correct'], throwing);
      expect(out.shown).toEqual(['mistake', 'correct']);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.every((l) => l.includes('observer') && l.includes('boom'))).toBe(true);
    } finally {
      setDiagnosticSink(before);
    }
  });

  it('is never called when no observer is given', () => {
    expect(() => run(['begin', 'correct', 'loss'], undefined)).not.toThrow();
  });
});
