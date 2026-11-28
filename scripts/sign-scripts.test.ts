import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stripComments } from './check-boundaries.mjs';
import { serializeRecording } from '../skeleton/recorder/serialize';
import type { Recording } from '../skeleton/index';
import { signFrames } from '../apps/sign/tests/signs';
import { main as confusion } from './sign-confusion';
import { folderSource, type FileSource, type Output } from './sign-files';
import { main as releaseCheck } from './sign-release-check';

type Doc = Record<string, any>;
const shipped = readFileSync(new URL('../apps/sign/lesson.json', import.meta.url), 'utf8');
const SIGNS = ['hello', 'yes', 'no', 'good', 'thank-you', 'please', 'sorry', 'eat', 'drink', 'more', 'help', 'friend'];

/** A fake folder: path to text. */
const folder = (files: Record<string, string>): FileSource => ({ read: (p) => files[p] ?? null });
const capture = () => {
  const out: string[] = [];
  const err: string[] = [];
  const io: Output = { out: (t) => void out.push(t), err: (t) => void err.push(t) };
  return { io, out, err };
};

/** A recording of the synthetic sign (a made-up movement, not an ASL sign). */
const take = (seed: number, edge = 0): string => {
  const frames = signFrames({ seed, jitter: 0.01, edge: { x: edge, y: 0, z: 0 } });
  const rec: Recording = { formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: frames.map((f) => ({ t: f.t, ...(f.mode === 'body' ? { pose: f.pose, ...(f.hands ? { hands: f.hands } : {}) } : {}) })) };
  return serializeRecording(rec);
};

/** A lesson in which `ready` signs have 3 takes and are fully reviewed, and the rest are as shipped. */
function lesson(ready: readonly string[], edgeOf: (id: string) => number = () => 0, bad: readonly string[] = []): Record<string, string> {
  const doc = JSON.parse(shipped) as Doc;
  const files: Record<string, string> = {};
  for (const item of doc['items'] as Doc[]) {
    const isAsk = item['target']['kind'] === 'ask';
    const id: string = isAsk ? item['target']['sign'] : item['id'];
    if (!ready.includes(id)) continue;
    const paths = [1, 2, 3].map((n) => `recordings/${id}-take${n}.json`);
    item['recordings'] = paths;
    item['notices'] = [];
    item['citation'] = { source: 'A public ASL dictionary', url: 'https://example.org/entry', variant: 'dictionary form' };
    if (!isAsk) {
      item['target'].status = 'reviewed';
      item['target'].reviewedBy = 'a signer, 2026-11-30';
      paths.forEach((p, n) => (files[p] = bad.includes(p) ? '{ nope' : take(n + 1, edgeOf(id))));
    }
  }
  if (ready.length > 0) delete (doc['levels'] as Doc[]).find((l) => l['id'] === 'conversation')!['unavailable'];
  files['lesson.json'] = JSON.stringify(doc);
  return files;
}

describe('npm run sign:release-check (Req 3.2)', () => {
  it('exits 1 and says that all 12 signs are pending on the lesson as shipped', () => {
    const c = capture();
    expect(releaseCheck([], folderSource('apps/sign'), c.io)).toBe(1);
    const text = c.out.join('\n');
    expect(text).toContain('All 12 signs are pending');
    for (const id of SIGNS) expect(text).toContain(`FAIL  ${id}`);
    expect(text).toContain('The release check failed');
    expect(c.err).toEqual([]);
  });

  it('exits 0 and passes when every sign is ready', () => {
    const c = capture();
    expect(releaseCheck([], folder(lesson(SIGNS)), c.io)).toBe(0);
    expect(c.out.join('\n')).toContain('The release check passed.');
  });

  it('exits 1 naming the sign and the file when one take does not parse, or is missing', () => {
    const c = capture();
    const files = lesson(SIGNS, () => 0, ['recordings/eat-take2.json']);
    delete files['recordings/help-take1.json'];
    expect(releaseCheck([], folder(files), c.io)).toBe(1);
    const text = c.out.join('\n');
    expect(text).toContain('FAIL  eat');
    expect(text).toContain('take does not parse: recordings/eat-take2.json');
    expect(text).toContain('take file not found: recordings/help-take1.json');
    expect(text).not.toContain('FAIL  hello');
  });

  it('exits 1 when the lesson disagrees with itself (a reviewed sign that still shows the badge)', () => {
    const files = lesson(SIGNS);
    const doc = JSON.parse(files['lesson.json'] as string) as Doc;
    doc['items'][0]['notices'] = [{ icon: 'warning', text: 'Not yet reviewed by a signer' }];
    const c = capture();
    expect(releaseCheck([], folder({ ...files, 'lesson.json': JSON.stringify(doc) }), c.io)).toBe(1);
    expect(c.out.join('\n')).toContain('the lesson disagrees with itself');
  });

  it('exits 2 with a message when lesson.json is missing or is not a valid manifest', () => {
    for (const files of [{} as Record<string, string>, { 'lesson.json': '{ nope' }, { 'lesson.json': '{"id":"sign"}' }]) {
      const c = capture();
      expect(releaseCheck([], folder(files), c.io)).toBe(2);
      expect(c.err.length).toBeGreaterThan(0);
      expect(c.out).toEqual([]);
    }
  });

  it('marks nothing as reviewed: the files it was given are not changed, and it writes nothing', () => {
    const files = lesson([]);
    const before = JSON.stringify(files);
    releaseCheck([], folder(files), capture().io);
    expect(JSON.stringify(files)).toBe(before);
  });
});

