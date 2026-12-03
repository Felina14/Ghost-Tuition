// "Ask Bones any sum" (abacus-solver design.md "Ask flow", Req 5.2, 5.3, 5.5, 9.12). Pure: it turns the text a learner typed or said into a message to show or a
// transient free-practice item. It decides nothing about whether an answer is right; the judge does that from the item's target.
import type { Item, JsonObject } from '../../skeleton/index';
import type { FreeInputRequest, FreeInputResult } from './freeInput/types';
import { ASK_ITEM_ID_PREFIX, ASK_TAG } from './constants';
import { askSteps } from './askDemo';
import { solve } from './solver';
import { parseSum } from './sumParser';

/** Resolve the text of an asked sum. Text is only ever read as data, and every string shown comes from the message templates or from numbers. */
export function resolveAsk(req: FreeInputRequest): FreeInputResult {
  const parsed = parseSum(req.text);
  if (!parsed.ok) return req.explicit ? { kind: 'message', message: parsed.message } : { kind: 'ignore' };
  const solved = solve(parsed.sum);
  if (!solved.ok) return { kind: 'message', message: solved.message };
  const { start, operator, operand } = parsed.sum;
  const target: JsonObject = { kind: operator === '+' ? 'add' : 'subtract', start, operands: [operand], answer: solved.answer, rods: 3, tags: [ASK_TAG] };
  const item: Item = {
    id: `${ASK_ITEM_ID_PREFIX}${start}-${operator === '+' ? 'plus' : 'minus'}-${operand}`,
    label: `${start} ${operator} ${operand}`,
    pass: { consecutiveCorrect: 1 },
    target,
    demo: askSteps(parsed.sum, solved).map((s) => s.caption),
  };
  return { kind: 'item', item };
}
