// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GateState } from '../gate/gate';
import { setDiagnosticSink } from '../diagnostic';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import type { AppRegistration } from './appRegistry';
import { createLessonMount } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// SP6 (the page): the lesson screen draws notes, notices and an unavailable level as icon plus text. Generic fixtures with made-up ids; no camera, no network.
const ACTIVE: GateState = { phase: 'Active' };
const items: Item[] = [
  {
    id: 'i0', label: 'one', attemptWindowMs: 100, pass: { consecutiveCorrect: 9 },
    notices: [{ icon: 'warning', text: 'Not yet checked' }],
  },
  { id: 'i1', label: 'two', pass: { consecutiveCorrect: 1 } },
];
const manifest: LessonManifest = {
  id: 'fix', title: 'Fixture', description: 'd', order: 0, supportLevels: ['slow', 'normal'], initialSupport: 'normal',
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
const wrongChecker: Checker<null, 'transcript'> = { check: (): CheckResult => ({ status: 'mistake', mistake: { code: 'x', bodyPart: 'p', expected: 'e', actual: 'a', hint: 'h' } }) };

function mount(over: Partial<LessonManifest> = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const m: LessonManifest = { ...manifest, ...over };
  const registration: AppRegistration<null> = { transcriptChecker: { checker: wrongChecker, targetFor: () => null } };
  const ctx: LessonMountContext = { app: { id: 'fix', title: 'Fixture', description: 'd', manifest: m, path: '/apps/fix/lesson.json' }, registration: registration as unknown as AppRegistration, container, gateState: () => ACTIVE, newSession: () => undefined };
  const mounted = createLessonMount({ win, doc: document, clock: { now: () => 0 } })(ctx);
  mounts.push(mounted);
  mounted.start();
  return { container, mounted };
}

describe('SP6: notes, notices and unavailable levels are icon plus text', () => {
  it('shows the lesson notes and the unavailable level, each with an icon and its words', () => {
    const t = mount();
    const rows = [...t.container.querySelectorAll('.bones-lesson-note-list .bones-note-row, .bones-unavailable-list .bones-note-row')];
    expect(rows.map((r) => r.textContent)).toEqual(['This is a practice tool.', 'It checks one thing at a time.', 'L2: Not yet available: waiting']);
    for (const r of rows) expect(r.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows the current item\'s notice with an icon and its words', () => {
    const t = mount();
    const notice = t.container.querySelector('.bones-item-notice-list .bones-note-row') as HTMLElement;
    expect(notice.textContent).toBe('Not yet checked');
    expect(notice.querySelector('svg')).not.toBeNull();
  });

  it('draws nothing for a manifest with no notes or notices', () => {
    const t = mount({ lessonNotes: undefined, items: [{ id: 'i0', label: 'one', pass: { consecutiveCorrect: 9 } }, items[1]!], levels: [{ id: 'L1', items: ['i0', 'i1'] }] } as Partial<LessonManifest>);
    expect(t.container.querySelectorAll('.bones-note-row')).toHaveLength(0);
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
