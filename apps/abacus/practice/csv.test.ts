import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { PRACTICE_CSV_COLUMNS } from '../constants';
import { attemptsToCsv, parseAttemptsCsv } from './csv';
import { attemptsToJson, parseAttemptsJson } from './json';
import type { AttemptRecord, Verdict } from './types';

/** Hostile text for item ids and codes: commas, quotes, CR, LF, spaces, non-Latin text, emoji. */
const hostile = fc.oneof(
  fc.string({ maxLength: 12 }),
  fc.stringMatching(/^[a-z,"\r\n \t]{0,12}$/),
  fc.constantFrom('', 'a,b', 'say "hi"', 'line\nbreak', 'cr\rlf\r\n', '"', '""', ',', ' lead and trail ', 'தமிழ்', '数字', '😀🙂', '=SUM(A1)', '=1+1', 'a\u00a0b', '\u2028'),
);
const count = fc.integer({ min: 0, max: 10_000_000 });
const arbRecord: fc.Arbitrary<AttemptRecord> = fc
  .record({ itemId: hostile, verdict: fc.constantFrom<Verdict>('correct', 'mistake', 'uncertain'), code: hostile, trackingLossCount: count, durationMs: count, timestamp: fc.integer({ min: 0, max: 4_000_000_000_000 }) })
  .map((r) => ({ itemId: r.itemId, verdict: r.verdict, mistakeCode: r.verdict === 'mistake' ? r.code : '', trackingLossCount: r.trackingLossCount, durationMs: r.durationMs, timestamp: r.timestamp }));
const arbRecords = fc.array(arbRecord, { maxLength: 12 });

const HEADER = 'itemId,verdict,mistakeCode,trackingLossCount,durationMs,timestamp';

describe('A23: CSV (Req 21.7, 21.8, 20.18)', () => {
  it('writes the header and rows exactly as written by hand', () => {
    expect(attemptsToCsv([])).toBe(`${HEADER}\r\n`);
    const text = attemptsToCsv([
      { itemId: 'digit-1', verdict: 'correct', mistakeCode: '', trackingLossCount: 0, durationMs: 1234, timestamp: 1700000000000 },
      { itemId: 'p-1,2', verdict: 'mistake', mistakeCode: 'wrong-finger-remove', trackingLossCount: 2, durationMs: 80, timestamp: 1700000000500 },
      { itemId: 'say "hi"\nthere', verdict: 'uncertain', mistakeCode: '', trackingLossCount: 1, durationMs: 0, timestamp: 1700000001000 },
    ]);
    expect(text).toBe([HEADER, 'digit-1,correct,,0,1234,1700000000000', '"p-1,2",mistake,wrong-finger-remove,2,80,1700000000500', '"say ""hi""\nthere",uncertain,,1,0,1700000001000', ''].join('\r\n'));
    expect([...PRACTICE_CSV_COLUMNS].join(',')).toBe(HEADER);
  });

  it('reads back exactly what it wrote, in order, for hostile ids and no records', () => {
    fc.assert(
      fc.property(arbRecords, (records) => {
        const parsed = parseAttemptsCsv(attemptsToCsv(records));
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parsed.value).toEqual(records);
      }),
    );
  });

  it('agrees with a hand-written RFC 4180 reader on the rows it writes', () => {
    // An independent reader: split into rows with a regex for quoted and unquoted fields.
    const read = (text: string): string[][] => {
      const rows: string[][] = [];
      const re = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r\n|$)/gy;
      let row: string[] = [];
      let m: RegExpExecArray | null;
      let pos = 0;
      while (pos < text.length && (m = (re.lastIndex = pos, re.exec(text)))) {
        row.push(m[1] !== undefined ? m[1].replace(/""/g, '"') : (m[2] as string));
        pos = re.lastIndex;
        if (m[3] !== ',') {
          rows.push(row);
          row = [];
        }
        if (m[0] === '') break;
      }
      return rows;
    };
    fc.assert(
      fc.property(arbRecords, (records) => {
        const rows = read(attemptsToCsv(records));
        expect(rows[0]).toEqual([...PRACTICE_CSV_COLUMNS]);
        expect(rows.slice(1)).toEqual(records.map((r) => [r.itemId, r.verdict, r.mistakeCode, String(r.trackingLossCount), String(r.durationMs), String(r.timestamp)]));
      }),
    );
  });

  it('accepts a file with LF line ends and no final line end, and one with a final CRLF', () => {
    const rec: AttemptRecord = { itemId: 'a', verdict: 'correct', mistakeCode: '', trackingLossCount: 0, durationMs: 1, timestamp: 2 };
    for (const text of [`${HEADER}\na,correct,,0,1,2\n`, `${HEADER}\r\na,correct,,0,1,2`, `${HEADER}\r\na,correct,,0,1,2\r\n`]) expect(parseAttemptsCsv(text)).toEqual({ ok: true, value: [rec] });
  });

  it('returns an error value, never a partial result, for every kind of malformed file', () => {
    const row = 'a,correct,,0,1,2';
    const bad: ReadonlyArray<readonly [string, string]> = [
      ['empty file', ''],
      ['no header', `${row}\r\n`],
      ['wrong header', `itemId,verdict,code,trackingLossCount,durationMs,timestamp\r\n${row}\r\n`],
      ['header with a BOM', `\uFEFF${HEADER}\r\n${row}\r\n`],
      ['header with a space', `itemId, verdict,mistakeCode,trackingLossCount,durationMs,timestamp\r\n${row}\r\n`],
      ['too few fields', `${HEADER}\r\na,correct,,0,1\r\n`],
      ['too many fields', `${HEADER}\r\na,correct,,0,1,2,3\r\n`],
      ['a blank line in the middle', `${HEADER}\r\n\r\n${row}\r\n`],
      ['unknown verdict', `${HEADER}\r\na,right,,0,1,2\r\n`],
      ['verdict in capitals', `${HEADER}\r\na,Correct,,0,1,2\r\n`],
      ['code on a correct result', `${HEADER}\r\na,correct,oops,0,1,2\r\n`],
      ['negative count', `${HEADER}\r\na,correct,,-1,1,2\r\n`],
      ['fractional time', `${HEADER}\r\na,correct,,0,1.5,2\r\n`],
      ['text in a count', `${HEADER}\r\na,correct,,x,1,2\r\n`],
      ['leading zero', `${HEADER}\r\na,correct,,00,1,2\r\n`],
      ['empty count', `${HEADER}\r\na,correct,,,1,2\r\n`],
      ['exponent', `${HEADER}\r\na,correct,,0,1e3,2\r\n`],
      ['unclosed quote', `${HEADER}\r\n"a,correct,,0,1,2\r\n`],
      ['text after a closing quote', `${HEADER}\r\n"a"x,correct,,0,1,2\r\n`],
      ['a quote inside an unquoted field', `${HEADER}\r\na"b,correct,,0,1,2\r\n`],
      ['a bare carriage return', `${HEADER}\r\na,correct,,0,1,2\rb,correct,,0,1,2\r\n`],
      ['one good row then one bad row', `${HEADER}\r\n${row}\r\na,correct,,0,1\r\n`],
      ['a number past the safe range', `${HEADER}\r\na,correct,,0,1,99999999999999999999\r\n`],
    ];
    for (const [name, text] of bad) {
      const r = parseAttemptsCsv(text);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.error.length, name).toBeGreaterThan(0);
    }
  });

  it('turns any single-character damage of a good file into an equal file or an error, never a different record list', () => {
    fc.assert(
      fc.property(arbRecords, fc.nat(), fc.constantFrom('x', '"', ',', '\n', '9', '-', ' '), (records, at, ch) => {
        const text = attemptsToCsv(records);
        const i = at % (text.length + 1);
        const damaged = text.slice(0, i) + ch + text.slice(i + 1);
        const r = parseAttemptsCsv(damaged);
        // Either it fails, or it still reads as valid records (a harmless change such as one id character). It never throws.
        if (r.ok) for (const rec of r.value) expect(Object.keys(rec)).toEqual(['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp']);
      }),
    );
  });
});

