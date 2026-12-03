// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SoundOutput, WorkHost, WorkState } from '../../../skeleton/index';
import type { StickerResult, TapPoint } from '../cutout/types';
import { commitOf, initialState, interpreter } from '../checker';
import type { RunInterpState } from '../checker';
import { MAX_STEP_DT } from '../game/constants';
import { DEMO_LABEL, mountWork, PLAY_LABEL, READY_TEXT } from '../play/work';
import type { WorkControl } from '../play/work';

const bmp = (): ImageBitmap => ({ width: 40, height: 30, close: () => undefined }) as unknown as ImageBitmap;
const sticker = (): StickerResult => ({ sticker: bmp(), mask: null, record: { usedFallback: false, reason: null, maskCoverage: 0.2 } });
HTMLCanvasElement.prototype.getContext = (() => new Proxy({}, { get: (_t, n: string) => (n === 'createLinearGradient' ? () => ({ addColorStop: () => undefined }) : () => undefined), set: () => true })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

interface Rig {
  host: WorkHost;
  el: HTMLElement;
  view: WorkControl;
  presses: string[];
  ticks: number[];
  contexts: number;
  retries: number;
  frame(dtMs?: number, times?: number): void;
  update(over?: Partial<WorkState>, interp?: RunInterpState): void;
  chooseScene(): Promise<void>;
  toOverlay(): Promise<void>;
  played: string[];
}

function rig(): Rig {
  const el = document.createElement('div');
  document.body.append(el);
  const presses: string[] = [];
  const ticks: number[] = [];
  const played: string[] = [];
  const r = { contexts: 0, retries: 0 };
  const queue: ((t: number) => void)[] = [];
  let now = 0;
  const host: WorkHost = { element: el, press: (k) => void presses.push(k), tick: (dt) => void ticks.push(dt), context: () => void r.contexts++, retry: () => void r.retries++, input: () => undefined, now: () => 0, frames: { request: () => 0, cancel: () => undefined }, after: () => () => undefined, motionOk: () => true, cue: () => undefined, tone: () => undefined };
  const sound: SoundOutput = { play: (n) => void played.push(n), playTone: () => undefined, setEnabled: () => undefined, enabled: () => false, close: () => undefined };
  const view = mountWork(host, {
    setup: { cut: async (_i, _t: TapPoint) => sticker(), loadScene: async () => bmp() },
    sound,
    reducedMotion: () => false,
    raf: (cb) => (queue.push(cb), queue.length),
    caf: () => void (queue.length = 0),
  });
  let interp = initialState();
  const out: Rig = {
    host,
    el,
    view,
    presses,
    ticks,
    played,
    get contexts() { return r.contexts; },
    get retries() { return r.retries; },
    frame: (dtMs = 50, times = 1) => {
      for (let i = 0; i < times; i++) {
        const cb = queue.shift();
        if (!cb) return;
        now += dtMs;
        cb(now);
      }
    },
    update: (over = {}, next) => {
      if (next) interp = next;
      view.update({ committed: interpreter.committed(interp), item: { id: 'run-1', target: { seed: 7, rows: 12 } }, supportLevel: 'L1', paused: false, display: null, mark: null, celebrate: false, ...over });
    },
    chooseScene: async () => {
      (el.querySelector('.scene-button') as HTMLButtonElement).click();
      await new Promise((res) => setTimeout(res, 20));
    },
    toOverlay: async () => {
      out.update();
      await out.chooseScene();
      (el.querySelector('button.primary') as HTMLButtonElement).click();
      let frames = 0;
      while (view.phase() === 'demo' && frames++ < 2000) out.frame(50);
      out.update();
    },
  } as Rig;
  return out;
}

beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => void (document.body.innerHTML = ''));

