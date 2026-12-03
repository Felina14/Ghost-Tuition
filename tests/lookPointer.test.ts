// @vitest-environment jsdom
// Felina's review after task 6: a mouse click or a tap on a bead, and a click on Check, must work on the Look bar board. The real registered abacus App on
// the real lesson screen at 1280x720, with the real layout: the board's canvases are given the bounding box the layout puts them at, and real pointer and
// click events go to the element under the point, at a counter's DRAWN place, with a device pixel ratio of 1 and of 2.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import { lookGeometry } from '../apps/abacus/board/look';
import { readBoard } from '../apps/abacus/board/read';
import type { BoardState } from '../apps/abacus/board/types';
import type { GateState } from '../skeleton/gate/gate';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { discoverRegistry } from '../skeleton/shell/discovery';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount } from '../skeleton/shell/shell';
import { lookLayout } from '../apps/abacus/work/lookLayout';
import type { Interpreter, JsonValue } from '../skeleton/types/judging';

// What look.css says about each layer of the board: its z-index and whether it takes the pointer. The real stylesheet, not a copy.
const lookCss = [readFileSync(join(import.meta.dirname, '../skeleton/ui/look.css'), 'utf8'), readFileSync(join(import.meta.dirname, '../apps/abacus/work/board.css'), 'utf8')].join('\n').replace(/\/\*[\s\S]*?\*\//g, ''); // the board's layers moved to the App's stylesheet (true-skeleton task 4)
function ruleFor(selector: string): string {
  for (const m of lookCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if ((m[1] as string).split(',').map((x) => x.trim()).includes(selector)) return m[2] as string;
  return '';
}
const LAYERS: Record<string, string> = {
  'bones-board-canvas': '.bones-board-canvas',
  'bones-hand-overlay': '.bones-board-stack--look > .bones-hand-overlay',
  'bones-touch-canvas': '.bones-board-stack--look > .bones-touch-canvas',
};
function hitRule(e: Element): { z: number; pointer: string } {
  const cls = Object.keys(LAYERS).find((c) => e.classList.contains(c));
  const r = cls ? ruleFor(LAYERS[cls] as string) : '';
  return { z: Number(/z-index:\s*(-?\d+)/.exec(r)?.[1] ?? 0), pointer: /pointer-events:\s*none/.test(r) ? 'none' : 'auto' };
}
const ACTIVE: GateState = { phase: 'Active' };
const VW = 1280;
const VH = 720;
let mounts: LessonMount[] = [];

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function mount(dpr: number) {
  const reg = getAppRegistration('abacus');
  if (!reg?.interpreter) throw new Error('abacus is not registered');
  const base = reg.interpreter as Interpreter<unknown>;
  let last: BoardState | null = null;
  const interpreter: Interpreter<unknown> = { ...base, committed: (s) => {
    const c = base.committed(s as never) as { board?: unknown };
    last = readBoard(c.board);
    return c as JsonValue;
  } };
  const app = discoverRegistry().apps.find((a) => a.id === 'abacus');
  if (!app) throw new Error('no abacus manifest');
  const win = {
    requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: dpr, setInterval: () => 1, clearInterval: () => undefined,
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id), innerWidth: VW, innerHeight: VH,
    crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  const m = createLessonMount({ win, doc: document, clock: { now: () => performance.now() } })({
    app: { id: app.id, title: app.title, description: app.description, manifest: app.manifest, path: app.path },
    registration: { ...reg, interpreter } as never, container, gateState: () => ACTIVE, newSession: () => undefined,
  });
  mounts.push(m);
  m.start();
  const q = <T extends Element = HTMLElement>(s: string): T => container.querySelector(s) as T;
  // The layout: where the frame is on the page. Every element in the board's stack is given that box, as a browser would.
  const l = lookLayout(VW, VH);
  const frame = { left: l.frame.x, top: l.frame.y, width: l.frame.w, height: l.frame.h };
  const stack = q('.bones-board-stack');
  for (const el of [stack, ...stack.children]) vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ ...frame, x: frame.left, y: frame.top, right: frame.left + frame.width, bottom: frame.top + frame.height, toJSON: () => ({}) } as DOMRect);
  /** The element a browser would send a pointer event to at a point inside the board: of the stack's children, the one with the highest z-index (from look.css) that takes the pointer. */
  const target = (): Element => {
    const takers = [...stack.children].filter((e) => (e as HTMLElement).style.pointerEvents !== 'none' && hitRule(e).pointer !== 'none');
    takers.sort((x, y) => hitRule(x).z - hitRule(y).z);
    return takers[takers.length - 1] ?? stack;
  };
  const fire = (el: Element, type: string, x: number, y: number): void => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'isPrimary', { value: true });
    el.dispatchEvent(e);
  };
  /** A tap at the centre of a counter where it is DRAWN, in page coordinates. */
  const tap = (column: number, counter: 'upper' | 'lower', index: number): void => {
    const g = lookGeometry({ x: 0, y: 0, w: l.frame.w, h: l.frame.h }, last as BoardState);
    const c = g.counters.find((k) => k.column === column && k.counter === counter && k.index === index);
    if (!c) throw new Error('no such counter');
    const x = frame.left + c.rect.x + c.rect.w / 2;
    const y = frame.top + c.rect.y + c.rect.h / 2;
    const el = target();
    fire(el, 'pointerdown', x, y);
    fire(el, 'pointerup', x, y);
    fire(el, 'click', x, y);
  };
  const value = (): string => q('.bones-value-number').textContent ?? '';
  return { q, tap, value, last: () => last, key: (k: string) => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })) };
}

