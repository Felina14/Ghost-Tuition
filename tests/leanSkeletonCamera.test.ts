// lean-skeleton P64, camera part (Req 1.3): no camera code remains. A text search over the real tree: no source file under skeleton/, apps/ or src/
// names getUserMedia, navigator.mediaDevices or MediaRecorder. Test files may name them, to assert that they are never called.
// The microphone (skeleton/voice/mic.ts) is the one remaining user of getUserMedia, for audio only. Task 4 removes it, and the full P64 drops the
// exception then; until that task this test checks that the microphone asks for no video.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..');
const MIC = 'skeleton/voice/mic.ts';
const CAMERA_API = /\bgetUserMedia\b|\bmediaDevices\b|\bMediaRecorder\b/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'dist') return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const sources = ['skeleton', 'apps', 'src']
  .flatMap((d) => walk(join(repo, d)))
  .map((p) => relative(repo, p))
  .filter((p) => /\.(ts|mjs|js|html)$/.test(p) && !/\.test\.ts$/.test(p) && !p.startsWith('tests/'));

describe('lean-skeleton P64 (camera part): no camera code', () => {
  it('scans the source files of the skeleton, both apps and src', () => {
    expect(sources.filter((p) => p.startsWith('skeleton/')).length).toBeGreaterThan(100);
    expect(sources.some((p) => p.startsWith('apps/abacus/'))).toBe(true);
    expect(sources.some((p) => p.startsWith('apps/run/'))).toBe(true);
    expect(sources).toContain('src/main.ts');
  });

  it('no source file names getUserMedia, navigator.mediaDevices or MediaRecorder, except the microphone until task 4', () => {
    expect(sources.filter((p) => p !== MIC && CAMERA_API.test(readFileSync(join(repo, p), 'utf8')))).toEqual([]);
  });

  it('the microphone asks for audio only, never video', () => {
    const mic = readFileSync(join(repo, MIC), 'utf8');
    for (const m of mic.matchAll(/getUserMedia\(([^)]*)\)/g)) expect(m[1]).toMatch(/video:\s*false/);
    expect(mic).not.toMatch(/video:\s*(true|\{)/);
  });

  it('the removed camera modules are gone', () => {
    for (const d of ['skeleton/tracker', 'skeleton/zones', 'skeleton/author', 'skeleton/recorder']) {
      expect(() => statSync(join(repo, d)), d).toThrow();
    }
    for (const f of ['apps/abacus/airGesture.ts', 'skeleton/checker/takes.ts', 'skeleton/strokes/airPen.ts', 'skeleton/strokes/penControl.ts', 'skeleton/ui/components/preview.ts', 'skeleton/ui/components/banner.ts', 'skeleton/ui/components/checklist.ts', 'skeleton/ui/components/airSwitch.ts']) {
      expect(() => statSync(join(repo, f)), f).toThrow();
    }
  });
});
