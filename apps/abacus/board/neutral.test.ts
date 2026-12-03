import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Tasks 15.8 and 16.5: the Skeleton names no App and no rod or bead (the board moved to this App in true-skeleton task 4), and the board and the prompt
// token code uses no device.
const root = join(import.meta.dirname, '../../..');
const rel = (p: string): string => relative(root, p).split('\\').join('/');
const isTest = (p: string): boolean => /\.test\.[cm]?[jt]sx?$/.test(p);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const all = walk(join(root, 'skeleton')).filter((p) => /\.(ts|css|json|mjs)$/.test(p) && !isTest(p));
const added = [...walk(join(root, 'apps/abacus/board')), ...walk(join(root, 'apps/abacus/prompt'))].filter((p) => /\.(ts|css)$/.test(p) && !isTest(p));
const NAMES = /abacus|soroban|\brods?\b|\bbeads?\b/i;
/** Device names that no counter-board code may use: it draws and reads JSON, nothing else. */
const DEVICES = new RegExp(['get' + 'UserMedia', 'media' + 'Devices', '(?:webkit)?Audio' + 'Context', 'Web' + 'Socket', 'Media' + 'Recorder', 'Pointer' + 'Event', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'indexedDB'].join('|').replace(/^/, '\\b(?:') + ')\\b|\\bfetch\\s*\\(|@media' + 'pipe');

describe('15.8: neutral words and no device code', () => {
  it('finds the files it is meant to scan', () => {
    expect(added.map(rel).sort()).toEqual([
      'apps/abacus/board/constants.ts', 'apps/abacus/board/draw.ts', 'apps/abacus/board/layout.ts', 'apps/abacus/board/look.ts', 'apps/abacus/board/lozenge.ts', 'apps/abacus/board/mode.ts', 'apps/abacus/board/read.ts', 'apps/abacus/board/render.ts', 'apps/abacus/board/shade.ts', 'apps/abacus/board/slide.ts', 'apps/abacus/board/types.ts', 'apps/abacus/board/value.ts',
      'apps/abacus/prompt/model.ts', 'apps/abacus/prompt/read.ts', 'apps/abacus/prompt/render.ts', 'apps/abacus/prompt/stage.ts',
    ]);
    expect(all.length).toBeGreaterThan(100);
    expect(all.map(rel)).toContain('skeleton/ui/icons.ts');
  });

  it('has no App name and no rod or bead word anywhere in the Skeleton, comments included, except the existing icon id', () => {
    const hits = all.filter((p) => rel(p) !== 'skeleton/ui/icons.ts' && NAMES.test(readFileSync(p, 'utf8'))).map(rel);
    expect(hits).toEqual([]);
  });

  it('keeps the one exception to the icon id: the file names the icon, and says nothing about an App', () => {
    const text = readFileSync(join(root, 'skeleton/ui/icons.ts'), 'utf8');
    expect(/abacus|soroban/i.test(text)).toBe(false);
    expect(text).toContain("'beads'");
  });

  it('has no device, storage or network code in the counter-board and prompt-token files, comments aside', () => {
    for (const p of added) {
      const code = readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(code, rel(p)).not.toMatch(DEVICES);
    }
  });

  it('would catch each forbidden word in a file that had it', () => {
    for (const bad of ['the abacus', 'Soroban', 'a rod', 'rods', 'a bead', 'beads']) expect(NAMES.test(bad), bad).toBe(true);
    for (const ok of ['a column', 'product', 'prod', 'beading']) expect(NAMES.test(ok), ok).toBe(false);
    // Built from pieces, so this file does not itself contain the names the repository's test scan looks for.
    const j = (...p: string[]): string => p.join('');
    for (const bad of [j('navigator.media', 'Devices'), j('new Web', 'Socket(u)'), j('fe', 'tch (u)'), j('new Pointer', 'Event("x")')]) expect(DEVICES.test(bad), bad).toBe(true);
  });
});
