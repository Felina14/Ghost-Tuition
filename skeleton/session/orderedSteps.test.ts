import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { GateEffect, GateState } from '../gate/gate';
import type { AttemptObserver } from '../practice/types';
import type { Checker, CheckResult, CheckStatus } from '../types/judging';
import type { Item, ItemStep, LessonManifest, StepContext } from '../types/lesson';
import type { Stroke } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { createSessionController } from './controller';

// Ordered steps through the session controller and the slot router (app-ghostwriter tasks 6.3, 6.5, 6.6). Fixtures use made-up ids and
// scripted Checkers: the tests show where a result goes, never how it was judged.

const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'oops', bodyPart: 'part', expected: 'x', actual: 'y', hint: 'try again' } };
const result = (s: CheckStatus): CheckResult => (s === 'correct' ? { status: 'correct' } : s === 'uncertain' ? { status: 'uncertain' } : MISTAKE);
const long = (): Stroke => ({ source: 'touch', points: Array.from({ length: 4 }, (_, i) => ({ x: i * 0.1, y: i * 0.05, t: i })) });
const said = (text = 'x'): Transcript => ({ text, language: 'en-IN', source: 'typed', timestamp: 1 });
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };

/** The support level the fixture lesson starts at, which the Skeleton now tells the Checkers about (task 10.2). */
const SUPPORT = 'full';
const stepsFor = (n: number): ItemStep[] => [
  ...Array.from({ length: n }, (_, i): ItemStep => ({ slot: 'stroke', label: `p${i + 1}`, prompt: `Write p${i + 1}`, guide: { strokes: [{ points: [[0, 0], [1, 1]] }] } })),
  { slot: 'transcript', label: 'Say it', prompt: 'Now say it', language: 'ta-IN' },
];
const manifestOf = (n: number | null): LessonManifest => ({
  id: 'demo',
  title: 't',
  description: 'd',
  order: 0,
  landmarkers: [],
  inputs: ['touch', 'voice'],
  speechLanguages: ['en-IN', 'ta-IN'],
  stepNoun: 'Letter',
  supportLevels: ['full', 'none'],
  items: [{ id: 'w', label: 'w', prompt: 'Item line', pass: { consecutiveCorrect: 99 }, ...(n === null ? {} : { steps: stepsFor(n) }) } as Item],
  levels: [{ id: 'L', items: ['w'] }],
});

function setup(n: number | null) {
  const script = { stroke: [] as CheckStatus[], transcript: [] as CheckStatus[] };
  const calls = { stroke: 0, transcript: 0 };
  const targets: { slot: string; args: unknown[] }[] = [];
  const records: string[] = [];
  const shown: string[] = [];
  const cleared = { n: 0 };
  const prompts: string[] = [];
  const observer: AttemptObserver = { attemptStarted: () => undefined, trackingLoss: () => undefined, result: (_i, o) => void records.push(o.verdict) };
  const strokeChecker: Checker<never, 'stroke'> = { check: () => (calls.stroke++, result(script.stroke.shift() ?? 'uncertain')) };
  const transcriptChecker: Checker<never, 'transcript'> = { check: () => (calls.transcript++, result(script.transcript.shift() ?? 'uncertain')) };
  const controller = createSessionController({
    manifest: manifestOf(n),
    gateState: () => ACTIVE,
    now: () => 1,
    observer,
    coach: {
      startLesson: () => undefined,
      handleEffect: () => undefined,
      ask: () => undefined,
      sayPrompt: (_i, text) => void prompts.push(text),
    },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => void cleared.n++, onGateEffect: (_e: GateEffect, _s: GateState) => undefined },
    strokeChecker: { checker: strokeChecker, targetFor: (...args: unknown[]) => (targets.push({ slot: 'stroke', args }), {}) as never },
    transcriptChecker: { checker: transcriptChecker, targetFor: (...args: unknown[]) => (targets.push({ slot: 'transcript', args }), {}) as never },
  });
  controller.begin();
  const done = (st: CheckStatus) => ((script.stroke = [st]), controller.onDone([long(), long()]));
  const say = (st: CheckStatus) => ((script.transcript = [st]), controller.onTranscript(said()));
  return { controller, script, calls, targets, records, shown, cleared, prompts, done, say };
}

type Ev = { readonly k: 'done' | 'say'; readonly st: CheckStatus };
const evArb = fc.record({ k: fc.constantFrom<'done' | 'say'>('done', 'say'), st: fc.constantFrom<CheckStatus>('correct', 'uncertain', 'mistake') });

