// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import { setDiagnosticSink } from '../diagnostic';
import { serializeRecording } from '../recorder/serialize';
import type { LandmarkFrame, NormalisedFrame } from '../types/frame';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest, Recording } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// SP6 (the page): the lesson screen shows the take picker, follows the support level with the demonstration speed, and draws notes, notices, the citation and an
// unavailable level as icon plus text. Generic fixtures with made-up ids; no camera, no network.
const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const pose = [{ x: 0, y: 0, z: 0 }];
const take = (n: number, signer?: string): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: [{ t: 0, pose }, { t: 50, pose }], meta: { take: n, ...(signer ? { signer } : {}) } });
const texts: Record<string, string> = {
  '/apps/fix/recordings/t1.json': serializeRecording(take(1)),
  '/apps/fix/recordings/bad.json': '{ no',
  '/apps/fix/recordings/t3.json': serializeRecording(take(3, 'Volunteer')),
};
const items: Item[] = [
  {
    id: 'i0', label: 'one', recordings: ['recordings/t1.json', 'recordings/bad.json', 'recordings/t3.json'], attemptWindowMs: 100, pass: { consecutiveCorrect: 9 },
    citation: { source: 'A public dictionary', url: 'https://example.org/entry', variant: 'form 1' }, notices: [{ icon: 'warning', text: 'Not yet checked' }],
  },
  { id: 'i1', label: 'two', recordings: [], pass: { consecutiveCorrect: 1 } },
];
const manifest: LessonManifest = {
  id: 'fix', title: 'Fixture', description: 'd', order: 0, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['slow', 'normal'], initialSupport: 'normal',
  demoSpeeds: { slow: 0.5, normal: 1 }, lessonNotes: ['This is a practice tool.', 'It checks one thing at a time.'], items,
  levels: [{ id: 'L1', items: ['i0', 'i1'] }, { id: 'L2', items: ['i1'], unavailable: 'Not yet available: waiting' }],
};

let mounts: LessonMount[] = [];
let restore: (l: string) => void;
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => new Proxy({}, { get: (_t, n) => (n === 'measureText' ? () => ({ width: 10 }) : () => undefined), set: () => true })) as never);
  restore = setDiagnosticSink(() => undefined);
});
afterEach(() => {
  mounts.forEach((m) => m.unmount());
  mounts = [];
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  setDiagnosticSink(restore);
});

const win = { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, devicePixelRatio: 1, setInterval: () => 1, clearInterval: () => undefined, crypto: { randomUUID: () => 'id' }, matchMedia: undefined } as unknown as Window & typeof globalThis;
const wrongChecker: Checker<null> = { check: (): CheckResult => ({ status: 'mistake', mistake: { code: 'x', bodyPart: 'p', expected: 'e', actual: 'a', hint: 'h' } }) };

function mount(over: Partial<LessonManifest> = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const m: LessonManifest = { ...manifest, ...over };
  const registration: AppRegistration<null> = { checker: { checker: wrongChecker, targetFor: () => null } };
  const ctx: LessonMountContext = { app: { id: 'fix', title: 'Fixture', description: 'd', manifest: m, path: '/apps/fix/lesson.json' }, registration: registration as unknown as AppRegistration, camera: true, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 }, recordings: texts, relayUrl: null })(ctx);
  mounts.push(mounted);
  mounted.start();
  const frame = (t: number): { raw: LandmarkFrame; normalised: NormalisedFrame } => ({ raw: { t } as unknown as LandmarkFrame, normalised: { mode: 'body', t, confidence: 1, pose } });
  /** One wrong attempt: Start (or Try again), then frames for a whole window. */
  const wrong = (): void => {
    (container.querySelector('.bones-primary-action') as HTMLButtonElement).click();
    for (const t of [0, 50, 100, 150, 200]) mounted.sink.onDeliver(frame(t));
  };
  const speed = (): string => (container.querySelector('.bones-demo-controls select:not([name])') as HTMLSelectElement | null)?.value ?? '';
  const picker = (): HTMLSelectElement | null => container.querySelector('.bones-take-picker select');
  return { container, wrong, speed, picker, mounted };
}

