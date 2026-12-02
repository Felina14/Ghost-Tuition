// @vitest-environment jsdom
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createPlayfield, playfieldWidth } from './playfield';
import type { DrawSurface, PlayfieldKey, PlayfieldTap } from './playfield';

interface Rig {
  frames: ((t: number) => void)[];
  cancelled: number[];
  raf: (cb: (t: number) => void) => number;
  caf: (h: number) => void;
}
const rig = (): Rig => {
  const r: Rig = {
    frames: [],
    cancelled: [],
    raf: (cb) => (r.frames.push(cb), r.frames.length),
    caf: (h) => void r.cancelled.push(h),
  };
  return r;
};

beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => void (document.body.innerHTML = ''));

const make = (over: { onKey?: (k: PlayfieldKey) => boolean; onTap?: (t: PlayfieldTap) => void } = {}, r: Rig = rig()) => {
  const root = document.createElement('div');
  document.body.append(root);
  const field = createPlayfield(document, root, { label: 'A game', hint: 'Press keys.', hooks: over, raf: r.raf, caf: r.caf });
  return { root, field, r, stage: root.querySelector('.playfield') as HTMLElement, canvas: root.querySelector('canvas') as HTMLCanvasElement };
};

describe('playfield (photo-run Req 4.1 to 4.4)', () => {
  it('is one focusable group with an accessible name, a visible hint tied to it, and a hidden canvas', () => {
    const { stage, root, canvas } = make();
    expect(stage.tabIndex).toBe(0);
    expect(stage.getAttribute('role')).toBe('group');
    expect(stage.getAttribute('aria-label')).toBe('A game');
    const hint = root.querySelector(`#${stage.getAttribute('aria-describedby')}`);
    expect(hint?.textContent).toBe('Press keys.');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
  });

  it('passes keys on with repeat and shift, prevents the default only when the hook used the key, and ignores Ctrl, Alt and Meta combinations', () => {
    const seen: PlayfieldKey[] = [];
    const { stage } = make({ onKey: (k) => (seen.push(k), k.key === 'ArrowLeft') });
    const press = (key: string, init: KeyboardEventInit = {}): boolean => stage.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    expect(press('ArrowLeft')).toBe(false);
    expect(press('x')).toBe(true);
    press('ArrowLeft', { repeat: true, shiftKey: true });
    press('ArrowLeft', { ctrlKey: true });
    press('a', { metaKey: true });
    expect(seen).toEqual([
      { key: 'ArrowLeft', repeat: false, shift: false },
      { key: 'x', repeat: false, shift: false },
      { key: 'ArrowLeft', repeat: true, shift: true },
    ]);
  });

  it('gives a click as a share of the stage, so the left and right halves can be told apart, and clamps it', () => {
    const taps: PlayfieldTap[] = [];
    const { stage, canvas } = make({ onTap: (t) => taps.push(t) });
    canvas.getBoundingClientRect = () => ({ left: 100, top: 50, width: 400, height: 200, right: 500, bottom: 250, x: 100, y: 50, toJSON: () => ({}) });
    stage.dispatchEvent(new MouseEvent('click', { clientX: 150, clientY: 100, bubbles: true }));
    stage.dispatchEvent(new MouseEvent('click', { clientX: 450, clientY: 240, bubbles: true }));
    stage.dispatchEvent(new MouseEvent('click', { clientX: 0, clientY: 9999, bubbles: true }));
    expect(taps).toEqual([{ x: 0.125, y: 0.25 }, { x: 0.875, y: 0.95 }, { x: 0, y: 1 }]);
  });

  it('ignores a click when the stage has no size yet', () => {
    const taps: PlayfieldTap[] = [];
    const { stage } = make({ onTap: (t) => taps.push(t) });
    stage.dispatchEvent(new MouseEvent('click', { clientX: 5, clientY: 5, bubbles: true }));
    expect(taps).toEqual([]);
  });

  it('runs the frame loop: the first frame has dt 0, later ones the time since the previous in seconds, and it stops when asked', () => {
    const r = rig();
    const { field } = make({}, r);
    const dts: number[] = [];
    field.start((dt) => dts.push(dt));
    r.frames[0]?.(1000);
    r.frames[1]?.(1016);
    r.frames[2]?.(1066);
    expect(dts[0]).toBe(0);
    expect(dts[1]).toBeCloseTo(0.016, 9);
    expect(dts[2]).toBeCloseTo(0.05, 9);
    field.stop();
    expect(r.cancelled).toHaveLength(1);
  });

  it('skips frames while the page is hidden and restarts dt from 0 when it is shown again', () => {
    const r = rig();
    const { field } = make({}, r);
    const dts: number[] = [];
    field.start((dt) => dts.push(dt));
    r.frames[0]?.(0);
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    r.frames[1]?.(5000);
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    r.frames[2]?.(9000);
    expect(dts).toEqual([0, 0]);
  });

  it('does not start a second loop when started twice, and destroy stops it and removes the stage', () => {
    const r = rig();
    const { field, root } = make({}, r);
    field.start(() => undefined);
    field.start(() => undefined);
    expect(r.frames).toHaveLength(1);
    field.destroy();
    expect(r.cancelled).toHaveLength(1);
    expect(root.querySelector('.playfield')).toBeNull();
  });

  it('paints through a narrow surface sized in CSS pixels, and does nothing when there is no drawing context', () => {
    const { field, canvas } = make();
    canvas.getContext = (() => null) as unknown as typeof canvas.getContext;
    let called = 0;
    field.paint(() => void called++);
    expect(called).toBe(0);
    const calls: string[] = [];
    canvas.getContext = (() => ({ setTransform: () => calls.push('t'), clearRect: () => calls.push('c') })) as unknown as typeof canvas.getContext;
    let size: [number, number] = [0, 0];
    field.paint((s: DrawSurface, w, h) => {
      size = [w, h];
      expect(s).toBeDefined();
    });
    expect(calls).toEqual(['t', 'c']);
    expect(size).toEqual([640, 480]);
  });

  it('gives a token colour, or currentColor when the token is not set', () => {
    const { field, stage } = make();
    expect(field.token('bone')).toBe('currentColor');
    stage.style.setProperty('--bones-bone', ' #f4efe4 ');
    expect(field.token('bone')).toBe('#f4efe4');
  });
});

