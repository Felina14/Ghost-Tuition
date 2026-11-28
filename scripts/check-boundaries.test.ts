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
    expect(rules([f('skeleton/a.ts', "if (id === 'sign') {}")], ['sign'])).toEqual(['skeleton/a.ts:skeleton-app-id']);
    expect(rules([f('skeleton/a.ts', "const p = '/apps/sign/lesson.json';")], ['sign'])).toEqual(['skeleton/a.ts:skeleton-app-id']);
    expect(rules([f('skeleton/a.ts', "// the sign item\nconst design = 'signal';")], ['sign'])).toEqual([]);
    expect(rules([f('skeleton/a.test.ts', "expect(id).toBe('sign');")], ['sign'])).toEqual([]);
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
    expect(rules([f('server/src/a.ts', "import { x } from '../../apps/sign/index';")])).toEqual(['server/src/a.ts:server-apps-import']);
    expect(rules([f('server/src/a.test.ts', "import { x } from '../../skeleton/lesson/engine';")])).toEqual([]);
  });
  it('reports file, line and the offending import', () => {
    const v = checkFiles([f('apps/a/x.ts', "const a = 1;\nimport m from '@mediapipe/tasks-vision';")]);
    expect(v).toEqual([{ file: 'apps/a/x.ts', line: 2, rule: 'app-mediapipe', detail: '@mediapipe/tasks-vision' }]);
  });
});

// P32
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
    name.map((n): Case => ({ rule: 'skeleton-apps-import', path: `skeleton/${n}/v.ts`, text: "import x from '../../apps/sign/index';" })),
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
