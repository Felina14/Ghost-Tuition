// Boundary check (skeleton-boundary.md, design.md "Public API boundary"). Fails the build when an
// App reaches past the Skeleton's public entry, or the Skeleton reaches into Apps, the planning
// folder, AWS or an App by name. Run with `node scripts/check-boundaries.mjs`.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const TEST = /\.test\.[cm]?[jt]sx?$/;

/**
 * App folders and files that may use a 2D canvas context, because they draw pixels of their own: Photo Run's cutter, still-image picker and playfield, and the
 * abacus's board drawing, bone hand and touch surface (true-skeleton task 4).
 */
const CANVAS_OWNERS = ['apps/run/cutout/', 'apps/run/stillImage/', 'apps/run/play/playfield.ts', 'apps/abacus/board/', 'apps/abacus/demo/handOverlay.ts', 'apps/abacus/strokes/'];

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

/** The folders whose code is an app: `apps/<name>` and `examples/<name>`. An example is held to every rule an app is (rib-xylophone Req 2.1). */
const APP_FOLDERS = ['apps', 'examples'];

/** The app or example folder a repo-relative path is in (`apps/<name>` or `examples/<name>`), or null. */
export const appRootOf = (p) => /^(apps|examples)\/[^/]+(?=\/)/.exec(p)?.[0] ?? null;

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
 * Checks files (apps, skeleton and the host entry in src). `files` is [{ path, text }] with repo-relative paths using `/`. `appIds` are the
 * App ids (and folder names) found in apps/<name>/lesson.json. Returns [{ file, line, rule, detail }].
 * Test files are exempt from the AWS_ and App-id string rules only.
 */
