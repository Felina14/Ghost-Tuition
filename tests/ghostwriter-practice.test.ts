// Practice-test mode with Ghost Writer (app-ghostwriter Req 15, 18.15; tasks 11.1 and 11.2). It lives in the host `tests/` folder because it
// drives the Skeleton's session controller and practice log directly, which an App is not allowed to import.
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../apps/ghostwriter/index';
import { MAX_PRACTICE_RECORDS } from '../skeleton/constants';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import { attemptsToCsv, parseAttemptsCsv } from '../skeleton/practice/csv';
import { practiceEnabled } from '../skeleton/practice/gate';
import { attemptsToJson, parseAttemptsJson } from '../skeleton/practice/json';
import { createPracticeLog } from '../skeleton/practice/log';
import { tallyOf } from '../skeleton/practice/tally';
import type { AttemptObserver, AttemptRecord, PracticeClock } from '../skeleton/practice/types';
import { createSessionController } from '../skeleton/session/controller';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import type { Checker, CheckResult, CheckStatus } from '../skeleton/types/judging';
import type { Item, ItemStep, LessonManifest } from '../skeleton/types/lesson';
import type { Stroke } from '../skeleton/types/stroke';
import type { Transcript } from '../skeleton/types/transcript';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const REAL: LessonManifest = (() => {
  const r = parseManifest(readFileSync(new URL('../apps/ghostwriter/lesson.json', import.meta.url), 'utf8'), { recordingPaths: new Set() });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
})();
const reg = getAppRegistration('ghostwriter');

/** A clock whose epoch moves by one millisecond per read, so timestamps are whole numbers and increase. */
const clock = (): PracticeClock => {
  let n = 0;
  return { now: () => 0, epoch: () => 1_700_000_000_000 + n++ };
};
const throwing: AttemptObserver = {
  attemptStarted: () => { throw new Error('boom'); },
  trackingLoss: () => { throw new Error('boom'); },
  result: () => { throw new Error('boom'); },
};

// ---- Fixture steps with scripted Checkers: the shape of a Ghost Writer word (writing steps, then say), nothing about how it is judged --------

const MISTAKE: CheckResult = { status: 'mistake', mistake: { code: 'shape', bodyPart: 'stroke', expected: 'a', actual: 'b', hint: 'try again' } };
const result = (s: CheckStatus): CheckResult => (s === 'correct' ? { status: 'correct' } : s === 'uncertain' ? { status: 'uncertain' } : MISTAKE);
const long = (): Stroke => ({ source: 'touch', points: Array.from({ length: 4 }, (_, i) => ({ x: i * 0.1, y: i * 0.05, t: i })) });
const transcript = (text: string): Transcript => ({ text, language: 'ta-IN', source: 'typed', timestamp: 1 });
const fixtureSteps = (n: number): ItemStep[] => [
  ...Array.from({ length: n }, (_, i): ItemStep => ({ slot: 'stroke', label: `p${i + 1}`, prompt: `Write p${i + 1}`, guide: { strokes: [{ points: [[0, 0], [1, 1]] }] } })),
  { slot: 'transcript', label: 'Say it', prompt: 'Now say it', language: 'ta-IN' },
];
const fixture = (n: number): LessonManifest => ({
  id: 'demo', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch', 'voice'], speechLanguages: ['en-IN', 'ta-IN'], stepNoun: 'Letter',
  supportLevels: ['full', 'none'],
  items: [{ id: 'w', label: 'w', prompt: 'Item line', pass: { consecutiveCorrect: 99 }, steps: fixtureSteps(n) } as Item, { id: 'x', label: 'x', prompt: 'Other', pass: { consecutiveCorrect: 99 }, steps: fixtureSteps(1) } as Item],
  levels: [{ id: 'L', items: ['w', 'x'] }],
});

type Op = { readonly k: 'begin' | 'retry' | 'loss' | 'resume' | 'undo' | 'abandon' } | { readonly k: 'done' | 'say'; readonly st: CheckStatus };
const arbStatus = fc.constantFrom<CheckStatus>('correct', 'mistake', 'uncertain', 'correct');
const arbOp: fc.Arbitrary<Op> = fc.oneof(
  { arbitrary: fc.record({ k: fc.constant<'done'>('done'), st: arbStatus }), weight: 5 },
  { arbitrary: fc.record({ k: fc.constant<'say'>('say'), st: arbStatus }), weight: 3 },
  { arbitrary: fc.record({ k: fc.constantFrom<'begin' | 'retry' | 'loss' | 'resume' | 'undo' | 'abandon'>('begin', 'retry', 'loss', 'resume', 'undo', 'abandon') }), weight: 3 },
);

