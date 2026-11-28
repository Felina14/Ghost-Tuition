import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { checkSignManifest } from './check-sign-lessons.mjs';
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

describe('sign lesson check', () => {
  const good = { id: 'hello', recording: 'recordings/hello.json', citation: { source: 'Signing Savvy', url: 'https://example.org/hello', variant: 'standard' } };
  const exists = (p: string) => p === 'recordings/hello.json';
  it('accepts a signed-off item', () => {
    expect(checkSignManifest({ items: [good] }, exists)).toEqual({ errors: [], warnings: [] });
  });
  it('reports a missing citation, entry reference and recording', () => {
    const { errors } = checkSignManifest({ items: [{ id: 'a' }, { id: 'b', recording: 'nope.json', citation: { source: 'D' } }] }, exists);
    expect(errors).toEqual([
      'a: no source citation',
      'a: no reference recording',
      'b: citation has no entry URL or reference (url)',
      'b: recording "nope.json" does not exist',
    ]);
  });
  it('warns, without failing, when the variant is not named', () => {
    const r = checkSignManifest({ items: [{ ...good, citation: { source: 'D', url: 'u' } }] }, exists);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toHaveLength(1);
  });
  it('reports one error per missing part for any number of bare items', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20 }), (n) => {
        const items = Array.from({ length: n }, (_, i) => ({ id: `s${i}` }));
        expect(checkSignManifest({ items }, exists).errors).toHaveLength(2 * n);
      }),
    );
  });
  it('accepts a list of takes, and reports an empty list and a missing take', () => {
    const { recording: _one, ...rest } = good;
    expect(checkSignManifest({ items: [{ ...rest, recordings: ['recordings/hello.json'] }] }, exists)).toEqual({ errors: [], warnings: [] });
    expect(checkSignManifest({ items: [{ ...rest, recordings: [] }] }, exists).errors).toEqual(['hello: no reference recording']);
    expect(checkSignManifest({ items: [{ ...rest, recordings: ['recordings/hello.json', 'recordings/gone.json'] }] }, exists).errors).toEqual(['hello: recording "recordings/gone.json" does not exist']);
  });
  it('rejects a manifest with no items array', () => {
    expect(checkSignManifest({}, exists).errors).toHaveLength(1);
  });
});
