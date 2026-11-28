// Runs a TypeScript script from the command line with Vite's module loader, so the script can import the App's and the Skeleton's code as it is
// (extensionless imports and all) without a build step or an extra tool. Usage: node scripts/run-ts.mjs <script.ts> [args...]
// The script exports `main(args)`, which returns the exit code. It reads files and prints; it makes no network call.
import { resolve } from 'node:path';
import { createServer } from 'vite';

const [file, ...args] = process.argv.slice(2);
if (!file) {
  console.error('Usage: node scripts/run-ts.mjs <script.ts> [args...]');
  process.exit(2);
}
const server = await createServer({ configFile: false, logLevel: 'silent', appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } });
try {
  const mod = await server.ssrLoadModule(resolve(file));
  process.exitCode = typeof mod.main === 'function' ? await mod.main(args) : 2;
} finally {
  await server.close();
}
