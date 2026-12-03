// @vitest-environment jsdom
// P119 (rib-xylophone task 3): the real lesson screen with the example registered as the flag-on registry registers it. Browser-free: a fake window with a frame
// queue and a clock the test moves, and a fake sound. No camera, microphone or network.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../examples/rib-xylophone/index';
import { BAR_FREQS_HZ, TONE_MS } from '../examples/rib-xylophone/constants';
import type { GateState } from '../skeleton/gate/gate';
import { parseManifest } from '../skeleton/manifest/parse';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import type { SoundOutput } from '../skeleton/sound/output';

const ACTIVE: GateState = { phase: 'Active' };
const parsed = parseManifest(readFileSync(join(import.meta.dirname, '..', 'examples/rib-xylophone/lesson.json'), 'utf8'));
if (!parsed.ok) throw new Error('rib-xylophone lesson.json does not parse');
const manifest = parsed.manifest;

interface Screen {
  readonly container: HTMLElement;
  readonly mounted: LessonMount;
  readonly tones: [number, number][];
  frames(n: number, ms?: number): void;
  q<T extends Element = HTMLElement>(sel: string): T | null;
  bubble(): string;
  primary(): HTMLElement;
  teacher(): HTMLElement;
  lit(): number[];
  key(k: string, target?: EventTarget): void;
}

function mount(): Screen {
  let now = 0;
  let queue: ((t: number) => void)[] = [];
  const tones: [number, number][] = [];
  const win = {
    requestAnimationFrame: (cb: (t: number) => void) => (queue.push(cb), queue.length), cancelAnimationFrame: () => undefined, devicePixelRatio: 1,
    setInterval: () => 1, clearInterval: () => undefined, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id),
    innerWidth: 1280, innerHeight: 720, crypto: { randomUUID: () => 'id' }, Blob, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  } as unknown as Window & typeof globalThis;
  let on = false;
  const sound: SoundOutput = { play: () => undefined, playTone: (f, d) => void (on && tones.push([f, d])), setEnabled: (v) => void (on = v), enabled: () => on, close: () => undefined };
  const container = document.createElement('div');
  document.body.append(container);
  const registration = getAppRegistration('rib-xylophone');
  if (!registration) throw new Error('rib-xylophone is not registered');
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, makeSound: () => sound });
  const ctx: LessonMountContext = { app: { id: manifest.id, title: manifest.title, description: manifest.description, manifest, path: '/examples/rib-xylophone/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = build(ctx);
  mounted.start();
  const q = <T extends Element = HTMLElement>(sel: string): T | null => container.querySelector(sel) as T | null;
  return {
    container, mounted, tones,
    frames(n, ms = 250) {
      for (let i = 0; i < n; i++) {
        now += ms;
        vi.advanceTimersByTime(ms);
        const run = queue;
        queue = [];
        run.forEach((cb) => cb(now));
      }
    },
    q,
    bubble: () => q('.bones-lean-bubble .bones-bubble-text')?.textContent ?? '',
    primary: () => q('.bones-primary-action') as HTMLElement,
    teacher: () => q('.bones-lean-teacher') as HTMLElement,
    lit: () => [...container.querySelectorAll('g.rib-bar.rib-lit')].map((g) => Number(g.getAttribute('data-bar'))),
    key: (k, target) => void (target ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })),
  };
}

let screen: Screen | null = null;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  screen?.mounted.unmount();
  screen = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const open = (): Screen => (screen = mount());
/** Lets the first demonstration (tune 1, four notes of 2 s) play to its end. */
const afterDemo = (s: Screen): void => s.frames(40);
const playAll = (s: Screen, notes: readonly number[]): void => notes.forEach((n) => s.key(String(n)));

