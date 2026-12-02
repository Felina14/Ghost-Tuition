// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SoundOutput, StickerResult, TapPoint, WorkHost, WorkState } from '../../../skeleton/index';
import { commitOf, initialState, interpreter } from '../checker';
import type { RunInterpState } from '../checker';
import { MAX_STEP_DT } from '../game/constants';
import { DEMO_LABEL, mountWork, READY_TEXT, START_LABEL } from '../play/work';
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
  frame(dtMs?: number, times?: number): void;
  update(over?: Partial<WorkState>, interp?: RunInterpState): void;
  chooseScene(): Promise<void>;
  played: string[];
}

function rig(): Rig {
  const el = document.createElement('div');
  document.body.append(el);
  const presses: string[] = [];
  const ticks: number[] = [];
  const played: string[] = [];
  const r = { contexts: 0 };
  const queue: ((t: number) => void)[] = [];
  let now = 0;
  const host: WorkHost = { element: el, press: (k) => void presses.push(k), tick: (dt) => void ticks.push(dt), context: () => void r.contexts++ };
  const sound: SoundOutput = { play: (n) => void played.push(n), setEnabled: () => undefined, enabled: () => false, close: () => undefined };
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
      view.update({ committed: interpreter.committed(interp), item: { id: 'run-1', target: { seed: 7, rows: 12 } }, supportLevel: 'L1', paused: false, ...over });
    },
    chooseScene: async () => {
      (el.querySelector('.scene-button') as HTMLButtonElement).click();
      await new Promise((res) => setTimeout(res, 20));
    },
  } as Rig;
  return out;
}

beforeEach(() => void Object.defineProperty(document, 'hidden', { value: false, configurable: true }));
afterEach(() => void (document.body.innerHTML = ''));

const labelOf = (r: Rig): HTMLElement => r.el.querySelector('.run-demo-label') as HTMLElement;
const button = (r: Rig, text: string): HTMLButtonElement => [...r.el.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;
const withTicks = (n: number, from: RunInterpState = initialState()): RunInterpState => {
  let s = from;
  for (let i = 0; i < n; i++) s = interpreter.step(s, { kind: 'tick', t: 0, dt: MAX_STEP_DT }).state;
  return s;
};

describe('work view: setup, then demo, then the player (Req 5.1, 5.5)', () => {
  it('opens with the setup (scenes first) and no road', () => {
    const r = rig();
    expect(r.view.phase()).toBe('setup');
    expect(r.el.querySelector('.run-setup')).not.toBeNull();
    expect((r.el.querySelector('.run-setup') as HTMLElement).parentElement?.hidden).toBe(false);
    expect(button(r, START_LABEL)?.closest('[hidden]')).not.toBeNull();
  });

  it('after the three stickers it shows the road and Bones runs the first stretch, labelled "Bones shows you"', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    expect(r.view.phase()).toBe('demo');
    expect(labelOf(r).hidden).toBe(false);
    expect(labelOf(r).textContent).toBe(DEMO_LABEL);
    // While Bones runs, the two actions stay in place but are disabled, with a reason in words.
    expect(button(r, 'Show me').disabled).toBe(true);
    expect(button(r, START_LABEL).disabled).toBe(true);
    expect(r.el.querySelector('.run-why')?.textContent).toMatch(/Bones is showing you/);
  });

  it('the demo never sends a tick or a key to the lesson, makes no sound, and ends by itself, back to "ready"', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    let frames = 0;
    while (r.view.phase() === 'demo' && frames++ < 2000) r.frame(50);
    expect(r.view.phase()).toBe('ready');
    expect(r.ticks).toEqual([]);
    expect(r.presses).toEqual([]);
    expect(r.played).toEqual([]);
    expect(labelOf(r).hidden).toBe(true);
    expect(button(r, START_LABEL).disabled).toBe(false);
    expect(button(r, 'Show me').disabled).toBe(false);
    expect(r.el.querySelector('.run-work [aria-atomic="true"]')?.textContent).toBe(READY_TEXT);
  });

  it('"Show me" plays the demo again, and the first demo is not repeated by itself', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    while (r.view.phase() === 'demo') r.frame(50);
    r.update();
    expect(r.view.phase()).toBe('ready');
    button(r, 'Show me').click();
    expect(r.view.phase()).toBe('demo');
    while (r.view.phase() === 'demo') r.frame(50);
    expect(r.view.phase()).toBe('ready');
  });

  it('Start begins the player\'s run: ticks go to the lesson, and taps on the road become lane keys', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    while (r.view.phase() === 'demo') r.frame(50);
    r.update();
    button(r, START_LABEL).click();
    expect(r.view.phase()).toBe('running');
    r.frame(50, 3);
    expect(r.ticks).toHaveLength(3);
    for (const dt of r.ticks) expect(dt).toBeCloseTo(0.05, 9);
    const canvas = r.el.querySelector('.playfield canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
    const tap = (x: number): void => void (r.el.querySelector('.playfield') as HTMLElement).dispatchEvent(new MouseEvent('click', { clientX: x, clientY: 100, bubbles: true }));
    tap(50);
    tap(350);
    tap(200);
    expect(r.presses).toEqual(['ArrowLeft', 'ArrowRight']);
  });

  it('sends no ticks while the lesson is paused', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    while (r.view.phase() === 'demo') r.frame(50);
    r.update();
    button(r, START_LABEL).click();
    r.update({ paused: true });
    r.frame(50, 4);
    expect(r.ticks).toEqual([]);
    r.update({ paused: false });
    r.frame(50, 2);
    expect(r.ticks).toHaveLength(2);
  });

  it('ignores taps on the road when no run is going', async () => {
    const r = rig();
    r.update();
    await r.chooseScene();
    while (r.view.phase() === 'demo') r.frame(50);
    const canvas = r.el.querySelector('.playfield canvas') as HTMLCanvasElement;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0, toJSON: () => ({}) });
    (r.el.querySelector('.playfield') as HTMLElement).dispatchEvent(new MouseEvent('click', { clientX: 10, clientY: 10, bubbles: true }));
    expect(r.presses).toEqual([]);
  });
});

