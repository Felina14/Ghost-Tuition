// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { StickerResult, TapPoint } from '../../../skeleton/index';
import { mountSetup, OWN_PHOTO_TITLE, PRIVACY_TEXT, REASON_TEXT, stickerNote } from '../setup/screen';
import type { SetupResult } from '../setup/screen';
import type { SampleScene } from '../scenes/index';
import { SAMPLE_SCENES } from '../scenes/index';

HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

const bmp = (w = 40, h = 30): ImageBitmap => ({ width: w, height: h, closed: false, close() { (this as { closed: boolean }).closed = true; } }) as unknown as ImageBitmap;
const result = (fallback = false): StickerResult => ({ sticker: bmp(), mask: bmp(), record: { usedFallback: fallback, reason: fallback ? 'tiny' : null, maskCoverage: fallback ? 0 : 0.2 } });

interface Rig { root: HTMLElement; calls: TapPoint[]; completed: SetupResult[]; screen: ReturnType<typeof mountSetup>; release: () => void; pending: () => number }

/** Builds the screen with a cut that can be held open, so busy states can be checked. */
function rig(hold = false): Rig {
  const root = document.createElement('div');
  document.body.append(root);
  const calls: TapPoint[] = [];
  const completed: SetupResult[] = [];
  const waiting: (() => void)[] = [];
  const screen = mountSetup(document, root, {
    cut: (_i, tap) => {
      calls.push(tap);
      return hold ? new Promise((res) => waiting.push(() => res(result()))) : Promise.resolve(result(calls.length === 2));
    },
    onComplete: (r) => completed.push(r),
  });
  return { root, calls, completed, screen, release: () => waiting.shift()?.(), pending: () => waiting.length };
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const stageOf = (r: Rig): HTMLElement => r.root.querySelector('.stage') as HTMLElement;
const key = (el: HTMLElement, k: string, init: KeyboardEventInit = {}): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
const bubble = (r: Rig): string => r.root.querySelector('.bubble')?.textContent ?? '';

afterEach(() => void (document.body.innerHTML = ''));

describe('setup screen (Req 2.3, 2.4, 2.7)', () => {
  it('opens with the choose step, the two picture buttons and the privacy sentence', () => {
    const r = rig();
    expect(r.root.textContent).toContain(PRIVACY_TEXT);
    expect([...r.root.querySelectorAll('.still-image-picker button')].map((b) => b.textContent)).toEqual(['Take a photo', 'Upload a photo']);
    expect(r.root.querySelector('.stage')).toBeNull();
    expect(r.root.querySelector('.bubble')?.getAttribute('aria-live')).toBe('polite');
  });

  it('asks for hero, monster, treasure with a text prompt each, using keyboard taps (arrows then Enter)', async () => {
    const r = rig();
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    expect(bubble(r)).toMatch(/hero/i);
    const stage = stageOf(r);
    key(stage, 'ArrowRight');
    key(stage, 'ArrowDown', { shiftKey: true });
    key(stage, 'Enter');
    await settle();
    expect(r.calls[0]?.x).toBeCloseTo(0.52, 9);
    expect(r.calls[0]?.y).toBeCloseTo(0.6, 9);
    expect(bubble(r)).toMatch(/monster/i);
    key(stage, ' ');
    await settle();
    expect(bubble(r)).toMatch(/treasure/i);
    key(stage, 'Enter');
    await settle();
    expect(r.completed).toHaveLength(1);
    expect(r.completed[0]?.stickers).toHaveLength(3);
    expect(r.completed[0]?.taps).toHaveLength(3);
    expect(bubble(r)).toContain('All three are ready');
    expect(stage.getAttribute('aria-disabled')).toBe('true');
  });

  it('a pointer click places a tap at the clicked share of the photo', async () => {
    const r = rig();
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    const canvas = r.root.querySelector('.stage canvas') as HTMLElement;
    canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100, right: 210, bottom: 120, x: 10, y: 20, toJSON: () => ({}) });
    stageOf(r).dispatchEvent(new MouseEvent('click', { clientX: 60, clientY: 70, bubbles: true }));
    await settle();
    expect(r.calls).toEqual([{ x: 0.25, y: 0.5 }]);
  });

  it('shows each sticker in the tray with a note in words, including the fallback and why', async () => {
    const r = rig();
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    for (let i = 0; i < 3; i++) {
      key(stageOf(r), 'Enter');
      await settle();
    }
    const notes = [...r.root.querySelectorAll('.tray li span')].map((s) => s.textContent);
    expect(notes).toEqual(['Hero: cut out', 'Monster: rounded crop used (the automatic cut was too small)', 'Treasure: cut out']);
    expect(stickerNote('hero', { usedFallback: true, reason: 'failure', maskCoverage: null })).toContain('did not work');
  });

  it('T31: says why a rounded crop was used for every reason, and never calls a rounded crop "cut out" (photo-run-polish Req 10.4)', () => {
    const reasons = ['failure', 'tiny', 'whole_photo', 'too_big', 'ragged'] as const;
    expect(Object.keys(REASON_TEXT).sort()).toEqual([...reasons].sort());
    for (const reason of reasons) {
      const note = stickerNote('monster', { usedFallback: true, reason, maskCoverage: 0.2 });
      expect(note).toContain('rounded crop');
      expect(note).toContain(REASON_TEXT[reason]);
      expect(note).not.toMatch(/\bcut out\b/i);
    }
    expect(stickerNote('monster', { usedFallback: true, reason: 'ragged', maskCoverage: 0.2 })).toBe('Monster: rounded crop used (the cut-out was too ragged)');
    expect(stickerNote('monster', { usedFallback: true, reason: 'too_big', maskCoverage: 0.3 })).toBe('Monster: rounded crop used (the cut-out covered too much of the photo)');
    expect(stickerNote('hero', { usedFallback: false, reason: null, maskCoverage: 0.1 })).toBe('Hero: cut out');
  });

  it('ignores taps while a cut is running and when all three are placed', async () => {
    const r = rig(true);
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(stageOf(r), 'Enter');
    key(stageOf(r), 'Enter');
    expect(r.calls).toHaveLength(1);
    expect(bubble(r)).toMatch(/cutting/i);
    for (let i = 0; i < 3; i++) {
      r.release();
      await settle();
      key(stageOf(r), 'Enter');
    }
    r.release();
    await settle();
    key(stageOf(r), 'Enter');
    await settle();
    expect(r.calls).toHaveLength(3);
  });

  it('keeps the same step when a cut throws, and says so', async () => {
    const root = document.createElement('div');
    const screen = mountSetup(document, root, { cut: async () => { throw new Error('x'); } });
    screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(root.querySelector('.stage') as HTMLElement, 'Enter');
    await settle();
    expect(root.querySelector('.bubble')?.textContent).toMatch(/couldn't cut that out.*hero/i);
    expect(root.querySelectorAll('.tray li')).toHaveLength(0);
  });
});

