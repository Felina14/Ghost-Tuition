// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import type { GateState } from '../skeleton/gate/gate';
import type { Interpreter, JsonValue } from '../skeleton/types/judging';
import type { Item, LessonManifest } from '../skeleton/types/lesson';
import type { AppRegistration } from '../skeleton/shell/appRegistry';
import { boardStageArt } from '../apps/abacus/work/index';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import { extras } from '../apps/abacus/extras';

// The counter board on the lesson screen (tasks.md 15.7). Since screens-look the board is drawn in the Look bar view: one canvas, the value above it. A fixture Interpreter with made-up ids; no App, camera, microphone or network.

const ACTIVE: GateState = { phase: 'Active' };
const items: Item[] = [{ id: 'i0', label: 'first', pass: { consecutiveCorrect: 1 } }];
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'fixture', title: 'Fixture', description: 'd', order: 0, supportLevels: ['full'], inputs: ['touch'], items, levels: [{ id: 'L', items: ['i0'] }], ...over });

/** Counts typed answers. Commits a one-column board whose lower count and value follow the count, and a live text. */
function counter(commit: (n: number) => JsonValue = defaultCommit): Interpreter<{ n: number }> {
  return {
    eventTypes: ['x'],
    initial: () => ({ n: 0 }),
    step: (s, input) => (input.kind === 'transcript' ? { state: { n: s.n + 1 }, events: [{ type: 'x', payload: {} }] } : { state: s, events: [] }),
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: (s) => commit(s.n),
  };
}
const defaultCommit = (n: number): JsonValue => ({
  board: { columns: [{ upper: 0, lower: Math.min(n, 4), value: n, label: 'Column 0' }], inUse: 1, selected: n > 0 ? 0 : null, highlight: n > 0 ? 0 : null },
  live: { text: `Count ${n}.` },
});

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function fakeWindow() {
  return { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined } as unknown as Window & typeof globalThis;
}

function mount(m: LessonManifest, interpreter: Interpreter<{ n: number }> | undefined, withBoard = true) {
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 } });
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration: (interpreter ? { interpreter, extras, ...(withBoard ? { stageArt: boardStageArt } : {}) } : { extras }) as unknown as AppRegistration,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  };
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const answer = (text = 'a'): void => {
    const input = container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  const announced = (): string => [...container.querySelectorAll('.bones-sr-only[role="status"]')].map((e) => e.textContent ?? '').filter((t) => t !== '').join('|');
  return { mounted, container, answer, announced, svgName: () => container.querySelector('canvas.bones-board-canvas')?.getAttribute('aria-label') ?? null, value: () => container.querySelector('.bones-value-number')?.textContent ?? null };
}