export function checkFiles(files, appIds = [], appNames = []) {
  const violations = [];
  const add = (file, line, rule, detail) => violations.push({ file, line, rule, detail });

  for (const { path, text } of files) {
    if (!CODE.test(path)) continue;
    const code = stripComments(text);
    const inApps = /^(apps|examples)\//.test(path);
    const inSkeleton = path.startsWith('skeleton/');
    // The host entry in src/ is part of the client bundle, so it is held to the same no-AWS rule as the Skeleton.
    const inClient = inSkeleton || path.startsWith('src/');
    const isTest = TEST.test(path);

    if (inApps) {
      for (const { spec, line } of importsOf(code)) {
        if (isDeepSkeleton(spec)) add(path, line, 'app-skeleton-deep-import', spec);
      }
      for (const [rule, re] of APP_TOKENS) {
        // Photo Run reads and draws pixels on its own canvases: the cutter, the still-image picker and the playfield (true-skeleton 3.1 to 3.3) are the places in an App that may use a 2D canvas context.
        if (rule === 'app-canvas-context' && CANVAS_OWNERS.some((p) => path.startsWith(p))) continue;
        for (const m of code.matchAll(new RegExp(re.source, 'g'))) add(path, lineOf(code, m.index), rule, m[0]);
      }
    }

    if (inClient) {
      for (const { spec, line } of importsOf(code)) {
        // The Skeleton has no MediaPipe: an App that needs a model loads it itself (true-skeleton 3.4, 3.7).
        if (inSkeleton && /^@mediapipe\//.test(spec)) add(path, line, 'skeleton-mediapipe', spec);
        if (/^@aws-sdk(\/|$)/.test(spec)) add(path, line, 'skeleton-aws-sdk', spec);
      }
      if (!isTest) for (const m of code.matchAll(/AWS_/g)) add(path, lineOf(code, m.index), 'skeleton-aws-string', 'AWS_');
    }

    // Practice-test mode keeps its log in memory and sends nothing anywhere (practice-test Req 21.9): no browser storage, no network, no socket. It is the abacus's own.
    if (path.startsWith('apps/abacus/practice/') && !isTest) {
      for (const m of code.matchAll(/\b(?:localStorage|sessionStorage|indexedDB|XMLHttpRequest|WebSocket|sendBeacon)\b|\bfetch\s*\(|document\s*\.\s*cookie\b/g)) add(path, lineOf(code, m.index), 'practice-storage-or-network', m[0]);
    }

    if (inSkeleton) {
      for (const { spec, line } of importsOf(code)) {
        if (/(^|\/)(apps|examples)\//.test(spec) && path !== 'skeleton/shell/discovery.ts') add(path, line, 'skeleton-apps-import', spec);
        if (/(^|\/)_planning\//.test(spec)) add(path, line, 'skeleton-planning-import', spec);
      }
      if (!isTest) {
        for (const { value, line } of stringLiterals(code)) {
          for (const id of appIds) {
            if (value === id || new RegExp(`(^|/)(apps|examples)/${escape(id)}(/|$)`).test(value)) add(path, line, 'skeleton-app-id', id);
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

// ---- The Domain_Word rule and the app-to-app rule (true-skeleton Req 5) ----

/**
 * The words the Skeleton must not know (true-skeleton requirements.md, Domain_Word; design.md "Boundary check"): the seven words of Felina's rule as they appear in
 * the two apps (a rod, a bead, the soroban and the abacus; a lane, a sticker and a photo) plus the Latin plural `abaci`. The plurals `s` and `es` are added by the
 * matcher, not listed. The last three (`xylophone`, `rib`, `tune`) keep the example app's knowledge out of the Skeleton (rib-xylophone Req 2.4). This is the Domain_Word list of the spec's requirements and design, which leave out "sum": it is also an ordinary word for a total.
 */
export const DOMAIN_WORDS = ['rod', 'bead', 'soroban', 'abacus', 'abaci', 'lane', 'sticker', 'photo', 'xylophone', 'rib', 'tune'];

/** The files the Domain_Word rule reads (Req 5.2): code, styles, manifests and the host page, tests included. Markdown is not shipped code, so it is not read. */
export const DOMAIN_SCAN_EXTENSIONS = ['.ts', '.tsx', '.css', '.json', '.html'];

/**
 * Domain_Word occurrences in `/skeleton` that truly cannot be rephrased, each `{ file, word, reason }` (Req 5.3, 5.4). It starts empty and stays empty unless a
 * case cannot be rephrased; an entry with no reason, or one that matches nothing, fails the check (design.md Decision 13).
 */
export const DOMAIN_ALLOW_LIST = [];

/**
 * The lower-cased word tokens of `text`, each with its 1-based line. A line is split on every character that is not a letter, on a lower-to-upper case change
 * (`renderBead` gives `render`, `bead`) and before the last capital of a run of capitals followed by a lower-case letter (`XMLBead` gives `xml`, `bead`).
 */
export function wordTokens(text) {
  const out = [];
  const lines = String(text).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const spaced = lines[i].replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
    for (const part of spaced.split(/[^A-Za-z]+/)) if (part !== '') out.push({ word: part.toLowerCase(), line: i + 1 });
  }
  return out;
}

/** The Domain_Word a token is, with its plural `s` or `es`, or null. */
function domainWordOf(token) {
  for (const w of DOMAIN_WORDS) if (token === w || token === `${w}s` || token === `${w}es`) return w;
  return null;
}

/** Every Domain_Word in a file's path (line 0) and text, before the allow-list: [{ file, line, word }]. */
function rawDomainWords(path, text) {
  const hits = [];
  for (const { word } of wordTokens(path)) {
    const w = domainWordOf(word);
    if (w !== null) hits.push({ file: path, line: 0, word: w });
  }
  for (const { word, line } of wordTokens(text)) {
    const w = domainWordOf(word);
    if (w !== null) hits.push({ file: path, line, word: w });
  }
  return hits;
}

const allowed = (allow, hit) => allow.some((e) => e && e.file === hit.file && e.word === hit.word && typeof e.reason === 'string' && e.reason.trim() !== '');

/**
 * The Domain_Words in one file, comments and file path included (Req 5.1, 5.8), after the allow-list: [{ file, line, word }]. `line` is 0 for a word in the path.
 * Whole words only, any case, with the plurals `s` and `es`; camelCase and snake_case parts are words. Pure.
 */
export function findDomainWords(path, text, allow = DOMAIN_ALLOW_LIST) {
  return rawDomainWords(path, text).filter((h) => !allowed(allow, h));
}

/**
 * Problems with the allow-list (Req 5.3, 5.4): each entry with no written reason, and each entry that matches none of `raw` (the findings before the
 * allow-list). Returns [{ entry, problem }] with `problem` `'no reason'` or `'matches nothing'`. Pure.
 */
export function checkAllowList(allow, raw) {
  const out = [];
  for (const entry of allow) {
    if (!entry || typeof entry.reason !== 'string' || entry.reason.trim() === '') out.push({ entry, problem: 'no reason' });
    else if (!raw.some((h) => h.file === entry.file && h.word === entry.word)) out.push({ entry, problem: 'matches nothing' });
  }
  return out;
}

/** The App or example folder a repo-relative path is in (`apps/<name>/...` or `examples/<name>/...`), or null. */
const appOf = (p) => appRootOf(p);

/**
 * Imports from one App into another (Req 5.5): [{ file, line, spec, target }], where `target` is the imported path from `apps/` on. A relative specifier is
 * resolved against the importing file with POSIX joining; any other specifier that names `apps/<b>/` (an alias or an absolute path) is read the same way. An
 * import of the Skeleton, of a package or of the same App passes, and only files in `apps/` are checked (the host entry in `src/` starts the shell). Pure.
 */
export function crossAppImports(path, text) {
  const from = appOf(path);
  if (from === null) return [];
  const out = [];
  for (const { spec, line } of importsOf(stripComments(text))) {
    let target = null;
    if (spec.startsWith('./') || spec.startsWith('../')) {
      const resolved = posix.normalize(posix.join(posix.dirname(path), spec));
      if (/^(apps|examples)\//.test(resolved)) target = resolved;
    } else {
      const m = /(?:^|\/)((?:apps|examples)\/[^/]+(?:\/.*)?)$/.exec(spec);
      if (m) target = m[1];
    }
    if (target === null) continue;
    const to = appOf(`${target}/`);
    if (to !== null && to !== from) out.push({ file: path, line, spec, target });
  }
  return out;
}

/** The message for a Domain_Word finding (Req 5.10): the file, the line (or "path") and the word. */
export function domainMessage(hit) {
  const where = hit.line === 0 ? `${hit.file}: file path` : `${hit.file}:${hit.line}`;
  return `${where}: domain word "${hit.word}" (skeleton must not know what a ${hit.word} is)`;
}

/** The message for an import from one App into another (Req 5.10): the file, the line and the import. */
export function crossAppMessage(hit) {
  return `${hit.file}:${hit.line}: imports ${hit.target} (an app must not import another app)`;
}

/** The message for an allow-list problem: the entry's file and word, and what is wrong with it. */
export function allowListMessage(p) {
  const e = p.entry ?? {};
  return `${e.file ?? '?'}: allow-list entry for "${e.word ?? '?'}" ${p.problem === 'no reason' ? 'has no written reason' : 'matches nothing (remove it)'}`;
}

/**
 * The Domain_Word rule, the allow-list check and the app-to-app rule over a file set (repo-relative paths with `/`). Returns violations in the same shape as
 * `checkFiles`, with the full message in `detail`. Only files under `skeleton/` with a scanned extension are read for Domain_Words.
 */
export function checkDomain(files, allow = DOMAIN_ALLOW_LIST) {
  const violations = [];
  const raw = [];
  for (const { path, text } of files) {
    if (path.startsWith('skeleton/') && DOMAIN_SCAN_EXTENSIONS.some((x) => path.endsWith(x))) {
      const hits = rawDomainWords(path, text);
      raw.push(...hits);
      for (const h of hits.filter((x) => !allowed(allow, x))) violations.push({ file: h.file, line: h.line, rule: 'skeleton-domain-word', detail: domainMessage(h) });
    }
    if (/^(apps|examples)\//.test(path) && CODE.test(path)) {
      for (const h of crossAppImports(path, text)) violations.push({ file: h.file, line: h.line, rule: 'app-cross-import', detail: crossAppMessage(h) });
    }
  }
  for (const p of checkAllowList(allow, raw)) violations.push({ file: p.entry?.file ?? '?', line: 0, rule: 'domain-allow-list', detail: allowListMessage(p) });
  return violations;
}

/** Reads App ids from apps/<name>/lesson.json and examples/<name>/lesson.json (the `id` field) and the folder names. */
export function readAppIds(root) {
  const ids = new Set();
  for (const folder of APP_FOLDERS) {
    const apps = join(root, folder);
    if (!existsSync(apps)) continue;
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
  }
  return [...ids];
}

function walk(root, dir, out, keep = (name) => CODE.test(name)) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(root, full, out, keep);
    else if (keep(name)) out.push({ path: norm(relative(root, full)), text: readFileSync(full, 'utf8') });
  }
}

/** Reads the App titles (the `title` field of apps/<name>/lesson.json and examples/<name>/lesson.json), the names a learner sees. */
export function readAppNames(root) {
  const names = new Set();
  for (const folder of APP_FOLDERS) {
    const apps = join(root, folder);
    if (!existsSync(apps)) continue;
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
  }
  return [...names];
}

/** Checks the real repository under `root`: apps, examples, skeleton and the host entry in src. */
export function checkRepo(root) {
  const files = [];
  walk(root, join(root, 'apps'), files);
  walk(root, join(root, 'examples'), files);
  walk(root, join(root, 'skeleton'), files);
  walk(root, join(root, 'src'), files);
  // The Domain_Word rule also reads the Skeleton's styles, manifests and pages (Req 5.2).
  const skeletonOther = [];
  walk(root, join(root, 'skeleton'), skeletonOther, (name) => !CODE.test(name) && DOMAIN_SCAN_EXTENSIONS.some((x) => name.endsWith(x)));
  return [...checkFiles(files, readAppIds(root), readAppNames(root)), ...checkDomain([...files, ...skeletonOther])];
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const violations = checkRepo(root);
  const NEW_RULES = new Set(['skeleton-domain-word', 'app-cross-import', 'domain-allow-list']);
  for (const v of violations) console.error(NEW_RULES.has(v.rule) ? v.detail : `${v.file}:${v.line}: ${v.rule}: ${v.detail}`);
  if (violations.length > 0) {
    console.error(`\nBoundary check failed: ${violations.length} violation(s). See .kiro/steering/skeleton-boundary.md.`);
    process.exit(1);
  }
  console.log('Boundary check passed.');
}