function run(n: number, ops: readonly Op[], observer: AttemptObserver | undefined) {
  const out = { views: [] as unknown[], coach: [] as string[], shown: [] as string[], cleared: 0, prompts: [] as string[] };
  let script: CheckStatus = 'uncertain';
  let t = 0;
  const strokeChecker: Checker<never, 'stroke'> = { check: () => result(script) };
  const transcriptChecker: Checker<never, 'transcript'> = { check: () => result(script) };
  const controller = createSessionController({
    manifest: fixture(n),
    gateState: () => ACTIVE,
    now: () => t,
    ...(observer ? { observer } : {}),
    coach: {
      startLesson: (id, item, paused) => void out.coach.push(`start:${id}:${item}:${paused}`),
      handleEffect: (e, paused) => void out.coach.push(`${e.type}:${paused}`),
      ask: () => undefined,
      sayPrompt: (_i, text) => void out.prompts.push(text),
    },
    avatar: { showResult: (r) => void out.shown.push(r.status), clearResult: () => void out.cleared++, onGateEffect: () => undefined },
    strokeChecker: { checker: strokeChecker, targetFor: () => ({}) as never },
    transcriptChecker: { checker: transcriptChecker, targetFor: () => ({}) as never },
  });
  controller.begin();
  for (const op of ops) {
    t += 50;
    if (op.k === 'done') { script = op.st; controller.onDone([long(), long()]); }
    else if (op.k === 'say') { script = op.st; controller.onTranscript(transcript('x')); }
    else if (op.k === 'begin') controller.begin();
    else if (op.k === 'retry') controller.retry();
    else if (op.k === 'loss') controller.onGateEffect({ type: 'pause' }, ACTIVE);
    else if (op.k === 'resume') controller.onGateEffect({ type: 'resume' }, ACTIVE);
    else if (op.k === 'undo') controller.undo();
    else controller.abandon();
    out.views.push(JSON.parse(JSON.stringify(controller.view())));
  }
  return out;
}

const SIX = ['durationMs', 'itemId', 'mistakeCode', 'timestamp', 'trackingLossCount', 'verdict'];
const arbTamilId = fc.constantFrom('அம்மா', 'அப்பா', 'ta-அ', 'அ,ஆ', 'இ "quoted"', 'ஈ\nline', 'plain-id');
// A mistake code belongs to a mistake row only; the log writes an empty code for every other verdict, so the arbitrary does too.
const arbRecord: fc.Arbitrary<AttemptRecord> = fc
  .record({
    itemId: arbTamilId,
    verdict: fc.constantFrom<AttemptRecord['verdict']>('correct', 'mistake', 'uncertain'),
    code: fc.constantFrom('shape', 'stroke-order', 'a,b', 'q"uote'),
    trackingLossCount: fc.nat(20),
    durationMs: fc.nat(600_000),
    timestamp: fc.integer({ min: 1_600_000_000_000, max: 1_900_000_000_000 }),
  })
  .map(({ code, ...r }) => ({ ...r, mistakeCode: r.verdict === 'mistake' ? code : '' }));