describe('P10 ordered steps through the controller (Req 5.1 to 5.8, 8.7, 18.9)', () => {
  it('an independent model of the attempt agrees on what reaches the engine and the observer, and on the step', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), fc.array(evArb, { maxLength: 40 }), (n, events: Ev[]) => {
        const s = setup(n);
        let step = 0; // the independent model
        const forwarded: string[] = [];
        let strokeCalls = 0;
        let transcriptCalls = 0;
        let mistakes = 0;
        let commits = 0;
        for (const ev of events) {
          const slotNow = step < n ? 'stroke' : 'transcript';
          const wanted = ev.k === 'done' ? 'stroke' : 'transcript';
          if (ev.k === 'done') s.done(ev.st);
          else s.say(ev.st);
          if (slotNow !== wanted) continue; // ignored: no Checker call, nothing else
          if (wanted === 'stroke') strokeCalls++;
          else transcriptCalls++;
          if (ev.st === 'correct' && step < n) {
            step += 1;
          } else {
            forwarded.push(ev.st);
            if (ev.st === 'mistake') (mistakes++, commits++, (step = 0));
            else if (ev.st === 'correct') (commits++, (step = 0));
          }
          const v = s.controller.view();
          expect(v.step?.index).toBe(step);
        }
        expect(s.records).toEqual(forwarded);
        expect(s.calls).toEqual({ stroke: strokeCalls, transcript: transcriptCalls });
        const progress = s.controller.view().lesson.items['w'];
        expect(progress?.attempts ?? 0).toBe(commits);
        expect(progress?.mistakes ?? 0).toBe(mistakes);
        // Nothing but a mistake or a last-step correct ever counted as an attempt (uncertain and a step's correct never do).
        expect(commits).toBe(forwarded.filter((f) => f !== 'uncertain').length);
      }),
    );
  });

  it('a word is correct only when every step is correct in order in one attempt; a mistake starts again', () => {
    const s = setup(2);
    s.done('correct');
    expect(s.controller.view().lesson.items['w']?.attempts ?? 0).toBe(0);
    s.done('mistake'); // second written part wrong: the attempt ends here
    expect(s.controller.view().lesson.items['w']).toMatchObject({ attempts: 1, mistakes: 1, passed: false });
    expect(s.controller.view().step?.index).toBe(0);
    s.done('correct');
    s.done('correct');
    s.say('correct');
    expect(s.controller.view().lesson.items['w']).toMatchObject({ attempts: 2, mistakes: 1 });
    expect(s.records).toEqual(['mistake', 'correct']);
  });

  it('shows the progress line, announces each finished step, and lights the glow until the next stroke', () => {
    const s = setup(2);
    expect(s.controller.view().step).toMatchObject({ index: 0, count: 3, slot: 'stroke', progress: 'Letter 1 of 2: p1', language: null, seq: 0, announce: '' });
    s.done('correct');
    expect(s.controller.view().step).toMatchObject({ index: 1, progress: 'Letter 2 of 2: p2', seq: 1, announce: 'Letter 1 of 2. Done: p1. Next: p2.' });
    expect(s.shown).toEqual(['correct']);
    const clearedBefore = s.cleared.n;
    s.controller.onStroke(long());
    expect(s.cleared.n).toBe(clearedBefore + 1);
    s.done('correct');
    expect(s.controller.view().step).toMatchObject({ index: 2, slot: 'transcript', progress: 'Say it', language: 'ta-IN', seq: 2, announce: 'Letter 2 of 2. Done: p2. Next: Say it.' });
  });

  it('says the item line and the step line on the way, again after a retry', () => {
    const s = setup(2);
    expect(s.prompts).toEqual(['Item line', 'Write p1']);
    s.done('correct');
    expect(s.prompts).toEqual(['Item line', 'Write p1', 'Write p2']);
    s.done('mistake');
    s.controller.retry();
    expect(s.prompts).toEqual(['Item line', 'Write p1', 'Write p2', 'Item line', 'Write p1']);
    expect(s.controller.view().step?.index).toBe(0);
  });

  it('asks each Checker for its target with the context of the step, and counts mistakes read from the Lesson_State', () => {
    const s = setup(2);
    const ctxs = (): (StepContext | undefined)[] => s.targets.map((t) => t.args[1] as StepContext | undefined);
    s.done('correct');
    s.done('mistake');
    s.done('correct');
    s.done('correct');
    s.say('correct');
    expect(ctxs()).toEqual([
      { step: 0, steps: 3, slot: 'stroke', sessionMistakes: 0, support: SUPPORT },
      { step: 1, steps: 3, slot: 'stroke', sessionMistakes: 0, support: SUPPORT },
      { step: 0, steps: 3, slot: 'stroke', sessionMistakes: 1, support: SUPPORT },
      { step: 1, steps: 3, slot: 'stroke', sessionMistakes: 1, support: SUPPORT },
      { step: 2, steps: 3, slot: 'transcript', sessionMistakes: 1, support: SUPPORT },
    ]);
    expect(s.targets.map((t) => t.slot)).toEqual(['stroke', 'stroke', 'stroke', 'stroke', 'transcript']);
  });

  it('an uncertain on a step goes through the result path (the engine ignores it, the observer records it) and stays on the step', () => {
    const s = setup(2);
    s.done('uncertain');
    s.done('correct');
    s.done('uncertain');
    expect(s.records).toEqual(['uncertain', 'uncertain']);
    expect(s.controller.view().step?.index).toBe(1);
    expect(s.controller.view().lesson.items['w']?.attempts ?? 0).toBe(0);
  });
});

