import type { CheckResult, MistakeEvent, UnseenFeature } from '../types/judging';

export type ValidateOutcome =
  | { readonly ok: true; readonly result: CheckResult }
  | { readonly ok: false; readonly reason: string };

/** A sign or exercise has a handful of features (hand shapes, location, contact, movement); more than 8 unseen entries is a checker bug, not data, and would make a notice too long to read. */
export const MAX_UNSEEN_FEATURES = 8;

const MISTAKE_FIELDS = ['code', 'bodyPart', 'expected', 'actual', 'hint'] as const;

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x);
}

function validateUnseen(value: unknown): { readonly ok: true; readonly unseen: readonly UnseenFeature[] } | { readonly ok: false; readonly reason: string } {
  if (!Array.isArray(value)) return { ok: false, reason: 'unseen must be an array' };
  if (value.length > MAX_UNSEEN_FEATURES) return { ok: false, reason: `unseen has more than ${MAX_UNSEEN_FEATURES} entries` };
  const out: UnseenFeature[] = [];
  for (const [i, entry] of value.entries()) {
    if (!isRecord(entry)) return { ok: false, reason: `unseen[${i}] is not an object` };
    const feature = entry['feature'];
    const bodyPart = entry['bodyPart'];
    if (typeof feature !== 'string' || feature.trim().length === 0) return { ok: false, reason: `unseen[${i}].feature must be a non-empty string` };
    if (typeof bodyPart !== 'string' || bodyPart.trim().length === 0) return { ok: false, reason: `unseen[${i}].bodyPart must be a non-empty string` };
    out.push({ feature, bodyPart });
  }
  return { ok: true, unseen: out };
}

/**
 * Checks a value returned by a Checker (Req 11.4 to 11.6). On success returns a clean copy that
 * holds only the documented fields. A `mistake` is required for status `mistake` and forbidden
 * otherwise; each of its fields must be a non-blank string. `unseen` is allowed only on `uncertain`: at most MAX_UNSEEN_FEATURES entries,
 * each with a non-blank `feature` and `bodyPart`; other fields of an entry are dropped.
 */
export function validateCheckResult(value: unknown): ValidateOutcome {
  if (!isRecord(value)) return { ok: false, reason: 'result is not an object' };
  const status = value['status'];
  if (status !== 'correct' && status !== 'mistake' && status !== 'uncertain') {
    return { ok: false, reason: 'status must be one of correct, mistake, uncertain' };
  }
  const mistake = value['mistake'];
  const unseen = value['unseen'];
  if (status !== 'uncertain' && unseen !== undefined) return { ok: false, reason: `status ${status} must not include unseen` };
  if (status !== 'mistake') {
    if (mistake !== undefined) return { ok: false, reason: `status ${status} must not include a mistake` };
    if (status === 'uncertain' && unseen !== undefined) {
      const checked = validateUnseen(unseen);
      if (!checked.ok) return checked;
      // An empty list says nothing, so it is dropped.
      return { ok: true, result: checked.unseen.length > 0 ? { status, unseen: checked.unseen } : { status } };
    }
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
