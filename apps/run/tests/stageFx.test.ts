// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { isMotionReduced } from '../../../skeleton/index';
import { PRE_RUN_HINT, PRE_RUN_TITLE } from '../draw/constants';
import type { RunAssets } from '../draw/render';
import { newRun } from '../game/step';
import type { RunState } from '../game/types';
import { createRunStage } from '../play/stage';
import { READY_TEXT } from '../play/work';

const bmp = (): ImageBitmap => ({ width: 10, height: 10, close: () => undefined }) as unknown as ImageBitmap;
const assets: RunAssets = { photo: bmp(), hero: bmp(), monster: bmp(), treasure: bmp() };
HTMLCanvasElement.prototype.getContext = (() =>
  new Proxy({}, { get: (_t, n: string) => (n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
afterEach(() => {
  document.body.innerHTML = '';
  delete document.documentElement.dataset['reducedMotion'];
});

const mount = () => {
  const root = document.createElement('div');
  document.body.append(root);
  const stage = createRunStage(document, root, { assets: () => assets, reducedMotion: () => true, raf: () => 1, caf: () => undefined });
  return { root, stage };
};
const live = (root: HTMLElement): string => root.querySelector('[aria-live="polite"]')?.textContent ?? '';

describe('screen-reader text for the canvas (T22, Req 7.5, 7.6, 7.8)', () => {
  it('keeps the header for screen readers but hides it visually, never with display:none or aria-hidden', () => {
    const { root, stage } = mount();
    stage.show(null, [], newRun(1, 'L1'), 0);
    const header = root.querySelector('.run-header') as HTMLElement;
    expect(header.classList.contains('run-sr-only')).toBe(true);
    expect(header.getAttribute('aria-hidden')).toBeNull();
    expect(header.hidden).toBe(false);
    const css = [...root.querySelectorAll('style')].map((s) => s.textContent).join('');
    expect(css).toMatch(/\.run-sr-only\{[^}]*clip/);
    expect(css).not.toMatch(/\.run-sr-only\{[^}]*display:\s*none/);
    expect(header.textContent).toContain('Lives: 3 of 3');
  });

  it('says the end overlay words with the end of the run, and the start overlay words are in the start text', () => {
    const { root, stage } = mount();
    const ended: RunState = { ...newRun(1, 'L1'), lives: 0, score: 42, status: 'ended' };
    stage.show(null, [{ kind: 'ended' }], ended, 100);
    expect(live(root)).toContain('Caught!');
    expect(live(root)).toContain('Score: 42.');
    expect(live(root)).toContain('The run is over.');
    expect(READY_TEXT).toContain(PRE_RUN_TITLE);
    expect(READY_TEXT).toContain(PRE_RUN_HINT);
  });

  it('says nothing for the overlay during Bones\'s demo', () => {
    const { root, stage } = mount();
    stage.show(null, [], { ...newRun(1, 'L1'), lives: 0, status: 'ended' }, 100, { demo: true });
    expect(live(root)).toBe('');
  });
});

describe('the Motion toggle (T26, Req 8.5)', () => {
  it('can turn motion off, and cannot turn it on against the OS setting', () => {
    const setOs = (reduce: boolean): void => {
      window.matchMedia = ((q: string) => ({ matches: reduce && q.includes('reduce'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia;
    };
    setOs(false);
    expect(isMotionReduced(document)).toBe(false);
    document.documentElement.dataset['reducedMotion'] = 'true';
    expect(isMotionReduced(document)).toBe(true);
    setOs(true);
    document.documentElement.dataset['reducedMotion'] = 'false';
    expect(isMotionReduced(document)).toBe(true);
  });

  it('is read on every frame by the stage, so turning it off during a run takes effect at once', () => {
    let reduced = false;
    const root = document.createElement('div');
    document.body.append(root);
    const reads: boolean[] = [];
    const stage = createRunStage(document, root, { assets: () => assets, reducedMotion: () => (reads.push(reduced), reduced), raf: () => 1, caf: () => undefined });
    stage.show(null, [], newRun(1, 'L1'), 0);
    reduced = true;
    stage.show(null, [], newRun(1, 'L1'), 16);
    expect(reads).toContain(false);
    expect(reads.at(-1)).toBe(true);
  });
});
