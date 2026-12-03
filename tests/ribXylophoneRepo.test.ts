// P122 and P123 (rib-xylophone task 5): the Skeleton stays clean of the example, every new public export has a user, the docs say what they must and no more,
// and nothing is left over from the scaffold or the work.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findDomainWords } from '../scripts/check-boundaries.mjs';

const root = join(import.meta.dirname, '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const SKIP = new Set(['node_modules', 'dist', '.git']);
const walk = (rel: string, keep: (name: string) => boolean = () => true): string[] => {
  if (!existsSync(join(root, rel))) return [];
  return readdirSync(join(root, rel)).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const r = `${rel}/${n}`;
    return statSync(join(root, r)).isDirectory() ? walk(r, keep) : keep(n) ? [r] : [];
  });
};
const lesson = JSON.parse(read('examples/rib-xylophone/lesson.json')) as { id: string; title: string };

describe('P122: the Skeleton does not know the example', () => {
  const files = walk('skeleton');

  it('has no xylophone, rib or tune (whole words, any case, plurals), no example id and no example title in any file under skeleton/, tests and paths included', () => {
    expect(files.length).toBeGreaterThan(100);
    const hits: string[] = [];
    for (const f of files) {
      const text = read(f);
      for (const h of findDomainWords(f, text, [])) if (['xylophone', 'rib', 'tune'].includes(h.word)) hits.push(`${f}:${h.line} ${h.word}`);
      for (const needle of [lesson.id, lesson.title]) if (text.toLowerCase().includes(needle.toLowerCase())) hits.push(`${f} names "${needle}"`);
    }
    expect(hits).toEqual([]);
  });

  it('has no bar, note-number or pitch-table idea in the additions: the new generic names are about tones, poses and primary actions only', () => {
    const added = [read('skeleton/sound/output.ts'), read('skeleton/stage/art.ts'), read('skeleton/shell/examples.ts')].join('\n');
    for (const word of ['BAR_', 'PENTATONIC', 'ribcage', 'xylo', 'melody']) expect(added, word).not.toContain(word);
  });

  it('exports each new public name, lists it in publicApi.test.ts, and has a user of it outside the Skeleton', () => {
    const NEW = ['LOOK_RESPONSE_MS', 'TONE_DUR_MAX_MS', 'TONE_FREQ_MAX_HZ', 'TONE_FREQ_MIN_HZ'];
    const index = read('skeleton/index.ts');
    const listed = read('skeleton/publicApi.test.ts');
    const users = [...walk('examples', (n) => n.endsWith('.ts')), ...walk('apps', (n) => n.endsWith('.ts'))].map((f) => read(f));
    for (const name of NEW) {
      expect(index, name).toMatch(new RegExp(`\\b${name}\\b`));
      expect(listed, name).toContain(`'${name}'`);
      expect(users.some((t) => new RegExp(`\\b${name}\\b`).test(t)), `${name} has a user`).toBe(true);
    }
  });
});

describe('P122: nothing is left over', () => {
  const example = walk('examples/rib-xylophone');

  it('has no scaffold counting example, no TODO line and no template placeholder in the example', () => {
    const code = example.filter((f) => /\.(ts|css|json)$/.test(f) && !f.endsWith('.test.ts')); // a test may use any event type as a sample of "another event"
    for (const f of code) {
      const text = read(f);
      expect(text, f).not.toMatch(/\bTODO\b/);
      expect(text, f).not.toMatch(/\bMIN_VALUE\b|\bMAX_VALUE\b|bones-work-sample|'answered'/);
    }
    expect(read('examples/rib-xylophone/work/index.ts')).not.toContain('JSON.stringify(state.committed)');
  });

  it('has none of the lesson.json fields that task 2 removed', () => {
    const doc = JSON.parse(read('examples/rib-xylophone/lesson.json')) as Record<string, unknown> & { items: Record<string, unknown>[] };
    expect(doc['keyHints']).toBeUndefined();
    expect(doc['lessonNotes']).toBeUndefined();
    for (const item of doc.items) expect(item['demo']).toBeUndefined();
  });

  it('is the set of files an example is, and no temporary file or folder is in the repository', () => {
    expect(example.filter((f) => !f.endsWith('.test.ts')).sort()).toEqual([
      'examples/rib-xylophone/checker.ts',
      'examples/rib-xylophone/constants.ts',
      'examples/rib-xylophone/demonstration.ts',
      'examples/rib-xylophone/index.ts',
      'examples/rib-xylophone/lesson.json',
      'examples/rib-xylophone/theme.css',
      'examples/rib-xylophone/work/board.css',
      'examples/rib-xylophone/work/board.ts',
      'examples/rib-xylophone/work/index.ts',
      'examples/rib-xylophone/work/layout.ts',
    ]);
    const strays = [...readdirSync(root).filter((n) => /^\.scaffold|tmp|\.bak$|\.orig$/i.test(n) && !SKIP.has(n)), ...walk('examples').filter((f) => /\.(bak|orig|tmp|log)$/.test(f)), ...walk('skeleton').filter((f) => /\.(bak|orig|tmp)$/.test(f))];
    expect(strays).toEqual([]);
  });
});

describe('P123: the docs', () => {
  const examplesReadme = read('examples/README.md');
  const readme = read('README.md');
  const table = (readme.split('## The two apps')[1] ?? '').split('##')[0] as string;

  it('examples/README.md names ?examples=1, off by default, the three own parts and the Skeleton additions', () => {
    expect(examplesReadme).toContain('?examples=1');
    expect(examplesReadme).toMatch(/off by default/i);
    for (const part of ['lesson.json', 'checker.ts', 'work/']) expect(examplesReadme, part).toContain(part);
    for (const added of ['replay-demo', 'WorkHost.tone', 'mistakePose', 'infoSheet', 'scaffold-app.mjs examples/']) expect(examplesReadme, added).toContain(added);
    expect(examplesReadme).toMatch(/two application folders/);
  });

  it('the main README mentions ?examples=1 in its Examples line and in the For judges table, links to the examples README, and its app table has exactly the two apps', () => {
    expect(readme.split('\n').filter((l) => l.includes('?examples=1'))).toHaveLength(2);
    expect(readme).toContain('examples/README.md');
    const rows = table.split('\n').filter((l) => l.startsWith('|') && !/^\|\s*(App|---)/.test(l));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Phantom Abacus');
    expect(rows[1]).toContain('Photo Run');
    expect(table).not.toMatch(/Rib Xylophone/i);
    expect(readme).toMatch(/one skeleton, two apps/);
  });

  it('structure.md mentions examples/ once in its folder tree, as a folder that is not an app', () => {
    const structure = read('.kiro/steering/structure.md');
    const line = structure.split('\n').filter((l) => l.startsWith('├── examples/'));
    expect(line).toHaveLength(1);
    expect(line[0]).toMatch(/not apps/);
    expect(structure).toContain('`apps/*` and `examples/*` → `skeleton` public API');
  });

  it('does not say the example is part of the product', () => {
    for (const text of [read('.kiro/steering/product.md'), readme]) expect(text).not.toMatch(/three apps/i);
  });
});