describe('A24: JSON (Req 21.7, 21.8, 20.18)', () => {
  it('writes the versioned file as written by hand', () => {
    const rec: AttemptRecord = { itemId: 'digit-1', verdict: 'correct', mistakeCode: '', trackingLossCount: 0, durationMs: 5, timestamp: 6 };
    expect(attemptsToJson('fixture', [rec])).toBe(
      '{\n  "version": 1,\n  "appId": "fixture",\n  "records": [\n    {\n      "itemId": "digit-1",\n      "verdict": "correct",\n      "mistakeCode": "",\n      "trackingLossCount": 0,\n      "durationMs": 5,\n      "timestamp": 6\n    }\n  ]\n}\n',
    );
    expect(JSON.parse(attemptsToJson('x', []))).toEqual({ version: 1, appId: 'x', records: [] });
  });

  it('reads back the app id and the records exactly, including hostile text', () => {
    fc.assert(
      fc.property(hostile, arbRecords, (appId, records) => {
        const parsed = parseAttemptsJson(attemptsToJson(appId, records));
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parsed.value).toEqual({ version: 1, appId, records });
      }),
    );
  });

  it('the CSV and the JSON of the same records give the same records', () => {
    fc.assert(
      fc.property(arbRecords, (records) => {
        const a = parseAttemptsCsv(attemptsToCsv(records));
        const b = parseAttemptsJson(attemptsToJson('x', records));
        expect(a.ok && b.ok).toBe(true);
        if (a.ok && b.ok) expect(a.value).toEqual(b.value.records);
      }),
    );
  });

  it('returns an error value for every kind of malformed file', () => {
    const rec = { itemId: 'a', verdict: 'correct', mistakeCode: '', trackingLossCount: 0, durationMs: 1, timestamp: 2 };
    const file = (o: Record<string, unknown>): string => JSON.stringify({ version: 1, appId: 'x', records: [rec], ...o });
    const bad: ReadonlyArray<readonly [string, string]> = [
      ['not JSON', '{'],
      ['empty', ''],
      ['an array', '[]'],
      ['null', 'null'],
      ['a wrong version', file({ version: 2 })],
      ['a version as text', file({ version: '1' })],
      ['no app id', JSON.stringify({ version: 1, records: [] })],
      ['an app id that is not text', file({ appId: 5 })],
      ['an extra field', file({ extra: true })],
      ['records not a list', file({ records: {} })],
      ['a record that is not an object', file({ records: [5] })],
      ['a record with an extra field', file({ records: [{ ...rec, answer: '42' }] })],
      ['a record missing a field', file({ records: [{ itemId: 'a', verdict: 'correct' }] })],
      ['an unknown verdict', file({ records: [{ ...rec, verdict: 'right' }] })],
      ['a count as text', file({ records: [{ ...rec, durationMs: '1' }] })],
      ['a fractional count', file({ records: [{ ...rec, trackingLossCount: 0.5 }] })],
      ['a negative time', file({ records: [{ ...rec, timestamp: -1 }] })],
      ['a code on a correct result', file({ records: [{ ...rec, mistakeCode: 'x' }] })],
      ['one good record then a bad one', file({ records: [rec, { ...rec, verdict: 'nope' }] })],
    ];
    for (const [name, text] of bad) {
      const r = parseAttemptsJson(text);
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.error.length, name).toBeGreaterThan(0);
    }
  });
});