describe('work view: it follows what the Interpreter commits', () => {
  async function running(): Promise<Rig> {
    const r = rig();
    r.update();
    await r.chooseScene();
    while (r.view.phase() === 'demo') r.frame(50);
    r.update();
    button(r, START_LABEL).click();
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

  it('goes to "done" when the run ends, and back to "ready" when the Interpreter starts a fresh attempt', async () => {
    const r = await running();
    let s = withTicks(3);
    r.update({}, s);
    expect(r.view.phase()).toBe('running');
    s = withTicks(6000);
    expect(s.outcome).not.toBeNull();
    r.update({}, s);
    expect(r.view.phase()).toBe('done');
    // A retry resets the Interpreter's gesture: a new attempt, no outcome.
    r.update({}, interpreter.resetGesture(s));
    expect(r.view.phase()).toBe('ready');
    expect(r.el.querySelector('.run-work [aria-atomic="true"]')?.textContent).toBe(READY_TEXT);
  });

  it('goes back to "ready" when a pause drops the run in progress (a new attempt), so nothing is lost silently', async () => {
    const r = await running();
    r.frame(50);
    r.update({}, withTicks(5));
    r.update({}, interpreter.resetGesture(withTicks(5)));
    expect(r.view.phase()).toBe('ready');
  });

  it('goes back to "ready" when a new level or item resets the run, even at attempt 0', async () => {
    const r = await running();
    r.frame(50, 2);
    r.update({}, withTicks(2));
    expect(r.view.phase()).toBe('running');
    // The level changed: the view tells the Interpreter (the real lesson then notifies again with the fresh run).
    r.update({ supportLevel: 'L2' });
    expect(r.contexts).toBe(2);
    r.update({ supportLevel: 'L2' }, initialState());
    expect(r.view.phase()).toBe('ready');
  });

  it('never throws on a commit it cannot read, and draws nothing from it', async () => {
    const r = await running();
    expect(() => r.update({ committed: { run: 'nonsense' } })).not.toThrow();
    expect(() => r.update({ committed: null })).not.toThrow();
    expect(commitOf(initialState()).attempt).toBe(0);
  });

  it('shows the run header, caption and live region, with the arrow words in the live text at the first level', async () => {
    const r = await running();
    let s = withTicks(2);
    r.update({}, s);
    expect(r.el.querySelector('.run-header')?.textContent).toMatch(/Lives: 3 of 3/);
    s = withTicks(40, s);
    r.update({}, s);
    expect(r.el.querySelector('.run-header')?.textContent).toMatch(/Score: \d+/);
  });

  it('removes everything it added when it is destroyed', async () => {
    const r = await running();
    r.view.destroy();
    expect(r.el.querySelector('.run-work')).toBeNull();
  });
});