const chromeH = Number(/--bones-chrome-h:\s*(\d+)px/.exec(readFileSync(join(__dirname, '../ui/tokens.css'), 'utf8'))?.[1]);

describe('generic drawing support (photo-run-polish task 2, Req 3, 4)', () => {
  it('T8: a surface that implements exactly the four new members is a DrawSurface member set', () => {
    type New = Pick<DrawSurface, 'createLinearGradient' | 'ellipse' | 'rotate' | 'quadraticCurveTo'>;
    const fake: New = {
      createLinearGradient: () => ({ addColorStop: () => undefined }) as unknown as CanvasGradient,
      ellipse: () => undefined,
      rotate: () => undefined,
      quadraticCurveTo: () => undefined,
    };
    expect(Object.keys(fake).sort()).toEqual(['createLinearGradient', 'ellipse', 'quadraticCurveTo', 'rotate']);
    const used = (s: DrawSurface): void => {
      s.rotate(0.1);
      s.ellipse(0, 0, 1, 1, 0, 0, 1);
      s.quadraticCurveTo(0, 0, 1, 1);
      s.fillStyle = s.createLinearGradient(0, 0, 0, 1);
    };
    expect(typeof used).toBe('function');
  });

  it('T9: sizes follow maxWidth, the viewport and (with maxWidth) the height', () => {
    const base = { aspect: 16 / 10, chromeH, fitHeight: true };
    expect(chromeH).toBeGreaterThan(0);
    expect(playfieldWidth({ ...base, maxWidth: 1120, viewportW: 1600, viewportH: 2000 })).toBe(1120);
    expect(playfieldWidth({ ...base, maxWidth: 1120, viewportW: 360, viewportH: 2000 })).toBe(360);
    expect(playfieldWidth({ ...base, maxWidth: 1120, viewportW: 1280, viewportH: 720 })).toBeCloseTo((720 - chromeH) * 1.6, 9);
    expect(playfieldWidth({ ...base, maxWidth: 960, aspect: 4 / 3, viewportW: 1280, viewportH: 100, fitHeight: false })).toBe(960);
    // The 16:10 height at 1120 wide is 700.
    expect(1120 / 1.6).toBe(700);
  });

  it('T9: the width never exceeds the viewport (no horizontal overflow, at 320 px included) or maxWidth', () => {
    fc.assert(
      fc.property(fc.integer({ min: 200, max: 3000 }), fc.integer({ min: 200, max: 2000 }), fc.integer({ min: 200, max: 1600 }), fc.boolean(), (viewportW, viewportH, maxWidth, fitHeight) => {
        const w = playfieldWidth({ maxWidth, aspect: 1.6, viewportW, viewportH, chromeH, fitHeight });
        expect(w).toBeLessThanOrEqual(viewportW);
        expect(w).toBeLessThanOrEqual(maxWidth);
        if (fitHeight) expect(w / 1.6).toBeLessThanOrEqual(Math.max(0, viewportH - chromeH) + 1e-9);
      }),
    );
  });

  it('T9: the element carries the options as CSS variables, and callers without options keep 960 px and no height limit', () => {
    const plain = make();
    const wrapPlain = plain.root.firstElementChild as HTMLElement;
    expect(wrapPlain.style.getPropertyValue('--playfield-max')).toBe('960px');
    expect(wrapPlain.style.getPropertyValue('--playfield-by-height')).toBe('');
    expect(plain.canvas.height).toBe(Math.round(640 / (4 / 3)));
    const root = document.createElement('div');
    document.body.append(root);
    const wide = createPlayfield(document, root, { label: 'g', hint: 'h', hooks: {}, aspect: 16 / 10, maxWidth: 1120, raf: rig().raf, caf: () => undefined });
    const wrap = root.firstElementChild as HTMLElement;
    expect(wrap.style.getPropertyValue('--playfield-max')).toBe('1120px');
    expect(wrap.style.getPropertyValue('--playfield-by-height')).toContain('100cqh - var(--bones-playfield-room, var(--bones-chrome-h))');
    expect(wrap.style.getPropertyValue('--playfield-by-height')).toContain('1.6');
    expect((root.querySelector('canvas') as HTMLCanvasElement).height).toBe(400);
    wide.destroy();
  });

  it('T10: the new skeleton code names no app and imports nothing from apps/, and the public types use no any', () => {
    const files = [join(__dirname, 'playfield.ts'), join(__dirname, '../constants.ts')];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src).not.toMatch(/from ['"][./]*apps\//);
      expect(src).not.toMatch(/photo ?run|\bphantom|abacus/i);
    }
    expect(readFileSync(files[0] as string, 'utf8')).not.toMatch(/:\s*any\b|<any>|\bas any\b/);
    expect(readdirSync(__dirname).length).toBeGreaterThan(0);
  });
});
