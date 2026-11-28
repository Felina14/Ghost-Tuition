import type { CoachExpression } from '../types/coach';
import type { CheckResult } from '../types/judging';

/**
 * How the coach looks after the latest Check_Result (Req 10.13). `friendly` by default and for `uncertain`,
 * `encouraging` after a mistake, `cheering` after a correct result. The result type has no value for a sad,
 * angry, shocked or mocking face, so no skin can be asked to draw one (Req 10.11). Pure.
 */
export function expressionFor(result: CheckResult | null): CoachExpression {
  if (result === null) return 'friendly';
  switch (result.status) {
    case 'mistake':
      return 'encouraging';
    case 'correct':
      return 'cheering';
    case 'uncertain':
      return 'friendly';
  }
}
