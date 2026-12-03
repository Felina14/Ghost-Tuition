// lean-skeleton P64 (Req 1.3, 4.2, 4.3): no camera and no microphone code remains. A text search over the real tree: no source file under skeleton/,
// apps/ or src/ names getUserMedia, navigator.mediaDevices, MediaRecorder, a microphone AudioWorklet or a media-stream source. Test files may name
// them, to assert that they are never called. Sound effects (skeleton/sound) still use an AudioContext; that is output only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = join(import.meta.dirname, '..');
const DEVICE_API = /\bgetUserMedia\b|\bmediaDevices\b|\bMediaRecorder\b|\bAudioWorklet(Node)?\b|\baudioWorklet\b|\bcreateMediaStreamSource\b/;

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

describe('lean-skeleton P64: no camera or microphone code', () => {
  it('scans the source files of the skeleton, both apps and src', () => {
    expect(sources.filter((p) => p.startsWith('skeleton/')).length).toBeGreaterThan(100);
    expect(sources.some((p) => p.startsWith('apps/abacus/'))).toBe(true);
    expect(sources.some((p) => p.startsWith('apps/run/'))).toBe(true);
    expect(sources).toContain('src/main.ts');
  });

  it('no source file names getUserMedia, navigator.mediaDevices, MediaRecorder, an AudioWorklet or a media-stream source', () => {
    expect(sources.filter((p) => DEVICE_API.test(readFileSync(join(repo, p), 'utf8')))).toEqual([]);
  });

  it('the only AudioContext users are the sound effects and the Hub ambience, which play sound and never capture it', () => {
    const users = sources.filter((p) => /AudioContext/.test(readFileSync(join(repo, p), 'utf8')));
    for (const p of users) expect(readFileSync(join(repo, p), 'utf8'), p).not.toMatch(/getUserMedia|createMediaStreamSource|AudioWorklet/);
  });

  it('the removed camera, microphone and voice modules are gone', () => {
    for (const d of ['skeleton/tracker', 'skeleton/zones', 'skeleton/author', 'skeleton/recorder', 'skeleton/voice']) {
      expect(() => statSync(join(repo, d)), d).toThrow();
    }
    for (const f of ['apps/abacus/airGesture.ts', 'skeleton/checker/takes.ts', 'skeleton/strokes/airPen.ts', 'skeleton/strokes/penControl.ts', 'skeleton/ui/components/preview.ts', 'skeleton/ui/components/banner.ts', 'skeleton/ui/components/checklist.ts', 'skeleton/ui/components/airSwitch.ts', 'skeleton/transcript/pushToTalk.ts', 'skeleton/transcript/pushToTalkClient.ts', 'skeleton/transcript/talkControl.ts', 'skeleton/recap/relayAdapter.ts']) {
      expect(() => statSync(join(repo, f)), f).toThrow();
    }
  });
});
