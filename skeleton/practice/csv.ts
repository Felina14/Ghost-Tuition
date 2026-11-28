import { PRACTICE_CSV_COLUMNS } from '../constants';
import { checkRecord } from './record';
import type { AttemptRecord, ParseOutcome } from './types';

const EOL = '\r\n';

/** A field is quoted when it holds a comma, a quote, CR or LF; a quote inside is doubled (RFC 4180). */
function field(s: string): string {
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The CSV text of the records: the fixed header, then one row per record in order, CRLF line endings. UTF-8 is the download's job; no BOM. */
export function attemptsToCsv(records: readonly AttemptRecord[]): string {
  const rows = records.map((r) => [r.itemId, r.verdict, r.mistakeCode, String(r.trackingLossCount), String(r.durationMs), String(r.timestamp)].map(field).join(','));
  return [PRACTICE_CSV_COLUMNS.join(','), ...rows].join(EOL) + EOL;
}

/** Splits RFC 4180 text into rows of fields, or says what is wrong. A bare LF ends a row as well as CRLF; a bare CR is an error. */
function rows(text: string): ParseOutcome<string[][]> {
  const out: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false; // the current field began with a quote
  let inQuotes = false;
  let closed = false; // a closing quote was just read: only a comma, a line end or the end may follow
  const endField = (): void => {
    row.push(value);
    value = '';
    quoted = false;
    closed = false;
  };
  const endRow = (): void => {
    endField();
    out.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] as string;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          inQuotes = false;
          closed = true;
        }
      } else value += ch;
      continue;
    }
    if (ch === ',') endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') {
      if (text[i + 1] !== '\n') return { ok: false, error: 'a carriage return must be followed by a line feed' };
      i++;
      endRow();
    } else if (closed) return { ok: false, error: 'text after a closing quote' };
    else if (ch === '"') {
      if (value !== '' || quoted) return { ok: false, error: 'a quote inside an unquoted field' };
      inQuotes = true;
      quoted = true;
    } else value += ch;
  }
  if (inQuotes) return { ok: false, error: 'a quote is not closed' };
  if (row.length > 0 || value !== '' || quoted) endRow();
  return { ok: true, value: out };
}

/**
 * Reads the CSV that `attemptsToCsv` writes. Strict: the header must be exactly the six columns, every row must have six fields, and every field
 * must pass `checkRecord`. Any problem gives an error value and no records, never a partial result.
 */
export function parseAttemptsCsv(text: string): ParseOutcome<readonly AttemptRecord[]> {
  const split = rows(text);
  if (!split.ok) return split;
  const [header, ...body] = split.value;
  if (header === undefined || header.length !== PRACTICE_CSV_COLUMNS.length || header.some((h, i) => h !== PRACTICE_CSV_COLUMNS[i])) return { ok: false, error: `the header must be ${PRACTICE_CSV_COLUMNS.join(',')}` };
  const records: AttemptRecord[] = [];
  for (const [n, cells] of body.entries()) {
    if (cells.length !== PRACTICE_CSV_COLUMNS.length) return { ok: false, error: `row ${n + 2} has ${cells.length} fields, not ${PRACTICE_CSV_COLUMNS.length}` };
    const num = (s: string): unknown => (/^(?:0|[1-9][0-9]*)$/.test(s) ? Number(s) : s);
    const [itemId, verdict, mistakeCode, loss, duration, timestamp] = cells as [string, string, string, string, string, string];
    const r = checkRecord({ itemId, verdict, mistakeCode, trackingLossCount: num(loss), durationMs: num(duration), timestamp: num(timestamp) });
    if (!r.ok) return { ok: false, error: `row ${n + 2}: ${r.error}` };
    records.push(r.value);
  }
  return { ok: true, value: records };
}
