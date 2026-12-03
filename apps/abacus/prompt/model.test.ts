import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { INITIAL_TOKEN, showsSuccess, tokenStep, type ResultStatus, type TokenEvent, type TokenState } from './model';

const arbEvent: fc.Arbitrary<TokenEvent> = fc.oneof(
  fc.constantFrom<ResultStatus>('correct', 'mistake', 'uncertain').map((status): TokenEvent => ({ kind: 'result', status })),
  fc.constant<TokenEvent>({ kind: 'skip' }),
  fc.constant<TokenEvent>({ kind: 'done' }),
);
const run = (events: readonly TokenEvent[], from: TokenState = INITIAL_TOKEN): TokenState[] => {
  const out: TokenState[] = [from];
  for (const e of events) out.push(tokenStep(out[out.length - 1] as TokenState, e));
  return out;
};

describe('the Banish model: worked cases (Req 15.3, 15.4, 15.6)', () => {
  it('stays pending after a mistake or an uncertain result', () => {
    for (const status of ['mistake', 'uncertain'] as const) expect(tokenStep(INITIAL_TOKEN, { kind: 'result', status })).toEqual(INITIAL_TOKEN);
  });
  it('banishes as solved on a correct result, and goes after the fade', () => {
    const b = tokenStep(INITIAL_TOKEN, { kind: 'result', status: 'correct' });
    expect(b).toEqual({ phase: 'banishing', end: 'solved' });
    expect(showsSuccess(b)).toBe(true);
    expect(tokenStep(b, { kind: 'done' })).toEqual({ phase: 'gone', end: 'solved' });
  });
  it('fades without the success effect on a skip', () => {
    const b = tokenStep(INITIAL_TOKEN, { kind: 'skip' });
    expect(b).toEqual({ phase: 'banishing', end: 'skipped' });
    expect(showsSuccess(b)).toBe(false);
    expect(showsSuccess(tokenStep(b, { kind: 'done' }))).toBe(false);
  });
  it('shows no success while the token is still pending', () => {
    expect(showsSuccess(INITIAL_TOKEN)).toBe(false);
  });
  it('does not move on `done` before a fade started, and ignores a result after it left', () => {
    expect(tokenStep(INITIAL_TOKEN, { kind: 'done' })).toEqual(INITIAL_TOKEN);
    const gone = run([{ kind: 'result', status: 'correct' }, { kind: 'done' }])[2] as TokenState;
    expect(tokenStep(gone, { kind: 'result', status: 'correct' })).toBe(gone);
    expect(tokenStep(gone, { kind: 'skip' })).toBe(gone);
  });
});

describe('A-prompt: the Banish model over random sequences (Req 15.3, 15.6, 18.7)', () => {
  it('only a correct result ever banishes a token as solved', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 30 }), (events) => {
        const states = run(events);
        states.forEach((s, i) => {
          if (s.end === 'solved') {
            // Some correct result came first, while the token was still pending.
            const first = events.findIndex((e) => e.kind === 'result' && e.status === 'correct');
            const skipFirst = events.findIndex((e) => e.kind === 'skip');
            expect(first).toBeGreaterThanOrEqual(0);
            expect(first).toBeLessThan(i);
            if (skipFirst >= 0) expect(skipFirst).toBeGreaterThan(first);
          }
        });
        if (!events.some((e) => e.kind === 'result' && e.status === 'correct')) expect(states.some((s) => s.end === 'solved')).toBe(false);
      }),
    );
  });

  it('never shows the success effect for a skip, and a token that left stays as it left', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 30 }), (events) => {
        const states = run(events);
        for (const s of states) {
          if (s.end === 'skipped') expect(showsSuccess(s)).toBe(false);
          expect(showsSuccess(s)).toBe(s.end === 'solved' && s.phase !== 'pending');
        }
        // Once the end is chosen it never changes.
        let end: TokenState['end'] = null;
        for (const s of states) {
          if (end !== null) expect(s.end).toBe(end);
          end = s.end ?? end;
        }
      }),
    );
  });

  it('moves only forward: pending, then banishing, then gone, and gone is final', () => {
    const order = { pending: 0, banishing: 1, gone: 2 } as const;
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 40 }), (events) => {
        const states = run(events);
        for (let i = 1; i < states.length; i++) {
          const a = states[i - 1] as TokenState;
          const b = states[i] as TokenState;
          expect(order[b.phase]).toBeGreaterThanOrEqual(order[a.phase]);
          if (a.phase === 'gone') expect(b).toEqual(a);
        }
      }),
    );
  });

  it('gives the same states for the same sequence, and does not change its input', () => {
    fc.assert(
      fc.property(fc.array(arbEvent, { maxLength: 30 }), (events) => {
        const before = JSON.stringify(INITIAL_TOKEN);
        expect(run(events)).toEqual(run(events));
        expect(JSON.stringify(INITIAL_TOKEN)).toBe(before);
      }),
    );
  });
});