describe('P119: the rib screen on the real lesson screen', () => {
  it('has one primary button, "Listen again", and no second replay button', () => {
    const s = open();
    expect(s.container.querySelectorAll('.bones-primary-action')).toHaveLength(1);
    expect(s.primary().textContent).toContain('Listen again');
    expect(s.primary().dataset['action']).toBe('replay');
    expect(s.q('.bones-replay')).toBeNull();
    expect(s.container.querySelectorAll('.bones-look-check')).toHaveLength(1);
  });

  it('plays the tune: each bar lights and rings in turn with its caption in the bubble, then the bubble says "Your turn"', () => {
    const s = open();
    const seen: number[] = [];
    const captions: string[] = [];
    for (let i = 0; i < 40; i++) {
      s.frames(1);
      const lit = s.lit();
      if (lit.length === 1 && seen[seen.length - 1] !== lit[0]) seen.push(lit[0] as number);
      const c = s.bubble();
      if (/^Bar \d$/.test(c) && captions[captions.length - 1] !== c) captions.push(c);
    }
    expect(seen).toEqual([1, 3, 5, 3]); // tune 1
    expect(captions).toEqual(['Bar 1', 'Bar 3', 'Bar 5', 'Bar 3']);
    expect(s.bubble()).toMatch(/^Your turn/);
    // The sound is on at the start (the top bar's toggle shows it), so the four notes ring, each with the pitch of its bar, once each.
    expect(s.q('button[data-control="sound"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(s.tones).toEqual([1, 3, 5, 3].map((b) => [BAR_FREQS_HZ[b - 1], TONE_MS]));
  });

  it('disables Listen again, with a reason, while the demonstration plays, and enables it when it is over', () => {
    const s = open();
    s.frames(2);
    expect(s.primary().getAttribute('aria-disabled')).toBe('true');
    expect(s.primary().title).not.toBe('');
    afterDemo(s);
    expect(s.primary().getAttribute('aria-disabled')).toBe('false');
  });

  it('plays again from the first bar when Listen again is pressed, and moves focus to the work so the keys 1 to 8 still play', () => {
    const s = open();
    afterDemo(s);
    (s.primary() as HTMLButtonElement).click();
    s.frames(1);
    expect(s.bubble()).toBe('Bar 1');
    expect(s.primary().getAttribute('aria-disabled')).toBe('true');
    const work = s.q('.bones-work-view') as HTMLElement;
    expect(document.activeElement).toBe(work);
    s.key('3', document.activeElement as Element); // a key typed with focus on the work area
    expect(s.lit()).toContain(3);
  });

  it('stops the demonstration when the learner touches the board, and the note touched plays', () => {
    const s = open();
    s.frames(4);
    expect(s.primary().getAttribute('aria-disabled')).toBe('true');
    const bar = s.q('g[data-bar="1"]') as Element;
    bar.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    s.frames(1);
    expect(s.primary().getAttribute('aria-disabled')).toBe('false');
    expect(s.bubble()).toMatch(/^Your turn/);
    expect(s.lit()).toContain(1);
  });

  it('a right note lights its bar and rings it, a key or a tap alike, and nothing else changes on the screen', () => {
    const s = open();
    afterDemo(s);
    s.key('1');
    expect(s.lit()).toEqual([1]);
    s.q('g[data-bar="3"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(s.lit().sort()).toEqual([1, 3]);
    expect(s.q('.rib-marked')).toBeNull();
    expect(s.teacher().classList.contains('bones-pose--rattle')).toBe(false);
  });

  it('a wrong note rattles Bones, outlines and labels the bar to try, and the bubble names it; then the tune can be played again from the start', () => {
    const s = open();
    afterDemo(s);
    s.key('1');
    s.key('2'); // the tune is 1, 3, 5, 3: bar 3 was next
    expect(s.teacher().classList.contains('bones-pose--rattle')).toBe(true);
    expect(s.bubble()).toContain('Try bar 3');
    const marked = s.q('g.rib-marked');
    expect(marked?.getAttribute('data-bar')).toBe('3');
    expect(marked?.querySelector('.rib-mark-label text')?.textContent).toBe('Try bar 3');
    s.frames(1);
    // The next attempt starts again from the first note, and is judged on its own: a right tune gives a right result.
    playAll(s, [1, 3, 5, 3]);
    s.frames(1);
    expect(s.teacher().classList.contains('bones-pose--nod')).toBe(true);
  });

  it('a wrong note is one mistake, not one for every note played after it', () => {
    const s = open();
    afterDemo(s);
    s.key('1');
    s.key('2');
    s.frames(4); // the rattle is over (450 ms)
    expect(s.teacher().classList.contains('bones-pose--rattle')).toBe(false);
    playAll(s, [1, 3]); // judged from the first note again: right so far, so no new mistake
    expect(s.teacher().classList.contains('bones-pose--rattle')).toBe(false);
  });

  it('counts a tune played right: after the banner the same tune again, and after two right tunes the next tune is shown', () => {
    const s = open();
    afterDemo(s);
    playAll(s, [1, 3, 5, 3]);
    expect(s.q('svg.rib-board')?.classList.contains('rib-celebrate')).toBe(true);
    expect(s.lit()).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    s.frames(8); // the banner (1.2 s), then the same item again
    expect(s.bubble()).toMatch(/^Once more/);
    s.frames(2);
    playAll(s, [1, 3, 5, 3]);
    s.frames(8);
    // Tune 1 is passed (two in a row): tune 2 starts with its demonstration, bar 2 first.
    s.frames(1);
    expect(s.bubble()).toBe('Bar 2');
  });

  it('the tones asked for are the bar pitches, once for each note played', () => {
    const s = open();
    afterDemo(s);
    const before = s.tones.length;
    s.key('1');
    s.key('3');
    const added = s.tones.slice(before);
    expect(added.every(([, d]) => d === TONE_MS)).toBe(true);
    expect(added.map(([f]) => f)).toEqual([BAR_FREQS_HZ[0], BAR_FREQS_HZ[2]]);
  });
});
