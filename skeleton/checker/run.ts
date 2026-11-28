import { diagnostic } from '../diagnostic';
import { hasHandFlags } from '../types/handFlags';
import type { HandFlags } from '../types/frame';
import type { CheckResult, Checker, InputBySlot, InputSlot } from '../types/judging';
import { validateCheckResult } from './validate';

/**
 * Calls a Checker safely. A throw or an invalid result becomes `uncertain` and a diagnostic names
 * the Checker (Req 11.7, 11.8). The caller must not call this for frames the gate did not deliver
 * (Req 11.9). The same guard serves every input slot: frames, normalised strokes and transcripts (Req 9.5).
 */
export function runChecker<TTarget, TSlot extends InputSlot = 'frame'>(
  name: string,
  checker: Checker<TTarget, TSlot>,
  input: InputBySlot[TSlot],
  target: TTarget,
): CheckResult {
  // A checker that does not declare `occlusionAware` cannot tell a held, overlapping or duplicate-label hand from a clear one, so a
  // window that contains one is `uncertain` without calling it (hand-overlap-tracking, requirement 2.3). An aware checker judges
  // through the feature helpers and is always called. Strokes and transcripts are not arrays of frames and are not affected.
  if (checker.occlusionAware !== true && Array.isArray(input) && input.some((f) => typeof f === 'object' && f !== null && hasHandFlags(f as { handFlags?: HandFlags }))) {
    return { status: 'uncertain' };
  }
  let raw: unknown;
  try {
    raw = checker.check(input, target);
  } catch (error) {
    diagnostic('checker', name, `threw an error: ${error instanceof Error ? error.message : String(error)}`);
    return { status: 'uncertain' };
  }
  const outcome = validateCheckResult(raw);
  if (!outcome.ok) {
    diagnostic('checker', name, `returned an invalid result: ${outcome.reason}`);
    return { status: 'uncertain' };
  }
  return outcome.result;
}
