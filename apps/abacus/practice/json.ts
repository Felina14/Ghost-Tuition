import { checkRecord } from './record';
import type { AttemptRecord, ParseOutcome, PracticeFile } from './types';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The JSON text of the records: `{"version": 1, "appId": ..., "records": [...]}` with the record fields in a fixed order. */
export function attemptsToJson(appId: string, records: readonly AttemptRecord[]): string {
  const file = {
    version: 1,
    appId,
    records: records.map((r) => ({ itemId: r.itemId, verdict: r.verdict, mistakeCode: r.mistakeCode, trackingLossCount: r.trackingLossCount, durationMs: r.durationMs, timestamp: r.timestamp })),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** Reads the JSON that `attemptsToJson` writes. Strict: only the three fields, version 1, every record passing `checkRecord`. Any problem gives an error value. */
export function parseAttemptsJson(text: string): ParseOutcome<PracticeFile> {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return { ok: false, error: 'the text is not valid JSON' };
  }
  if (!isObject(doc)) return { ok: false, error: 'the file must be an object' };
  const keys = Object.keys(doc).sort();
  if (keys.join(',') !== 'appId,records,version') return { ok: false, error: 'the file must have exactly version, appId and records' };
  if (doc['version'] !== 1) return { ok: false, error: 'the version must be 1' };
  if (typeof doc['appId'] !== 'string') return { ok: false, error: 'appId must be text' };
  const list = doc['records'];
  if (!Array.isArray(list)) return { ok: false, error: 'records must be a list' };
  const records: AttemptRecord[] = [];
  for (const [i, raw] of list.entries()) {
    if (!isObject(raw)) return { ok: false, error: `record ${i + 1} must be an object` };
    const r = checkRecord(raw);
    if (!r.ok) return { ok: false, error: `record ${i + 1}: ${r.error}` };
    records.push(r.value);
  }
  return { ok: true, value: { version: 1, appId: doc['appId'], records } };
}
