import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as c from '../constants';

describe('the practice-test constants', () => {
  it('have their values and a rationale comment of at least a sentence each', () => {
    expect(c.MAX_PRACTICE_RECORDS).toBe(1000);
    expect(c.PRACTICE_QUERY).toBe('test=1');
    expect([...c.PRACTICE_CSV_COLUMNS]).toEqual(['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp']);
    expect(c.MAX_TRANSCRIPT_CHARS).toBe(200);
    const lines = readFileSync(new URL('../constants.ts', import.meta.url), 'utf8').split('\n');
    const start = lines.findIndex((l) => l.startsWith('// Practice-test mode'));
    expect(start).toBeGreaterThan(0);
    let count = 0;
    for (let i = start; i < lines.length; i++) {
      const line = lines[i] as string;
      if (!line.startsWith('export const ')) continue;
      count += 1;
      const doc = lines[i - 1] ?? '';
      expect(doc.startsWith('/**') && doc.length > 40, line).toBe(true);
    }
    expect(count).toBe(5);
  });
});
