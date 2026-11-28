import type { CoachExpression } from '../../types/coach';

/** How a character looks. Shown by eye, mouth and pose shape, never by colour alone (Req 7.2). */
export type Expression = 'happy' | 'thinking' | 'cheering';

export const EXPRESSIONS: readonly Expression[] = ['happy', 'thinking', 'cheering'];

/**
 * The look of a character after a coach event (Req 7.4). It reads only the existing Coach_Expression, which
 * `expressionFor` derives from a Check_Result, so no language-model text can pick a face. Total over the union:
 * adding a Coach_Expression without a case here is a compile error.
 */
export function toExpression(e: CoachExpression): Expression {
  switch (e) {
    case 'friendly':
      return 'happy';
    case 'encouraging':
      return 'thinking';
    case 'cheering':
      return 'cheering';
  }
}
