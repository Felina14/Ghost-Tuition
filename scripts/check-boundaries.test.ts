import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkFiles, checkRepo, importsOf, stripComments, type BoundaryFile } from './check-boundaries.mjs';

const root = new URL('..', import.meta.url).pathname;
const f = (path: string, text: string): BoundaryFile => ({ path, text });
const rules = (files: BoundaryFile[], ids: string[] = []) => checkFiles(files, ids).map((v) => `${v.file}:${v.rule}`);

describe('12.2 the real repository is clean', () => {
  it('has no boundary violations', () => {
    expect(checkRepo(root)).toEqual([]);
  });
  it('19.2 the Skeleton and the host entry contain no AWS service code or values outside comments', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : /\.(ts|css)$/.test(n) && !/\.test\.ts$/.test(n) ? [join(dir, n)] : []));
    for (const dir of ['skeleton', 'src']) {
      for (const f of walk(join(root, dir))) {
        const code = stripComments(readFileSync(f, 'utf8'));
        expect(code, f).not.toMatch(/@aws-sdk|amazonaws\.com|\bAKIA[0-9A-Z]{8,}|arn:aws|AWS_|bedrock/i);
      }
    }
  });
});

describe('helpers', () => {
  it('stripComments blanks comments but keeps strings and line numbers', () => {
    const src = "const u = 'https://x.y'; // WebSocket\n/* AudioContext\n*/ const w = 1;";
    const out = stripComments(src);
    expect(out).toContain("'https://x.y'");
    expect(out).not.toContain('WebSocket');
    expect(out).not.toContain('AudioContext');
    expect(out.split('\n')).toHaveLength(src.split('\n').length);
  });
  it('importsOf finds static, type, side-effect, re-export, dynamic and require forms with lines', () => {
    const code = ["import a from 'one';", "import type { B } from \"two\";", "import 'three';", "export * from 'four';", "const x = await import('five');", "const y = require('six');", "import {", "  c,", "} from 'seven';"].join('\n');
    expect(importsOf(code)).toEqual([
      { spec: 'one', line: 1, typeOnly: false }, { spec: 'two', line: 2, typeOnly: true }, { spec: 'three', line: 3, typeOnly: false }, { spec: 'four', line: 4, typeOnly: false },
      { spec: 'five', line: 5, typeOnly: false }, { spec: 'six', line: 6, typeOnly: false }, { spec: 'seven', line: 7, typeOnly: false },
    ]);
  });
});

