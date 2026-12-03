// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readAppIds, readAppNames } from '../../scripts/check-boundaries.mjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import { parseManifest } from '../manifest/parse';
import { printManifest } from '../manifest/print';
import type { WorkHost } from '../stage/art';
import type { Interpreter } from '../types/judging';
import type { LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// The game's polish spec, task 9 (T35 to T38, Req 13): the generic `minimalChrome` manifest setting, with a generic fixture App. No App is imported.

const ACTIVE: GateState = { phase: 'Active' };
const base = (over: Partial<LessonManifest> = {}): LessonManifest => ({
  id: 'game', title: 'Game', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['easy'],
  items: [{ id: 'one', label: 'One', pass: { consecutiveCorrect: 1 } }],
  levels: [{ id: 'L', items: ['one'] }],
  ...over,
});
interface S { readonly n: number }
const fixture: Interpreter<S> = {
  eventTypes: ['won'],
  initial: () => ({ n: 0 }),
  // A tick wins at once, so one tick passes the only item and ends the lesson.
  step: (s, i) => (i.kind === 'tick' ? { state: s, events: [{ type: 'won', payload: {} }] } : { state: s, events: [] }),
  inProgress: () => false,
  resetGesture: (s) => ({ n: s.n + 1 }),
  committed: (s) => ({ n: s.n }),
};
const fakeWindow = (): Window & typeof globalThis =>
  ({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, matchMedia: undefined, Blob }) as unknown as Window & typeof globalThis;

let mounts: LessonMount[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

function mount(manifest: LessonManifest) {
  const container = document.createElement('div');
  document.body.append(container);
  let host: WorkHost | null = null;
  const build = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 } });
  const registration = {
    interpreter: fixture as never,
    onAppEvent: (e: { type: string }) => (e.type === 'won' ? { status: 'correct' } : null),
    stageArt: { mountWork: (h: WorkHost) => ((host = h), { update: () => undefined, destroy: () => undefined }) },
  } as unknown as AppRegistration;
  const ctx: LessonMountContext = { app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: '/apps/game/lesson.json' }, registration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const m = build(ctx);
  mounts.push(m);
  m.start();
  const visible = (e: Element): boolean => !e.closest('[hidden]');
  const shownButtons = (): string[] => [...container.querySelectorAll('button')].filter(visible).map((b) => b.textContent?.trim() ?? '');
  const allButtons = (): string[] => [...container.querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '');
  return { container, host: () => host as WorkHost | null, shownButtons, allButtons, text: () => container.textContent ?? '' };
}

const GENERIC = ['Start', 'Retry', 'Undo', 'Redo', 'Ask', 'Start over'];

describe('minimalChrome in the manifest (T35, Req 13.1, 13.7)', () => {
  const doc = (over: Record<string, unknown>) => JSON.stringify({ ...base(), ...over });
  it('accepts true and false, and leaves the field out when it is absent', () => {
    for (const v of [true, false]) {
      const r = parseManifest(doc({ minimalChrome: v }));
      expect(r.ok && r.manifest.minimalChrome).toBe(v);
    }
    const r = parseManifest(doc({}));
    expect(r.ok && r.manifest.minimalChrome).toBeUndefined();
  });

  it('rejects anything else with an error naming the field', () => {
    for (const v of ['yes', 1, null, ['a'], {}]) {
      const r = parseManifest(doc({ minimalChrome: v }));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('minimalChrome');
    }
  });

  it('round trips through the printer', () => {
    for (const v of [true, false]) {
      const r = parseManifest(printManifest(base({ minimalChrome: v })));
      expect(r.ok && r.manifest).toEqual(base({ minimalChrome: v }));
    }
  });
});

describe('minimalChrome on the lesson screen (T36, T37, Req 13.2, 13.5, 13.8)', () => {
  it('on: draws none of the no-demo panel, Start, Retry, Undo, Redo, Ask or Start over', () => {
    const t = mount(base({ minimalChrome: true }));
    expect(t.text()).not.toMatch(/hasn't learned this one yet|camera/i);
    expect(t.container.querySelector('.bones-demo-placeholder')).toBeNull();
    expect(t.container.querySelector('.bones-preview-placeholder-text')).toBeNull();
    for (const label of GENERIC.filter((l) => l !== 'Start over')) expect(t.allButtons(), label).not.toContain(label);
    // The bottom primary action is kept only for the recap at the end of the lesson; until then it is hidden ("Start over" is never shown).
    expect(t.shownButtons()).not.toContain('Start over');
    expect((t.container.querySelector('.bones-primary-action') as HTMLElement).hidden).toBe(true);
    expect(t.container.querySelector('.bones-ask-host')).toBeNull();
  });

  it('on: keeps the top bar (captions, pause), the Tools tray and the work area, and has no Voice button', () => {
    const t = mount(base({ minimalChrome: true }));
    for (const label of ['Captions', 'Pause', 'Tools']) expect(t.shownButtons(), label).toContain(label);
    expect(t.shownButtons()).not.toContain('Voice');
    expect(t.host()).not.toBeNull();
    expect(t.container.contains((t.host() as WorkHost).element)).toBe(true);
  });

  it('off or absent: the screen draws exactly what it drew before', () => {
    const absent = mount(base());
    const off = mount(base({ minimalChrome: false }));
    expect(off.allButtons()).toEqual(absent.allButtons());
    expect(absent.allButtons()).toEqual(expect.arrayContaining(['Retry', 'Undo', 'Redo', 'Start over']));
    for (const gone of ['Start', 'Ask']) expect(absent.allButtons(), gone).not.toContain(gone); // lean-skeleton 6.1
    expect(absent.text()).toMatch(/hasn't learned this one yet/);
    expect(absent.text()).not.toMatch(/camera/i); // lean-skeleton 3.2: no camera copy
  });

  it('on: the recap is still reached at the end of the lesson (the bottom action becomes "See your recap"; the open recap holds the one primary)', () => {
    const t = mount(base({ minimalChrome: true }));
    (t.host() as WorkHost).context();
    (t.host() as WorkHost).tick(0.05);
    const primary = t.container.querySelector('.bones-primary-action') as HTMLElement;
    expect(primary.textContent).toContain('See your recap');
    expect(t.shownButtons()).toContain('Practise again');
  });

  it('gives the work area a retry that asks the lesson for a fresh attempt', () => {
    const t = mount(base({ minimalChrome: true }));
    expect(typeof t.host()?.retry).toBe('function');
    expect(() => t.host()?.retry()).not.toThrow();
  });
});

describe('the setting names no App (T38, Req 13.3, 13.4)', () => {
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) && !/\.test\.ts$/.test(n) ? [p] : [];
  });
  it('appears in the Skeleton only as the generic field, with no App id or name near it', () => {
    // The App ids and titles come from the real apps/*/lesson.json, so this file names none of them.
    const root = join(process.cwd());
    const escapeRe = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const appWords = new RegExp([...readAppIds(root).map((id) => `['"]${escapeRe(id)}['"]`), ...readAppNames(root).map((n) => escapeRe(n).replace(/\s+/g, ' ?')), 'apps\\/'].join('|'), 'i');
    const files = walk(join(process.cwd(), 'skeleton')).filter((f) => readFileSync(f, 'utf8').includes('minimalChrome'));
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const f of files) {
      for (const line of readFileSync(f, 'utf8').split('\n').filter((l) => l.includes('minimalChrome') || l.includes('minimal'))) {
        expect(line, f).not.toMatch(appWords);
      }
    }
  });
});
