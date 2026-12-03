// Boundary check (skeleton-boundary.md, design.md "Public API boundary"). Fails the build when an
// App reaches past the Skeleton's public entry, or the Skeleton reaches into Apps, the planning
// folder, AWS or an App by name. Run with `node scripts/check-boundaries.mjs`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST = /\.test\.[cm]?[jt]sx?$/;

/** Replaces comments with spaces, keeping newlines and string contents, so offsets and lines survive. */
export function stripComments(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') (out += ' '), i++;
    } else if (c === '/' && n === '*') {
      out += '  ';
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) (out += text[i] === '\n' ? '\n' : ' '), i++;
      if (i < text.length) (out += '  '), (i += 2);
    } else if (c === "'" || c === '"' || c === '`') {
      const quote = c;
      out += c;
      i++;
      while (i < text.length && text[i] !== quote) {
        if (text[i] === '\\') (out += text[i]), i++;
        if (i < text.length) (out += text[i]), i++;
        if (quote !== '`' && text[i] === '\n') break;
      }
      if (i < text.length) (out += text[i]), i++;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** Import specifiers with their line numbers and whether the statement is `import type`: static, side-effect, re-export, dynamic and require. */
export function importsOf(code) {
  const found = [];
  const re = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])(.*?)\1|\bimport\s*(['"])(.*?)\3|\bimport\s*\(\s*(['"])(.*?)\5\s*\)|\brequire\s*\(\s*(['"])(.*?)\7\s*\)/g;
  for (const m of code.matchAll(re)) {
    const spec = m[2] ?? m[4] ?? m[6] ?? m[8];
    if (spec !== undefined) found.push({ spec, line: lineOf(code, m.index), typeOnly: /^(import|export)\s+type\b/.test(m[0]) });
  }
  return found;
}

