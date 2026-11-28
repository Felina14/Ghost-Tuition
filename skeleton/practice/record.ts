import { PRACTICE_CSV_COLUMNS } from '../constants';
import type { AttemptRecord, ParseOutcome, Verdict } from './types';

const VERDICTS: readonly string[] = ['correct', 'mistake', 'uncertain'];

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/**
 * Checks one record that has not been trusted yet (a parsed JSON object or a CSV row), strictly: the six fields, the right types,
 * a known verdict, whole non-negative counts and times, and a mistake code only for a mistake. Returns the record or the reason.
 */
export function checkRecord(raw: Readonly<Record<string, unknown>>): ParseOutcome<AttemptRecord> {
  const keys = Object.keys(raw).sort();
  const want = [...PRACTICE_CSV_COLUMNS].sort();
  if (keys.length !== want.length || keys.some((k, i) => k !== want[i])) return { ok: false, error: `a record must have exactly the fields ${PRACTICE_CSV_COLUMNS.join(', ')}` };
  const { itemId, verdict, mistakeCode, trackingLossCount, durationMs, timestamp } = raw;
  if (typeof itemId !== 'string') return { ok: false, error: 'itemId must be text' };
  if (typeof verdict !== 'string' || !VERDICTS.includes(verdict)) return { ok: false, error: 'verdict must be correct, mistake or uncertain' };
  if (typeof mistakeCode !== 'string') return { ok: false, error: 'mistakeCode must be text' };
  if (verdict !== 'mistake' && mistakeCode !== '') return { ok: false, error: 'mistakeCode must be empty unless the verdict is mistake' };
  if (!isCount(trackingLossCount)) return { ok: false, error: 'trackingLossCount must be a whole number, 0 or more' };
  if (!isCount(durationMs)) return { ok: false, error: 'durationMs must be a whole number, 0 or more' };
  if (!isCount(timestamp)) return { ok: false, error: 'timestamp must be a whole number, 0 or more' };
  return { ok: true, value: { itemId, verdict: verdict as Verdict, mistakeCode, trackingLossCount, durationMs, timestamp } };
}
