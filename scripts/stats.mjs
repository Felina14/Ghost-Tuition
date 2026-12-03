// Prints lines of code in /skeleton and in each /apps/*, as a markdown table.
// `node scripts/stats.mjs --write` also refreshes the table in README.md between the
// <!-- stats:start --> and <!-- stats:end --> marker comments.
// `node scripts/stats.mjs --code` prints the code lines instead: non-blank, non-comment lines of the shipped code, tests left out (true-skeleton Req 8.4).
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripComments } from './check-boundaries.mjs';

export const STATS_START = '<!-- stats:start -->';
export const STATS_END = '<!-- stats:end -->';

const EXT = /\.(ts|tsx|json|css|mjs)$/;
const SKIP = new Set(['node_modules', 'dist']);

/** Counts lines in countable files under dir. A trailing newline does not add a line. */
export function count(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) total += count(p);
    else if (EXT.test(name)) {
      const text = readFileSync(p, 'utf8');
      total += text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    }
  }
  return total;
}

/** The shipped code the code count reads: TypeScript and CSS. JSON manifests and the .mjs scripts are data and tooling, not code that ships as written. */
const CODE_EXT = /\.(ts|tsx|css)$/;
/** Test files and test folders, which the code count leaves out. */
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;

/** Non-blank lines of `text` once its comments are blanked (the boundary check's `stripComments`, which keeps strings and line breaks). Pure. */
export function codeLines(text) {
  return stripComments(text).split('\n').filter((l) => l.trim() !== '').length;
}

/** Counts non-blank, non-comment lines of the shipped code under dir: `.ts`, `.tsx` and `.css` files, without test files and `tests/` folders. */
export function countCode(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name === 'tests') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) total += countCode(p);
    else if (CODE_EXT.test(name) && !TEST_FILE.test(name)) total += codeLines(readFileSync(p, 'utf8'));
  }
  return total;
}

/** Rows of { name, lines }: the skeleton first, then each app in name order. `counter` is `count` (all lines) unless given. */
export function collectStats(root = '.', counter = count) {
  const rows = [{ name: 'skeleton', lines: counter(join(root, 'skeleton')) }];
  const apps = join(root, 'apps');
  if (existsSync(apps)) {
    for (const app of readdirSync(apps).sort()) {
      if (statSync(join(apps, app)).isDirectory()) rows.push({ name: `apps/${app}`, lines: counter(join(apps, app)) });
    }
  }
  return rows;
}

export function renderTable(rows) {
  return ['| Folder | Lines |', '|---|---:|', ...rows.map((r) => `| \`${r.name}\` | ${r.lines} |`)].join('\n');
}

/** Replaces the text between the markers. Returns null when a marker is missing or out of order. */
export function updateReadmeText(readme, table) {
  const a = readme.indexOf(STATS_START);
  const b = readme.indexOf(STATS_END);
  if (a < 0 || b < a) return null;
  return `${readme.slice(0, a + STATS_START.length)}\n${table}\n${readme.slice(b)}`;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.argv.includes('--code')) {
    console.log(renderTable(collectStats('.', countCode)).replace('| Folder | Lines |', '| Folder | Code lines |'));
    process.exit(0);
  }
  const table = renderTable(collectStats('.'));
  console.log(table);
  if (process.argv.includes('--write')) {
    const path = fileURLToPath(new URL('../README.md', import.meta.url));
    const next = updateReadmeText(readFileSync(path, 'utf8'), table);
    if (next === null) {
      console.error(`README.md has no ${STATS_START} ... ${STATS_END} markers.`);
      process.exit(1);
    }
    writeFileSync(path, next);
    console.log('README.md line-count table refreshed.');
  }
}
