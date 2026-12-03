// true-skeleton P88 and P93 (Req 3.1 to 3.5): Photo Run owns its still image, playfield and segmenter loader, and the Skeleton has no MediaPipe.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(root, dir))) {
    if (name === 'node_modules' || name === 'dist' || name.startsWith('.')) continue;
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

/** The moved modules: where they were, and where they are now. */
const MOVED: readonly (readonly [string, string])[] = [
  ['skeleton/stillImage/fit.ts', 'apps/run/stillImage/fit.ts'],
  ['skeleton/stillImage/pick.ts', 'apps/run/stillImage/pick.ts'],
  ['skeleton/stillImage/pick.test.ts', 'apps/run/stillImage/pick.test.ts'],
  ['skeleton/stage/playfield.ts', 'apps/run/play/playfield.ts'],
  ['skeleton/stage/playfield.test.ts', 'apps/run/play/playfield.test.ts'],
  ['skeleton/mediapipe/segmenter.ts', 'apps/run/mediapipe/segmenter.ts'],
  ['skeleton/mediapipe/segmenter.test.ts', 'apps/run/mediapipe/segmenter.test.ts'],
];

describe('P88: the Photo Run modules moved with their tests', () => {
  it('each file is at its new path and no longer at the old one', () => {
    for (const [from, to] of MOVED) {
      expect(existsSync(join(root, from)), from).toBe(false);
      expect(existsSync(join(root, to)), to).toBe(true);
    }
  });

  it('the Public API no longer exports them', () => {
    const index = read('skeleton/index.ts');
    expect(index).not.toMatch(/createInteractiveSegmenter|fitSize|pickStillImage|stillImageButtons|showBitmap|bitmapFromMarkup|createPlayfield|DrawSurface|Playfield/);
  });

  it('the constants only they used moved to apps/run/constants.ts', () => {
    const skeleton = read('skeleton/constants.ts');
    const run = read('apps/run/constants.ts');
    for (const n of ['MEDIAPIPE_VERSION', 'SEGMENTER_DELEGATE', 'PLAYFIELD_DEFAULT_MAX_WIDTH_PX', 'STREAM_ASPECT_FALLBACK', 'PHOTO_MAX_SIDE_PX']) {
      expect(skeleton, n).not.toMatch(new RegExp(`export const ${n}\\b`));
      expect(run, n).toMatch(new RegExp(`export const ${n}\\b`));
    }
  });
});

describe('P93: no MediaPipe in the Skeleton; Photo Run imports it only in its own loader', () => {
  const importsMediapipe = /from\s+['"]@mediapipe\/|import\(\s*['"]@mediapipe\/|typeof import\(['"]@mediapipe\//;

  it('there is no mediapipe folder and no @mediapipe import under skeleton/', () => {
    expect(existsSync(join(root, 'skeleton/mediapipe'))).toBe(false);
    for (const f of walk('skeleton').filter((p) => /\.(ts|tsx|mjs|css)$/.test(p))) expect(read(f), f).not.toMatch(importsMediapipe);
  });

  it('only apps/run/mediapipe imports it, and no other app does', () => {
    const hits = walk('apps').filter((p) => /\.ts$/.test(p) && importsMediapipe.test(read(p)));
    expect(hits.every((p) => p.startsWith('apps/run/mediapipe/'))).toBe(true);
    expect(hits).toContain('apps/run/mediapipe/segmenter.ts');
  });

  it('the steering says the skeleton has no MediaPipe and an app loads its own model', () => {
    expect(read('.kiro/steering/skeleton-boundary.md')).toMatch(/skeleton has no MediaPipe: an app that needs a model loads it itself/);
    expect(read('.kiro/steering/skeleton-boundary.md')).not.toMatch(/Forbidden imports in `\/apps\/\*\*`: `@mediapipe/);
    expect(read('.kiro/steering/tech.md')).toMatch(/apps\/run\/mediapipe/);
  });
});