const labelOf = (r: Rig): HTMLElement => r.el.querySelector('.run-demo-label') as HTMLElement;
const live = (r: Rig): string => r.el.querySelector('.run-work [aria-atomic="true"]')?.textContent ?? '';
const tapRoad = (r: Rig, x: number): void => {
  const canvas = r.el.querySelector('.playfield canvas') as HTMLCanvasElement;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
  (r.el.querySelector('.playfield') as HTMLElement).dispatchEvent(new MouseEvent('click', { clientX: x, clientY: 100, bubbles: true }));
};
const button = (r: Rig, text: string): HTMLButtonElement => [...r.el.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;
const withTicks = (n: number, from: RunInterpState = initialState()): RunInterpState => {
  let s = from;
  for (let i = 0; i < n; i++) s = interpreter.step(s, { kind: 'tick', t: 0, dt: MAX_STEP_DT }).state;
  return s;
};

describe('work view: choose, tap, Play, demo, overlay, run (Req 5.1, 5.5; photo-run-polish Req 12)', () => {
  it('opens with the choose step: three scenes and "Use your own photo", no road and no Play button', () => {
    const r = rig();
    expect(r.view.phase()).toBe('choose');
    expect((r.el.querySelector('.run-setup') as HTMLElement).parentElement?.hidden).toBe(false);
    expect(r.el.querySelectorAll('.scenes > li')).toHaveLength(4);
    expect(button(r, PLAY_LABEL)?.closest('[hidden]')).not.toBeNull();
    expect(r.el.querySelector('.playfield')?.closest('[hidden]')).not.toBeNull();
  });

  it('after the three stickers it stays on the setup with one primary Play button, and does not start Bones by itself', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    expect(r.view.phase()).toBe('ready');
    const play = button(r, PLAY_LABEL);
    expect(play.disabled).toBe(false);
    expect(play.className).toBe('primary');
    expect([...r.el.querySelectorAll('button.primary')].filter((b) => !b.closest('[hidden]'))).toHaveLength(1);
    expect(r.el.querySelectorAll('.tray button.tap-again')).toHaveLength(3);
    r.frame(50, 20);
    expect(r.view.phase()).toBe('ready');
    expect(button(r, 'Show me')).toBeUndefined();
    // The run's own button exists under the road but is not shown while the setup is: one primary at a time.
    expect(button(r, 'Start the run')?.closest('[hidden]') ?? null).not.toBeNull();
  });

  it('Play starts Bones\'s opening stretch on the road, labelled "Bones shows you"', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    button(r, PLAY_LABEL).click();
    expect(r.view.phase()).toBe('demo');
    expect(labelOf(r).hidden).toBe(false);
    expect(labelOf(r).textContent).toBe(DEMO_LABEL);
    expect((r.el.querySelector('.run-setup') as HTMLElement).parentElement?.hidden).toBe(true);
  });

  it('the demo never sends a tick or a key to the lesson, makes no sound, and ends by itself at the start overlay', async () => {
    const r = rig();
    await r.toOverlay();
    expect(r.view.phase()).toBe('overlay');
    expect(r.ticks).toEqual([]);
    expect(r.presses).toEqual([]);
    expect(r.played).toEqual([]);
    expect(labelOf(r).hidden).toBe(true);
    expect(live(r)).toBe(READY_TEXT);
  });

  it('at the overlay nothing ticks until the first arrow key; then ticks go to the lesson', async () => {
    const r = rig();
    await r.toOverlay();
    r.frame(50, 5);
    expect(r.ticks).toEqual([]);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(r.view.phase()).toBe('running');
    r.frame(50, 3);
    expect(r.ticks).toHaveLength(3);
    for (const dt of r.ticks) expect(dt).toBeCloseTo(0.05, 9);
  });

  it('a held key or another key does not start the run; a tap on the road does, and later taps become lane keys', async () => {
    const r = rig();
    await r.toOverlay();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    expect(r.view.phase()).toBe('overlay');
    tapRoad(r, 200);
    expect(r.view.phase()).toBe('running');
    expect(r.presses).toEqual([]);
    tapRoad(r, 50);
    tapRoad(r, 350);
    tapRoad(r, 200);
    expect(r.presses).toEqual(['ArrowLeft', 'ArrowRight']);
  });

  it('sends no ticks while the lesson is paused', async () => {
    const r = rig();
    await r.toOverlay();
    tapRoad(r, 200);
    r.update({ paused: true });
    r.frame(50, 4);
    expect(r.ticks).toEqual([]);
    r.update({ paused: false });
    r.frame(50, 2);
    expect(r.ticks).toHaveLength(2);
  });

  it('ignores taps on the road during the demo', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    button(r, PLAY_LABEL).click();
    tapRoad(r, 10);
    expect(r.presses).toEqual([]);
    expect(r.view.phase()).toBe('demo');
  });
});

