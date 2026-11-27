// Placeholder: prints lines of code in /skeleton and each /apps/*.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const EXT = /\.(ts|tsx|json|css|mjs)$/;

function count(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) total += count(p);
    else if (EXT.test(name)) total += readFileSync(p, 'utf8').split('\n').length;
  }
  return total;
}

console.log(`skeleton: ${count('skeleton')}`);
if (existsSync('apps')) {
  for (const app of readdirSync('apps')) {
    if (statSync(join('apps', app)).isDirectory()) console.log(`apps/${app}: ${count(join('apps', app))}`);
  }
}