describe('rules', () => {
  it('apps may import the public entry but not skeleton internals', () => {
    expect(rules([f('apps/a/index.ts', "import { x } from '../../skeleton';\nimport y from '../../skeleton/index';\nimport z from 'skeleton/index.ts';")])).toEqual([]);
    expect(rules([f('apps/a/index.ts', "import { x } from '../../skeleton/tracker/normalise';")])).toEqual(['apps/a/index.ts:app-skeleton-deep-import']);
  });
  it('the discovery module is the only skeleton file allowed to name /apps/', () => {
    const text = "import x from '../../apps/a/index';";
    expect(rules([f('skeleton/shell/discovery.ts', text)])).toEqual([]);
    expect(rules([f('skeleton/shell/other.ts', text)])).toEqual(['skeleton/shell/other.ts:skeleton-apps-import']);
  });
  it('forbidden words inside comments are ignored', () => {
    expect(rules([f('apps/a/index.ts', '// getUserMedia WebSocket AudioContext\n/* navigator.mediaDevices */')])).toEqual([]);
  });
  it('any is only checked in the public index and the types folder, and not inside words or strings', () => {
    expect(rules([f('skeleton/index.ts', "export type X = 'any'; export const company = 1; // any")])).toEqual([]);
    expect(rules([f('skeleton/types/a.ts', 'export type X = Record<string, any>;')])).toEqual(['skeleton/types/a.ts:skeleton-any']);
    expect(rules([f('skeleton/lesson/a.ts', 'const x: any = 1;')])).toEqual([]);
  });
  it('App ids found in lesson.json are flagged as string literals in skeleton code, not in tests or comments', () => {
    expect(rules([f('skeleton/a.ts', "if (id === 'abacus') {}")], ['abacus'])).toEqual(['skeleton/a.ts:skeleton-app-id']);
    expect(rules([f('skeleton/a.ts', "const p = '/apps/abacus/lesson.json';")], ['abacus'])).toEqual(['skeleton/a.ts:skeleton-app-id']);
    expect(rules([f('skeleton/a.ts', "// the abacus item\nconst design = 'abacusal';")], ['abacus'])).toEqual([]);
    expect(rules([f('skeleton/a.test.ts', "expect(id).toBe('abacus');")], ['abacus'])).toEqual([]);
  });
  it('AWS_ strings are flagged outside tests', () => {
    expect(rules([f('skeleton/a.ts', "const k = process.env['AWS_REGION'];")])).toEqual(['skeleton/a.ts:skeleton-aws-string']);
    expect(rules([f('skeleton/a.test.ts', "const k = 'AWS_REGION';")])).toEqual([]);
  });
  it('the relay may import only the voice event types, as `import type`', () => {
    const okImport = "import type { RelayMessage } from '../../skeleton/voice/events';";
    expect(rules([f('server/src/a.ts', okImport)])).toEqual([]);
    expect(rules([f('server/src/a.ts', "import { x } from '../../skeleton/voice/events';")])).toEqual(['server/src/a.ts:server-skeleton-import']);
    expect(rules([f('server/src/a.ts', "import type { x } from '../../skeleton/lesson/engine';")])).toEqual(['server/src/a.ts:server-skeleton-import']);
    expect(rules([f('server/src/a.ts', "import { x } from '../../apps/abacus/index';")])).toEqual(['server/src/a.ts:server-apps-import']);
    expect(rules([f('server/src/a.test.ts', "import { x } from '../../skeleton/lesson/engine';")])).toEqual([]);
  });
  it('reports file, line and the offending import', () => {
    const v = checkFiles([f('apps/a/x.ts', "const a = 1;\nimport m from '@mediapipe/tasks-vision';")]);
    expect(v).toEqual([{ file: 'apps/a/x.ts', line: 2, rule: 'app-mediapipe', detail: '@mediapipe/tasks-vision' }]);
  });
});

// P32
describe('P62 the moved cutter is checked like the rest of an App (lean-skeleton)', () => {
  const forbidden: readonly [string, string][] = [
    ["import { FilesetResolver } from '@mediapipe/tasks-vision';", 'app-mediapipe'],
    ['navigator.mediaDevices.getUserMedia({ video: true });', 'app-getUserMedia'],
    ['const m = navigator.mediaDevices;', 'app-mediaDevices'],
    ['const c = new AudioContext();', 'app-audio'],
    ["const s = new WebSocket('wss://x');", 'app-websocket'],
    ["import { x } from '../../../skeleton/mediapipe/segmenter';", 'app-skeleton-deep-import'],
  ];
  it('flags each forbidden use under apps/run/cutout', () => {
    for (const [code, rule] of forbidden) expect(rules([f('apps/run/cutout/bad.ts', `${code}\n`)]), code).toContain(`apps/run/cutout/bad.ts:${rule}`);
  });
  it('accepts the public entry and a private 2D canvas context in the cutter only', () => {
    expect(rules([f('apps/run/cutout/ok.ts', "import { createInteractiveSegmenter } from '../../../skeleton/index';\nconst c = canvas.getContext('2d');\n")])).toEqual([]);
    expect(rules([f('apps/run/play/x.ts', "const c = canvas.getContext('2d');\n")])).toEqual(['apps/run/play/x.ts:app-canvas-context']);
  });
  it('flags a Skeleton import from apps, so the Skeleton never reaches the moved cutter', () => {
    expect(rules([f('skeleton/stillImage/x.ts', "import { cutSticker } from '../../apps/run/cutout/sticker';")])).toEqual(['skeleton/stillImage/x.ts:skeleton-apps-import']);
  });
});

