import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// photo-run task 9.2: every Correctness Property R1 to R20 of design.md has a test, every property test runs at least 100 cases (the global
// setting, never lowered), no Photo Run test needs a camera, microphone, network or AWS call, and the production build leaves the dev pages out.

const root = process.cwd();
const read = (p: string): string => readFileSync(join(root, p), 'utf8');
function walk(dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}
const photoRunTests = [
  ...walk('apps/run/tests'),
  ...['apps/run/cutout', 'skeleton/sound', 'skeleton/stillImage', 'skeleton/stage'].flatMap(walk),
  ...walk('tests').filter((p) => /photoRun/.test(p)),
  'skeleton/shell/lessonWork.test.ts',
].filter((p) => p.endsWith('.test.ts'));

describe('photo-run final checks (task 9.2)', () => {
  it('design.md lists R1 to R20, and each has a test that names it', () => {
    const design = read('.kiro/specs/photo-run/design.md');
    const texts = photoRunTests.map(read);
    for (let n = 1; n <= 20; n++) {
      expect(design, `design R${n}`).toMatch(new RegExp(`\\| R${n} \\|`));
      expect(texts.some((t) => new RegExp(`\\bR${n}\\b`).test(t)), `a test for R${n}`).toBe(true);
    }
  });

  it('runs every property with at least 100 cases: the global setting is 100 and no Photo Run test lowers it', () => {
    expect(read('tests/setup.ts')).toMatch(/fc\.configureGlobal\(\{\s*numRuns:\s*100\s*\}\)/);
    for (const f of photoRunTests) {
      for (const m of read(f).matchAll(/numRuns:\s*(\d+)/g)) expect(Number(m[1]), f).toBeGreaterThanOrEqual(100);
    }
  });

  it('no Photo Run test uses a camera, microphone, socket, network or AWS client', () => {
    expect(photoRunTests.length).toBeGreaterThan(20);
    const ownFile = 'tests/photoRunFinal.test.ts';
    // These name the forbidden uses as data (patterns a scan must catch, or stand-ins that throw if the code under test ever calls them), not as calls.
    const asData = new Set([ownFile, 'tests/photoRunBoundary.test.ts', 'skeleton/stillImage/pick.test.ts', 'apps/run/tests/flowScreen.test.ts']);
    for (const f of photoRunTests.filter((p) => !asData.has(p))) {
      const code = read(f);
      expect(code, f).not.toMatch(/getUserMedia\(|new WebSocket\(|\bfetch\(|XMLHttpRequest|@aws-sdk|new AudioContext\(/);
    }
  });

  it('loads the dev pages only behind import.meta.env.DEV, so the production build drops them', () => {
    const main = read('src/main.ts');
    const pages: readonly (readonly [string, string])[] = [['#/dev/cutout', 'apps/run/cutout/devCheck'], ['#/dev/run-setup', 'apps/run/setup/devPage'], ['#/dev/run-play', 'apps/run/play/devPage']];
    for (const [hash, mod] of pages) {
      const at = main.indexOf(mod);
      expect(at, mod).toBeGreaterThan(0);
      expect(main.match(new RegExp(mod.replace(/\//g, '\\/'), 'g')), mod).toHaveLength(1);
      expect(main.slice(Math.max(0, at - 300), at), mod).toContain(`import.meta.env.DEV && window.location.hash === '${hash}'`);
    }
  });

  it('a production build, when present, contains none of the dev pages', () => {
    const assets = join(root, 'dist/assets');
    if (!existsSync(assets)) return; // the build is checked by `npm run build`; this only reads its output when it exists
    const js = readdirSync(assets).filter((n) => n.endsWith('.js')).map((n) => readFileSync(join(assets, n), 'utf8')).join('\n');
    for (const text of ['Cut-out check (dev only)', 'dev/run-setup', 'dev/run-play', 'Dev only. Nothing here is uploaded']) expect(js, text).not.toContain(text);
  });
});
