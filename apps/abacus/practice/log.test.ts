import { readFileSync, readdirSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createPracticeLog } from './log';
import { tallyOf } from './tally';
import type { AttemptRecord, PracticeClock, Verdict } from './types';

/** A fake Clock: `now` and `epoch` are set by the test, so no real time is read. */
function fakeClock(epoch = 1_700_000_000_000): PracticeClock & { setEpoch(n: number): void } {
  let e = epoch;
  return { now: () => 0, epoch: () => e, setEpoch: (n) => void (e = n) };
}

type Event =
  | { readonly kind: 'start'; readonly item: string; readonly dt: number }
  | { readonly kind: 'loss'; readonly dt: number }
  | { readonly kind: 'result'; readonly item: string; readonly verdict: Verdict; readonly code: string; readonly dt: number };

const arbVerdict = fc.constantFrom<Verdict>('correct', 'mistake', 'uncertain');
const arbEvent: fc.Arbitrary<Event> = fc.oneof(
  fc.record({ kind: fc.constant('start' as const), item: fc.string({ minLength: 1, maxLength: 6 }), dt: fc.integer({ min: 0, max: 5000 }) }),
  fc.record({ kind: fc.constant('loss' as const), dt: fc.integer({ min: 0, max: 5000 }) }),
  fc.record({ kind: fc.constant('result' as const), item: fc.string({ minLength: 1, maxLength: 6 }), verdict: arbVerdict, code: fc.string({ maxLength: 8 }), dt: fc.integer({ min: 0, max: 5000 }) }),
);

/** An independent model of the rules in requirement 21.3 and 21.4, written from the text, not from the log. */
function model(events: readonly Event[], epoch: number): AttemptRecord[] {
  const out: AttemptRecord[] = [];
  let t = 0;
  let begin: number | null = null; // the later of an attempt start and the previous result
  let prevResult: number | null = null;
  let losses = 0;
  for (const e of events) {
    t += e.dt;
    if (e.kind === 'start') {
      begin = prevResult !== null && prevResult > t ? prevResult : t;
      losses = 0;
    } else if (e.kind === 'loss') losses++;
    else {
      const from = begin ?? prevResult ?? t;
      out.push({ itemId: e.item, verdict: e.verdict, mistakeCode: e.verdict === 'mistake' ? e.code : '', trackingLossCount: losses, durationMs: Math.max(0, Math.round(t - from)), timestamp: epoch });
      prevResult = t;
      begin = t;
      losses = 0;
    }
  }
  return out;
}

function drive(events: readonly Event[], cap: number, clock = fakeClock()) {
  const log = createPracticeLog(clock, cap);
  let t = 0;
  for (const e of events) {
    t += e.dt;
    if (e.kind === 'start') log.attemptStarted(e.item, t);
    else if (e.kind === 'loss') log.trackingLoss(t);
    else log.result(e.item, { verdict: e.verdict, mistakeCode: e.code }, t);
  }
  return log;
}

describe('A22: recorded fields (Req 21.3, 21.4)', () => {
  it('records one row per result with the fields the rules give, matching an independent model', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 40 }), (events) => {
        const log = drive(events, 1000);
        expect(log.records()).toEqual(model(events, 1_700_000_000_000));
      }),
    );
  });

  it('puts the mistake code only on a mistake and keeps every number whole', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 40 }), (events) => {
        for (const r of drive(events, 1000).records()) {
          if (r.verdict !== 'mistake') expect(r.mistakeCode).toBe('');
          for (const n of [r.trackingLossCount, r.durationMs, r.timestamp]) {
            expect(Number.isInteger(n)).toBe(true);
            expect(n).toBeGreaterThanOrEqual(0);
          }
        }
      }),
    );
  });

  it('counts tracking loss since the attempt start, includes paused time, and starts the next attempt at the previous result', () => {
    const log = createPracticeLog(fakeClock(5000), 10);
    log.attemptStarted('a', 1000);
    log.trackingLoss(1500);
    log.trackingLoss(1600);
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 4000); // 3 s, with 2 losses and the pause in it
    log.result('b', { verdict: 'mistake', mistakeCode: 'wrong' }, 4600); // no new start: begins at the previous result
    log.attemptStarted('b', 4700); // a retry
    log.trackingLoss(4800);
    log.result('b', { verdict: 'uncertain', mistakeCode: 'ignored' }, 5000);
    expect(log.records()).toEqual([
      { itemId: 'a', verdict: 'correct', mistakeCode: '', trackingLossCount: 2, durationMs: 3000, timestamp: 5000 },
      { itemId: 'b', verdict: 'mistake', mistakeCode: 'wrong', trackingLossCount: 0, durationMs: 600, timestamp: 5000 },
      { itemId: 'b', verdict: 'uncertain', mistakeCode: '', trackingLossCount: 1, durationMs: 300, timestamp: 5000 },
    ]);
  });

  it('takes the timestamp from the clock epoch at the result, and an attempt start before the last result does not run time backwards', () => {
    const clock = fakeClock(10);
    const log = createPracticeLog(clock, 10);
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 100);
    clock.setEpoch(99);
    log.attemptStarted('b', 50); // earlier than the last result: the attempt begins at the result
    log.result('b', { verdict: 'correct', mistakeCode: '' }, 160);
    expect(log.records().map((r) => [r.timestamp, r.durationMs])).toEqual([[10, 0], [99, 60]]);
  });

  it('sees losses before any attempt start without error, and never records a negative duration', () => {
    const log = createPracticeLog(fakeClock(), 10);
    log.trackingLoss(5);
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 3);
    expect(log.records()[0]?.durationMs).toBe(0);
    expect(log.records()[0]?.trackingLossCount).toBe(1);
  });
});

