// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MASK_MAX_COVERAGE, MASK_MIN_COVERAGE } from './constants';
import { describeCut, mountCutoutCheck } from './devCheck';
import { CHECK_FIXTURES } from './devFixtures';
import type { StickerResult } from './types';

// jsdom has no 2d canvas; the page skips drawing when there is no context.
HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const bmp = (): ImageBitmap => ({ width: 8, height: 6, close: () => undefined }) as unknown as ImageBitmap;
const result = (usedFallback: boolean, reason: 'tiny' | null, c: number | null): StickerResult => ({ sticker: bmp(), mask: c === null ? null : bmp(), record: { usedFallback, reason, maskCoverage: c } });
const read = (rel: string): string => readFileSync(new URL(rel, import.meta.url), 'utf8');

describe('check page (Req 1.11)', () => {
  it('uses two or three generated fixtures, each with a fixed tap in 0..1 and no external image', () => {
    expect(CHECK_FIXTURES.length).toBeGreaterThanOrEqual(2);
    expect(CHECK_FIXTURES.length).toBeLessThanOrEqual(3);
    for (const f of CHECK_FIXTURES) {
      expect(f.tap.x).toBeGreaterThanOrEqual(0);
      expect(f.tap.x).toBeLessThanOrEqual(1);
      expect(f.svg).not.toMatch(/href=|<image|https?:\/\/(?!www\.w3\.org)/);
    }
  });

  it('describes the cleaned shape next to its limits, and names the new reasons (photo-run-polish 6.6)', () => {
    const r: StickerResult = { ...result(true, null, 0.14), record: { usedFallback: true, reason: 'ragged', maskCoverage: 0.14 }, shape: { coverage: 0.14, bboxCoverage: 0.38, raggedRatio: 100.2 } };
    const lines = describeCut(r, { x: 0.5, y: 0.5 });
    expect(lines[1]).toBe('Fallback used: rounded crop (ragged)');
    expect(lines[3]).toBe('Cleaned shape: box 38.0% of the photo (keeps up to 40.0%), raggedness 100.2 (keeps up to 40; a disc is 12.6)');
    expect(describeCut(result(false, null, 0.2), { x: 0, y: 0 })[3]).toBe('Cleaned shape: none');
  });

  it('shows the cleaned mask as a fourth picture when the cut has one', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const page = mountCutoutCheck(document, root, { load: async () => bmp(), cut: async () => ({ ...result(false, null, 0.2), cleanedMask: bmp() }) });
    await new Promise((r) => setTimeout(r, 20));
    expect(root.querySelectorAll('figure')).toHaveLength(CHECK_FIXTURES.length * 4);
    expect(root.textContent).toContain('Cleaned mask (what the verdict judged)');
    page.destroy();
  });

  it('describes the tap, the fallback with its reason, and the coverage next to both thresholds', () => {
    const lines = describeCut(result(true, 'tiny', 0.004), { x: 0.5, y: 0.25 });
    expect(lines[0]).toBe('Tap: x 0.50, y 0.25');
    expect(lines[1]).toBe('Fallback used: rounded crop (tiny)');
    expect(lines[2]).toContain('0.4%');
    expect(lines[2]).toContain(`${(MASK_MIN_COVERAGE * 100).toFixed(1)}%`);
    expect(lines[2]).toContain(`${(MASK_MAX_COVERAGE * 100).toFixed(1)}%`);
    expect(describeCut(result(false, null, 0.3), { x: 0, y: 0 })[1]).toBe('Fallback used: none, the mask was used');
    expect(describeCut(result(true, null, null), { x: 0, y: 0 })[2]).toContain('no mask');
  });

  it('shows one row per fixture with the three images and the text, and has keyboard-reachable controls', async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const seen: number[] = [];
    const page = mountCutoutCheck(document, root, { load: async () => bmp(), cut: async (_i, tap) => (seen.push(tap.x), result(false, null, 0.2)) });
    await new Promise((r) => setTimeout(r, 20));
    expect(root.querySelectorAll('section.row')).toHaveLength(CHECK_FIXTURES.length);
    expect(seen).toEqual(CHECK_FIXTURES.map((f) => f.tap.x));
    expect(root.querySelectorAll('figure')).toHaveLength(CHECK_FIXTURES.length * 3);
    expect(root.textContent).toContain('Fallback used: none, the mask was used');
    expect(root.querySelector('button')?.textContent).toBe('Run again');
    expect(root.querySelector('label')?.textContent).toBe('Use my image');
    expect(root.querySelector('[role="status"]')).not.toBeNull();
    page.destroy();
    expect(root.childElementCount).toBe(0);
  });

  it('shows a failed cut as text instead of breaking the page', async () => {
    const root = document.createElement('div');
    mountCutoutCheck(document, root, { load: async () => bmp(), cut: async () => { throw new Error('boom'); } });
    await new Promise((r) => setTimeout(r, 20));
    expect(root.textContent).toContain('This row failed: boom');
  });

  it('is reachable only from the dev guard in main.ts, and is not exported, linked or registered', () => {
    const main = read('../../../src/main.ts');
    const at = main.indexOf('cutout/devCheck');
    expect(at).toBeGreaterThan(0);
    expect(main.slice(Math.max(0, at - 250), at)).toContain('import.meta.env.DEV');
    expect(main.match(/devCheck/g)).toHaveLength(1);
    expect(read('../../../skeleton/index.ts')).not.toMatch(/devCheck|devFixtures/);
    for (const f of ['../../../skeleton/shell/home.ts', '../../../skeleton/shell/registry.ts', '../../../skeleton/shell/router.ts', '../../../skeleton/shell/discovery.ts']) expect(read(f)).not.toMatch(/dev\/cutout|devCheck/);
  });
});
