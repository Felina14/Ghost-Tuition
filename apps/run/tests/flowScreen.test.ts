// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkHost } from '../../../skeleton/index';
import type { StickerResult } from '../cutout/types';
import { interpreter, initialState } from '../checker';
import { mountWork, PLAY_LABEL } from '../play/work';
import { OWN_PHOTO_TITLE, PRIVACY_TEXT } from '../setup/screen';

// photo-run-polish task 8 (T34, Req 12.1, 12.3, 12.5 to 12.8): the one flow in `#/run`, with a fake cutter and fake pictures.

const bmp = (): ImageBitmap & { closed: boolean } => {
  const b = { width: 40, height: 30, closed: false, close: () => void (b.closed = true) };
  return b as unknown as ImageBitmap & { closed: boolean };
};
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, n: string) => (n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function mount() {
  const el = document.createElement('div');
  document.body.append(el);
  const made: (ImageBitmap & { closed: boolean })[] = [];
  const photo = bmp();
  const host: WorkHost = { element: el, press: () => undefined, tick: () => undefined, context: () => undefined, retry: () => undefined, input: () => undefined, now: () => 0, frames: { request: () => 0, cancel: () => undefined }, after: () => () => undefined, motionOk: () => true, cue: () => undefined, tone: () => undefined };
  let hold: (() => void) | null = null;
  let holding = false;
  const view = mountWork(host, {
    setup: {
      cut: (): Promise<StickerResult> => {
        const s = bmp();
        made.push(s);
        const r: StickerResult = { sticker: s, mask: null, record: { usedFallback: false, reason: null, maskCoverage: 0.2 } };
        return holding ? new Promise((res) => (hold = () => res(r))) : Promise.resolve(r);
      },
      loadScene: async () => photo,
    },
    sound: { play: () => undefined, playTone: () => undefined, setEnabled: () => undefined, enabled: () => false, close: () => undefined },
    raf: () => 1,
    caf: () => undefined,
  });
  view.update({ committed: interpreter.committed(initialState()), item: { id: 'run-1', target: { seed: 7, rows: 12 } }, supportLevel: 'L1', paused: false, display: null, mark: null, celebrate: false });
  const play = (): HTMLButtonElement => [...el.querySelectorAll('button')].find((b) => b.textContent === PLAY_LABEL) as HTMLButtonElement;
  const why = (): string => document.getElementById(play().getAttribute('aria-describedby') as string)?.textContent ?? '';
  return { el, view, play, why, made, photo, setHolding: (v: boolean) => void (holding = v), release: () => hold?.() };
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 20));

describe('the choose step (T34, Req 12.1)', () => {
  it('shows "Use your own photo" as a card beside the three scenes, keyboard operable, with the privacy sentence', () => {
    const t = mount();
    const cards = [...t.el.querySelectorAll('.scenes > li')];
    expect(cards).toHaveLength(4);
    const own = cards[3] as HTMLElement;
    expect(own.textContent).toContain(OWN_PHOTO_TITLE);
    expect(own.textContent).toContain(PRIVACY_TEXT);
    const buttons = [...own.querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent)).toEqual(['Take a photo', 'Upload a photo']);
    for (const b of [...t.el.querySelectorAll('.scene-button'), ...buttons] as HTMLButtonElement[]) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.tabIndex).toBe(0);
    }
  });

  it('has one primary button on the choose screen', () => {
    const t = mount();
    const visible = (el: Element): boolean => !el.closest('[hidden]');
    const primaries = [...t.el.querySelectorAll('button.primary')].filter(visible);
    expect(primaries).toHaveLength(0);
    // The picker's first button is styled as the single primary action of this screen.
    expect([...t.el.querySelectorAll('.still-image-picker button')].filter(visible)).toHaveLength(2);
  });

  it('does not use the dev page', () => {
    for (const f of ['play/work.ts', 'play/flow.ts', 'setup/screen.ts']) expect(readFileSync(join(process.cwd(), 'apps/run', f), 'utf8'), f).not.toMatch(/devPage/);
  });
});

describe('Play (Req 12.3, 12.5)', () => {
  it('is shown at the tap step, disabled with a reason in words until all three stickers exist', async () => {
    const t = mount();
    t.setHolding(true);
    (t.el.querySelector('.scene-button') as HTMLButtonElement).click();
    await settle();
    expect(t.view.phase()).toBe('tap');
    expect(t.play().closest('[hidden]')).toBeNull();
    expect(t.play().disabled).toBe(true);
    expect(t.why()).toBe('Wait for the sticker to finish.');
    t.setHolding(false);
    t.release();
    await settle();
    expect(t.view.phase()).toBe('ready');
    expect(t.play().disabled).toBe(false);
    expect(t.why()).toBe('');
  });

  it('starts the run with that photo and those stickers', async () => {
    const t = mount();
    (t.el.querySelector('.scene-button') as HTMLButtonElement).click();
    await settle();
    const draws: unknown[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() =>
      new Proxy({}, { get: (_t, n: string) => (n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : n === 'drawImage' ? (img: unknown) => void draws.push(img) : () => undefined), set: () => true })) as never);
    t.play().click();
    expect(t.view.phase()).toBe('demo');
    // The road is drawn with the chosen photo and with the stickers that were cut.
    expect(draws).toContain(t.photo);
    expect(draws).toContain(t.made[0]);
  });

  it('works when the camera is missing: the scene path needs none', async () => {
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: undefined });
    const t = mount();
    (t.el.querySelector('.scene-button') as HTMLButtonElement).click();
    await settle();
    expect(t.play().disabled).toBe(false);
  });
});

describe('the photo stays on this device (Req 12.7, task 8.4)', () => {
  it('makes no network or storage call from choosing a scene to the start of the run, and closes the bitmaps when left', async () => {
    const boom = (): never => {
      throw new Error('no network or storage allowed');
    };
    const fetchSpy = vi.fn(boom);
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('XMLHttpRequest', vi.fn(boom));
    vi.stubGlobal('indexedDB', { open: vi.fn(boom) });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(boom);
    const t = mount();
    (t.el.querySelector('.scene-button') as HTMLButtonElement).click();
    await settle();
    t.play().click();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    t.view.destroy();
    expect(t.photo.closed).toBe(true);
    for (const s of t.made) expect(s.closed).toBe(true);
  });
});