function stringLiterals(code) {
  const out = [];
  for (const m of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) out.push({ value: m[2], line: lineOf(code, m.index) });
  return out;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (p) => p.split(sep).join('/');

const isServer = (s) => /(^|\/)server(\/|$)/.test(s);
const isDeepSkeleton = (s) => /(^|\/)skeleton\/(?!index(\.[a-z]+)?$)[^/]/.test(s);

const APP_TOKENS = [
  ['app-getUserMedia', /\bgetUserMedia\b/],
  ['app-mediaDevices', /\bnavigator\s*\.\s*mediaDevices\b/],
  ['app-audio', /\b(?:webkit)?AudioContext\b/],
  ['app-websocket', /\bWebSocket\b/],
  // Pointer, canvas and recorder access belongs to the Skeleton: an App gets strokes only through the public API (Req 1.8).
  ['app-pointer-event', /\bPointerEvent\b/],
  ['app-pointer-listener', /\baddEventListener\s*\(\s*(['"`])pointer\w*\1/],
  ['app-canvas-context', /\bgetContext\s*\(/],
  ['app-media-recorder', /\bMediaRecorder\b/],
];

/**
 * Checks files (apps, skeleton and server/src). `files` is [{ path, text }] with repo-relative paths using `/`. `appIds` are the
 * App ids (and folder names) found in apps/<name>/lesson.json. Returns [{ file, line, rule, detail }].
 * Test files are exempt from the AWS_ and App-id string rules only.
 */
export function checkFiles(files, appIds = [], appNames = []) {
  const violations = [];
  const add = (file, line, rule, detail) => violations.push({ file, line, rule, detail });

  for (const { path, text } of files) {
    if (!CODE.test(path)) continue;
    const code = stripComments(text);
    const inApps = path.startsWith('apps/');
    const inSkeleton = path.startsWith('skeleton/');
    // The host entry in src/ is part of the client bundle, so it is held to the same no-AWS rule as the Skeleton.
    const inClient = inSkeleton || path.startsWith('src/');
    const isTest = TEST.test(path);
    const inServer = path.startsWith('server/src/') && !isTest;

    if (inApps) {
      for (const { spec, line } of importsOf(code)) {
        if (isDeepSkeleton(spec)) add(path, line, 'app-skeleton-deep-import', spec);
        if (/^@mediapipe\//.test(spec)) add(path, line, 'app-mediapipe', spec);
        if (isServer(spec)) add(path, line, 'app-server-import', spec);
      }
      for (const [rule, re] of APP_TOKENS) {
        // The cutter reads and draws photo pixels on private canvases (lean-skeleton): it is the one place in an App that may use a 2D canvas context.
        if (rule === 'app-canvas-context' && path.startsWith('apps/run/cutout/')) continue;
        for (const m of code.matchAll(new RegExp(re.source, 'g'))) add(path, lineOf(code, m.index), rule, m[0]);
      }
    }

    if (inServer) {
      // The relay shares only the voice event type definitions with the browser code (Req 21.11).
      for (const { spec, line, typeOnly } of importsOf(code)) {
        if (/(^|\/)skeleton\//.test(spec) && !(typeOnly && /skeleton\/voice\/events$/.test(spec))) add(path, line, 'server-skeleton-import', spec);
        if (/(^|\/)(apps|_planning)\//.test(spec)) add(path, line, 'server-apps-import', spec);
      }
    }

    if (inClient) {
      for (const { spec, line } of importsOf(code)) {
        if (/^@aws-sdk(\/|$)/.test(spec)) add(path, line, 'skeleton-aws-sdk', spec);
      }
      if (!isTest) for (const m of code.matchAll(/AWS_/g)) add(path, lineOf(code, m.index), 'skeleton-aws-string', 'AWS_');
    }

    // Practice-test mode keeps its log in memory and sends nothing anywhere (practice-test Req 21.9): no browser storage, no network, no socket.
    if (path.startsWith('skeleton/practice/') && !isTest) {
      for (const m of code.matchAll(/\b(?:localStorage|sessionStorage|indexedDB|XMLHttpRequest|WebSocket|sendBeacon)\b|\bfetch\s*\(|document\s*\.\s*cookie\b/g)) add(path, lineOf(code, m.index), 'practice-storage-or-network', m[0]);
    }

    if (inSkeleton) {
      for (const { spec, line } of importsOf(code)) {
        if (/(^|\/)apps\//.test(spec) && path !== 'skeleton/shell/discovery.ts') add(path, line, 'skeleton-apps-import', spec);
        if (/(^|\/)_planning\//.test(spec)) add(path, line, 'skeleton-planning-import', spec);
        if (isServer(spec)) add(path, line, 'skeleton-server-import', spec);
      }
      if (!isTest) {
        for (const { value, line } of stringLiterals(code)) {
          for (const id of appIds) {
            if (value === id || new RegExp(`(^|/)apps/${escape(id)}(/|$)`).test(value)) add(path, line, 'skeleton-app-id', id);
          }
        }
        // An App's display name (its lesson.json `title`) never appears in Skeleton code; comments may name the spec they come from.
        for (const name of appNames) {
          const re = new RegExp(`\\b${escape(name).replace(/\s+/g, '\\s+')}\\b`, 'gi');
          for (const m of code.matchAll(re)) add(path, lineOf(code, m.index), 'skeleton-app-name', name);
        }
      }
      if (path === 'skeleton/index.ts' || path.startsWith('skeleton/types/')) {
        for (const m of code.matchAll(/(?<![\w$'"`])any(?![\w$'"`])/g)) {
          const before = code.slice(Math.max(0, m.index - 1), m.index);
          if (before !== "'" && before !== '"') add(path, lineOf(code, m.index), 'skeleton-any', 'any');
        }
      }
    }
  }
  return violations;
}

/** Reads App ids from apps/<name>/lesson.json (the `id` field) and App folder names. */
export function readAppIds(root) {
  const ids = new Set();
  const apps = join(root, 'apps');
  if (!existsSync(apps)) return [];
  for (const name of readdirSync(apps)) {
    const dir = join(apps, name);
    if (!statSync(dir).isDirectory()) continue;
    ids.add(name);
    const manifest = join(dir, 'lesson.json');
    if (existsSync(manifest)) {
      try {
        const id = JSON.parse(readFileSync(manifest, 'utf8')).id;
        if (typeof id === 'string' && id.length > 0) ids.add(id);
      } catch {
        // A broken manifest is the Manifest_Parser's job to report.
      }
    }
  }
  return [...ids];
}

function walk(root, dir, out) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(root, full, out);
    else if (CODE.test(name)) out.push({ path: norm(relative(root, full)), text: readFileSync(full, 'utf8') });
  }
}

/** Reads the App titles (the `title` field of apps/<name>/lesson.json), the names a learner sees. */
export function readAppNames(root) {
  const names = new Set();
  const apps = join(root, 'apps');
  if (!existsSync(apps)) return [];
  for (const name of readdirSync(apps)) {
    const manifest = join(apps, name, 'lesson.json');
    if (!existsSync(manifest)) continue;
    try {
      const title = JSON.parse(readFileSync(manifest, 'utf8')).title;
      if (typeof title === 'string' && title.trim().length > 0) names.add(title.trim());
    } catch {
      // A broken manifest is the Manifest_Parser's job to report.
    }
  }
  return [...names];
}

/** Checks the real repository under `root`: apps, skeleton, the host entry in src, and the relay in server/src. */
export function checkRepo(root) {
  const files = [];
  walk(root, join(root, 'apps'), files);
  walk(root, join(root, 'skeleton'), files);
  walk(root, join(root, 'src'), files);
  walk(root, join(root, 'server', 'src'), files);
  return checkFiles(files, readAppIds(root), readAppNames(root));
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const violations = checkRepo(root);
  for (const v of violations) console.error(`${v.file}:${v.line}: ${v.rule}: ${v.detail}`);
  if (violations.length > 0) {
    console.error(`\nBoundary check failed: ${violations.length} violation(s). See .kiro/steering/skeleton-boundary.md.`);
    process.exit(1);
  }
  console.log('Boundary check passed.');
}