for (const dpr of [1, 2]) {
  describe(`mouse and touch on the Look bar board at 1280x720, device pixel ratio ${dpr}`, () => {
    it('a tap on a resting ones counter pushes it up to the beam, and the value follows', () => {
      const t = mount(dpr);
      t.key('Escape'); // skip the demonstration
      expect(t.value()).toBe('0');
      t.tap(0, 'lower', 1);
      expect(t.value()).toBe('1');
      t.tap(0, 'lower', 1); // a tap on a raised counter takes it away again
      expect(t.value()).toBe('0');
    });

    it('a click on Check judges the board: a right answer is Correct!', () => {
      const t = mount(dpr);
      t.key('Escape');
      t.tap(0, 'lower', 1); // the first item is "Show 1"
      expect(t.value()).toBe('1');
      (t.q<HTMLButtonElement>('.bones-look-check')).click();
      expect(t.q('.bones-pop').hidden).toBe(false);
      expect(t.q('.bones-pop').textContent).toBe('Correct!');
    });

    it('a click on Check with a wrong board gives a mistake: Bones tilts his head and no banner shows', () => {
      const t = mount(dpr);
      t.key('Escape');
      t.tap(0, 'lower', 2); // 2, but "Show 1"
      expect(t.value()).toBe('2');
      (t.q<HTMLButtonElement>('.bones-look-check')).click();
      expect(t.q('.bones-lean-teacher').classList.contains('bones-pose--tilt')).toBe(true);
      expect(t.q('.bones-pop').hidden).toBe(true);
    });
  });
}

describe('the stylesheet sends a pointer on the board to the touch surface (the root cause of the click bug)', () => {
  it('the touch surface fills the whole board and lies above the drawing and the hand, which never take the pointer', () => {
    const touch = ruleFor('.bones-board-stack--look > .bones-touch-canvas');
    expect(touch).toMatch(/inset:\s*0/);
    expect(touch).toMatch(/width:\s*100%/);
    expect(touch).toMatch(/height:\s*100%/);
    expect(touch).toMatch(/aspect-ratio:\s*auto/);
    expect(hitRule({ classList: { contains: (c: string) => c === 'bones-touch-canvas' } } as unknown as Element).z).toBeGreaterThan(hitRule({ classList: { contains: (c: string) => c === 'bones-hand-overlay' } } as unknown as Element).z);
    expect(ruleFor('.bones-board-canvas')).toMatch(/pointer-events:\s*none/);
    expect(ruleFor('.bones-board-stack--look > .bones-hand-overlay')).toMatch(/pointer-events:\s*none/);
  });

  it('the board box is the full width of the work, so the touch surface over it is too', () => {
    const stack = ruleFor('.bones-board .bones-board-stack.bones-board-stack--look');
    expect(stack).toMatch(/width:\s*100%/);
    expect(stack).toMatch(/align-self:\s*stretch/);
  });
});

