// @vitest-environment jsdom
// The rib board work view: P118. jsdom, with a fake host that records what the view asks of the lesson and a fake lesson that updates the view as the real one does.
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { LOOK_RESPONSE_MS, setDiagnosticSink } from '../../../skeleton/index';
import type { InterpreterInput, WorkHost, WorkState, WorkView } from '../../../skeleton/index';
import { guidedPositions, hintLevel, tuneOf } from '../checker';
import { BAR_COUNT, BAR_FREQS_HZ, BAR_LIT_MS, BAR_SHAKE_MS, FIRST_LEVEL_SUPPORT, TONE_MS } from '../constants';
import { barOfMark, mountWork, playedOf } from '../work/index';

interface Rig {
  readonly view: WorkView;
  readonly element: HTMLElement;
  readonly presses: string[];
  readonly tones: [number, number][];
  readonly contexts: { count: number };
  state: WorkState;
  /** What the learner's key does in the real lesson: the Interpreter appends the bar, and the lesson updates the view inside the same call. */
  key(k: string): void;
  push(patch: Partial<WorkState>): void;
  /** Runs every timer of the host that is due within `ms` of the fake clock. */
  advance(ms: number): void;
  bar(n: number): SVGGElement;
  lit(): number[];
  setSound(on: boolean): void;
}

const TUNE = [3, 5, 1, 4];
const baseState = (over: Partial<WorkState> = {}): WorkState => ({ committed: { played: [] }, item: { id: 'tune-x', target: { kind: 'tune', notes: TUNE } }, supportLevel: 'none', paused: false, display: null, mark: null, celebrate: false, ...over });

function rig(initial: Partial<WorkState> = {}, o: { sound?: boolean } = {}): Rig {
  const element = document.createElement('div');
  document.body.append(element);
  const presses: string[] = [];
  const tones: [number, number][] = [];
  const contexts = { count: 0 };
  let sound = o.sound !== false;
  let now = 0;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let ids = 0;
  const after = (fn: () => void, ms: number): (() => void) => {
    const id = ++ids;
    timers.push({ at: now + ms, fn, id });
    return () => void (timers = timers.filter((t) => t.id !== id));
  };
  let r!: Rig;
  const host: WorkHost = {
    element,
    press: (k) => {
      presses.push(k);
      r.key(k);
    },
    tick: () => undefined,
    context: () => void contexts.count++,
    retry: () => undefined,
    input: (_i: InterpreterInput) => undefined,
    now: () => now,
    frames: { request: () => 0, cancel: () => undefined },
    after,
    motionOk: () => true,
    cue: () => undefined,
    tone: (f, d) => void (sound && tones.push([f, d])),
  };
  const view = mountWork(host);
  const rigObj: Rig = {
    view,
    element,
    presses,
    tones,
    contexts,
    state: baseState(initial),
    key(k) {
      if (!/^[1-8]$/.test(k)) return;
      const played = [...playedOf(rigObj.state.committed), Number(k)];
      rigObj.state = { ...rigObj.state, committed: { played } };
      view.update(rigObj.state);
    },
    push(patch) {
      rigObj.state = { ...rigObj.state, ...patch };
      view.update(rigObj.state);
    },
    advance(ms) {
      now += ms;
      for (const t of [...timers].sort((a, b) => a.at - b.at)) {
        if (t.at <= now) {
          timers = timers.filter((x) => x.id !== t.id);
          t.fn();
        }
      }
    },
    bar: (n) => element.querySelector(`g[data-bar="${n}"]`) as SVGGElement,
    lit: () => [...element.querySelectorAll('g.rib-bar.rib-lit')].map((g) => Number((g as Element).getAttribute('data-bar'))),
    setSound: (on) => void (sound = on),
  };
  r = rigObj;
  view.resize?.(920, 396);
  view.update(rigObj.state);
  return rigObj;
}

afterEach(() => {
  document.body.innerHTML = '';
});

