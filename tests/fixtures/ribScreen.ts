// The rib xylophone lesson screen, mounted for tests as the flag-on registry mounts it: the real lesson screen with the example registered, a fake window with a
// frame queue and a clock the test moves, and a fake sound. Call `vi.useFakeTimers()` first. No camera, microphone or network.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import '../../examples/rib-xylophone/index';
import type { GateState } from '../../skeleton/gate/gate';
import { parseManifest } from '../../skeleton/manifest/parse';
import { getAppRegistration } from '../../skeleton/shell/appRegistry';
import { createLessonMount } from '../../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../../skeleton/shell/shell';
import type { SoundOutput } from '../../skeleton/sound/output';

const ACTIVE: GateState = { phase: 'Active' };
const parsed = parseManifest(readFileSync(join(import.meta.dirname, '..', '..', 'examples/rib-xylophone/lesson.json'), 'utf8'));
if (!parsed.ok) throw new Error('rib-xylophone lesson.json does not parse');
export const ribManifest = parsed.manifest;

export interface Screen {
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

export function mountRibScreen(size: { w: number; h: number } = { w: 1280, h: 720 }): Screen {
  let now = 0;
  let queue: ((t: number) => void)[] = [];
  const tones: [number, number][] = [];
  const win = {
    requestAnimationFrame: (cb: (t: number) => void) => (queue.push(cb), queue.length), cancelAnimationFrame: () => undefined, devicePixelRatio: 1,
    setInterval: () => 1, clearInterval: () => undefined, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id),
    innerWidth: size.w, innerHeight: size.h, crypto: { randomUUID: () => 'id' }, Blob, matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
  } as unknown as Window & typeof globalThis;
  let on = false;
  const sound: SoundOutput = { play: () => undefined, playTone: (f, d) => void (on && tones.push([f, d])), setEnabled: (v) => void (on = v), enabled: () => on, close: () => undefined };
  const container = document.createElement('div');
  document.body.append(container);
  const registration = getAppRegistration('rib-xylophone');
  if (!registration) throw new Error('rib-xylophone is not registered');
  const build = createLessonMount({ win, doc: document, clock: { now: () => now }, makeSound: () => sound });
  const ctx: LessonMountContext = { app: { id: ribManifest.id, title: ribManifest.title, description: ribManifest.description, manifest: ribManifest, path: '/examples/rib-xylophone/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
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