// ---- The smaller points of the same review -----------------------------------------------------------------------------------------

import { solve } from '../apps/abacus/solver';
import { askSteps } from '../apps/abacus/askDemo';
import { lookColumn } from '../apps/abacus/work/lookLayout';
import { LOOK_BUBBLE_FONTS_PX } from '../skeleton/constants';
import { LOOK_BUBBLE_CHROME_PX, LOOK_BUBBLE_SIDE_PX, LOOK_TEACHER_MIN_PX } from '../apps/abacus/board/constants';
import { estimateLines } from '../skeleton/ui/components/bubbleFit';

/** The longest caption the solver's demonstrations can produce, over every sum the abacus can show (0 to 999, plus and minus). */
function longestCaption(): string {
  let best = '';
  for (const operator of ['+', '-'] as const) {
    for (let start = 0; start <= 999; start++) {
      for (let operand = 0; operand <= 999; operand++) {
        const r = solve({ start, operand, operator } as never);
        if (!r.ok) continue;
        for (const s of askSteps({ start, operand, operator } as never, r)) if (s.caption.length > best.length) best = s.caption;
      }
    }
  }
  return best;
}

describe('(b) the whole caption always shows in the bubble', () => {
  const longest = longestCaption();

  it('the longest solver caption is long (so this tests something)', () => {
    expect(longest.length).toBeGreaterThan(200);
  });

  for (const [vw, vh] of [[1280, 720], [1485, 812]] as const) {
    it(`fits at ${vw}x${vh}: a font of 16 px or more, Bones under the bubble and above the bottom controls, nothing on the board`, () => {
      const l = lookLayout(vw, vh);
      const c = lookColumn(l, longest);
      expect(c.fits).toBe(true);
      expect(c.fontPx).toBeGreaterThanOrEqual(16);
      // An independent check of the fit: the lines at that font fit the text box.
      const lines = estimateLines(longest, (c.bubble.w - LOOK_BUBBLE_SIDE_PX) / (c.fontPx * 0.56));
      expect(Math.ceil(lines * c.fontPx * 1.35) + LOOK_BUBBLE_CHROME_PX).toBeLessThanOrEqual(c.bubble.h);
      expect(c.teacher.y).toBeGreaterThanOrEqual(c.bubble.y + c.bubble.h);
      expect(c.teacher.h).toBeGreaterThanOrEqual(LOOK_TEACHER_MIN_PX);
      expect(c.teacher.y + c.teacher.h).toBeLessThanOrEqual(l.labels.y + l.labels.h);
      expect(c.bubble.x).toBeGreaterThanOrEqual(l.frame.x + l.frame.w);
    });
  }

  it('a short caption keeps the brief\'s bubble: 22 px, and Bones 220 px', () => {
    const c = lookColumn(lookLayout(1280, 720), 'Show 1');
    expect(c.fontPx).toBe(LOOK_BUBBLE_FONTS_PX[0]);
    expect(c.teacher.h).toBe(220);
  });

  it('the stylesheet never cuts the bubble text with a line clamp or an ellipsis', () => {
    const r = ruleFor('.bones-lean--look .bones-lean-bubble .bones-bubble-text');
    expect(r).not.toMatch(/line-clamp|ellipsis/);
  });
});

describe('(B3) after "Correct!" the real abacus moves on by itself', () => {
  it('the same item starts again from 0 with "Once more: Show 1"', () => {
    vi.useFakeTimers();
    try {
      const t = mount(1);
      t.key('Escape');
      t.tap(0, 'lower', 1);
      (t.q<HTMLButtonElement>('.bones-look-check')).click();
      expect(t.q('.bones-pop').textContent).toBe('Correct!');
      expect(t.value()).toBe('1');
      vi.advanceTimersByTime(1300);
      expect(t.value()).toBe('0');
      expect(t.q('.bones-lean-bubble .bones-bubble-text').textContent).toBe('Once more: Show 1');
    } finally {
      vi.useRealTimers();
    }
  });
});