describe('P32 the check flags every forbidden import in a synthetic file set', () => {
  type Case = { rule: string; path: string; text: string };
  const name = fc.constantFrom('a', 'b', 'c', 'd');
  const sub = fc.constantFrom('tracker', 'lesson', 'voice', 'gate/gate', 'checker/run');
  const violation: fc.Arbitrary<Case> = fc.oneof(
    fc.tuple(name, sub, fc.constantFrom('import', 'export')).map(([n, s, kw]): Case => ({ rule: 'app-skeleton-deep-import', path: `apps/${n}/v.ts`, text: kw === 'import' ? `import { q } from '../../skeleton/${s}';` : `export * from '../../skeleton/${s}';` })),
    name.map((n): Case => ({ rule: 'app-mediapipe', path: `apps/${n}/v.ts`, text: "import { FilesetResolver } from '@mediapipe/tasks-vision';" })),
    name.map((n): Case => ({ rule: 'app-getUserMedia', path: `apps/${n}/v.ts`, text: 'const s = await getUserMedia({ video: true });' })),
    name.map((n): Case => ({ rule: 'app-mediaDevices', path: `apps/${n}/v.ts`, text: 'const m = navigator.mediaDevices;' })),
    name.map((n): Case => ({ rule: 'app-audio', path: `apps/${n}/v.ts`, text: 'const c = new AudioContext();' })),
    name.map((n): Case => ({ rule: 'app-websocket', path: `apps/${n}/v.ts`, text: "const s = new WebSocket('wss://x');" })),
    name.map((n): Case => ({ rule: 'app-server-import', path: `apps/${n}/v.ts`, text: "import { limits } from '../../server/src/limits';" })),
    name.map((n): Case => ({ rule: 'skeleton-apps-import', path: `skeleton/${n}/v.ts`, text: "import x from '../../apps/abacus/index';" })),
    name.map((n): Case => ({ rule: 'skeleton-planning-import', path: `skeleton/${n}/v.ts`, text: "import x from '../../_planning/notes';" })),
    name.map((n): Case => ({ rule: 'skeleton-aws-sdk', path: `skeleton/${n}/v.ts`, text: "import { BedrockClient } from '@aws-sdk/client-bedrock-runtime';" })),
    name.map((n): Case => ({ rule: 'skeleton-server-import', path: `skeleton/${n}/v.ts`, text: "import { x } from '../../server/src/relay';" })),
    name.map((n): Case => ({ rule: 'server-skeleton-import', path: `server/src/${n}/v.ts`, text: "import { run } from '../../../skeleton/lesson/engine';" })),
    name.map((n): Case => ({ rule: 'skeleton-aws-string', path: `skeleton/${n}/v.ts`, text: "const r = process.env['AWS_REGION'];" })),
    name.map((n): Case => ({ rule: 'skeleton-any', path: `skeleton/types/${n}.ts`, text: 'export type T = { a: any };' })),
    name.map((n): Case => ({ rule: 'skeleton-app-id', path: `skeleton/${n}/v.ts`, text: "const id = 'hidden-app';" })),
  );
  const clean: fc.Arbitrary<Case> = fc.oneof(
    name.map((n): Case => ({ rule: '', path: `apps/${n}/ok.ts`, text: "import { registerApp } from '../../skeleton';\n// getUserMedia is not allowed here" })),
    name.map((n): Case => ({ rule: '', path: `skeleton/${n}/ok.ts`, text: "import { x } from '../lesson/engine';\nconst note = 'fine';" })),
    name.map((n): Case => ({ rule: '', path: `skeleton/${n}/ok.test.ts`, text: "const r = 'AWS_REGION'; const id = 'hidden-app';" })),
  );

  it('flags exactly the violating files, naming the rule, for any mix of files', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(violation, fc.nat()), { maxLength: 8 }), fc.array(fc.tuple(clean, fc.nat()), { maxLength: 8 }), (vs, cs) => {
        const files: BoundaryFile[] = [];
        const expected: string[] = [];
        vs.forEach(([c, i]) => {
          const path = c.path.replace('v.ts', `v${i}_${files.length}.ts`);
          files.push(f(path, c.text));
          expected.push(`${path}:${c.rule}`);
        });
        cs.forEach(([c, i]) => files.push(f(c.path.replace('ok', `ok${i}_${files.length}`), c.text)));
        const got = checkFiles(files, ['hidden-app']).map((v) => `${v.file}:${v.rule}`);
        expect([...got].sort()).toEqual([...expected].sort());
        return true;
      }),
    );
  });

  it('flags every violation in a file that has several', () => {
    const text = ["import a from '../../skeleton/tracker/x';", "import b from '@mediapipe/tasks-vision';", 'new WebSocket(u);', 'getUserMedia();'].join('\n');
    expect(checkFiles([f('apps/a/m.ts', text)]).map((v) => v.rule).sort()).toEqual(['app-getUserMedia', 'app-mediapipe', 'app-skeleton-deep-import', 'app-websocket']);
  });
});

