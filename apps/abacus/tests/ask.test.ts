// S14: resolveAsk (abacus-solver design.md, Req 5.2, 5.3, 5.5, 9.12). numRuns comes from the global fast-check setup (100).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ASK_TAG } from '../constants';
import { PARSE_MESSAGES, SOLVER_MESSAGES } from '../messages';
import { resolveAsk } from '../ask';
import { solve } from '../solver';
import { formatSum, parseSum } from '../sumParser';
import { readTarget } from '../target';
import type { Operator } from '../types';

const allMessages = new Set<string>([...Object.values(PARSE_MESSAGES), ...Object.values(SOLVER_MESSAGES)]);
const typed = (text: string, explicit = true) => resolveAsk({ text, source: 'typed', explicit });

describe('resolveAsk examples', () => {
  it('builds the free-practice item for 47 + 38', () => {
    const r = typed('47 + 38');
    expect(r.kind).toBe('item');
    if (r.kind !== 'item') return;
    expect(r.item.id).toBe('ask-47-plus-38');
    expect(r.item.label).toBe('47 + 38');
    expect(r.item.pass).toEqual({ consecutiveCorrect: 1 });
    expect(r.item.target).toEqual({ kind: 'add', start: 47, operands: [38], answer: 85, rods: 3, tags: [ASK_TAG] });
    expect(r.item.demo?.length).toBe(4);
  });

  it('builds a subtract item for 120 - 45 and reads a spoken sum the same way', () => {
    const a = typed('120 - 45');
    const b = resolveAsk({ text: '120 minus 45', source: 'speech', explicit: false });
    expect(a).toEqual(b);
    expect(a.kind === 'item' && a.item.id).toBe('ask-120-minus-45');
    expect(a.kind === 'item' && a.item.target).toMatchObject({ kind: 'subtract', start: 120, operands: [45], answer: 75 });
  });

  it('gives a message for a sum that does not fit, even from a transcript', () => {
    expect(typed('999 + 1')).toEqual({ kind: 'message', message: SOLVER_MESSAGES.overflow });
    expect(typed('5 - 9')).toEqual({ kind: 'message', message: SOLVER_MESSAGES.negative });
    expect(resolveAsk({ text: '999 plus 1', source: 'speech', explicit: false })).toEqual({ kind: 'message', message: SOLVER_MESSAGES.overflow });
  });

  it('ignores an unparsable transcript (probably an answer) and explains an unparsable Ask text', () => {
    expect(typed('42', false)).toEqual({ kind: 'ignore' });
    expect(resolveAsk({ text: 'forty two', source: 'speech', explicit: false })).toEqual({ kind: 'ignore' });
    expect(typed('42', true)).toEqual({ kind: 'message', message: PARSE_MESSAGES['not-a-sum'] });
    expect(typed('', true)).toEqual({ kind: 'message', message: PARSE_MESSAGES['not-a-sum'] });
  });

  it('shows hostile text only as data: the output never contains the input', () => {
    for (const text of ['<b>1</b> + 2', '<img src=x onerror=alert(1)> + 1', '1 + 2<script>', '"><svg/onload=1>']) {
      for (const explicit of [true, false]) {
        const r = typed(text, explicit);
        const shown = r.kind === 'message' ? r.message : r.kind === 'item' ? JSON.stringify(r.item) : '';
        expect(shown).not.toMatch(/[<>]/);
      }
    }
  });
});

describe('S14: resolveAsk properties', () => {
  const sums = fc.record({ start: fc.integer({ min: 0, max: 999 }), operator: fc.constantFrom<Operator>('+', '-'), operand: fc.integer({ min: 0, max: 999 }) });

  it('explicit: a message from the templates for every parse error and rejection, an item otherwise whose target readTarget accepts', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 50 }), sums.map(formatSum)), fc.constantFrom<'typed' | 'speech'>('typed', 'speech'), (text, source) => {
        const r = resolveAsk({ text, source, explicit: true });
        const parsed = parseSum(text);
        if (!parsed.ok) {
          expect(r).toEqual({ kind: 'message', message: parsed.message });
          expect(allMessages.has(parsed.message)).toBe(true);
          return;
        }
        const solved = solve(parsed.sum);
        if (!solved.ok) {
          expect(r).toEqual({ kind: 'message', message: solved.message });
          return;
        }
        expect(r.kind).toBe('item');
        if (r.kind !== 'item') return;
        const t = readTarget(r.item);
        expect(t).not.toBeNull();
        expect(t).toMatchObject({ kind: parsed.sum.operator === '+' ? 'add' : 'subtract', answer: solved.answer, start: parsed.sum.start, rods: 3, operands: [parsed.sum.operand] });
        expect(t?.tags).toEqual([ASK_TAG]);
      }),
    );
  });

  it('not explicit: unparsable text is ignored, and parsable text gives the same result as explicit', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 50 }), sums.map(formatSum)), (text) => {
        const loose = resolveAsk({ text, source: 'speech', explicit: false });
        const strict = resolveAsk({ text, source: 'speech', explicit: true });
        if (parseSum(text).ok) expect(loose).toEqual(strict);
        else expect(loose).toEqual({ kind: 'ignore' });
      }),
    );
  });

  it('never puts the input text into what it returns, and is deterministic', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', minLength: 1, maxLength: 40 }), (text) => {
        const r = typed(text);
        expect(typed(text)).toEqual(r);
        if (r.kind === 'message') expect(allMessages.has(r.message)).toBe(true);
      }),
    );
  });
});