const kinds = ['click', 'enter', 'space'] as const;
const act = (r: Rig, n: number, how: (typeof kinds)[number]): void => {
  const g = r.bar(n);
  if (how === 'click') g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  else g.dispatchEvent(new KeyboardEvent('keydown', { key: how === 'enter' ? 'Enter' : ' ', bubbles: true, cancelable: true }));
};
const bars = fc.integer({ min: 1, max: BAR_COUNT });

describe('P118: the bars', () => {
  it('are eight focusable role=button groups named Bar n, in order, and none is a button element', () => {
    const r = rig();
    expect(r.element.querySelectorAll('button')).toHaveLength(0);
    const groups = [...r.element.querySelectorAll('g.rib-bar')];
    expect(groups).toHaveLength(BAR_COUNT);
    groups.forEach((g, i) => {
      expect(g.getAttribute('role')).toBe('button');
      expect(g.getAttribute('tabindex')).toBe('0');
      expect(g.getAttribute('aria-label')).toBe(`Bar ${i + 1}`);
      expect(g.querySelector('.rib-number')?.textContent).toBe(String(i + 1));
    });
  });

  it('a click, Enter and Space on bar n all send the same input to the Interpreter (the key n), and light and ring the bar once', () => {
    fc.assert(fc.property(bars, fc.constantFrom(...kinds), (n, how) => {
      const r = rig();
      act(r, n, how);
      expect(r.presses).toEqual([String(n)]);
      expect(r.lit()).toEqual([n]);
      expect(r.tones).toEqual([[BAR_FREQS_HZ[n - 1], TONE_MS]]);
      r.element.remove();
    }));
  });

  it('a key from 1 to 8, which the lesson delivers itself, lights and rings the bar once when the lesson updates the view', () => {
    fc.assert(fc.property(bars, (n) => {
      const r = rig();
      r.key(String(n));
      expect(r.presses).toEqual([]); // the view sent nothing: the Skeleton delivered the key
      expect(r.lit()).toEqual([n]);
      expect(r.tones).toEqual([[BAR_FREQS_HZ[n - 1], TONE_MS]]);
      r.element.remove();
    }));
  });

  it('light at once, inside LOOK_RESPONSE_MS of the touch on the lesson\'s clock, with the sound on and with the sound off', () => {
    expect(LOOK_RESPONSE_MS).toBe(100);
    for (const sound of [true, false]) {
      const r = rig({}, { sound });
      act(r, 4, 'click');
      expect(r.lit(), `sound ${sound}`).toEqual([4]); // no clock advance: synchronous, so 0 ms, which is within 100
      expect(r.tones).toHaveLength(sound ? 1 : 0);
      r.advance(LOOK_RESPONSE_MS);
      expect(r.lit(), 'still lit').toEqual([4]);
      r.advance(BAR_LIT_MS);
      expect(r.lit(), 'dim again').toEqual([]);
    }
  });

  it('a tone is requested once for each note, however many notes are played', () => {
    fc.assert(fc.property(fc.array(fc.tuple(bars, fc.constantFrom('click', 'key' as const)), { minLength: 1, maxLength: 8 }), (notes) => {
      const r = rig({ item: { id: 'x', target: { kind: 'tune', notes: [1, 2, 3, 4, 5, 6, 7, 8] } } });
      for (const [n, how] of notes) how === 'click' ? act(r, n, 'click') : r.key(String(n));
      expect(r.tones).toHaveLength(notes.length);
      expect(r.tones.map((t) => t[0])).toEqual(notes.map(([n]) => BAR_FREQS_HZ[n - 1]));
      r.element.remove();
    }));
  });

  it('Space does not scroll the page (the default is prevented), and another key on a bar does nothing', () => {
    const r = rig();
    const space = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
    r.bar(2).dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);
    r.bar(2).dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    expect(r.presses).toEqual(['2']);
  });
});