// P57
describe('P57 the check flags every new forbidden use in a synthetic App file set', () => {
  type Case = { rule: string; path: string; text: string };
  const name = fc.constantFrom('a', 'b', 'c');
  const quote = fc.constantFrom("'", '"', '`');
  const pointerEvent = fc.constantFrom('pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerenter', 'pointer');
  const newModule = fc.constantFrom('strokes', 'transcript', 'slots', 'coach', 'recap');
  const file = fc.constantFrom('touch', 'airPen', 'normalise', 'router', 'skins', 'flow', 'index2');
  const spaces = fc.constantFrom('', ' ', '  ');

  const violation: fc.Arbitrary<Case> = fc.oneof(
    name.map((n): Case => ({ rule: 'app-pointer-event', path: `apps/${n}/v.ts`, text: 'const handler = (e: PointerEvent) => e.clientX;' })),
    name.map((n): Case => ({ rule: 'app-pointer-event', path: `apps/${n}/v.ts`, text: 'if (e instanceof PointerEvent) {}' })),
    fc.tuple(name, pointerEvent, quote, spaces).map(([n, ev, q, sp]): Case => ({ rule: 'app-pointer-listener', path: `apps/${n}/v.ts`, text: `canvas.addEventListener${sp}(${sp}${q}${ev}${q}, onMove);` })),
    fc.tuple(name, spaces).map(([n, sp]): Case => ({ rule: 'app-canvas-context', path: `apps/${n}/v.ts`, text: `const ctx = canvas.getContext${sp}('2d');` })),
    name.map((n): Case => ({ rule: 'app-media-recorder', path: `apps/${n}/v.ts`, text: 'const r = new MediaRecorder(stream);' })),
    fc.tuple(name, newModule, file, fc.constantFrom('import', 'export', 'type', 'dynamic', 'require')).map(([n, mod, fl, kind]): Case => {
      const spec = `../../skeleton/${mod}/${fl}`;
      const text =
        kind === 'import' ? `import { x } from '${spec}';`
          : kind === 'export' ? `export * from '${spec}';`
            : kind === 'type' ? `import type { T } from '${spec}';`
              : kind === 'dynamic' ? `const m = await import('${spec}');`
                : `const m = require('${spec}');`;
      return { rule: 'app-skeleton-deep-import', path: `apps/${n}/v.ts`, text };
    }),
    // The AWS rules now cover the host entry in src/ as well as /skeleton.
    name.map((n): Case => ({ rule: 'skeleton-aws-sdk', path: `src/${n}.ts`, text: "import { TranscribeStreamingClient } from '@aws-sdk/client-transcribe-streaming';" })),
    name.map((n): Case => ({ rule: 'skeleton-aws-sdk', path: `skeleton/${n}/v.ts`, text: "import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';" })),
    name.map((n): Case => ({ rule: 'skeleton-aws-string', path: `src/${n}.ts`, text: "const region = import.meta.env['AWS_REGION'];" })),
    name.map((n): Case => ({ rule: 'skeleton-aws-string', path: `skeleton/${n}/v.ts`, text: "const model = process.env['AWS_BEDROCK_MODEL'];" })),
  );

  const clean: fc.Arbitrary<Case> = fc.oneof(
    name.map((n): Case => ({ rule: '', path: `apps/${n}/ok.ts`, text: "import { normaliseStrokes, registerApp } from '../../skeleton';\nimport { MIN_STROKE_EXTENT } from '../../skeleton/index';" })),
    name.map((n): Case => ({ rule: '', path: `apps/${n}/ok.ts`, text: "// PointerEvent, MediaRecorder and canvas.getContext('2d') are Skeleton business\n/* addEventListener('pointerdown') */\nbutton.addEventListener('click', go);" })),
    name.map((n): Case => ({ rule: '', path: `apps/${n}/ok.ts`, text: "const x = { strokesCount: 1, transcriptText: 'a', recapLines: [] };\nimport { y } from './strokes';\nimport { z } from './recap/local';" })),
    name.map((n): Case => ({ rule: '', path: `src/${n}.ts`, text: "import { startSkeleton } from '../skeleton';\n// @aws-sdk and AWS_ live only in /server" })),
    name.map((n): Case => ({ rule: '', path: `skeleton/${n}/ok.test.ts`, text: "const r = 'AWS_REGION';" })),
    name.map((n): Case => ({ rule: '', path: `server/src/${n}.ts`, text: "import { TranscribeStreamingClient } from '@aws-sdk/client-transcribe-streaming';\nconst r = process.env['AWS_REGION'];" })),
  );

  it('flags exactly the violating files, naming the rule', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(violation, fc.nat()), { maxLength: 8 }), fc.array(fc.tuple(clean, fc.nat()), { maxLength: 8 }), (vs, cs) => {
        const files: BoundaryFile[] = [];
        const expected: string[] = [];
        vs.forEach(([c, i]) => {
          const path = c.path.replace(/(v)?\.ts$/, `v${i}_${files.length}.ts`);
          files.push(f(path, c.text));
          expected.push(`${path}:${c.rule}`);
        });
        cs.forEach(([c, i]) => files.push(f(c.path.replace(/ok(\.test)?\.ts$|\/(a|b|c)\.ts$/, (m) => (m.startsWith('/') ? `/ok${i}_${files.length}.ts` : `ok${i}_${files.length}${m.slice(2)}`)), c.text)));
        const got = checkFiles(files, []).map((v) => `${v.file}:${v.rule}`);
        expect([...got].sort()).toEqual([...expected].sort());
      }),
    );
  });

  it('every one of the five new modules is refused as a deep import, and the public entry is not', () => {
    for (const mod of ['strokes', 'transcript', 'slots', 'coach', 'recap']) {
      expect(rules([f('apps/a/x.ts', `import { q } from '../../skeleton/${mod}';`)]), mod).toEqual(['apps/a/x.ts:app-skeleton-deep-import']);
      expect(rules([f('apps/a/x.ts', `import { q } from '../../skeleton/${mod}/index';`)]), mod).toEqual(['apps/a/x.ts:app-skeleton-deep-import']);
    }
    expect(rules([f('apps/a/x.ts', "import { q } from '../../skeleton';")])).toEqual([]);
  });

  it('reports each new use on its own line with the offending text', () => {
    const text = ['const a = 1;', "el.addEventListener('pointerdown', h);", 'const c = canvas.getContext("2d");', 'new MediaRecorder(s);', 'e instanceof PointerEvent;'].join('\n');
    expect(checkFiles([f('apps/a/m.ts', text)]).map((v) => `${v.line}:${v.rule}`).sort()).toEqual(['2:app-pointer-listener', '3:app-canvas-context', '4:app-media-recorder', '5:app-pointer-event']);
  });

  it('the host entry is checked for AWS the same way as the Skeleton, and tests are exempt from the AWS_ rule', () => {
    expect(rules([f('src/main.ts', "import x from '@aws-sdk/client-s3';\nconst r = 'AWS_REGION';")]).sort()).toEqual(['src/main.ts:skeleton-aws-sdk', 'src/main.ts:skeleton-aws-string']);
    expect(rules([f('src/main.test.ts', "const r = 'AWS_REGION';")])).toEqual([]);
  });

  it('keeps practice-test mode off browser storage, the network and sockets, in code but not in comments or tests', () => {
    for (const bad of ['localStorage.setItem("a", "b");', 'sessionStorage.clear();', 'indexedDB.open("x");', 'await fetch(url);', 'new XMLHttpRequest();', 'new WebSocket(u);', 'navigator.sendBeacon(u, d);', 'document.cookie = "a=b";']) {
      expect(rules([f('skeleton/practice/log.ts', bad)]), bad).toEqual(['skeleton/practice/log.ts:practice-storage-or-network']);
    }
    expect(rules([f('skeleton/practice/log.ts', '// localStorage and fetch( are not used here\nconst a = 1;')])).toEqual([]);
    expect(rules([f('skeleton/practice/log.test.ts', 'localStorage.clear();')])).toEqual([]);
    expect(rules([f('skeleton/other/x.ts', 'localStorage.clear();')])).toEqual([]);
  });
});
