// "Ask Bones any sum" (abacus-solver design.md "Ask flow", Req 5.2, 5.3, 5.5, 9.12). Pure: it turns the text a learner typed or said into a message to show or a
// transient free-practice item. It decides nothing about whether an answer is right; the judge does that from the item's target.
import type { Item, JsonObject } from '../../skeleton/index';
import { ASK_ITEM_ID_PREFIX, ASK_TAG } from './constants';
import { askSteps } from './askDemo';
import { solve } from './solver';
import { parseSum } from './sumParser';

/**
 * What the Skeleton's free-input hook gets back (design.md "Skeleton additions"). `item`: run a free-practice pass. `message`: show it, change nothing else.
 * `ignore`: not for this hook, let the normal transcript checker have it. The Skeleton exports the same type once the hook exists (task 7); until then it is
 * declared here with the same shape.
 */
export type FreeInputResult = { readonly kind: 'item'; readonly item: Item } | { readonly kind: 'message'; readonly message: string } | { readonly kind: 'ignore' };

export interface FreeInputRequest {
  readonly text: string;
  readonly source: 'typed' | 'speech';
  /** True when the text came from the Ask field itself, so every problem is shown. False for a Transcript that may just be an answer. */
  readonly explicit: boolean;
}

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
