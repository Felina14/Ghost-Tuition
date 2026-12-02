// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import type { StickerResult, TapPoint } from '../../../skeleton/index';
import { mountSetup, TAP_AGAIN_BUSY_TEXT } from '../setup/screen';
import type { SetupResult } from '../setup/screen';
import { redoPromptFor, replaceAt, tapAgainLabel } from '../setup/steps';

// photo-run-polish task 7 (Req 11): "Tap again" redoes one sticker and leaves the other two exactly as they were.

HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
afterEach(() => void (document.body.innerHTML = ''));

describe('replaceAt (task 7.1)', () => {
  it('replaces one item and keeps every other item the very same object', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ v: fc.integer() }), { minLength: 1, maxLength: 6 }), fc.nat(), (list, n) => {
        const i = n % list.length;
        const item = { v: -1 };
        const out = replaceAt(list, i, item);
        expect(out).toHaveLength(list.length);
        expect(out[i]).toBe(item);
        out.forEach((v, k) => {
          if (k !== i) expect(v).toBe(list[k]);
        });
        expect(list[i]).not.toBe(item);
      }),
    );
  });

  it('leaves the list unchanged for an index outside it', () => {
    const list = [1, 2, 3];
    for (const i of [-1, 3, 1.5, Number.NaN]) expect(replaceAt(list, i, 9)).toBe(list);
  });
});

