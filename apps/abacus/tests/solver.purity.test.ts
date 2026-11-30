// S5: determinism and purity of the solver (abacus-solver design.md, Req 1.8, 4.7). numRuns comes from the global fast-check setup (100).
import { existsSync, readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { solve } from '../solver';
import type { Operator, Sum } from '../types';

const sums = fc.record({ start: fc.integer({ min: 0, max: 999 }), operator: fc.constantFrom<Operator>('+', '-'), operand: fc.integer({ min: 0, max: 999 }) });
const anyNumber = fc.oneof(fc.integer({ min: -2000, max: 2000 }), fc.double({ noNaN: false }), fc.constantFrom(NaN, Infinity, -Infinity, -0));

describe('S5: solver determinism and purity', () => {
  it('gives deeply equal results on two calls and does not change its input', () => {
    fc.assert(
      fc.property(sums, (s) => {
        const frozen: Sum = Object.freeze({ ...s });
        const a = solve(frozen);
        const b = solve({ ...s });
        expect(a).toEqual(b);
        expect(frozen).toEqual(s);
      }),
    );
  });

  it('never throws and always returns ok or a rejection with a message, for any numbers', () => {
    fc.assert(
      fc.property(anyNumber, anyNumber, fc.constantFrom<Operator>('+', '-'), (start, operand, operator) => {
        const r = solve({ start, operator, operand });
        if (r.ok) expect(r.answer).toBeGreaterThanOrEqual(0);
        else expect(r.message.length).toBeGreaterThan(0);
      }),
    );
  });

  it('returns a new moves list each call, so a caller cannot change a later result', () => {
    const a = solve({ start: 7, operator: '+', operand: 6 });
    const b = solve({ start: 7, operator: '+', operand: 6 });
    expect(a.ok && b.ok && a.moves !== b.moves).toBe(true);
  });

  it('keeps clocks, randomness and the DOM out of the solver, parser and judge sources', () => {
    const files = ['solver.ts', 'sumParser.ts', 'sumJudge.ts'];
    // The parser and the judge are written in tasks 3 and 4. Until they exist only the files present are scanned; the solver itself must exist.
    expect(existsSync(new URL('../solver.ts', import.meta.url))).toBe(true);
    for (const f of files) {
      const url = new URL(`../${f}`, import.meta.url);
      if (!existsSync(url)) continue;
      const code = readFileSync(url, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const word of ['Date', 'Math.random', 'performance', 'document', 'window', 'fetch']) expect(new RegExp(`\\b${word.replace('.', '\\.')}\\b`).test(code), `${f} uses ${word}`).toBe(false);
    }
  });
});
