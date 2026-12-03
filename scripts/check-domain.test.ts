// true-skeleton task 7: the Domain_Word rule and the app-to-app rule of the boundary check (P80 to P86), and the real tree (P84).
// The independent reference for the matcher is a plain list of the words and their plurals, not a second copy of its splitting (correctness.md).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allowListMessage, checkAllowList, checkDomain, crossAppImports, crossAppMessage, domainMessage, DOMAIN_ALLOW_LIST, DOMAIN_SCAN_EXTENSIONS, DOMAIN_WORDS, findDomainWords, wordTokens,
} from './check-boundaries.mjs';

const root = join(import.meta.dirname, '..');
/** Every Domain_Word with the two plurals the rule accepts: the reference list. */
const PLAIN = DOMAIN_WORDS.flatMap((w) => [w, `${w}s`, `${w}es`]);
const FILLER = ['counter', 'value', 'item', 'the', 'work', 'step', 'column'];

describe('the constants', () => {
  it('are the lists of design.md, and the allow-list starts empty', () => {
    expect([...DOMAIN_WORDS]).toEqual(['rod', 'bead', 'soroban', 'abacus', 'abaci', 'lane', 'sticker', 'photo', 'xylophone', 'rib', 'tune']);
    expect([...DOMAIN_SCAN_EXTENSIONS]).toEqual(['.ts', '.tsx', '.css', '.json', '.html']);
    expect([...DOMAIN_ALLOW_LIST]).toEqual([]);
  });
});

describe('P80: every Domain_Word, in any case and plural, is found in code, CSS, JSON, HTML and comments, on the right line', () => {
  const caseOf = (w: string, k: 'lower' | 'upper' | 'title'): string => (k === 'lower' ? w : k === 'upper' ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1));
  const KINDS: Readonly<Record<string, { ext: string; line: (word: string, before: string, after: string) => string }>> = {
    code: { ext: '.ts', line: (w, b, a) => `const ${b} = '${w} ${a}';` },
    comment: { ext: '.ts', line: (w, b, a) => `// ${b} ${w}, ${a}` },
    block: { ext: '.tsx', line: (w, b, a) => `/* ${b} (${w}) ${a} */` },
    css: { ext: '.css', line: (w, b, a) => `.${b}-${w}-${a} { color: red; }` },
    json: { ext: '.json', line: (w, b, a) => `  "${b}": "${w}_${a}",` },
    html: { ext: '.html', line: (w, b, a) => `<p class="${b}">${w}</p><!-- ${a} -->` },
  };

  it('finds it with its line number', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...DOMAIN_WORDS), fc.constantFrom('lower', 'upper', 'title') as fc.Arbitrary<'lower' | 'upper' | 'title'>, fc.constantFrom('', 's', 'es'),
        fc.constantFrom(...Object.keys(KINDS)), fc.constantFrom(...FILLER), fc.constantFrom(...FILLER), fc.nat(6), fc.nat(3),
        (word, kase, suffix, kind, before, after, linesBefore, linesAfter) => {
          const k = KINDS[kind]!;
          const text = [...Array.from({ length: linesBefore }, (_, i) => `// ${FILLER[i % FILLER.length]}`), k.line(caseOf(word + suffix, kase), before, after), ...Array.from({ length: linesAfter }, () => '')].join('\n');
          const hits = findDomainWords(`skeleton/shell/file${k.ext}`, text, []);
          expect(hits).toEqual([{ file: `skeleton/shell/file${k.ext}`, line: linesBefore + 1, word }]);
        },
      ),
    );
  });

  it('finds an apostrophe form and a word in the file path (line 0)', () => {
    expect(findDomainWords('skeleton/a.ts', "// Soroban's way", [])).toEqual([{ file: 'skeleton/a.ts', line: 1, word: 'soroban' }]);
    expect(findDomainWords('skeleton/ui/bead.ts', '', [])).toEqual([{ file: 'skeleton/ui/bead.ts', line: 0, word: 'bead' }]);
    expect(findDomainWords('skeleton/ui/stickerRow.css', '', [])).toEqual([{ file: 'skeleton/ui/stickerRow.css', line: 0, word: 'sticker' }]);
  });
});