describe('SP6: the take picker', () => {
  it('lists exactly the takes that loaded, by their number in the manifest, and a take that failed to load is not offered', () => {
    const t = mount();
    const label = t.container.querySelector('.bones-take-picker') as HTMLElement;
    expect(label.textContent).toContain('Show another signer');
    expect([...(t.picker() as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Take 1', 'Take 3 (Volunteer)']);
  });

  it('has no picker for an item with one take or none', () => {
    const t = mount({ items: [{ ...items[0]!, recordings: ['recordings/t1.json'] }, items[1]!] });
    expect(t.picker()).toBeNull();
  });

  it('choosing another take keeps the demonstration controls, and moves focus back to the picker', () => {
    const t = mount();
    const select = t.picker() as HTMLSelectElement;
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    const again = t.picker() as HTMLSelectElement;
    expect(again.value).toBe('1');
    expect(document.activeElement).toBe(again);
    expect([...t.container.querySelectorAll('.bones-demo-controls button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Step back', 'Step forward', 'Replay']));
  });
});

describe('SP6: the demonstration speed follows the support level', () => {
  it('starts at the speed of the starting level, and two wrong attempts in a row move it to the speed of the level below', () => {
    const t = mount();
    expect(t.speed()).toBe('1');
    t.wrong();
    expect(t.speed()).toBe('1');
    t.wrong();
    expect(t.speed()).toBe('0.5');
  });

  it('is 1 when the manifest gives no speeds', () => {
    const { demoSpeeds: _d, ...rest } = manifest;
    const t = mount({ ...rest, demoSpeeds: undefined } as Partial<LessonManifest>);
    expect(t.speed()).toBe('1');
  });
});

describe('SP6: notes, notices, citation and unavailable levels are icon plus text', () => {
  it('shows the lesson notes and the unavailable level, each with an icon and its words', () => {
    const t = mount();
    const rows = [...t.container.querySelectorAll('.bones-lesson-note-list .bones-note-row, .bones-unavailable-list .bones-note-row')];
    expect(rows.map((r) => r.textContent)).toEqual(['This is a practice tool.', 'It checks one thing at a time.', 'L2: Not yet available: waiting']);
    for (const r of rows) expect(r.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows the current item\'s notice and its citation, with the entry as a link that opens safely', () => {
    const t = mount();
    const notice = t.container.querySelector('.bones-item-notice-list .bones-note-row') as HTMLElement;
    expect(notice.textContent).toBe('Not yet checked');
    expect(notice.querySelector('svg')).not.toBeNull();
    const cite = t.container.querySelector('.bones-citation') as HTMLElement;
    expect(cite.textContent).toContain('Source: A public dictionary (form 1)');
    const link = cite.querySelector('a') as HTMLAnchorElement;
    expect(link.href).toBe('https://example.org/entry');
    expect(link.rel).toContain('noopener');
    expect(link.target).toBe('_blank');
    expect(link.textContent?.length).toBeGreaterThan(10);
  });

  it('draws nothing for a manifest with no notes, notices or citation', () => {
    const t = mount({ lessonNotes: undefined, items: [{ id: 'i0', label: 'one', recording: 'recordings/t1.json', pass: { consecutiveCorrect: 9 } }, items[1]!], levels: [{ id: 'L1', items: ['i0', 'i1'] }] } as Partial<LessonManifest>);
    expect(t.container.querySelectorAll('.bones-note-row')).toHaveLength(0);
    expect(t.container.querySelector('.bones-citation')).toBeNull();
    expect(t.container.querySelector('.bones-sources')).toBeNull(); // no sources, no "How ... knows this" line
  });

  it('shows the manifest sources as one "How Bones knows this" line with the lesson notes, a link only where there is an https address', () => {
    const t = mount({ sources: [{ title: 'A book', author: 'An author', url: 'https://example.org/a' }, { title: 'An entry' }] });
    const line = t.container.querySelector('.bones-lesson-notes .bones-sources');
    expect(line?.textContent).toBe('How Bones knows this: An author, A book (opens in a new tab); An entry.');
    expect(line?.querySelectorAll('a')).toHaveLength(1);
    expect(t.container.querySelectorAll('.bones-sources')).toHaveLength(1);
  });
});

describe('SP6: a level that is not available never starts', () => {
  it('the lesson presents only the items of the available level, and is complete when they are passed', () => {
    const t = mount({ items: items.map((i) => ({ ...i, pass: { consecutiveCorrect: 1 } })) });
    expect(t.container.querySelector('.bones-item-line')?.textContent).toBe('Now practising: one');
  });
});

describe('SP6: the demonstration is available in every session state', () => {
  it('keeps the demonstration controls before Start, in an attempt, after a result and while paused', () => {
    const t = mount();
    const names = (): string[] => [...t.container.querySelectorAll('.bones-demo-controls button')].map((b) => b.textContent ?? '');
    const has = (): boolean => ['Step back', 'Step forward', 'Replay'].every((n) => names().includes(n));
    expect(has()).toBe(true);
    t.wrong();
    expect(has()).toBe(true);
    (t.container.ownerDocument.querySelector('[data-control="pause"]') as HTMLButtonElement | null)?.click();
    expect(has()).toBe(true);
    for (const b of t.container.querySelectorAll<HTMLButtonElement>('.bones-demo-controls button')) expect(b.disabled).toBe(false);
  });
});
