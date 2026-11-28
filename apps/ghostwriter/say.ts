// The say-back Checker (design.md "Say Checker", Req 8). Compares what the child said or typed with the Item's accepted forms.
// Pure and deterministic. It returns `correct` or `uncertain` and never `mistake`: speech recognition on young children, and on Tamil,
// makes "a different word" weak evidence of an error (correctness.md: when in doubt, `uncertain`). The result depends only on the text
// and the target, never on `source`, `language` or `timestamp`, so a spoken and a typed answer are judged alike.
import { diagnostic } from '../../skeleton/index';
import type { Checker, CheckResult, Transcript } from '../../skeleton/index';
import { readSay } from './target';
import type { Item, SayTarget, StepContext } from './types';

const APP_ID = 'ghostwriter';

/**
 * Folds text for comparison: Unicode NFC (so composed and decomposed Tamil vowel signs agree), lower case (no effect on Tamil), then
 * everything that is not a letter, a combining mark, a number or white space is removed, white space is collapsed and the ends trimmed.
 * Idempotent.
 */
export function foldSay(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function validTarget(target: unknown): target is SayTarget {
  if (typeof target !== 'object' || target === null) return false;
  const t = target as Partial<SayTarget>;
  return Array.isArray(t.forms) && t.forms.length > 0 && t.forms.every((f) => typeof f === 'string');
}

/** `target` is `null` when `targetFor` could not read the Item's Say_Target. */
export const sayChecker: Checker<SayTarget | null, 'transcript'> = {
  check(transcript: Transcript, target: SayTarget | null): CheckResult {
    try {
      if (!validTarget(target)) {
        diagnostic('checker', APP_ID, 'the Item has no valid Say_Target; the answer is not judged');
        return { status: 'uncertain' };
      }
      const said = typeof transcript?.text === 'string' ? foldSay(transcript.text) : '';
      if (said.length === 0) return { status: 'uncertain' };
      return target.forms.some((form) => foldSay(form) === said) ? { status: 'correct' } : { status: 'uncertain' };
    } catch (error) {
      diagnostic('checker', APP_ID, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'uncertain' };
    }
  },
};

/**
 * What the Skeleton asks for before each Check (G1: `targetFor(item, ctx)`). Null when the Item has no valid Say_Target, or when the
 * context says the current step is a stroke step. Without a context (an Item with no steps) the Say_Target is still read.
 */
export function targetFor(item: Item, ctx?: StepContext): SayTarget | null {
  try {
    if (ctx !== undefined && ctx.slot !== 'transcript') return null;
    return readSay(item);
  } catch {
    return null;
  }
}
