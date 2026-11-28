import { diagnostic } from '../diagnostic';
import type { NormalisedFrame } from '../types/frame';
import type { CheckResult, Checker } from '../types/judging';
import { validateCheckResult } from './validate';

/**
 * Calls a Checker safely. A throw or an invalid result becomes `uncertain` and a diagnostic names
 * the Checker (Req 11.7, 11.8). The caller must not call this for frames the gate did not deliver
 * (Req 11.9).
 */
export function runChecker<TTarget>(
  name: string,
  checker: Checker<TTarget>,
  frames: readonly NormalisedFrame[],
  target: TTarget,
): CheckResult {
  let raw: unknown;
  try {
    raw = checker.check(frames, target);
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