describe('the counter board on the lesson screen', () => {
  it('is drawn when the Interpreter commits a board, with the touch surface over it in the same square', () => {
    const t = mount(manifest(), counter());
    const board = t.container.querySelector('figure.bones-board') as HTMLElement;
    expect(board).not.toBeNull();
    expect(board.hidden).toBe(false);
    expect(board.classList.contains('bones-board--look')).toBe(true);
    expect(board.querySelector('canvas.bones-board-canvas')).not.toBeNull();
    expect(board.querySelector('svg')).toBeNull(); // the Look bar view draws on one canvas
    const stack = board.querySelector('.bones-board-stack') as HTMLElement;
    const canvas = stack.querySelector('canvas.bones-touch-canvas') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    // A square touch surface: touch points are in width units, so a square box makes x and y share the board's units.
    expect([canvas.width, canvas.height]).toEqual([600, 600]);
    expect(board.closest('.bones-lean-work')).not.toBeNull();
    expect(board.closest('.bones-panel')).toBeNull(); // no panel around the work object
    expect(t.container.querySelector('form[aria-label="Type your answer"]')).not.toBeNull();
  });

  it('shows no board and no touch surface for an App that registers no board work view: the Skeleton draws neither (true-skeleton task 4)', () => {
    for (const interpreter of [counter(() => ({ value: 1 })), counter(() => null), undefined]) {
      const t = mount(manifest(), interpreter, false);
      expect(t.container.querySelector('.bones-board')).toBeNull();
      expect(t.container.querySelector('canvas.bones-touch-canvas')).toBeNull();
    }
  });

  it('redraws after every event', () => {
    const t = mount(manifest(), counter());
    const values = (): string[] => [...t.container.querySelectorAll('.bones-board-name')].map((e) => e.textContent ?? '');
    expect(t.svgName()).toBe('Count 0.');
    t.answer();
    expect(t.svgName()).toBe('Count 1. Selected: Column 0.');
    expect(t.value()).toBe('1');
    t.answer();
    t.answer();
    expect(t.svgName()).toBe('Count 3. Selected: Column 0.');
    expect(values()).toEqual(['Column 0']);
    expect(t.value()).toBe('3'); // the value above the board follows the board
  });

  it('takes the mode from the support level name, and visible for any other name', () => {
    for (const [level, cls] of [['visible', 'visible'], ['faded', 'faded'], ['outline', 'outline'], ['invisible', 'invisible'], ['full', 'visible'], ['none', 'visible']] as const) {
      const t = mount(manifest({ supportLevels: [level] }), counter());
      expect((t.container.querySelector('figure.bones-board') as HTMLElement).className, level).toContain(`bones-board--${cls}`);
      t.mounted.unmount();
      mounts = mounts.filter((m) => m !== t.mounted);
    }
  });

  it('shows the value above the board in every mode that draws the board, and nothing in the invisible mode', () => {
    const shown = (level: string): string | null => {
      const t = mount(manifest({ supportLevels: [level] }), counter());
      t.answer();
      const v = t.value();
      t.mounted.unmount();
      mounts = mounts.filter((m) => m !== t.mounted);
      return v;
    };
    expect(shown('visible')).toBe('1');
    expect(shown('faded')).toBe('1');
    expect(shown('outline')).toBe('1');
    expect(shown('invisible')).toBe(''); // the learner works the value out in their head
  });

  it('announces the live text once per change, not at the start and not again when nothing changed', () => {
    const t = mount(manifest(), counter());
    expect(t.announced()).not.toContain('Count');
    t.answer();
    expect(t.announced()).toContain('Count 1.');
    t.answer();
    expect(t.announced()).toContain('Count 2.');
    expect(t.announced()).not.toContain('Count 1.');
  });

  it('does not announce anything in the invisible mode, even though the Interpreter commits live text', () => {
    const t = mount(manifest({ supportLevels: ['invisible'] }), counter());
    t.answer();
    t.answer();
    expect(t.announced()).not.toContain('Count');
  });

  it('does not announce an empty live text', () => {
    const t = mount(manifest(), counter((n) => ({ ...(defaultCommit(n) as Record<string, JsonValue>), live: { text: '' } })));
    t.answer();
    expect(t.announced()).toBe('');
  });

  it('hides an invalid board and says so once in a diagnostic, and shows it again when it is valid', () => {
    const lines: string[] = [];
    const before = setDiagnosticSink((l) => void lines.push(l));
    try {
      const t = mount(manifest(), counter((n) => (n === 1 || n === 2 ? { board: { columns: [] } } : defaultCommit(n))));
      const fig = t.container.querySelector('figure.bones-board') as HTMLElement;
      expect(fig.hidden).toBe(false);
      t.answer();
      expect(fig.hidden).toBe(true);
      t.answer();
      expect(fig.hidden).toBe(true);
      expect(lines.filter((l) => l.includes('abacus') && l.includes('board'))).toHaveLength(1); // the board's own App names itself
      t.answer();
      expect(fig.hidden).toBe(false);
    } finally {
      setDiagnosticSink(before);
    }
  });

  it('survives an Interpreter that throws in committed, and removes the board when unmounted', () => {
    const lines: string[] = [];
    const before = setDiagnosticSink((l) => void lines.push(l));
    try {
      const bad = counter((n) => {
        if (n > 0) throw new Error('boom');
        return defaultCommit(n);
      });
      const t = mount(manifest(), bad);
      expect(() => t.answer()).not.toThrow();
      expect(lines.some((l) => l.includes('committed'))).toBe(true);
      expect((t.container.querySelector('figure.bones-board') as HTMLElement).hidden).toBe(true);
      t.mounted.unmount();
      mounts = mounts.filter((m) => m !== t.mounted);
      expect(t.container.querySelector('.bones-board')).toBeNull();
    } finally {
      setDiagnosticSink(before);
    }
  });
});