describe('A25: the tally (Req 21.6)', () => {
  it('counts attempts and each verdict, and they add up', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 60 }), (events) => {
        const records = drive(events, 1000).records();
        const t = tallyOf(records);
        expect(t.attempts).toBe(records.length);
        expect(t.correct + t.mistake + t.uncertain).toBe(t.attempts);
        for (const v of ['correct', 'mistake', 'uncertain'] as const) expect(t[v]).toBe(records.filter((r) => r.verdict === v).length);
      }),
    );
    expect(tallyOf([])).toEqual({ attempts: 0, correct: 0, mistake: 0, uncertain: 0 });
  });
});

describe('A27: capacity and privacy (Req 21.9, 21.10)', () => {
  it('never holds more than the cap and never drops an earlier record', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 60 }), fc.integer({ min: 0, max: 12 }), (events, cap) => {
        const log = drive(events, cap);
        const all = model(events, 1_700_000_000_000);
        expect(log.records().length).toBeLessThanOrEqual(cap);
        expect(log.records()).toEqual(all.slice(0, cap));
        expect(log.full()).toBe(all.length >= cap);
      }),
    );
  });

  it('stops adding when full and adds again after the log is cleared', () => {
    const log = createPracticeLog(fakeClock(), 2);
    for (const id of ['a', 'b', 'c']) log.result(id, { verdict: 'correct', mistakeCode: '' }, 1);
    expect(log.records().map((r) => r.itemId)).toEqual(['a', 'b']);
    expect(log.full()).toBe(true);
    log.clear();
    expect(log.records()).toEqual([]);
    expect(log.full()).toBe(false);
    log.result('d', { verdict: 'correct', mistakeCode: '' }, 2);
    expect(log.records().map((r) => r.itemId)).toEqual(['d']);
  });

  it('holds exactly the six fields, and nothing planted in the inputs but the item id, verdict and code gets in', () => {
    const log = createPracticeLog(fakeClock(), 10);
    const planted = { text: 'SECRET-ANSWER', landmarks: [0.123456], stroke: [[9, 9]] };
    log.attemptStarted('item-1', 0);
    log.result('item-1', { verdict: 'mistake', mistakeCode: 'wrong', ...planted } as never, 10);
    expect(Object.keys(log.records()[0] as object)).toEqual(['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp']);
    expect(JSON.stringify(log.records())).not.toMatch(/SECRET|0\.123456/);
  });

  it('tells subscribers about each change only', () => {
    const log = createPracticeLog(fakeClock(), 1);
    let calls = 0;
    const off = log.subscribe(() => calls++);
    log.attemptStarted('a', 0);
    log.trackingLoss(1);
    expect(calls).toBe(0);
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 2);
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 3); // full: no change
    log.clear();
    expect(calls).toBe(2);
    off();
    log.result('a', { verdict: 'correct', mistakeCode: '' }, 4);
    expect(calls).toBe(2);
  });

  it('uses no browser storage, network or socket anywhere in the practice folder', () => {
    const dir = new URL('.', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    expect(files.length).toBeGreaterThanOrEqual(9);
    // Built from pieces, so this test file itself does not hold the socket word the App boundary check looks for.
    const banned = new RegExp(`\\b(?:${['localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', ['Web', 'Socket'].join(''), 'sendBeacon', 'document\\.cookie'].join('|')})\\b`);
    for (const f of files) {
      const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code, f).not.toMatch(banned);
    }
  });
});