describe('work view: it follows what the Interpreter commits', () => {
  async function running(): Promise<Rig> {
    const r = rig();
    await r.toOverlay();
    tapRoad(r, 200);
    return r;
  }

  it('tells the Interpreter which item and level are on the stage, once, and again only when either changes', () => {
    const r = rig();
    expect(r.contexts).toBe(0);
    r.update();
    expect(r.contexts).toBe(1);
    r.update();
    r.update();
    expect(r.contexts).toBe(1);
    r.update({ supportLevel: 'L2' });
    expect(r.contexts).toBe(2);
    r.update({ supportLevel: 'L2', item: { id: 'run-2', target: { seed: 9, rows: 12 } } });
    expect(r.contexts).toBe(3);
    r.update({ item: null });
    expect(r.contexts).toBe(3);
  });

  it('goes to "done" when the run ends, and back to the start overlay (not the demo) when the Interpreter starts a fresh attempt', async () => {
    const r = await running();
    let s = withTicks(3);
    r.update({}, s);
    expect(r.view.phase()).toBe('running');
    s = withTicks(6000);
    expect(s.outcome).not.toBeNull();
    r.update({}, s);
    expect(r.view.phase()).toBe('done');
    // The end overlay stays when the lesson gives a fresh attempt by itself, and through many frames, until the player moves on.
    const fresh = interpreter.resetGesture(s);
    r.update({}, fresh);
    r.frame(50, 40);
    expect(r.view.phase()).toBe('done');
    expect(button(r, 'Play again')?.closest('[hidden]')).toBeNull();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(r.view.phase()).toBe('overlay');
    expect(live(r)).toBe(READY_TEXT);
    expect(button(r, 'Start the run')?.closest('[hidden]')).toBeNull();
  });

  it('(Felina 5) after a run that did not pass, the end overlay stays until a key or tap, which asks the lesson for a fresh attempt and then offers the next run', async () => {
    const r = await running();
    const s = withTicks(6000);
    expect(s.outcome?.kind).toBe('failed');
    r.update({}, s);
    r.frame(50, 100);
    r.update({}, s);
    expect(r.view.phase()).toBe('done');
    expect(live(r)).toMatch(/Caught!|You made it!/);
    expect(live(r)).toContain('Press an arrow key or tap to play again');
    expect(r.retries).toBe(0);
    button(r, 'Play again').click();
    expect(r.retries).toBe(1);
    // The lesson answers with the fresh attempt: now the start overlay.
    r.update({}, interpreter.resetGesture(s));
    expect(r.view.phase()).toBe('overlay');
  });

  it('goes back to the overlay when a pause drops the run in progress (a new attempt), so nothing is lost silently', async () => {
    const r = await running();
    r.frame(50);
    r.update({}, withTicks(5));
    r.update({}, interpreter.resetGesture(withTicks(5)));
    expect(r.view.phase()).toBe('overlay');
  });

  it('goes back to the overlay when a new level or item resets the run, even at attempt 0', async () => {
    const r = await running();
    r.frame(50, 2);
    r.update({}, withTicks(2));
    expect(r.view.phase()).toBe('running');
    r.update({ supportLevel: 'L2' });
    expect(r.contexts).toBe(2);
    r.update({ supportLevel: 'L2' }, initialState());
    expect(r.view.phase()).toBe('overlay');
  });

  it('never throws on a commit it cannot read, and draws nothing from it', async () => {
    const r = await running();
    expect(() => r.update({ committed: { run: 'nonsense' } })).not.toThrow();
    expect(() => r.update({ committed: null })).not.toThrow();
    expect(commitOf(initialState()).attempt).toBe(0);
  });

  it('shows the run header and live region for screen readers', async () => {
    const r = await running();
    let s = withTicks(2);
    r.update({}, s);
    expect(r.el.querySelector('.run-header')?.textContent).toMatch(/Lives: 3 of 3/);
    s = withTicks(40, s);
    r.update({}, s);
    expect(r.el.querySelector('.run-header')?.textContent).toMatch(/Score: \d+/);
  });

  it('removes everything it added when it is destroyed, and stops listening for keys', async () => {
    const r = rig();
    await r.toOverlay();
    r.view.destroy();
    expect(r.el.querySelector('.run-work')).toBeNull();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    expect(r.view.phase()).toBe('overlay');
  });
});
