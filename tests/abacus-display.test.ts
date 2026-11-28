// @vitest-environment jsdom
// Task 9.3: the display contract end to end. The real registered `abacus` App and the real lesson.json are mounted on the Skeleton's
// lesson screen (no camera device, no network), and the Skeleton draws from the JSON the App commits and from the manifest `zones`.
// The App draws nothing. It lives in the host `tests/` folder because it reads Skeleton internals an App may not import.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../apps/abacus/index';
import type { ContextInput } from '../apps/abacus/types';
import { parseManifest } from '../skeleton/manifest/parse';
import { getAppRegistration } from '../skeleton/shell/appRegistry';
import { createLessonMount } from '../skeleton/shell/lessonScreen';
import type { LessonMount, LessonMountContext } from '../skeleton/shell/shell';
import type { GateState } from '../skeleton/gate/gate';
import type { Interpreter, JsonObject } from '../skeleton/types/judging';
import type { LessonManifest } from '../skeleton/types/lesson';

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const doc0 = JSON.parse(readFileSync(join(import.meta.dirname, '../apps/abacus/lesson.json'), 'utf8')) as Record<string, unknown> & { items: Array<Record<string, unknown>> };

/** lesson.json as the parser takes it today: `demo` set aside and a recording path per Item (Skeleton addition S5 is not built). */
function parsed(supportLevels?: readonly string[]): LessonManifest {
  const copy = structuredClone(doc0);
  const paths = new Set<string>();
  for (const it of copy.items) {
    delete it['demo'];
    const path = `recordings/${String(it['id'])}.json`;
    it['recording'] = path;
    paths.add(path);
  }
  if (supportLevels) copy['supportLevels'] = [...supportLevels];
  const r = parseManifest(JSON.stringify(copy), { recordingPaths: paths });
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
}

/**
 * The registered Interpreter, with one change: it starts from the lesson context of the first Item. The Skeleton does not send that
 * context yet (addition S4, still a todo in tests/abacus-contract.test.ts), so this stands in for it. Every judgement is still the App's.
 */
function withContext(base: Interpreter<unknown>, supportLevel: string): Interpreter<unknown> {
  const first = doc0.items[0] as { id: string; target: JsonObject };
  const ctx: ContextInput = { kind: 'context', t: 0, itemId: first.id, target: first.target, supportLevel: supportLevel as ContextInput['supportLevel'], reason: 'start' };
  return { ...base, initial: () => base.step(base.initial(), ctx as never).state };
}

let mounts: LessonMount[] = [];
let roots: HTMLElement[] = [];
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  roots.forEach((r) => r.remove());
  mounts = [];
  roots = [];
  vi.restoreAllMocks();
});

function mount(m: LessonManifest, o: { camera?: boolean; stream?: () => MediaStream | null } = {}) {
  const reg = getAppRegistration('abacus');
  if (!reg?.interpreter) throw new Error('abacus is not registered');
  const registration = { ...reg, interpreter: withContext(reg.interpreter as Interpreter<unknown>, m.supportLevels[0] as string) };
  const frames: Array<() => void> = [];
  const pending: Array<() => void> = [];
  const win = { requestAnimationFrame: (cb: () => void) => (frames.push(cb), 1), cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, setTimeout: (cb: () => void) => pending.push(cb), clearTimeout: () => undefined, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }, Blob, matchMedia: undefined } as unknown as Window & typeof globalThis;
  const container = document.createElement('div');
  document.body.append(container);
  roots.push(container);
  const build = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null });
  const ctx = {
    app: { id: m.id, title: m.title, description: m.description, manifest: m, path: '/apps/abacus/lesson.json' },
    registration: registration as never,
    camera: o.camera ?? false,
    ...(o.stream ? { cameraStream: o.stream } : {}),
    container,
    gateState: () => ACTIVE,
    newSession: () => undefined,
  } as LessonMountContext;
  const mounted = build(ctx);
  mounts.push(mounted);
  mounted.start();
  const answer = (text: string): void => {
    const input = container.querySelector('form[aria-label="Type your answer"] input') as HTMLInputElement;
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  const key = (k: string): void => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const announced = (): string => [...container.querySelectorAll('.bones-sr-only[role="status"]')].map((e) => e.textContent ?? '').join('|');
  return { mounted, container, answer, key, announced, tick: () => frames.splice(0).forEach((f) => f()), runTimers: () => { while (pending.length) (pending.shift() as () => void)(); } };
}

