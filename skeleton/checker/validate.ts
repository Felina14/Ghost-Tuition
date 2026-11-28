import type { CheckResult, MistakeEvent } from '../types/judging';

export type ValidateOutcome =
  | { readonly ok: true; readonly result: CheckResult }
  | { readonly ok: false; readonly reason: string };

const MISTAKE_FIELDS = ['code', 'bodyPart', 'expected', 'actual', 'hint'] as const;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

/**
 * Checks a value returned by a Checker (Req 11.4 to 11.6). On success returns a clean copy that
 * holds only the documented fields. A `mistake` is required for status `mistake` and forbidden
 * otherwise; each of its fields must be a non-blank string.
 */
export function validateCheckResult(value: unknown): ValidateOutcome {
  if (!isRecord(value)) return { ok: false, reason: 'result is not an object' };
  const status = value['status'];
  if (status !== 'correct' && status !== 'mistake' && status !== 'uncertain') {
    return { ok: false, reason: 'status must be one of correct, mistake, uncertain' };
  }
  const mistake = value['mistake'];
  if (status !== 'mistake') {
    if (mistake !== undefined) return { ok: false, reason: `status ${status} must not include a mistake` };
    return { ok: true, result: { status } };
  }
  if (!isRecord(mistake)) return { ok: false, reason: 'status mistake requires a mistake object' };
  const out: Record<string, string> = {};
  for (const field of MISTAKE_FIELDS) {
    const v = mistake[field];
    if (typeof v !== 'string' || v.trim().length === 0) return { ok: false, reason: `mistake.${field} must be a non-empty string` };
    out[field] = v;
  }
  return { ok: true, result: { status: 'mistake', mistake: out as unknown as MistakeEvent } };
}