describe('sample scenes on the choose step (Req 2.5, 2.6)', () => {
  const sceneRig = (cut?: (t: TapPoint) => Promise<StickerResult>): Rig & { loaded: string[] } => {
    const root = document.createElement('div');
    document.body.append(root);
    const calls: TapPoint[] = [];
    const completed: SetupResult[] = [];
    const loaded: string[] = [];
    const screen = mountSetup(document, root, {
      cut: (_i, tap) => (calls.push(tap), cut ? cut(tap) : Promise.resolve(result())),
      loadScene: async (s: SampleScene) => (loaded.push(s.id), bmp()),
      onComplete: (r) => completed.push(r),
    });
    return { root, calls, completed, screen, loaded, release: () => undefined, pending: () => 0 };
  };

  it('offers the three scenes and a fourth card "Use your own photo" beside them, each scene a real button with a description', () => {
    const r = sceneRig();
    const headings = [...r.root.querySelectorAll('.choose h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Pick a scene or use your own photo']);
    const cards = [...r.root.querySelectorAll('.scenes > li')];
    expect(cards).toHaveLength(4);
    expect(cards[3]?.className).toBe('own-photo');
    expect(cards[3]?.querySelector('.own-title')?.textContent).toBe(OWN_PHOTO_TITLE);
    expect(cards[3]?.getAttribute('aria-labelledby')).toBe('run-setup-own-title');
    expect(cards[3]?.textContent).toContain(PRIVACY_TEXT);
    const all = [...r.root.querySelectorAll('.choose button')];
    expect(all.slice(0, 3).map((b) => b.querySelector('span')?.textContent)).toEqual(SAMPLE_SCENES.map((s) => s.title));
    expect(all.slice(3).map((b) => b.textContent)).toEqual(['Take a photo', 'Upload a photo']);
    for (const b of all.slice(0, 3)) {
      const desc = r.root.querySelector(`#${b.getAttribute('aria-describedby')}`);
      expect(desc?.textContent?.length).toBeGreaterThan(20);
      expect(b.querySelector('img')?.getAttribute('alt')).toBe('');
    }
  });

  it('cuts the scene\'s default taps in hero, monster, treasure order and completes', async () => {
    const r = sceneRig();
    (r.root.querySelector('.scene-button') as HTMLButtonElement).click();
    await new Promise((res) => setTimeout(res, 20));
    const scene = SAMPLE_SCENES[0] as SampleScene;
    expect(r.loaded).toEqual([scene.id]);
    expect(r.calls).toEqual([scene.taps.hero, scene.taps.monster, scene.taps.treasure]);
    expect(r.completed).toHaveLength(1);
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(3);
    expect((r.root.querySelector('.choose') as HTMLElement).hidden).toBe(true);
  });

  it('stops after a failed cut and leaves the learner on that step', async () => {
    let n = 0;
    const r = sceneRig(async () => {
      if (++n === 2) throw new Error('x');
      return result();
    });
    (r.root.querySelector('.scene-button') as HTMLButtonElement).click();
    await new Promise((res) => setTimeout(res, 20));
    expect(r.calls).toHaveLength(2);
    expect(r.completed).toHaveLength(0);
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(1);
    expect(r.root.querySelector('.bubble')?.textContent).toMatch(/couldn't cut that out.*monster/i);
  });

  it('says so in words when a scene cannot be drawn, and stays on the choose step', async () => {
    const root = document.createElement('div');
    mountSetup(document, root, { cut: async () => result(), loadScene: async () => { throw new Error('x'); } });
    (root.querySelector('.scene-button') as HTMLButtonElement).click();
    await new Promise((res) => setTimeout(res, 0));
    expect(root.querySelector('.bubble')?.textContent).toMatch(/couldn't open that scene/i);
    expect((root.querySelector('.choose') as HTMLElement).hidden).toBe(false);
  });
});

describe('Tools tray and Undo (Req 2.4)', () => {
  it('is collapsed by default with aria-expanded and aria-controls, opens, and Esc closes and returns focus', () => {
    const r = rig();
    const toggle = r.root.querySelector('button[aria-controls]') as HTMLButtonElement;
    const panel = r.root.querySelector(`#${toggle.getAttribute('aria-controls')}`) as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidden).toBe(true);
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    panel.querySelector('button')?.focus();
    key(panel, 'Escape');
    expect(panel.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('keeps Undo in place but disabled with a text reason when there is nothing to undo or a cut is running', async () => {
    const r = rig(true);
    const undo = [...r.root.querySelectorAll('button')].find((b) => b.textContent === 'Undo last tap') as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(r.root.querySelector(`#${undo.getAttribute('aria-describedby')}`)?.textContent).toBe('Nothing to undo yet.');
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(stageOf(r), 'Enter');
    expect(undo.disabled).toBe(true);
    expect(r.root.querySelector(`#${undo.getAttribute('aria-describedby')}`)?.textContent).toBe('Wait for the cut to finish.');
  });

  it('removes the last sticker, closes its bitmap and goes back to that step', async () => {
    const r = rig();
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(stageOf(r), 'Enter');
    await settle();
    key(stageOf(r), 'Enter');
    await settle();
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(2);
    const undo = [...r.root.querySelectorAll('button')].find((b) => b.textContent === 'Undo last tap') as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    undo.click();
    expect(r.root.querySelectorAll('.tray li')).toHaveLength(1);
    expect(bubble(r)).toMatch(/monster/i);
    key(stageOf(r), 'Enter');
    await settle();
    key(stageOf(r), 'Enter');
    await settle();
    expect(r.completed).toHaveLength(1);
  });
});

describe('leaving the screen (Req 1.10)', () => {
  it('closes the photo and every sticker bitmap and empties the root', async () => {
    const r = rig();
    const photo = bmp();
    r.screen.usePhoto({ source: 'file', bitmap: photo });
    key(stageOf(r), 'Enter');
    await settle();
    r.screen.destroy();
    expect((photo as unknown as { closed: boolean }).closed).toBe(true);
    expect(r.root.childElementCount).toBe(0);
  });

  it('drops and closes a cut that finishes after the screen was left', async () => {
    const r = rig(true);
    r.screen.usePhoto({ source: 'file', bitmap: bmp() });
    key(stageOf(r), 'Enter');
    r.screen.destroy();
    r.release();
    await settle();
    expect(r.completed).toHaveLength(0);
    expect(r.root.childElementCount).toBe(0);
  });
});
