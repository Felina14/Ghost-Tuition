// Prints lines of code in /skeleton and in each /apps/*, as a markdown table.
// `node scripts/stats.mjs --write` also refreshes the table in README.md between the
// <!-- stats:start --> and <!-- stats:end --> marker comments.
import { readdirSync, readFileSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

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

/** Rows of { name, lines }: the skeleton first, then each app in name order. */
export function collectStats(root = '.') {
  const rows = [{ name: 'skeleton', lines: count(join(root, 'skeleton')) }];
  const apps = join(root, 'apps');
  if (existsSync(apps)) {
    for (const app of readdirSync(apps).sort()) {
      if (statSync(join(apps, app)).isDirectory()) rows.push({ name: `apps/${app}`, lines: count(join(apps, app)) });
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