describe('P81: no hit when the word is part of a longer word', () => {
  it('for any Domain_Word with 1 to 5 letters added before or after', () => {
    const letters = fc.array(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz'), { minLength: 1, maxLength: 5 }).map((a) => a.join(''));
    fc.assert(
      fc.property(fc.constantFrom(...DOMAIN_WORDS), letters, fc.boolean(), (word, extra, atEnd) => {
        const token = atEnd ? word + extra : extra + word;
        // The plurals are the two endings the rule accepts, so they are not "longer words"; nor is a token that happens to be another word on the list.
        fc.pre(!PLAIN.includes(token));
        expect(findDomainWords('skeleton/a.ts', `const x = '${token}'; // ${token}`, [])).toEqual([]);
      }),
    );
  });

  it('for the fixed cases', () => {
    for (const w of ['photograph', 'belane', 'rodent', 'sticky', 'planet', 'product', 'beading', 'abacusesx', 'laneser']) expect(findDomainWords('skeleton/a.ts', w, []), w).toEqual([]);
  });
});

describe('P82: camelCase and snake_case parts are words', () => {
  const TABLE: readonly (readonly [string, string | null])[] = [
    ['renderBead', 'bead'], ['bead_row', 'bead'], ['BEAD', 'bead'], ['laneCount', 'lane'], ['XMLPhoto', 'photo'], ['photo-run', 'photo'],
    ['Planet', null], ['Photograph', null], ['rodent_count', null], ['stickyNote', null],
  ];
  it('matches the table', () => {
    for (const [text, word] of TABLE) expect(findDomainWords('skeleton/a.ts', text, []).map((h) => h.word), text).toEqual(word === null ? [] : [word]);
  });
  it('splits a line into lower-cased parts', () => {
    expect(wordTokens('renderBead(lane_count)\nXMLHttp')).toEqual([
      { word: 'render', line: 1 }, { word: 'bead', line: 1 }, { word: 'lane', line: 1 }, { word: 'count', line: 1 }, { word: 'xml', line: 2 }, { word: 'http', line: 2 },
    ]);
  });
});

describe('P83: the allow-list', () => {
  const text = '// one bead here';
  it('an exact { file, word, reason } entry passes; a different file or word still fails', () => {
    expect(findDomainWords('skeleton/a.ts', text, [{ file: 'skeleton/a.ts', word: 'bead', reason: 'cannot be rephrased' }])).toEqual([]);
    expect(findDomainWords('skeleton/a.ts', text, [{ file: 'skeleton/b.ts', word: 'bead', reason: 'r' }])).toHaveLength(1);
    expect(findDomainWords('skeleton/a.ts', text, [{ file: 'skeleton/a.ts', word: 'rod', reason: 'r' }])).toHaveLength(1);
    // An entry with no reason allows nothing.
    expect(findDomainWords('skeleton/a.ts', text, [{ file: 'skeleton/a.ts', word: 'bead', reason: '  ' }])).toHaveLength(1);
  });

  it('for random file and word pairs, an entry allows exactly its own pair', () => {
    const file = fc.constantFrom('skeleton/a.ts', 'skeleton/ui/b.css', 'skeleton/c/d.json');
    fc.assert(
      fc.property(file, fc.constantFrom(...DOMAIN_WORDS), file, fc.constantFrom(...DOMAIN_WORDS), (f, w, ef, ew) => {
        const hits = findDomainWords(f, `// ${w}`, [{ file: ef, word: ew, reason: 'a reason' }]);
        expect(hits.length).toBe(f === ef && w === ew ? 0 : 1);
      }),
    );
  });

  it('reports an entry with no reason, and one that matches nothing', () => {
    const raw = findDomainWords('skeleton/a.ts', text, []);
    expect(checkAllowList([{ file: 'skeleton/a.ts', word: 'bead', reason: 'needed' }], raw)).toEqual([]);
    expect(checkAllowList([{ file: 'skeleton/a.ts', word: 'bead', reason: '' }], raw).map((p) => p.problem)).toEqual(['no reason']);
    expect(checkAllowList([{ file: 'skeleton/a.ts', word: 'bead' }], raw).map((p) => p.problem)).toEqual(['no reason']);
    expect(checkAllowList([{ file: 'skeleton/z.ts', word: 'bead', reason: 'stale' }], raw).map((p) => p.problem)).toEqual(['matches nothing']);
    // The build rule reports the stale entry too.
    const v = checkDomain([{ path: 'skeleton/a.ts', text: '// fine' }], [{ file: 'skeleton/a.ts', word: 'bead', reason: 'stale' }]);
    expect(v.map((x) => x.rule)).toEqual(['domain-allow-list']);
  });
});

describe('P85: an App imports no other App', () => {
  const APPS = ['abacus', 'run', 'alpha', 'beta'];
  const seg = fc.constantFrom('work', 'board', 'play', 'x', 'deep');
  const dirs = fc.array(seg, { maxLength: 3 });
  const name = fc.constantFrom('index', 'view', 'a', 'b');

  it('reports a relative or alias import from apps/a into apps/b exactly when a differs from b', () => {
    fc.assert(
      fc.property(fc.constantFrom(...APPS), dirs, name, fc.constantFrom(...APPS), dirs, name, fc.boolean(), (a, da, fa, b, db, fb, alias) => {
        const from = ['apps', a, ...da, `${fa}.ts`].join('/');
        const target = ['apps', b, ...db, fb].join('/');
        let spec = alias ? `@/${target}` : posix.relative(posix.dirname(from), target);
        if (!alias && !spec.startsWith('.')) spec = `./${spec}`;
        const hits = crossAppImports(from, `import { x } from '${spec}';\n`);
        expect(hits.length, `${from} -> ${spec}`).toBe(a === b ? 0 : 1);
        if (a !== b) expect(hits[0]).toMatchObject({ file: from, line: 1, spec, target });
      }),
    );
  });

  it('lets an App import the Skeleton and packages, and does not check src/', () => {
    fc.assert(
      fc.property(fc.constantFrom(...APPS), dirs, name, (a, da, fa) => {
        const from = ['apps', a, ...da, `${fa}.ts`].join('/');
        const toSkeleton = posix.relative(posix.dirname(from), 'skeleton/index');
        const code = `import { h } from '${toSkeleton}';\nimport fc from 'fast-check';\nimport type { X } from 'vite/client';\n`;
        expect(crossAppImports(from, code)).toEqual([]);
      }),
    );
    expect(crossAppImports('src/main.ts', "import '../apps/abacus/index';\nimport '../apps/run/index';")).toEqual([]);
  });

  it('ignores an import that is only in a comment', () => {
    expect(crossAppImports('apps/run/a.ts', "// import x from '../abacus/b';")).toEqual([]);
  });
});

describe('P86: each message names the file, the line and the word or the import', () => {
  it('for a word, a word in a path, an import and an allow-list entry', () => {
    expect(domainMessage({ file: 'skeleton/x.ts', line: 12, word: 'bead' })).toBe('skeleton/x.ts:12: domain word "bead" (skeleton must not know what a bead is)');
    expect(domainMessage({ file: 'skeleton/bead.ts', line: 0, word: 'bead' })).toBe('skeleton/bead.ts: file path: domain word "bead" (skeleton must not know what a bead is)');
    expect(crossAppMessage({ file: 'apps/run/a.ts', line: 3, spec: '../abacus/b', target: 'apps/abacus/b' })).toBe('apps/run/a.ts:3: imports apps/abacus/b (an app must not import another app)');
    expect(allowListMessage({ entry: { file: 'skeleton/a.ts', word: 'rod' }, problem: 'no reason' })).toContain('skeleton/a.ts');
    const v = checkDomain([{ path: 'skeleton/a/b.css', text: '\n\n.x { } /* lanes */' }, { path: 'apps/run/a.ts', text: "\nimport b from '../abacus/b';" }]);
    expect(v.map((x) => x.detail)).toEqual([
      'skeleton/a/b.css:3: domain word "lane" (skeleton must not know what a lane is)',
      'apps/run/a.ts:2: imports apps/abacus/b (an app must not import another app)',
    ]);
  });

  it('reads only the scanned extensions under skeleton/', () => {
    expect(checkDomain([{ path: 'skeleton/notes.md', text: 'bead' }, { path: 'apps/abacus/a.ts', text: '// bead' }, { path: 'src/main.ts', text: '// bead' }])).toEqual([]);
  });
});

describe('P84: the real tree', () => {
  const walk = (dir: string): string[] =>
    readdirSync(join(root, dir)).flatMap((n) => {
      if (n === 'node_modules' || n.startsWith('.')) return [];
      const rel = `${dir}/${n}`;
      return statSync(join(root, rel)).isDirectory() ? walk(rel) : [rel];
    });

  it('no file under skeleton/, by path or by content, has a Domain_Word', () => {
    const files = walk('skeleton').filter((p) => DOMAIN_SCAN_EXTENSIONS.some((x) => p.endsWith(x)));
    expect(files.length).toBeGreaterThan(200);
    const hits = files.flatMap((p) => findDomainWords(p, readFileSync(join(root, p), 'utf8')));
    expect(hits.map(domainMessage)).toEqual([]);
  });

  it('the allow-list is empty, or every entry has a reason and matches something', () => {
    const raw = walk('skeleton').filter((p) => DOMAIN_SCAN_EXTENSIONS.some((x) => p.endsWith(x))).flatMap((p) => findDomainWords(p, readFileSync(join(root, p), 'utf8'), []));
    expect(checkAllowList(DOMAIN_ALLOW_LIST, raw)).toEqual([]);
    for (const e of DOMAIN_ALLOW_LIST) expect(e.reason.trim(), `${e.file} ${e.word}`).not.toBe('');
  });

  it('no App imports another App', () => {
    const files = walk('apps').filter((p) => /\.(ts|tsx|mjs)$/.test(p));
    expect(files.flatMap((p) => crossAppImports(p, readFileSync(join(root, p), 'utf8')))).toEqual([]);
  });
});