const bmp = (): ImageBitmap & { closed: boolean } => {
  const b = { width: 40, height: 30, closed: false, close: () => void (b.closed = true) };
  return b as unknown as ImageBitmap & { closed: boolean };
};
type Bmp = ReturnType<typeof bmp>;
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const key = (el: Element, k: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

/** The setup with a fake cutter; `hold` keeps each cut open until released, so the busy state can be seen. */
function rig() {
  const root = document.createElement('div');
  document.body.append(root);
  const completed: SetupResult[] = [];
  const cuts: TapPoint[] = [];
  let hold = false;
  const waiting: (() => void)[] = [];
  const make = (): StickerResult => ({ sticker: bmp(), mask: bmp(), cleanedMask: bmp(), record: { usedFallback: false, reason: null, maskCoverage: 0.2 } });
  const screen = mountSetup(document, root, {
    cut: (_i, tap) => {
      cuts.push(tap);
      const r = make();
      return hold ? new Promise((res) => waiting.push(() => res(r))) : Promise.resolve(r);
    },
    onComplete: (r) => completed.push(r),
  });
  const stage = (): HTMLElement => root.querySelector('.stage') as HTMLElement;
  const again = (role: string): HTMLButtonElement => root.querySelector(`button.tap-again[data-role="${role}"]`) as HTMLButtonElement;
  const bubble = (): string => root.querySelector('.bubble')?.textContent ?? '';
  const placeAll = async (): Promise<void> => {
    screen.usePhoto({ source: 'file', bitmap: bmp() });
    for (let i = 0; i < 3; i++) {
      key(stage(), 'ArrowRight');
      key(stage(), 'Enter');
      await settle();
    }
  };
  return { root, completed, cuts, screen, stage, again, bubble, placeAll, setHold: (v: boolean) => void (hold = v), release: () => waiting.shift()?.() };
}

describe('"Tap again" (T32, Req 11)', () => {
  it('gives every sticker a "Tap again" button whose name includes its role, keyboard reachable', async () => {
    const r = rig();
    await r.placeAll();
    for (const role of ['hero', 'monster', 'treasure'] as const) {
      const b = r.again(role);
      expect(b.textContent).toBe('Tap again');
      expect(b.getAttribute('aria-label')).toBe(tapAgainLabel(role));
      expect(b.tagName).toBe('BUTTON');
      expect(b.disabled).toBe(false);
    }
    expect(tapAgainLabel('monster')).toBe('Tap again for the monster');
  });

  it('redoes only that sticker: the other two stickers and taps are the same objects, and the old bitmap is closed', async () => {
    const r = rig();
    await r.placeAll();
    const before = r.completed[0] as SetupResult;
    r.again('monster').click();
    expect(r.bubble()).toBe(redoPromptFor('monster'));
    expect(document.activeElement).toBe(r.stage());
    key(r.stage(), 'ArrowDown');
    key(r.stage(), 'Enter');
    await settle();
    const after = r.completed[1] as SetupResult;
    expect(r.completed).toHaveLength(2);
    expect(after.stickers[0]).toBe(before.stickers[0]);
    expect(after.stickers[2]).toBe(before.stickers[2]);
    expect(after.stickers[1]).not.toBe(before.stickers[1]);
    expect(after.taps[0]).toBe(before.taps[0]);
    expect(after.taps[2]).toBe(before.taps[2]);
    expect(after.taps[1]).not.toEqual(before.taps[1]);
    expect((before.stickers[1]?.sticker as Bmp).closed).toBe(true);
    expect((before.stickers[0]?.sticker as Bmp).closed).toBe(false);
    // The new cut's mask pictures are released once read; only the sticker is kept.
    expect((after.stickers[1]?.cleanedMask as Bmp).closed).toBe(true);
    expect(r.cuts).toHaveLength(4);
  });

  it('works before all three exist, and the next normal tap goes on to the step that was waiting', async () => {
    const r = rig();
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(r.stage(), 'Enter');
    await settle();
    r.again('hero').click();
    key(r.stage(), 'ArrowLeft');
    key(r.stage(), 'Enter');
    await settle();
    expect(r.bubble()).toMatch(/monster/i);
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(1);
    key(r.stage(), 'Enter');
    await settle();
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(2);
  });

  it('Escape keeps the old sticker and tap, and returns focus to that button', async () => {
    const r = rig();
    await r.placeAll();
    const old = r.root.querySelector('.tray li:nth-child(3) canvas, .tray li:nth-child(3) img');
    r.again('treasure').click();
    key(r.stage(), 'Escape');
    await settle();
    expect(r.cuts).toHaveLength(3);
    expect(r.completed).toHaveLength(1);
    expect(document.activeElement).toBe(r.again('treasure'));
    expect(r.bubble()).toContain('All three are ready');
    expect(r.root.querySelector('.tray li:nth-child(3) canvas, .tray li:nth-child(3) img')?.outerHTML).toBe(old?.outerHTML);
    expect((r.completed[0]?.stickers[2]?.sticker as Bmp).closed).toBe(false);
    expect(r.root.querySelector('.tray li.redo')).toBeNull();
    // After Escape a tap on the photo changes nothing: all three are placed.
    key(r.stage(), 'Enter');
    await settle();
    expect(r.cuts).toHaveLength(3);
  });

  it('Escape from the button itself also cancels', async () => {
    const r = rig();
    await r.placeAll();
    r.again('hero').click();
    key(r.again('hero'), 'Escape');
    expect(r.root.querySelector('.tray li.redo')).toBeNull();
  });

  it('is disabled with a visible reason while a cut runs', async () => {
    const r = rig();
    await r.placeAll();
    r.setHold(true);
    r.again('hero').click();
    key(r.stage(), 'Enter');
    await settle();
    for (const role of ['hero', 'monster', 'treasure']) {
      const b = r.again(role);
      expect(b.disabled).toBe(true);
      expect(document.getElementById(b.getAttribute('aria-describedby') as string)?.textContent).toBe(TAP_AGAIN_BUSY_TEXT);
    }
    r.release();
    await settle();
    expect(r.again('hero').disabled).toBe(false);
    expect(r.completed).toHaveLength(2);
  });

  it('keeps the button at least the 48 px control height (44 px hit area or more) with a visible focus ring', () => {
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('');
    const r = rig();
    const style = [...r.root.querySelectorAll('style')].map((s) => s.textContent).join('') + css;
    expect(style).toMatch(/\.run-setup button\{[^}]*min-height:var\(--bones-control-height\)/);
    expect(style).toMatch(/\.run-setup button:focus-visible/);
  });
});
