// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../../../skeleton/index';
import { PHOTO_MAX_SIDE_PX } from '../constants';
import { fitSize } from './fit';
import { pickStillImage, showBitmap, STILL_IMAGE_ERROR_TEXT, stillImageButtons } from './pick';

HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const bmp = (w = 10, h = 8): ImageBitmap => ({ width: w, height: h, close: () => undefined }) as unknown as ImageBitmap;

/** Waits for the hidden input the picker added, then fires an event on it, like a user finishing the dialog. */
async function userChooses(files: File[] | 'cancel'): Promise<HTMLInputElement> {
  await Promise.resolve();
  const input = document.body.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no input');
  if (files === 'cancel') input.dispatchEvent(new Event('cancel'));
  else {
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
  }
  return input;
}

afterEach(() => void (document.body.innerHTML = ''));

describe('pickStillImage (Req 2.1, 2.2)', () => {
  it('camera path: a file input that accepts images and asks the phone camera to capture', async () => {
    const p = pickStillImage('camera', { decode: async () => bmp() });
    const input = await userChooses([new File(['x'], 'a.jpg', { type: 'image/jpeg' })]);
    expect(input.accept).toBe('image/*');
    expect(input.getAttribute('capture')).toBe('environment');
    const r = await p;
    expect(r?.source).toBe('camera');
    expect(r?.bitmap.width).toBe(10);
  });

  it('file path: the same input without capture', async () => {
    const p = pickStillImage('file', { decode: async () => bmp() });
    const input = await userChooses([new File(['x'], 'a.png', { type: 'image/png' })]);
    expect(input.hasAttribute('capture')).toBe(false);
    expect((await p)?.source).toBe('file');
  });

  it('removes its input afterwards and keeps nothing in the page', async () => {
    const p = pickStillImage('file', { decode: async () => bmp() });
    await userChooses([new File(['x'], 'a.png')]);
    await p;
    expect(document.body.querySelector('input')).toBeNull();
  });

  it('returns null when the learner cancels, and when no file arrives', async () => {
    const a = pickStillImage('file', { decode: async () => bmp() });
    await userChooses('cancel');
    expect(await a).toBeNull();
    const b = pickStillImage('file', { decode: async () => bmp() });
    await userChooses([]);
    expect(await b).toBeNull();
  });

  it('returns null with a visible message when the file cannot be decoded', async () => {
    const prev = setDiagnosticSink(() => undefined);
    const said: string[] = [];
    const p = pickStillImage('file', { decode: async () => { throw new Error('bad'); }, onMessage: (t) => said.push(t) });
    await userChooses([new File(['x'], 'a.txt', { type: 'text/plain' })]);
    expect(await p).toBeNull();
    expect(said).toEqual([STILL_IMAGE_ERROR_TEXT]);
    setDiagnosticSink(prev);
  });

  it('never starts the tracking camera, a landmarker or a network call: the source has none', () => {
    const dir = join(process.cwd(), 'apps/run/stillImage');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
      const code = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      const banned = [['get', 'UserMedia'], ['media', 'Devices'], ['@media', 'pipe'], ['land', 'marker'], ['track', 'er'], ['XMLHttp', 'Request'], ['Web', 'Socket'], ['send', 'Beacon'], ['local', 'Storage'], ['indexed', 'DB']].map((p) => p.join(''));
      expect(code, f).not.toMatch(new RegExp(`${banned.join('|')}|\\bfetch\\s*\\(`, 'i'));
    }
  });
});

describe('photo size', () => {
  it('shrinks to PHOTO_MAX_SIDE_PX on the longer side and never enlarges', () => {
    expect(fitSize(4032, 3024, PHOTO_MAX_SIDE_PX)).toEqual({ width: 1280, height: 960 });
    expect(fitSize(3024, 4032, PHOTO_MAX_SIDE_PX)).toEqual({ width: 960, height: 1280 });
    expect(fitSize(800, 600, PHOTO_MAX_SIDE_PX)).toEqual({ width: 800, height: 600 });
  });
});

describe('stillImageButtons', () => {
  it('has a real button for each path, with a polite status line, and reports a chosen picture', async () => {
    const got: string[] = [];
    const ui = stillImageButtons(document, (c) => got.push(c.source), { decode: async () => bmp() });
    document.body.append(ui.element);
    const buttons = [...ui.element.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Take a photo', 'Upload a photo']);
    expect(buttons.every((b) => b.type === 'button')).toBe(true);
    expect(ui.element.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
    buttons[1]?.click();
    await userChooses([new File(['x'], 'a.png')]);
    await new Promise((r) => setTimeout(r, 0));
    expect(got).toEqual(['file']);
  });

  it('shows the error text in the status line when decoding fails', async () => {
    const prev = setDiagnosticSink(() => undefined);
    const ui = stillImageButtons(document, () => undefined, { decode: async () => { throw new Error('x'); } });
    document.body.append(ui.element);
    ui.element.querySelector('button')?.click();
    await userChooses([new File(['x'], 'a.png')]);
    await new Promise((r) => setTimeout(r, 0));
    expect(ui.element.querySelector('[role="status"]')?.textContent).toBe(STILL_IMAGE_ERROR_TEXT);
    setDiagnosticSink(prev);
  });
});

describe('showBitmap', () => {
  it('gives an element with the label as its accessible name and the bitmap size', () => {
    const e = showBitmap(document, bmp(30, 20), 'A sticker', 'x');
    expect(e.getAttribute('role')).toBe('img');
    expect(e.getAttribute('aria-label')).toBe('A sticker');
    expect(e.className).toBe('x');
    expect((e as HTMLCanvasElement).width).toBe(30);
  });
});
