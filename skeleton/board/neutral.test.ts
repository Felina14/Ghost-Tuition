import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Tasks 15.8 and 16.5: the Skeleton names no App and uses neutral words for the counter board and the prompt tokens (Req 1.10, 19.2, 19.6).
const root = join(import.meta.dirname, '../..');
const rel = (p: string): string => relative(root, p).split('\\').join('/');
const isTest = (p: string): boolean => /\.test\.[cm]?[jt]sx?$/.test(p);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const all = walk(join(root, 'skeleton')).filter((p) => /\.(ts|css|json|mjs)$/.test(p) && !isTest(p));
const added = [...walk(join(root, 'skeleton/board')), ...walk(join(root, 'skeleton/prompt')), ...walk(join(root, 'skeleton/zones'))].filter((p) => /\.(ts|css)$/.test(p) && !isTest(p));
const NAMES = /abacus|soroban|\brods?\b|\bbeads?\b/i;
/** Device names that no counter-board code may use: it draws and reads JSON, nothing else. */
const DEVICES = new RegExp(['get' + 'UserMedia', 'media' + 'Devices', '(?:webkit)?Audio' + 'Context', 'Web' + 'Socket', 'MediaRecorder', 'Pointer' + 'Event', 'XMLHttpRequest', 'localStorage', 'sessionStorage', 'indexedDB'].join('|').replace(/^/, '\\b(?:') + ')\\b|\\bfetch\\s*\\(|@media' + 'pipe');

describe('15.8: neutral words and no device code', () => {
  it('finds the files it is meant to scan', () => {
    expect(added.map(rel).sort()).toEqual([
      'skeleton/board/draw.ts', 'skeleton/board/layout.ts', 'skeleton/board/look.ts', 'skeleton/board/lozenge.ts', 'skeleton/board/mode.ts', 'skeleton/board/move.ts', 'skeleton/board/read.ts', 'skeleton/board/render.ts', 'skeleton/board/shade.ts', 'skeleton/board/slide.ts', 'skeleton/board/types.ts', 'skeleton/board/value.ts',
      'skeleton/prompt/model.ts', 'skeleton/prompt/read.ts', 'skeleton/prompt/render.ts', 'skeleton/prompt/stage.ts',
      'skeleton/zones/guide.ts', 'skeleton/zones/render.ts',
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
