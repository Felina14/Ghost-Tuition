import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkFiles, checkRepo, readAppIds, readAppNames, stripComments } from '../scripts/check-boundaries.mjs';

// photo-run task 9.1, R17 (Req 5.1, 5.2, 6.3): Photo Run reaches the Skeleton only through its public entry, and the Skeleton never names it.

const root = process.cwd();
const check = checkFiles;
const ok = "import { registerApp } from '../../skeleton/index';\nexport const x = registerApp;\n";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|mjs|js)$/.test(n) ? [p] : [];
  });
}

describe('R17: the Photo Run boundary', () => {
  it('the real repository passes, with Photo Run among the apps it reads', () => {
    expect(checkRepo(root)).toEqual([]);
    expect(readAppIds(root)).toContain('run');
    expect(readAppNames(root)).toContain('Photo Run');
  });

  it('flags each forbidden use in a Photo Run file', () => {
    const bad: [string, string][] = [
      ['navigator.mediaDevices.getUserMedia({ video: true });', 'app-getUserMedia'],
      ['const m = navigator.mediaDevices;', 'app-mediaDevices'],
      ['const c = new AudioContext();', 'app-audio'],
      ["const s = new WebSocket('wss://x');", 'app-websocket'],
      ["import { cutSticker } from '../../skeleton/cutout/sticker';", 'app-skeleton-deep-import'],
      ["import { createPlayfield } from '../../../skeleton/stage/playfield';", 'app-skeleton-deep-import'],
      ["const ctx = canvas.getContext('2d');", 'app-canvas-context'],
      ["el.addEventListener('pointerdown', f);", 'app-pointer-listener'],
    ];
    for (const [code, rule] of bad) {
      const v = check([{ path: 'apps/run/play/bad.ts', text: `${ok}${code}\n` }], ['run'], ['Photo Run']);
      expect(v.map((x) => x.rule), code).toContain(rule);
    }
  });

  it('accepts the public entry and plain app code, and names in comments', () => {
    const text = `${ok}// getUserMedia, AudioContext and @mediapipe are named only in this comment.\nexport const y = 1;\n`;
    expect(check([{ path: 'apps/run/play/good.ts', text }], ['run'], ['Photo Run'])).toEqual([]);
  });

  it('flags the id "run" and the name "Photo Run" in Skeleton code, but not in a comment or a test', () => {
    const ids = ['run'];
    const names = ['Photo Run'];
    expect(check([{ path: 'skeleton/shell/x.ts', text: "export const a = 'run';\n" }], ids, names).map((v) => v.rule)).toEqual(['skeleton-app-id']);
    expect(check([{ path: 'skeleton/shell/x.ts', text: "export const a = 'apps/run/lesson.json';\n" }], ids, names).map((v) => v.rule)).toEqual(['skeleton-app-id']);
    expect(check([{ path: 'skeleton/shell/x.ts', text: "export const a = 'Welcome to Photo Run!';\n" }], ids, names).map((v) => v.rule)).toEqual(['skeleton-app-name']);
    expect(check([{ path: 'skeleton/shell/x.ts', text: "export const a = 'photo   run';\n" }], ids, names).map((v) => v.rule)).toEqual(['skeleton-app-name']);
    expect(check([{ path: 'skeleton/shell/x.ts', text: '// Made for Photo Run (photo-run Req 4).\nexport const a = 1;\n' }], ids, names)).toEqual([]);
    expect(check([{ path: 'skeleton/shell/x.test.ts', text: "const a = 'Photo Run';\n" }], ids, names)).toEqual([]);
    // A word that only contains the id is not the id.
    expect(check([{ path: 'skeleton/shell/x.ts', text: "export const a = 'running';\nexport const b = 'Photo Runner';\n" }], ids, names)).toEqual([]);
  });

  it('flags any Skeleton import from /apps', () => {
    const v = check([{ path: 'skeleton/stage/x.ts', text: "import { step } from '../../apps/run/game/step';\n" }], ['run'], ['Photo Run']);
    expect(v.map((x) => x.rule)).toContain('skeleton-apps-import');
  });

  it('finds the name rule for any app title, wherever it sits in a string', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Z][a-z]{2,8} [A-Z][a-z]{2,8}$/), fc.stringMatching(/^[a-z ]{0,10}$/), (title, around) => {
        const text = `export const s = ${JSON.stringify(`${around} ${title} ${around}`)};\n`;
        expect(check([{ path: 'skeleton/ui/x.ts', text }], [], [title]).map((v) => v.rule)).toEqual(['skeleton-app-name']);
      }),
    );
  });

  it('no Photo Run source imports the Skeleton other than through skeleton/index', () => {
    for (const f of walk(join(root, 'apps/run')).filter((p) => !p.includes('/tests/'))) {
      const code = stripComments(readFileSync(f, 'utf8'));
      for (const m of code.matchAll(/from\s+['"]([^'"]*skeleton[^'"]*)['"]/g)) expect(m[1], f).toMatch(/skeleton\/index$/);
      // Photo Run loads its own model, so `@mediapipe` may appear in its loader folder only (true-skeleton 3.4, 3.7).
      const mediapipe = f.includes('/apps/run/mediapipe/') ? '' : '@mediapipe|';
      expect(code, f).not.toMatch(new RegExp(`${mediapipe}getUserMedia|navigator\\.mediaDevices|AudioContext|WebSocket|['"][^'"]*\\/server\\/`));
    }
  });

  it('no Skeleton source imports from /apps (except the build-time discovery glob), or names Photo Run', () => {
    for (const f of walk(join(root, 'skeleton')).filter((p) => !/\.test\.ts$/.test(p))) {
      const code = stripComments(readFileSync(f, 'utf8'));
      if (!f.endsWith('skeleton/shell/discovery.ts')) expect(code, f).not.toMatch(/from\s+['"][^'"]*apps\//);
      expect(code, f).not.toMatch(/photo\s*run/i);
      expect(code, f).not.toMatch(/['"`]run['"`]/);
    }
  });
});
