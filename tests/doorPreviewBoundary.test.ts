import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** The two door previews. (The test lives here, not in `apps/`, because the boundary scan of `apps/` rejects the very words it looks for.) They are App code and may use only the Skeleton's public entry and their own files (skeleton-boundary.md). */
const FILES = ['abacus/doorPreview.ts', 'run/doorPreview.ts'];
const APPS = join(import.meta.dirname, '../apps');
const FORBIDDEN: readonly [string, RegExp][] = [
  ['MediaPipe', /@mediapipe\//],
  ['getUserMedia', /\bgetUserMedia\b/],
  ['mediaDevices', /\bmediaDevices\b/],
  ['AudioContext', /\b(?:webkit)?AudioContext\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['the server', /\/server\b/],
  ['a pointer listener', /addEventListener\s*\(\s*['"`]pointer/],
  ['a canvas context', /\bgetContext\s*\(/],
  ['a media recorder', /\bMediaRecorder\b/],
  ['the planning folder', /_planning/],
];

function strip(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('the door previews stay inside the boundary (P42, apps part; Req 5.7)', () => {
  for (const file of FILES) {
    const code = strip(readFileSync(join(APPS, file), 'utf8'));

    it(`${file} touches no camera, microphone, MediaPipe, audio, socket, server or pointer listener`, () => {
      for (const [name, re] of FORBIDDEN) expect(code, `${file} must not use ${name}`).not.toMatch(re);
    });

    it(`${file} imports only the Skeleton's public entry and its own App's files`, () => {
      const specs = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
      expect(specs.length).toBeGreaterThan(0);
      for (const s of specs) {
        const ok = s === '../../skeleton/index' || (s.startsWith('./') && !s.includes('..')) || (s.startsWith('./') && s.split('/').length <= 3);
        expect(ok, `${file} imports ${s}`).toBe(true);
        expect(s, s).not.toMatch(/skeleton\/(?!index$)/);
      }
    });

    it(`${file} only imports types from the Skeleton (no runtime code)`, () => {
      for (const m of code.matchAll(/import\s+([^;]*?)\s+from\s+['"]\.\.\/\.\.\/skeleton\/index['"]/g)) expect(m[0], m[0]).toMatch(/^import\s+type\b/);
    });
  }
});