describe('P17: practice-test mode never changes the lesson and records what happened (Req 15.1 to 15.9, 18.15)', () => {
  it('gives identical Lesson_States, captions and Voice_Events with the mode off, on, and on with a recorder that throws', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.array(arbOp, { maxLength: 40 }), (n, ops) => {
        const lines: string[] = [];
        const before = setDiagnosticSink((l) => void lines.push(l));
        try {
          const off = run(n, ops, undefined);
          const on = run(n, ops, createPracticeLog(clock(), MAX_PRACTICE_RECORDS));
          const broken = run(n, ops, throwing);
          expect(on).toEqual(off);
          expect(broken).toEqual(off);
          expect(lines.every((l) => l.includes('observer'))).toBe(true);
        } finally {
          setDiagnosticSink(before);
        }
      }),
    );
  });

  it('writes records of exactly six fields, one row per result except a held-back correct, with a code only on a mistake', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.array(arbOp, { maxLength: 40 }), (n, ops) => {
        const log = createPracticeLog(clock(), MAX_PRACTICE_RECORDS);
        const out = run(n, ops, log);
        const rows = log.records();
        for (const r of rows) {
          expect(Object.keys(r).sort()).toEqual(SIX);
          expect(Number.isInteger(r.durationMs) && r.durationMs >= 0).toBe(true);
          expect(Number.isInteger(r.trackingLossCount) && r.trackingLossCount >= 0).toBe(true);
          expect(Number.isInteger(r.timestamp)).toBe(true);
          expect(r.mistakeCode).toBe(r.verdict === 'mistake' ? 'shape' : '');
        }
        // Every mistake and uncertain result the lesson showed has a row, in order. A correct on a non-last step was held back, so
        // the correct rows are a subset of the correct results shown.
        const notCorrect = (xs: readonly string[]): string[] => xs.filter((v) => v !== 'correct');
        expect(notCorrect(rows.map((r) => r.verdict))).toEqual(notCorrect(out.shown));
        expect(rows.length).toBeLessThanOrEqual(out.shown.length);
        const shownCorrect = out.shown.filter((v) => v === 'correct').length;
        expect(rows.filter((r) => r.verdict === 'correct').length).toBeLessThanOrEqual(shownCorrect);
        let at = 0;
        for (const r of rows) {
          at = out.shown.indexOf(r.verdict, at);
          expect(at).toBeGreaterThanOrEqual(0);
          at += 1;
        }
      }),
    );
  });

  it('holds back a correct writing step and records the final correct, a mistake with its code, and an uncertain try', () => {
    const log = createPracticeLog(clock(), 50);
    const out = run(2, [{ k: 'done', st: 'correct' }, { k: 'done', st: 'correct' }, { k: 'say', st: 'uncertain' }, { k: 'say', st: 'correct' }, { k: 'retry' }, { k: 'done', st: 'mistake' }], log);
    expect(out.shown.length).toBeGreaterThanOrEqual(4);
    expect(log.records().map((r) => [r.itemId, r.verdict, r.mistakeCode])).toEqual([['w', 'uncertain', ''], ['w', 'correct', ''], ['w', 'mistake', 'shape']]);
  });

  it('counts a Tracking_Loss in the attempt and still records no row for it', () => {
    const log = createPracticeLog(clock(), 50);
    run(1, [{ k: 'loss' }, { k: 'resume' }, { k: 'loss' }, { k: 'resume' }], log);
    expect(log.records()).toEqual([]);
    run(1, [{ k: 'loss' }, { k: 'resume' }, { k: 'done', st: 'correct' }, { k: 'say', st: 'correct' }], log);
    expect(log.records().map((r) => r.verdict)).toEqual(['correct']);
  });

  it('exports CSV and JSON of recorded rows that parse back equal, with the tally unchanged', () => {
    fc.assert(
      fc.property(fc.array(arbRecord, { maxLength: 60 }), (rows) => {
        const csv = parseAttemptsCsv(attemptsToCsv(rows));
        const json = parseAttemptsJson(attemptsToJson('ghostwriter', rows));
        expect(csv.ok && csv.value).toEqual(rows);
        expect(json.ok && json.value.records).toEqual(rows);
        expect(json.ok && json.value.appId).toBe('ghostwriter');
        const tally = tallyOf(rows);
        expect(tally.attempts).toBe(rows.length);
        expect(tally.correct + tally.mistake + tally.uncertain).toBe(rows.length);
        expect(tallyOf(csv.ok ? csv.value : [])).toEqual(tally);
        expect(tallyOf(json.ok ? json.value.records : [])).toEqual(tally);
      }),
    );
  });

  it('exports the rows a real session produced, and they parse back equal', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.array(arbOp, { maxLength: 40 }), (n, ops) => {
        const log = createPracticeLog(clock(), MAX_PRACTICE_RECORDS);
        run(n, ops, log);
        const rows = log.records();
        const csv = parseAttemptsCsv(attemptsToCsv(rows));
        const json = parseAttemptsJson(attemptsToJson('ghostwriter', rows));
        expect(csv.ok && csv.value).toEqual(rows);
        expect(json.ok && json.value.records).toEqual(rows);
      }),
    );
  });

  it('stops adding at the cap and never drops an earlier row', () => {
    const log = createPracticeLog(clock(), 3);
    const ops: Op[] = Array.from({ length: 10 }, () => ({ k: 'done', st: 'mistake' }) as Op);
    const out = run(1, ops, log);
    expect(out.shown.length).toBeGreaterThan(3);
    expect(log.records()).toHaveLength(3);
    expect(log.full()).toBe(true);
  });
});

