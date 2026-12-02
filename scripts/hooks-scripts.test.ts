import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileFromEvent, relativeToCwd } from './hook-file.mjs';
import { collectStats, renderTable, STATS_END, STATS_START, updateReadmeText } from './stats.mjs';

const root = new URL('..', import.meta.url).pathname;

describe('stats table and README markers', () => {
  it('renders a markdown table with one row per folder', () => {
    const t = renderTable([{ name: 'skeleton', lines: 12 }, { name: 'apps/x', lines: 3 }]);
    expect(t.split('\n')).toEqual(['| Folder | Lines |', '|---|---:|', '| `skeleton` | 12 |', '| `apps/x` | 3 |']);
  });
  it('lists the skeleton first, then every app folder', () => {
    const rows = collectStats(root);
    expect(rows[0]?.name).toBe('skeleton');
    expect(rows[0]?.lines).toBeGreaterThan(0);
    const apps = readdirSync(`${root}apps`, { withFileTypes: true }).filter((d) => d.isDirectory()).length;
    expect(rows.length).toBe(1 + apps);
  });
  it('replaces only the text between the markers, and is idempotent', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.string(), fc.string(), (before, old, after, table) => {
        fc.pre(![before, old, after].some((s) => s.includes('<!-- stats:')));
        const readme = `${before}${STATS_START}\n${old}\n${STATS_END}${after}`;
        const once = updateReadmeText(readme, table);
        expect(once).toBe(`${before}${STATS_START}\n${table}\n${STATS_END}${after}`);
        expect(updateReadmeText(once as string, table)).toBe(once);
      }),
    );
  });
  it('returns null when a marker is missing or out of order', () => {
    expect(updateReadmeText('no markers', 't')).toBeNull();
    expect(updateReadmeText(`${STATS_END}${STATS_START}`, 't')).toBeNull();
  });
  it('the real README has both markers', () => {
    expect(updateReadmeText(readFileSync(`${root}README.md`, 'utf8'), 't')).not.toBeNull();
  });
});

describe('hook-file', () => {
  it('finds the path in flat and nested events', () => {
    expect(fileFromEvent({ file_path: 'a/b.ts' })).toBe('a/b.ts');
    expect(fileFromEvent({ hook_event_name: 'PostFileSave', event: { filePath: 'c.ts' } })).toBe('c.ts');
    expect(fileFromEvent({ tool_input: { path: 'd.ts' } })).toBe('d.ts');
    expect(fileFromEvent({ cwd: '/x' })).toBeUndefined();
  });
  it('makes absolute paths relative to the working directory', () => {
    expect(relativeToCwd('/w/skeleton/a.ts', '/w')).toBe('skeleton/a.ts');
    expect(relativeToCwd('skeleton/a.ts', '/w')).toBe('skeleton/a.ts');
  });
});
