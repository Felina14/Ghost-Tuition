import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { expressionFor } from '../../coach/expression';
import type { CoachExpression } from '../../types/coach';
import type { CheckResult } from '../../types/judging';
import { EXPRESSIONS, toExpression, type Expression } from './expression';

const COACH: readonly CoachExpression[] = ['friendly', 'encouraging', 'cheering'];

describe('P4 toExpression', () => {
  it('is total, and only the three Expressions come out', () => {
    fc.assert(
      fc.property(fc.constantFrom(...COACH), (e) => {
        expect(EXPRESSIONS).toContain(toExpression(e));
      }),
    );
    expect([...COACH.map(toExpression)].sort()).toEqual([...EXPRESSIONS].sort());
  });

  it('maps friendly to happy, encouraging to thinking and cheering to cheering, one to one', () => {
    expect(toExpression('friendly')).toBe('happy');
    expect(toExpression('encouraging')).toBe('thinking');
    expect(toExpression('cheering')).toBe('cheering');
    expect(new Set(COACH.map(toExpression)).size).toBe(COACH.length);
  });

  it('type level: every Coach_Expression has an Expression, and no other Expression exists', () => {
    const table: Record<CoachExpression, Expression> = { friendly: toExpression('friendly'), encouraging: toExpression('encouraging'), cheering: toExpression('cheering') };
    expect((Object.keys(table) as CoachExpression[]).sort()).toEqual([...COACH].sort());
    // @ts-expect-error 'sad' is not an Expression
    const bad: Expression = 'sad';
    expect(EXPRESSIONS).not.toContain(bad);
  });

  it('comes from the judged result only: correct cheers, a mistake thinks, uncertain and no result stay happy', () => {
    const result = (status: CheckResult['status']): CheckResult => ({ status }) as CheckResult;
    expect(toExpression(expressionFor(result('correct')))).toBe('cheering');
    expect(toExpression(expressionFor(result('mistake')))).toBe('thinking');
    expect(toExpression(expressionFor(result('uncertain')))).toBe('happy');
    expect(toExpression(expressionFor(null))).toBe('happy');
  });
});