// ---- The real lesson, the App's own Checkers, Tamil item ids --------------------------------------------------------------------------------

function drawn(step: ItemStep): Stroke[] {
  return (step.guide?.strokes ?? []).map((s) => ({ source: 'touch' as const, points: s.points.map(([x, y], k) => ({ x: 0.15 + x * 0.4, y: 0.1 + y * 0.4, t: k * 10 })) }));
}
function realSession(itemId: string, observer: AttemptObserver) {
  const only = REAL.items.find((i) => i.id === itemId) as Item;
  const m: LessonManifest = { ...REAL, items: [only], levels: [{ id: 'L', items: [itemId] }] };
  const controller = createSessionController({
    manifest: m,
    gateState: () => ACTIVE,
    now: () => 1,
    observer,
    coach: { startLesson: () => undefined, handleEffect: () => undefined, ask: () => undefined, sayPrompt: () => undefined },
    avatar: { showResult: () => undefined, clearResult: () => undefined, onGateEffect: () => undefined },
    strokeChecker: { checker: reg?.strokeChecker?.checker as never, targetFor: reg?.strokeChecker?.targetFor as never },
    transcriptChecker: { checker: reg?.transcriptChecker?.checker as never, targetFor: reg?.transcriptChecker?.targetFor as never },
  });
  controller.begin();
  return { controller, steps: only.steps ?? [] };
}

describe('the real lesson with the practice log (Req 15.3 to 15.6)', () => {
  it('records a Tamil word as one uncertain row for an unclear try and one correct row at the end, and exports them', () => {
    const log = createPracticeLog(clock(), 50);
    const s = realSession('ta-amma', log);
    for (let i = 0; i < 3; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
    expect(log.records()).toEqual([]);
    s.controller.onTranscript(transcript('mama'));
    s.controller.onTranscript({ text: 'அம்மா', language: 'ta-IN', source: 'speech', timestamp: 2 });
    expect(log.records().map((r) => [r.itemId, r.verdict])).toEqual([['ta-amma', 'uncertain'], ['ta-amma', 'correct']]);
    const csv = parseAttemptsCsv(attemptsToCsv(log.records()));
    expect(csv.ok && csv.value).toEqual(log.records());
  });

  it('records a mistake with its code and never the text, the strokes or the answer', () => {
    const SECRET = 'SECRET-SAID-ZZZ';
    const log = createPracticeLog(clock(), 50);
    const s = realSession('amma', log);
    s.controller.onDone(drawn((REAL.items.find((i) => i.id === 'b')?.steps as ItemStep[])[0] as ItemStep)); // a B where an a is asked for
    for (let i = 0; i < 4; i++) s.controller.onDone(drawn(s.steps[i] as ItemStep));
    s.controller.onTranscript(transcript(SECRET));
    const rows = log.records();
    expect(rows.map((r) => r.verdict)).toEqual(['mistake', 'uncertain']);
    expect(rows[0]?.mistakeCode).not.toBe('');
    const exported = attemptsToCsv(rows) + attemptsToJson('ghostwriter', rows);
    expect(exported).not.toContain(SECRET);
    expect(exported).not.toContain('"points"');
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(SIX);
  });
});

// ---- 11.2 The gate with this App's manifest -------------------------------------------------------------------------------------------------

describe('the gate with this App\'s lesson.json (Req 15.1, 15.2)', () => {
  it('has practiceTest set to true', () => {
    expect(REAL.practiceTest).toBe(true);
  });

  it('is on only with the query test=1', () => {
    for (const q of ['?test=1', 'test=1', '?test=1&x=2', '?x=2&test=1']) expect(practiceEnabled(REAL, q), q).toBe(true);
    for (const q of ['', '?', '?test=0', '?test=', '?Test=1', '?x=test=1', '?test=true', '?test=11', '?tests=1', '?test']) expect(practiceEnabled(REAL, q), q).toBe(false);
  });

  it('is off with test=1 when the manifest does not say practiceTest: true', () => {
    expect(practiceEnabled({ ...REAL, practiceTest: false }, '?test=1')).toBe(false);
    const { practiceTest: _omitted, ...without } = REAL;
    expect(practiceEnabled(without as { practiceTest?: boolean }, '?test=1')).toBe(false);
  });

  it('is off for any query that is not exactly test=1', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (q) => {
        const exact = new URLSearchParams(q).get('test') === '1';
        expect(practiceEnabled(REAL, q)).toBe(exact);
      }),
    );
  });
});
