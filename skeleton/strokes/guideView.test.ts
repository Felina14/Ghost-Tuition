// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { GuideMode, StepGuide } from '../types/lesson';
import type { CanvasLike } from './guideDraw';
import { createGuideView, type FrameScheduler, type GuideTarget } from './guideView';

// The guide view with a fake canvas, a fake scheduler and a fake clock (app-ghostwriter tasks 7.3, 7.4): no real canvas, no real time.

const guide: StepGuide = { strokes: [{ points: [[0.2, 0], [0.2, 1]], says: 'Go down' }, { points: [[0.2, 0.5], [0.9, 0.5]] }] };

function setup(reduced = false) {
  const painted: { texts: string[]; lines: number; dots: number }[] = [];
  let current = { texts: [] as string[], lines: 0, dots: 0 };
  const ctx = new Proxy({} as CanvasLike, {
    get: (_t, name) => {
      if (name === 'clearRect') return () => { current = { texts: [], lines: 0, dots: 0 }; painted.push(current); };
      if (name === 'fillText') return (t: string) => void current.texts.push(t);
      if (name === 'stroke') return () => void current.lines++;
      if (name === 'arc') return () => void current.dots++;
      return () => undefined;
    },
    set: () => true,
  });
  const target: GuideTarget = { width: () => 800, height: () => 600, context: () => ctx };
  let clock = 0;
  const queue = new Map<number, (t: number) => void>();
  let next = 1;
  const cancelled: number[] = [];
  const scheduler: FrameScheduler = { request: (cb) => (queue.set(next, cb), next++), cancel: (h) => (cancelled.push(h), void queue.delete(h)) };
  const view = createGuideView({ doc: document, targets: [target], colors: { line: 'L', number: 'N', glow: 'G', font: 'F' }, reducedMotion: () => reduced, scheduler, now: () => clock });
  /** Moves the clock and runs the pending frame, as the browser would. */
  const tick = (ms: number): void => {
    clock += ms;
    const entry = [...queue.entries()][0];
    if (!entry) return;
    queue.delete(entry[0]);
    entry[1](clock);
  };
  const last = () => painted[painted.length - 1] as { texts: string[]; lines: number; dots: number };
  const items = (): string[] => [...view.element.querySelectorAll('li')].map((li) => li.textContent ?? '');
  const now = (): string => view.element.querySelector('.bones-guide-now')?.textContent ?? '';
  const list = (): HTMLElement => view.element.querySelector('ol') as HTMLElement;
  return { view, tick, last, items, now, list, queue, cancelled, painted };
}
const set = (s: ReturnType<typeof setup>, mode: GuideMode, key = 'a#0', g: StepGuide | undefined = guide): void => s.view.setStep(g, key, mode);