describe('P22 an Item without steps behaves as before (Req 16.2)', () => {
  it('every result goes on, no step view, and the Checker is asked with the item alone', () => {
    fc.assert(
      fc.property(fc.array(evArb, { maxLength: 30 }), (events: Ev[]) => {
        const s = setup(null);
        const forwarded: string[] = [];
        for (const ev of events) {
          const out = ev.k === 'done' ? s.done(ev.st) : s.say(ev.st);
          expect(out.notice ?? null).toBe(null);
          forwarded.push(ev.st);
          expect(s.controller.view().step ?? null).toBeNull();
        }
        expect(s.records).toEqual(forwarded);
        expect(s.targets.every((t) => t.args.length === 1)).toBe(true);
        expect(s.calls.stroke + s.calls.transcript).toBe(events.length);
        const p = s.controller.view().lesson.items['w'];
        expect(p?.attempts ?? 0).toBe(forwarded.filter((f) => f !== 'uncertain').length);
      }),
    );
  });
});

describe('P23 step gating (Req 8.6)', () => {
  it('input for the other slot is ignored with a notice: no Checker call, no change, no record', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), fc.nat(3), fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }), (n, advance, wrong) => {
        const s = setup(n);
        const upTo = Math.min(advance, n);
        for (let i = 0; i < upTo; i++) s.done('correct');
        const slotNow = upTo < n ? 'stroke' : 'transcript';
        const callsBefore = { ...s.calls };
        const lessonBefore = s.controller.view().lesson;
        const recordsBefore = [...s.records];
        const targetsBefore = s.targets.length;
        for (const flag of wrong) {
          // `flag` only varies the order a little: both kinds of wrong input are tried for the slot the learner is not on.
          const out = slotNow === 'stroke' ? s.controller.onTranscript(said(flag ? 'x' : 'y')) : s.controller.onDone(flag ? [long(), long()] : []);
          expect(out).toMatchObject({ notice: slotNow === 'stroke' ? 'write-first' : 'say-now', ignored: null });
        }
        expect(s.calls).toEqual(callsBefore);
        expect(s.controller.view().lesson).toBe(lessonBefore);
        expect(s.records).toEqual(recordsBefore);
        expect(s.targets.length).toBe(targetsBefore);
        expect(s.controller.view().step?.index).toBe(upTo);
      }),
    );
  });

  it('a Transcript before the writing is done does not finish the word', () => {
    const s = setup(2);
    s.script.transcript = ['correct'];
    expect(s.controller.onTranscript(said('amma'))).toEqual({ notice: 'write-first', ignored: null });
    expect(s.controller.view().lesson.items['w']?.attempts ?? 0).toBe(0);
    expect(s.script.transcript).toEqual(['correct']); // the Checker was never asked
  });

  it('while paused nothing is delivered, and the step is where it was', () => {
    const phase = { v: 'Active' as GateState['phase'] };
    const calls: string[] = [];
    const controller = createSessionController({
      manifest: manifestOf(2),
      gateState: () => ({ ...ACTIVE, phase: phase.v }),
      now: () => 1,
      coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined },
      avatar: { showResult: () => undefined, clearResult: () => undefined, onGateEffect: () => undefined },
      strokeChecker: { checker: { check: () => (calls.push('stroke'), result('correct')) }, targetFor: () => ({}) as never },
    });
    controller.begin();
    controller.onDone([long(), long()]);
    expect(controller.view().step?.index).toBe(1);
    phase.v = 'Paused';
    expect(controller.onDone([long(), long()])).toMatchObject({ ignored: 'gate' });
    expect(controller.view().step?.index).toBe(1);
    expect(calls).toEqual(['stroke']);
  });
});
