import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('voice/events.ts', () => {
  it('contains only type exports and no runtime code', () => {
    const text = readFileSync(new URL('./events.ts', import.meta.url), 'utf8');
    // Strip comments, then split into top-level statements by blank-line-free starts at column 0.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const starts = code.split('\n').filter((l) => /^\S/.test(l));
    const statementStarts = starts.filter((l) => /^(export|import|const|let|var|function|class|enum|declare|type|interface|namespace)\b/.test(l));
    expect(statementStarts.length).toBeGreaterThan(0);
    for (const l of statementStarts) {
      expect(l, 'only `export type` or `export interface` allowed').toMatch(/^export (type|interface) /);
    }
    expect(code).not.toMatch(/\b(import|require)\b/);
    expect(code).not.toMatch(/^export (const|let|var|function|class|enum|default)\b/m);
  });
});