describe('9.3: the Skeleton draws what the registered abacus App commits', () => {
  it('draws the board from `committed.board`, with the column label, inside the learner panel', () => {
    const t = mount(parsed());
    const board = t.container.querySelector('figure.bones-board') as HTMLElement;
    expect(board).not.toBeNull();
    expect(board.closest('.bones-you-panel')).not.toBeNull();
    expect([...board.querySelectorAll('.bones-board-name')].map((e) => e.textContent)).toEqual(['Rod 0: ones', 'Rod 1: tens', 'Rod 2: hundreds']);
    // Three rods are drawn; the first Item uses one, and the others are flagged in words.
    expect(board.querySelectorAll('rect.bones-board-counter')).toHaveLength(15);
    expect([...board.querySelectorAll('.bones-board-flag')].map((e) => e.textContent)).toEqual(['Selected', 'off', 'off']);
  });

  it('draws the four modes from the support level names', () => {
    for (const mode of ['visible', 'faded', 'outline', 'invisible']) {
      const t = mount(parsed([mode]));
      const board = t.container.querySelector('figure.bones-board') as HTMLElement;
      expect(board.className, mode).toContain(`bones-board--${mode}`);
      t.key('ArrowUp');
      const numbers = t.container.querySelectorAll('.bones-board-value').length;
      const shapes = t.container.querySelectorAll('svg.bones-board-svg *').length;
      if (mode === 'invisible') expect({ numbers, shapes }, mode).toEqual({ numbers: 0, shapes: 0 });
      else expect(shapes, mode).toBeGreaterThan(0);
      if (mode === 'faded' || mode === 'outline') expect(numbers, mode).toBe(3);
      if (mode === 'visible') expect(numbers).toBe(0);
      t.mounted.unmount();
      mounts = mounts.filter((x) => x !== t.mounted);
    }
  });

  it('marks the highlighted column with an outline and a text flag, and follows the live-region text', () => {
    const t = mount(parsed());
    const flags = (): string[] => [...t.container.querySelectorAll('.bones-board-flag')].map((e) => e.textContent ?? '');
    const before = flags();
    t.key('ArrowUp');
    expect(t.container.querySelectorAll('.bones-board-highlight').length).toBeGreaterThan(0);
    expect(flags().length).toBeGreaterThanOrEqual(before.length);
    expect(flags().some((f) => /\S/.test(f))).toBe(true);
    expect(t.announced()).toMatch(/\S/);
  });

  it('says nothing in the live region in the invisible mode (the abacus is imagined)', () => {
    const t = mount(parsed(['invisible']));
    t.key('ArrowUp');
    t.answer('1');
    expect(t.announced()).not.toMatch(/bead|Ones|1/i);
  });

  it('draws the ghost prompt token from `committed.prompt`, and banishes it on a correct answer', () => {
    const t = mount(parsed());
    expect([...t.container.querySelectorAll('.bones-prompt-token')].map((e) => e.getAttribute('aria-label'))).toEqual(['Show 1']);
    t.answer('1');
    expect(t.container.querySelectorAll('.bones-prompt-token--banishing.bones-prompt-token--solved')).toHaveLength(1);
    expect(t.announced()).toContain('Banished!');
  });

  it('keeps the ghost on a wrong answer', () => {
    const t = mount(parsed());
    t.answer('9');
    expect(t.container.querySelectorAll('.bones-prompt-token--solved')).toHaveLength(0);
    expect(t.announced()).not.toContain('Banished');
  });

  it('draws the three zone bands and the beam line from the manifest `zones`, over the camera preview', () => {
    let stream: MediaStream | null = null;
    const t = mount(parsed(), { camera: true, stream: () => stream });
    const guide = t.container.querySelector('.bones-you-stack > .bones-zones') as HTMLElement;
    expect(guide).not.toBeNull();
    expect([...guide.querySelectorAll('.bones-zone-label')].map((e) => e.textContent)).toEqual(['Ones', 'Tens', 'Hundreds']);
    expect(guide.querySelector('.bones-zone-line')?.textContent).toBe('Beam');
    expect((guide.querySelector('.bones-zone-line') as HTMLElement).style.top).toBe('50%');
    expect(guide.querySelector('.bones-sr-only')?.textContent).toBe('Zone 1 of 3: Ones. Zone 2 of 3: Tens. Zone 3 of 3: Hundreds. Line: Beam, half way down.');
    stream = {} as MediaStream;
    t.tick();
    expect(guide.hidden).toBe(false);
  });

  it('draws no zone guide without a camera', () => {
    expect(mount(parsed()).container.querySelector('.bones-zones')).toBeNull();
  });

  it('has no drawing code of its own: the App registers JSON and a manifest only', () => {
    const reg = getAppRegistration('abacus');
    expect(reg?.features).toBeUndefined();
    expect(reg?.checker).toBeUndefined();
  });
});