describe('npm run sign:confusion (Req 14.4)', () => {
  it('says there is nothing to compare, and exits 0, on the lesson as shipped', () => {
    const c = capture();
    expect(confusion([], folderSource('apps/sign'), c.io)).toBe(0);
    const text = c.out.join('\n');
    expect(text).toContain('Nothing to compare');
    expect(text).toContain('Not enough takes (fewer than 3), not compared: ');
    expect(JSON.parse(text.slice(text.indexOf('{')))).toMatchObject({ pairs: [], compared: 0 });
  });

  it('prints the table and then the same report as JSON, and only the JSON with --json', () => {
    const files = lesson(['hello', 'yes', 'no'], (id) => (id === 'no' ? 1.5 : 0));
    const a = capture();
    expect(confusion([], folder(files), a.io)).toBe(0);
    const table = a.out.join('\n');
    expect(table).toMatch(/confusable\s+\d\.\d{3}\s+hello \/ yes/);
    expect(table).toContain('Not enough takes (fewer than 3), not compared: ');
    const json = JSON.parse(table.slice(table.indexOf('\n{\n'))) as { pairs: { a: string; b: string; level: string }[]; compared: number };
    expect(json.pairs.map((p) => `${p.a}/${p.b}:${p.level}`)).toEqual(['hello/yes:confusable']);
    expect(json.compared).toBe(3);
    const b = capture();
    confusion(['--json'], folder(files), b.io);
    expect(b.out).toHaveLength(1);
    expect(JSON.parse(b.out[0] as string)).toEqual(json);
  });

  it('leaves a take that does not parse or is missing out, says so on the error stream, and still exits 0', () => {
    const files = lesson(['hello', 'yes'], () => 0, ['recordings/yes-take1.json']);
    delete files['recordings/hello-take3.json'];
    const c = capture();
    expect(confusion(['--json'], folder(files), c.io)).toBe(0);
    expect(c.err.sort()).toEqual(['hello: take left out, file not found: recordings/hello-take3.json', 'yes: take left out, does not parse: recordings/yes-take1.json']);
    expect(JSON.parse(c.out[0] as string).notEnoughTakes).toEqual(expect.arrayContaining(['hello', 'yes']));
  });

  it('exits 2 with a message when lesson.json is missing', () => {
    const c = capture();
    expect(confusion([], folder({}), c.io)).toBe(2);
    expect(c.err).toEqual(['apps/sign/lesson.json was not found.']);
  });
});

describe('the scripts make no network call and hold no secret', () => {
  const names = ['sign-files.ts', 'sign-release-check.ts', 'sign-confusion.ts', 'run-ts.mjs'];
  it('has no network, socket, process-spawning or environment use, and no key-like text', () => {
    const forbidden = new RegExp(`\\b(fetch|XMLHttpRequest|http|https|net|dgram|child_process|${['Web', 'Socket'].join('')}|process\\.env|AWS_|secret|password|token)\\b`, 'i');
    for (const n of names) {
      const code = stripComments(readFileSync(new URL(`./${n}`, import.meta.url), 'utf8'));
      // The one place a script may import vite is the runner, which only loads the script's own code.
      expect(forbidden.test(code.replace(/from 'vite'/, '').replace(/'node:(fs|path)'/g, '')), n).toBe(false);
    }
  });

  it('has the npm entries', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['sign:release-check']).toBe('node scripts/run-ts.mjs scripts/sign-release-check.ts');
    expect(pkg.scripts['sign:confusion']).toBe('node scripts/run-ts.mjs scripts/sign-confusion.ts');
  });
});
