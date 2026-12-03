// Build output check (lean-skeleton P75, build part; Req 4.5, 4.9): the static site in dist/ holds no relay address, AWS endpoint, relay setting,
// credential pattern or server file. Run by `npm run build` after `vite build`, or with `node scripts/check-dist.mjs`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Text that must never ship: a socket address, an AWS endpoint, the old relay setting, or a credential. */
export const FORBIDDEN = /wss?:\/\/|amazonaws\.com|VITE_VOICE_RELAY_URL|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|aws_secret_access_key|aws_session_token|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
/** File names that only a server would ship. */
export const SERVER_FILE = /(^|\/)(server|relay)(\/|\.m?js$)|Dockerfile$|\.pem$|\.key$/i;

/** Every file under `dir`, as `/`-separated paths relative to it, with its size in bytes. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push({ path: relative(dir, full).split(sep).join('/'), size: statSync(full).size });
    }
  };
  walk(dir);
  return out;
}

/** Problems in the given files ({ path, text }): a forbidden text or a server file. Pure. */
export function checkOutput(files) {
  const problems = [];
  for (const { path, text } of files) {
    if (SERVER_FILE.test(path)) problems.push(`${path}: server file`);
    const m = FORBIDDEN.exec(text);
    if (m) problems.push(`${path}: ${m[0]}`);
  }
  return problems;
}

/** Checks the real dist/ folder. Returns { files, bytes, problems }. */
export function checkDist(dist) {
  if (!existsSync(dist)) return { files: 0, bytes: 0, problems: ['dist/ does not exist: run vite build first'] };
  const list = listFiles(dist);
  const texts = list.map((f) => ({ path: f.path, text: readFileSync(join(dist, f.path), 'latin1') }));
  return { files: list.length, bytes: list.reduce((s, f) => s + f.size, 0), problems: checkOutput(texts) };
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const dist = fileURLToPath(new URL('../dist', import.meta.url));
  const r = checkDist(dist);
  for (const p of r.problems) console.error(p);
  if (r.problems.length > 0) {
    console.error(`\nBuild output check failed: ${r.problems.length} problem(s).`);
    process.exit(1);
  }
  console.log(`Build output check passed: ${r.files} files, ${r.bytes} bytes.`);
}
