import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import type { CheckResult, Checker } from '../types/judging';
import type { Transcript } from '../types/transcript';
import { createCheckerRegistry } from './registry';
import { runChecker } from './run';
import { validateCheckResult } from './validate';

const answer: Transcript = { text: '5', language: 'en-US', source: 'typed', timestamp: 0 };
const returning = (v: unknown): Checker<null, 'transcript'> => ({ check: () => v as CheckResult });

function capture<T>(fn: () => T): { value: T; lines: string[] } {
  const lines: string[] = [];
  const prev = setDiagnosticSink((l) => lines.push(l));
  try {
    return { value: fn(), lines };
  } finally {
    setDiagnosticSink(prev);
  }
}

describe('validateCheckResult', () => {
  const good = { code: 'c', bodyPart: 'hand', expected: 'chin', actual: 'cheek', hint: 'move up' };
  it('accepts the three valid shapes and strips extra fields', () => {
    expect(validateCheckResult({ status: 'correct', extra: 1 })).toEqual({ ok: true, result: { status: 'correct' } });
    expect(validateCheckResult({ status: 'uncertain' })).toEqual({ ok: true, result: { status: 'uncertain' } });
    expect(validateCheckResult({ status: 'mistake', mistake: { ...good, x: 1 } })).toEqual({ ok: true, result: { status: 'mistake', mistake: good } });
  });
  it('rejects bad status, missing/extra/empty mistake fields', () => {
    for (const v of [null, 5, [], {}, { status: 'wrong' }, { status: 'mistake' }, { status: 'correct', mistake: good }, { status: 'uncertain', mistake: good }]) {
      expect(validateCheckResult(v).ok).toBe(false);
    }
    for (const f of Object.keys(good)) {
      expect(validateCheckResult({ status: 'mistake', mistake: { ...good, [f]: '' } }).ok).toBe(false);
      expect(validateCheckResult({ status: 'mistake', mistake: { ...good, [f]: '  ' } }).ok).toBe(false);
      expect(validateCheckResult({ status: 'mistake', mistake: { ...good, [f]: 3 } }).ok).toBe(false);
    }
  });
});

describe('runChecker', () => {
  it('passes valid results through', () => {
    expect(runChecker('a', returning({ status: 'correct' }), answer, null)).toEqual({ status: 'correct' });
  });
  it('turns a throw into uncertain and names the checker in a diagnostic', () => {
    const { value, lines } = capture(() => runChecker('demo', { check: () => { throw new Error('boom'); } }, answer, null));
    expect(value).toEqual({ status: 'uncertain' });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"demo"');
    expect(lines[0]).toContain('boom');
  });
  it('turns an invalid result into uncertain with a diagnostic', () => {
    const { value, lines } = capture(() => runChecker('demo-app', returning({ status: 'nope' }), answer, null));
    expect(value).toEqual({ status: 'uncertain' });
    expect(lines[0]).toContain('"demo-app"');
  });
});

describe('Checker registry', () => {
  it('stores by id and rejects a duplicate naming the id', () => {
    const r = createCheckerRegistry();
    const c = returning({ status: 'correct' });
    r.register('demo', c, 'transcript');
    expect(r.get('demo', 'transcript')).toBe(c);
    expect(() => r.register('demo', c, 'transcript')).toThrow(/"demo"/);
    expect(r.has('other', 'transcript')).toBe(false);
  });
});

// P22
describe('P22 runChecker determinism and result validity', () => {
  const str = fc.string();
  const mistake = fc.record({ code: str, bodyPart: str, expected: str, actual: str, hint: str });
  const raw = fc.oneof(
    fc.constant({ status: 'correct' }),
    fc.constant({ status: 'uncertain' }),
    mistake.map((m) => ({ status: 'mistake', mistake: m })),
    mistake.map((m) => ({ status: 'correct', mistake: m })),
    fc.record({ status: str }),
    fc.anything(),
    fc.constant(undefined),
    fc.constant(null),
  );
  const behaviour = fc.oneof(raw.map((v) => ({ throws: false as const, value: v })), fc.constant({ throws: true as const, value: undefined }));

  it('always returns a valid result, bad ones become uncertain, identical inputs give identical outputs', () => {
    fc.assert(
      fc.property(behaviour, fc.string({ minLength: 1 }), (b, name) => {
        const checker: Checker<null, 'transcript'> = {
          check: () => {
            if (b.throws) throw new Error('x');
            return b.value as CheckResult;
          },
        };
        const first = capture(() => runChecker(name, checker, answer, null));
        const second = capture(() => runChecker(name, checker, answer, null));
        expect(second.value).toEqual(first.value);
        expect(validateCheckResult(first.value).ok).toBe(true);
        const expectedValid = !b.throws ? validateCheckResult(b.value) : { ok: false as const };
        if (expectedValid.ok) {
          expect(first.value).toEqual(expectedValid.result);
          expect(first.lines).toHaveLength(0);
        } else {
          expect(first.value).toEqual({ status: 'uncertain' });
          expect(first.lines).toHaveLength(1);
          expect(first.lines[0]).toContain(name);
        }
      }),
    );
  });
});