describe('P118: what a result looks like', () => {
  it('a mark outlines the named bar and labels it "Try bar n", and shows nothing when there is no mark', () => {
    fc.assert(fc.property(bars, (n) => {
      const r = rig();
      expect(r.element.textContent).not.toMatch(/Try bar/);
      r.push({ mark: `bar-${n}` });
      const g = r.bar(n);
      expect(g.classList.contains('rib-marked')).toBe(true);
      expect(g.querySelector('.rib-mark-outline')?.getAttribute('display')).toBe('inline');
      expect(g.querySelector('.rib-mark-label')?.getAttribute('display')).toBe('inline');
      expect(g.querySelector('.rib-mark-label text')?.textContent).toBe(`Try bar ${n}`);
      expect(g.getAttribute('aria-label')).toContain('try this one');
      expect(r.element.querySelectorAll('.rib-marked')).toHaveLength(1);
      r.push({ mark: null });
      expect(r.element.querySelectorAll('.rib-marked')).toHaveLength(0);
      expect(r.element.textContent).not.toMatch(/Try bar/);
      r.element.remove();
    }));
  });

  it('barOfMark reads only bar-1 to bar-8', () => {
    expect([1, 8].map((n) => barOfMark(`bar-${n}`))).toEqual([1, 8]);
    for (const bad of [null, '', 'bar-0', 'bar-9', 'bar-x', 'part-3', 'bar-1.5']) expect(barOfMark(bad)).toBeNull();
  });

  it('a nudge shakes the named bar once and takes the shake away after BAR_SHAKE_MS', () => {
    const r = rig();
    r.view.nudge?.('bar-5');
    expect(r.bar(5).classList.contains('rib-shake')).toBe(true);
    r.advance(BAR_SHAKE_MS - 1);
    expect(r.bar(5).classList.contains('rib-shake')).toBe(true);
    r.advance(1);
    expect(r.bar(5).classList.contains('rib-shake')).toBe(false);
    r.view.nudge?.('part-3');
    expect(r.element.querySelectorAll('.rib-shake')).toHaveLength(0);
  });

  it('celebrate lights all eight bars steadily and shows the check icon; without it neither shows', () => {
    const r = rig();
    expect(r.element.querySelector('.rib-check')?.getAttribute('display')).toBe('none');
    r.push({ celebrate: true });
    expect(r.lit()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(r.element.querySelector('.rib-check')?.getAttribute('display')).toBe('inline');
    expect(r.element.querySelector('svg')?.classList.contains('rib-celebrate')).toBe(true);
    r.advance(10 * BAR_LIT_MS);
    expect(r.lit()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); // steady: nothing times out while the banner shows
    r.push({ celebrate: false });
    expect(r.lit()).toEqual([]);
    expect(r.element.querySelector('.rib-check')?.getAttribute('display')).toBe('none');
  });

  it('a demonstration step lights its bar for the whole step, and rings it once however often the step is shown', () => {
    const r = rig();
    const step = { caption: 'Bar 6', visual: { bar: 6 } };
    r.push({ display: { bar: 6 } });
    for (let i = 0; i < 5; i++) r.view.showStep?.(step, i / 5);
    expect(r.lit()).toEqual([6]);
    expect(r.tones).toEqual([[BAR_FREQS_HZ[5], TONE_MS]]);
    r.view.showStep?.(null, 1);
    r.push({ display: null });
    expect(r.lit()).toEqual([]);
    r.view.showStep?.(step, 0); // Listen again: the demonstration was over (null), so the same step rings again
    expect(r.tones).toHaveLength(2);
  });
});

describe('P118: the Guide', () => {
  const tunes = fc.array(bars, { minLength: 1, maxLength: 8 });
  it('shows exactly the guided positions of the help level, as a ring and a dot on the bar to play next', () => {
    fc.assert(fc.property(tunes, fc.constantFrom(...FIRST_LEVEL_SUPPORT), fc.boolean(), (tune, support, longer) => {
      const target = { kind: 'tune', notes: tune, ...(longer ? { longer: true } : {}) };
      const item = { id: 'x', label: 'x', pass: { consecutiveCorrect: 1 }, target } as never;
      const level = hintLevel(support, item);
      const r = rig({ item: { id: 'x', target }, supportLevel: support });
      for (let k = 0; k < tune.length; k++) {
        const guided = guidedPositions(level, tune.length).includes(k);
        const shown = [...r.element.querySelectorAll('g.rib-guided')];
        expect(shown.length, `at ${k}`).toBe(guided ? 1 : 0);
        if (guided) {
          expect(Number(shown[0]?.getAttribute('data-bar'))).toBe(tune[k]);
          expect(shown[0]?.querySelector('.rib-guide-ring')?.getAttribute('display')).toBe('inline');
          expect(shown[0]?.querySelector('.rib-guide-dot')?.getAttribute('display')).toBe('inline');
        }
        r.state = { ...r.state, committed: { played: tune.slice(0, k + 1) } };
        r.view.update(r.state);
      }
      expect(tuneOf(item)).toEqual(tune);
      r.element.remove();
    }));
  });

  it('shows no Guide while the demonstration plays, while the result banner shows, or while paused', () => {
    for (const patch of [{ display: { bar: 2 } }, { celebrate: true }, { paused: true }] as Partial<WorkState>[]) {
      const r = rig({ supportLevel: 'all-lit' });
      expect(r.element.querySelectorAll('.rib-guided')).toHaveLength(1);
      r.push(patch);
      expect(r.element.querySelectorAll('.rib-guided')).toHaveLength(0);
    }
  });
});

describe('P118: starting the next attempt', () => {
  it('a wrong note sends a fresh start to the Interpreter once, on the next turn, so a later note is not judged against it', () => {
    const r = rig();
    r.key('3');
    r.key('2'); // the tune is 3, 5, ...: bar 2 is wrong
    expect(r.contexts.count).toBe(0);
    r.advance(0);
    expect(r.contexts.count).toBe(1);
    r.push({ committed: { played: [] } });
    r.advance(100);
    expect(r.contexts.count).toBe(1);
  });

  it('a right tune does not restart by itself (the lesson does, after its banner), and a right note does not either', () => {
    const r = rig();
    for (const k of ['3', '5', '1', '4']) r.key(k);
    r.advance(1000);
    expect(r.contexts.count).toBe(0);
  });

  it('a new item with notes left over from the last one is started again', () => {
    const r = rig();
    for (const k of ['3', '5', '1', '4']) r.key(k);
    r.push({ item: { id: 'tune-y', target: { kind: 'tune', notes: [1, 2, 3, 4] } } });
    r.advance(0);
    expect(r.contexts.count).toBe(1);
  });
});

describe('P118: when drawing throws', () => {
  it('is reported once, and the view goes quiet instead of throwing at the lesson', () => {
    const lines: string[] = [];
    const prev = setDiagnosticSink((l) => void lines.push(l));
    try {
      const r = rig();
      const bad = { ...r.state, item: { id: 'x', get target(): never { throw new Error('boom'); } } } as unknown as WorkState;
      expect(() => r.view.update(bad)).not.toThrow();
      expect(() => r.view.update(bad)).not.toThrow();
      expect(() => r.view.update(r.state)).not.toThrow();
      expect(lines.filter((l) => l.includes('boom'))).toHaveLength(1);
      expect(lines).toHaveLength(1);
    } finally {
      setDiagnosticSink(prev);
    }
  });

  it('destroy takes the board away and cancels the timers', () => {
    const r = rig();
    act(r, 2, 'click');
    r.view.destroy();
    expect(r.element.querySelector('svg')).toBeNull();
    expect(() => r.advance(5000)).not.toThrow();
  });
});