describe('the guide view', () => {
  it('draws the full guide with numbers and lists the captions as text', () => {
    const s = setup();
    set(s, 'full');
    expect(s.view.element.hidden).toBe(false);
    expect(s.last().texts).toEqual(['1', '2']);
    expect(s.last().lines).toBe(2);
    expect(s.items()).toEqual(['Go down', 'Start at dot 2 and go right']);
    expect(s.list().hidden).toBe(false);
  });

  it('draws a dotted outline with the start points, and still lists the captions', () => {
    const s = setup();
    set(s, 'dotted');
    expect(s.last().texts).toEqual(['1', '2']);
    expect(s.list().hidden).toBe(false);
  });

  it('draws nothing with the mode none, hides the caption list, and keeps "Show me again"', () => {
    const s = setup();
    set(s, 'none');
    expect(s.last()).toEqual({ texts: [], lines: 0, dots: 0 });
    expect(s.list().hidden).toBe(true);
    expect(s.view.element.hidden).toBe(false);
    const button = s.view.element.querySelector('button') as HTMLButtonElement;
    expect(button.textContent).toContain('Show me again');
    expect(button.type).toBe('button');
  });

  it('a step with no guide hides the whole control', () => {
    const s = setup();
    s.view.setStep(undefined, 'x#0', 'full'); // (the helper's default would fill in a guide)
    expect(s.view.element.hidden).toBe(true);
    expect(s.view.state().strokes).toBe(0);
  });

  it('"Show me again" plays each stroke with its caption, shows the one being drawn by text, and ends on the static guide', () => {
    const s = setup();
    set(s, 'none');
    (s.view.element.querySelector('button') as HTMLButtonElement).click();
    expect(s.view.state().playing).toBe(true);
    expect(s.list().hidden).toBe(false); // the captions are shown while it plays, even with the mode none
    expect(s.now()).toBe('Go down');
    expect(s.items()[0]).toBe('Now: Go down');
    expect(s.list().children[0]?.getAttribute('aria-current')).toBe('step');
    s.tick(300);
    expect(s.last().lines).toBe(1); // the first stroke part way
    s.tick(1500); // into the pause and then the second stroke
    s.tick(500);
    expect(s.now()).toBe('Start at dot 2 and go right');
    expect(s.items()[1]).toBe('Now: Start at dot 2 and go right');
    s.tick(10000);
    expect(s.view.state().playing).toBe(false);
    expect(s.last()).toEqual({ texts: [], lines: 0, dots: 0 }); // back to the mode none
    expect(s.list().hidden).toBe(true);
    expect(s.now()).toBe('');
    expect(s.queue.size).toBe(0);
  });

  it('the learner starting to write stops a demonstration and goes back to the guide of the support level', () => {
    const s = setup();
    set(s, 'dotted');
    s.view.replay();
    s.tick(100);
    expect(s.queue.size).toBe(1);
    s.view.onLearnerStroke();
    expect(s.view.state().playing).toBe(false);
    expect(s.queue.size).toBe(0);
    expect(s.cancelled).toHaveLength(1);
    expect(s.last().texts).toEqual(['1', '2']);
  });

  it('under reduced motion "Show me again" shows every stroke at once, numbered, with its caption, and starts no animation', () => {
    const s = setup(true);
    set(s, 'none');
    s.view.replay();
    expect(s.queue.size).toBe(0);
    expect(s.view.state()).toMatchObject({ playing: false, sequence: true });
    expect(s.last().texts).toEqual(['1', '2']);
    expect(s.last().lines).toBe(2);
    expect(s.list().hidden).toBe(false);
    expect(s.items()).toEqual(['Go down', 'Start at dot 2 and go right']);
    expect(s.now()).toBe('All 2 strokes, in order, are shown with their numbers.');
    s.view.onLearnerStroke();
    expect(s.view.state().sequence).toBe(false);
    expect(s.last()).toEqual({ texts: [], lines: 0, dots: 0 });
  });

  it('a new step, or a new mode, redraws; the same step and mode does nothing', () => {
    const s = setup();
    set(s, 'full');
    const n = s.painted.length;
    set(s, 'full');
    expect(s.painted.length).toBe(n);
    set(s, 'none');
    expect(s.painted.length).toBe(n + 1);
    expect(s.last()).toEqual({ texts: [], lines: 0, dots: 0 });
    s.view.replay();
    set(s, 'full', 'b#1', { strokes: [{ points: [[0, 0], [1, 0]] }] });
    expect(s.view.state()).toMatchObject({ playing: false, sequence: false, strokes: 1 });
    expect(s.last().texts).toEqual(['1']);
  });

  it('destroy cancels a running demonstration and clears the canvas', () => {
    const s = setup();
    set(s, 'full');
    s.view.replay();
    s.view.destroy();
    expect(s.queue.size).toBe(0);
    expect(s.last()).toEqual({ texts: [], lines: 0, dots: 0 });
  });

  it('is operable by keyboard: a native button, in the Tab order, with a visible name', () => {
    const s = setup();
    set(s, 'full');
    const button = s.view.element.querySelector('button') as HTMLButtonElement;
    expect(button.tabIndex).toBe(0);
    expect(button.getAttribute('aria-disabled')).toBeNull();
    expect(button.textContent?.trim()).toBe('Show me again');
    expect(s.view.element.getAttribute('role')).toBe('group');
    expect(s.view.element.querySelector('[role="status"]')).not.toBeNull();
  });
});
