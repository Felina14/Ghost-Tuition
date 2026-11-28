// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// S3, task 17.4: the zone guide on the lesson screen. Fixture manifests with made-up ids; no App, camera, microphone or network.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const items: Item[] = [{ id: 'i0', label: 'first', recording: 'r.json', pass: { consecutiveCorrect: 1 } }];
const zones = { bands: ['Left band', 'Middle band', 'Right band'], line: { at: 0.4, label: 'The line' } };
const manifest = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'fixture', title: 'Fixture', description: 'd', order: 0, landmarkers: ['hands'], normalisation: 'hand', supportLevels: ['full'], items, levels: [{ id: 'L', items: ['i0'] }], ...over });

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function mount(m: LessonManifest, camera: boolean, stream: () => MediaStream | null = () => null) {
  const frames: (() => void)[] = [];
  const win = { requestAnimationFrame: (cb: () => void) => (frames.push(cb), 1), cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx: LessonMountContext = {
    app: { id: m.id, title: m.title, description: 'd', manifest: m, path: `/apps/${m.id}/lesson.json` },
    registration: {} as unknown as AppRegistration,
    camera,
    cameraStream: stream,
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  } as LessonMountContext;
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  return { mounted, container, // Runs every frame callback queued so far, as one animation frame would.
    tick: () => frames.splice(0).forEach((f) => f()) };
}

describe('S3: the zone guide on the lesson screen', () => {
  it('is drawn over the preview and under the learner canvas, in the learner panel', () => {
    const t = mount(manifest({ zones }), true);
    const stack = t.container.querySelector('.bones-you-stack') as HTMLElement;
    const kids = [...stack.children].map((c) => c.className);
    expect(kids.indexOf('bones-zones')).toBe(kids.findIndex((c) => c.includes('bones-preview')) + 1);
    expect(kids.indexOf('bones-zones')).toBeLessThan(kids.findIndex((c) => c.includes('bones-learner-canvas')));
    expect([...t.container.querySelectorAll('.bones-zone-label')].map((e) => e.textContent)).toEqual(['Left band', 'Middle band', 'Right band']);
    expect(t.container.querySelector('.bones-zone-line')?.textContent).toBe('The line');
  });

  it('draws nothing when the manifest has no zones, or when there is no camera preview', () => {
    expect(mount(manifest(), true).container.querySelector('.bones-zones')).toBeNull();
    expect(mount(manifest({ zones }), false).container.querySelector('.bones-zones')).toBeNull();
  });

  it('follows the preview: hidden while there is no stream, shown with one', () => {
    let current: MediaStream | null = null;
    const t = mount(manifest({ zones }), true, () => current);
    const guide = t.container.querySelector('.bones-zones') as HTMLElement;
    t.tick();
    expect(guide.hidden).toBe(true);
    current = {} as MediaStream;
    t.tick();
    expect(guide.hidden).toBe(false);
    current = null;
    t.tick();
    expect(guide.hidden).toBe(true);
  });

  it('is removed on unmount', () => {
    const t = mount(manifest({ zones }), true);
    t.mounted.unmount();
    expect(t.container.querySelector('.bones-zones')).toBeNull();
    expect(document.querySelector('.bones-zones')).toBeNull();
  });
});
