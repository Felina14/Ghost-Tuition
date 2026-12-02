// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accessibleName, operables, tabbables } from '../../tests/fixtures/accessibleName';
import type { GateState } from '../gate/gate';
import type { SessionView } from '../session/controller';
import type { Checker, CheckResult } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { primaryButtons } from '../ui/components/button';
import type { AppRegistration } from './appRegistry';
import { createLessonMount, openingLine, primaryActionFor } from './lessonScreen';
import type { LessonMount, LessonMountContext } from './shell';

// visual-design 5.3 and 5.5: the lesson Stage, its Top_Bar controls and the paused overlay, with fakes only.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };
const PAUSED: GateState = { ...ACTIVE, phase: 'Paused' };
const items = (...targets: string[]): Item[] => targets.map((expected, i) => ({ id: `i${i}`, label: expected, pass: { consecutiveCorrect: 1 }, target: { expected } }));
const base = (over: Partial<LessonManifest> = {}): LessonManifest => ({ id: 'app', title: 'Sample', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items: items('cat', 'dog'), levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });
const wordChecker = (calls: string[]): Checker<never, 'transcript'> => ({
  check: (input, target): CheckResult => (calls.push(input.text), input.text === (target as { expected: string }).expected ? { status: 'correct' } : { status: 'mistake', mistake: { code: 'w', bodyPart: 'answer', expected: 'x', actual: 'y', hint: 'h' } }),
});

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

function fakeWindow() {
  return {
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
    devicePixelRatio: 1,
    setInterval: () => 1,
    clearInterval: () => undefined,
    AudioContext: class { close = async () => undefined; },
    crypto: { randomUUID: (() => { let n = 0; return () => `id${++n}`; })() },
    navigator: {},
    matchMedia: undefined,
  } as unknown as Window & typeof globalThis;
}

function mount(o: { manifest?: LessonManifest; gate?: () => GateState; checker?: boolean; camera?: boolean; stream?: MediaStream | null; setRequiredHands?: (hands: readonly ('left' | 'right')[] | undefined) => void; registration?: Partial<AppRegistration> } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const calls: string[] = [];
  const manifest = o.manifest ?? base();
  const registration = { transcriptChecker: { checker: wordChecker(calls) as never, targetFor: (i: Item) => i.target }, ...(o.registration ?? {}) } as unknown as AppRegistration;
  const ctx: LessonMountContext = {
    app: { id: manifest.id, title: manifest.title, description: 'd', manifest, path: `/apps/${manifest.id}/lesson.json` },
    registration,
    camera: o.camera ?? false,
    container,
    gateState: o.gate ?? (() => ACTIVE),
    newSession: () => undefined,
    ...(o.stream !== undefined ? { cameraStream: () => o.stream ?? null } : {}),
    ...(o.setRequiredHands ? { setRequiredHands: o.setRequiredHands } : {}),
  };
  const m = createLessonMount({ win: fakeWindow(), doc: document, clock: { now: () => 0 }, recordings: {}, relayUrl: null })(ctx);
  mounts.push(m);
  m.start();
  const q = <T extends Element>(sel: string): T => container.querySelector(sel) as T;
  const control = (id: string): HTMLButtonElement => q(`header [data-control="${id}"]`);
  const answer = (text: string): void => {
    const input = q<HTMLInputElement>('form[aria-label="Type your answer"] input');
    input.value = text;
    (input.closest('form') as HTMLFormElement).requestSubmit();
  };
  return { m, container, q, control, answer, calls };
}

describe('lesson Stage layout', () => {
  it('is the lean frame: a header, the work in main, Bones with his bubble, the action row and the tools, with the two panels titled by the coach and "You"', () => {
    const t = mount();
    const lean = t.q<HTMLElement>('.bones-lean');
    expect([...lean.children].map((c) => c.className.split(' ')[0])).toEqual(['bones-lean-bar', 'bones-lean-work', 'bones-lean-teacher', 'bones-lean-bubble', 'bones-lean-action', 'bones-lean-tools', 'bones-lean-camera', 'bones-lesson']); // the last holds the live region and the recap
    expect(t.q('.bones-lean-bar').tagName).toBe('HEADER');
    expect(t.q('.bones-lean-work').tagName).toBe('MAIN');
    const work = [...t.q('main').querySelectorAll(':scope > .bones-panel')];
    expect(work.map((p) => accessibleName(p))).toEqual(['You']);
    expect(work[0]?.classList.contains('bones-panel--learner')).toBe(true);
    const column = [...t.q('.bones-lean-bubble').querySelectorAll(':scope > .bones-panel')];
    expect(column.map((p) => accessibleName(p))).toEqual(['Bones shows you']);
    expect(t.q('.bones-demo-panel canvas.bones-demo-canvas')).not.toBeNull();
    expect(t.q('.bones-you-panel .bones-you-stack canvas.bones-learner-canvas')).not.toBeNull();
  });

  it('a ghost coach titles the demo panel "Ghost shows you" and puts the Ghost in the bubble', () => {
    const t = mount({ manifest: base({ coach: 'ghost' }) });
    expect(accessibleName(t.q('.bones-demo-panel'))).toBe('Ghost shows you');
    expect(t.q('.bones-bubble:not(.bones-bubble--large) [data-character="ghost"]')).not.toBeNull();
    expect(openingLine('Ghost')).toBe("Hi! I'm Ghost. Watch me first, then copy me.");
    expect(t.q('.bones-bubble:not(.bones-bubble--large)').textContent).toContain('Ghost says:');
    expect(t.q('.bones-bubble:not(.bones-bubble--large)').textContent).not.toContain('Bones');
  });

  it('the bubble column holds the bubble, the action slot holds the one primary action, and the tray holds the transcript and End as a secondary button', () => {
    const t = mount();
    const column = t.q<HTMLElement>('.bones-lean-bubble');
    const tray = t.q<HTMLElement>('.bones-tray');
    expect(column.querySelector('.bones-bubble')).not.toBeNull();
    const visiblePrimary = primaryButtons(t.container).filter((b) => !b.closest('[hidden]'));
    expect(visiblePrimary).toHaveLength(1);
    expect(t.q('.bones-lean-action').contains(visiblePrimary[0] as Node)).toBe(true);
    expect(tray.querySelector('.bones-transcript [role="log"]')).not.toBeNull();
    const end = [...tray.querySelectorAll('button')].find((b) => b.textContent === 'End lesson and see recap');
    expect(end?.classList.contains('bones-btn--secondary')).toBe(true);
  });

  it('keeps every earlier control: Start, Retry, Undo, Redo, the question box, the input slots and End', () => {
    const t = mount();
    const names = operables(t.container).map((e) => accessibleName(e));
    for (const n of ['Start', 'Retry', 'Undo', 'Redo', 'Ask', 'Done', 'Clear', 'End lesson and see recap']) expect(names.some((x) => x === n || x.startsWith(n)), n).toBe(true);
    expect(t.q('form[aria-label="Type your answer"]')).not.toBeNull();
    for (const e of operables(t.container)) expect(accessibleName(e), e.outerHTML.slice(0, 80)).not.toBe('');
  });

  it('tab order: Top_Bar controls, then the work, then the primary action, then the tools toggle', () => {
    const t = mount();
    const order = tabbables(t.container);
    const slots = ['.bones-lean-bar', '.bones-lean-work', '.bones-lean-bubble', '.bones-lean-action', '.bones-lean-tools', '.bones-lean-camera', '.bones-lesson'].map((sel) => t.q<HTMLElement>(sel));
    const where = order.map((e) => slots.findIndex((sl) => sl.contains(e)));
    expect(where.map((w, i) => (w >= 0 ? '' : order[i]?.outerHTML.slice(0, 80))).filter(Boolean)).toEqual([]);
    expect([...where].sort((x, y) => x - y)).toEqual(where); // DOM order is the tab order, slot by slot
    expect(order.slice(0, 3).map((e) => e.dataset['control'])).toEqual(['voice', 'captions', 'pause']);
    expect(order[where.indexOf(3)]).toBe(t.q('.bones-primary-action'));
    expect(order[where.indexOf(4)]).toBe(t.q('.bones-tray-toggle')); // the toggle comes first in the tools slot, its tools after it
  });

  it('without a camera the You panel shows the friendly placeholder and no video', () => {
    const t = mount();
    expect(t.q('.bones-you-stack .bones-preview-placeholder')).not.toBeNull();
    expect(t.q('video')).toBeNull();
  });

  it('with a camera the preview plays the tracker stream behind the learner canvas, and leaves with the lesson', () => {
    const stream = { id: 's' } as unknown as MediaStream;
    const t = mount({ manifest: base({ landmarkers: ['pose'], normalisation: 'body', inputs: undefined, items: items('cat').map((i) => ({ ...i, recording: 'r.json' })), levels: [{ id: 'L', items: ['i0'] }] }), camera: true, stream, gate: () => ({ ...ACTIVE, phase: 'Calibrating' }) });
    const video = t.q<HTMLVideoElement>('.bones-you-stack video.bones-preview');
    expect(video).not.toBeNull();
    t.m.sink.onGateEffect({ type: 'ready' }, ACTIVE);
    expect(video.srcObject).toBe(stream);
    expect(video.nextElementSibling?.classList.contains('bones-learner-canvas')).toBe(true);
    expect(t.m.calibrationHost?.()).toBe(t.q('.bones-you-panel .bones-calibration-host'));
    t.m.unmount();
    mounts = [];
    expect(video.srcObject).toBeNull();
    expect(t.container.querySelector('video')).toBeNull();
  });
});

describe('Top_Bar controls', () => {
  it('voice and captions are toggles with aria-pressed and an icon change; pause is a plain control', () => {
    const t = mount();
    const voice = t.control('voice');
    const icon = voice.querySelector('svg')?.innerHTML;
    expect(voice.getAttribute('aria-pressed')).toBe('true');
    voice.click();
    expect(voice.getAttribute('aria-pressed')).toBe('false');
    expect(voice.querySelector('svg')?.innerHTML).not.toBe(icon);
    voice.click();
    expect(voice.getAttribute('aria-pressed')).toBe('true');
    expect(t.control('captions').getAttribute('aria-pressed')).toBe('true');
    expect(t.control('pause').hasAttribute('aria-pressed')).toBe(false);
    // The lesson controls no longer carry a second voice toggle.
    expect([...t.q('main').querySelectorAll('button')].some((b) => b.textContent?.startsWith('Voice'))).toBe(false);
  });

  it('captions off hides only the transcript: the active prompt stays in the bubble, which then announces it', () => {
    const t = mount();
    const bubble = t.q<HTMLElement>('.bones-bubble:not(.bones-bubble--large)');
    const transcript = t.q<HTMLElement>('.bones-transcript');
    const prompt = bubble.querySelector('.bones-bubble-text')?.textContent;
    expect(prompt).not.toBe('');
    expect(transcript.hidden).toBe(false);
    expect(bubble.getAttribute('aria-live')).toBe('off'); // the visible log announces it
    t.control('captions').click();
    expect(t.control('captions').getAttribute('aria-pressed')).toBe('false');
    expect(transcript.hidden).toBe(true);
    expect(bubble.querySelector('.bones-bubble-text')?.textContent).toBe(prompt);
    expect(bubble.getAttribute('aria-live')).toBe('polite');
    t.control('captions').click();
    expect(transcript.hidden).toBe(false);
    expect(bubble.getAttribute('aria-live')).toBe('off');
  });

  it('a caption shown in the transcript is also the active prompt in the bubble', () => {
    const t = mount();
    t.answer('cat');
    const log = t.q('[role="log"]').textContent ?? '';
    const bubble = t.q('.bones-bubble:not(.bones-bubble--large) .bones-bubble-text').textContent ?? '';
    expect(bubble).not.toBe('');
    expect(log).toContain(bubble);
  });
});

describe('paused overlay wiring (5.5)', () => {
  it('Pause opens the manual overlay, focus moves to Resume, nothing is judged, and Resume continues', () => {
    const t = mount();
    const pause = t.control('pause');
    pause.focus();
    pause.click();
    // camera-mirror-fix 5.3: the manual pause is a compact labelled region in the status dock below the work area (it covers nothing, so it is not a modal dialog).
    const dialog = t.container.ownerDocument.querySelector<HTMLElement>('.bones-status-dock [role="region"][data-cause="manual"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.hasAttribute('aria-modal')).toBe(false);
    expect(dialog.dataset['cause']).toBe('manual');
    expect(accessibleName(dialog)).toBe('Paused');
    expect(document.activeElement?.textContent).toBe('Resume');
    t.answer('cat');
    expect(t.calls).toEqual([]); // a paused lesson never judges an answer
    expect(t.q('.bones-primary-action').getAttribute('aria-disabled')).toBe('true');
    (document.activeElement as HTMLButtonElement).click();
    expect((dialog.parentElement as HTMLElement).hidden).toBe(true);
    expect(document.activeElement).toBe(pause);
    t.answer('cat');
    expect(t.calls).toEqual(['cat']);
  });

  it('Esc resumes a manual pause', () => {
    const t = mount();
    t.control('pause').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect((t.container.ownerDocument.querySelector('.bones-overlay') as HTMLElement).hidden).toBe(true);
    t.answer('cat');
    expect(t.calls).toEqual(['cat']);
  });

  it('tracking loss shows the "I can\'t see you" banner, not a dialog, Esc does not dismiss it, and it closes when the gate resumes', () => {
    let gate = ACTIVE;
    const t = mount({ gate: () => gate });
    gate = PAUSED;
    t.m.sink.onGateEffect({ type: 'pause' }, PAUSED);
    const banner = t.q<HTMLElement>('.bones-pause-banner');
    expect(banner.dataset['open']).toBe('true');
    expect(banner.querySelector('.bones-pause-banner-title')?.textContent).toBe("I can't see you");
    expect((t.container.ownerDocument.querySelector('.bones-overlay') as HTMLElement).hidden).toBe(true); // the dialog stays closed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(banner.dataset['open']).toBe('true');
    gate = ACTIVE;
    t.m.sink.onGateEffect({ type: 'resume' }, ACTIVE);
    expect(banner.dataset['open']).toBe('false');
  });

  it('the Pause control does nothing while a tracking loss already pauses the lesson', () => {
    let gate = ACTIVE;
    const t = mount({ gate: () => gate });
    gate = PAUSED;
    t.m.sink.onGateEffect({ type: 'pause' }, PAUSED);
    t.control('pause').click();
    // The pause control does nothing while the gate is already paused for tracking loss: no dialog opens, the banner stays.
    expect((t.container.ownerDocument.querySelector('.bones-overlay') as HTMLElement).hidden).toBe(true);
    expect(t.q<HTMLElement>('.bones-pause-banner').dataset['open']).toBe('true');
  });
});

describe('recap and the primary action', () => {
  it('while the recap is open the bottom primary action steps aside, so the screen still has one primary', () => {
    const t = mount();
    const end = [...t.container.querySelectorAll('button')].find((b) => b.textContent === 'End lesson and see recap') as HTMLButtonElement;
    end.click();
    const visiblePrimaries = primaryButtons(t.container).filter((b) => !b.closest('[hidden]') && !b.hidden);
    expect(visiblePrimaries).toHaveLength(1);
    expect(visiblePrimaries[0]?.textContent).toBe('Practise again');
    expect(t.q('.bones-recap [data-character="bones"]')?.getAttribute('data-expression')).toBe('cheering');
  });
});

describe('primaryActionFor', () => {
  const view = (over: Partial<SessionView> = {}): SessionView => ({ lesson: { items: {}, currentItem: 'i0', supportLevel: 0, complete: false }, currentItem: null, started: true, paused: false, attemptInProgress: false, hasResult: false, canStart: true, notice: null, ...over });
  it('Start for a Checker App, Try again after a result, See your recap when complete, Start over otherwise', () => {
    expect(primaryActionFor(view(), true)).toEqual({ kind: 'start', label: 'Start', enabled: true });
    expect(primaryActionFor(view({ attemptInProgress: true, canStart: false }), true)).toEqual({ kind: 'start', label: 'Watching you…', enabled: false });
    expect(primaryActionFor(view({ hasResult: true }), true)).toEqual({ kind: 'retry', label: 'Try again', enabled: true });
    expect(primaryActionFor(view({ lesson: { items: {}, currentItem: null, supportLevel: 0, complete: true } }), true).kind).toBe('recap');
    expect(primaryActionFor(view(), false)).toEqual({ kind: 'retry', label: 'Start over', enabled: true });
  });
  it('is never enabled while paused, except the recap', () => {
    expect(primaryActionFor(view({ paused: true, canStart: false }), true).enabled).toBe(false);
    expect(primaryActionFor(view({ paused: true, hasResult: true }), true).enabled).toBe(false);
    expect(primaryActionFor(view({ paused: true }), false).enabled).toBe(false);
  });
});

// ---- first-run-fixes, tasks 1.4, 1.5 and 2.5 ----
describe('first-run-fixes: the tracking-loss pause', () => {
  // Reproduction of first-run-fixes 1.7 (P-F11), a normal test since task 4.6: a tracking pause is a compact, non-modal status banner (it used to be a modal
  // dialog with a backdrop that moved focus into the card).
  it('shows a status banner, not a dialog, takes no focus and opens no backdrop', () => {
    let gate = ACTIVE;
    const t = mount({ gate: () => gate });
    const before = document.activeElement;
    gate = PAUSED;
    t.m.sink.onGateEffect({ type: 'pause' }, PAUSED);
    const banner = [...document.querySelectorAll('[role="status"]')].find((e) => e.textContent?.includes("I can't see you")) as HTMLElement | undefined;
    expect(banner).toBeDefined();
    expect(banner?.getAttribute('aria-live')).toBe('polite');
    expect(banner?.hasAttribute('aria-modal')).toBe(false);
    expect(banner?.querySelector('button, [tabindex]')).toBeNull();
    expect(document.activeElement).toBe(before);
    expect((document.querySelector('.bones-overlay') as HTMLElement | null)?.hidden ?? true).toBe(true);
  });

  // Preservation (clause 3.7, task 2.5), adjusted by camera-mirror-fix 5.3 for role and place: the manual pause is a labelled region named "Paused" in the dock.
  it('a manual pause is a region named "Paused" with an enabled Resume button and no danger styling', () => {
    const t = mount();
    t.control('pause').click();
    const dialog = document.querySelector('.bones-status-dock [role="region"][data-cause="manual"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    const resume = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.includes('Resume')) as HTMLButtonElement;
    expect(resume.disabled).toBe(false);
    expect(dialog.outerHTML).not.toMatch(/danger/i);
  });
});

describe('first-run-fixes: an item with no demonstration', () => {
  const noRecording = (over: Partial<Item> = {}): LessonManifest => base({ items: [{ id: 'i0', label: 'cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' }, ...over }], levels: [{ id: 'L', items: ['i0'] }] });

  // Reproduction of first-run-fixes 1.8, a normal test since task 5.4: the panel shows the coach with a friendly placeholder, not an empty canvas.
  it('shows the coach placeholder in the "Bones shows you" panel', () => {
    const t = mount({ manifest: noRecording() });
    const panel = t.q<HTMLElement>('.bones-demo-panel');
    expect(panel.textContent).toContain("Bones hasn't learned this one yet - record it in Author Mode");
  });

  // Reproduction of first-run-fixes 1.9 (P-F16), a normal test since task 5.5: with no relay (text only) the instruction is a large bubble in the demonstration panel.
  it('shows the item instruction as a large speech bubble in the demo panel when voice is unavailable', () => {
    const t = mount({ manifest: noRecording({ prompt: 'Say the word cat' }) });
    expect(t.q<HTMLElement>('.bones-demo-panel .bones-bubble--large .bones-bubble-text')?.textContent).toBe('Say the word cat');
  });
});

// ---- first-run-fixes task 4.4: the lesson tells the tracker which hands the item needs ----
describe('first-run-fixes: required hands follow the item', () => {
  const twoHanded = (): LessonManifest =>
    base({
      landmarkers: [], inputs: ['touch'], requiredHands: ['right'],
      items: [
        { id: 'i0', label: 'cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' }, requiredHands: ['left'] },
        { id: 'i1', label: 'dog', pass: { consecutiveCorrect: 1 }, target: { expected: 'dog' } },
        { id: 'i2', label: 'owl', pass: { consecutiveCorrect: 1 }, target: { expected: 'owl' }, requiredHands: ['left', 'right'] },
      ],
      levels: [{ id: 'L', items: ['i0', 'i1', 'i2'] }],
    });

  it('calls setRequiredHands once for the first item, and once with the new list for each item change (the manifest list when the item has none)', () => {
    const calls: unknown[] = [];
    const t = mount({ manifest: twoHanded(), setRequiredHands: (h) => void calls.push(h) });
    expect(calls).toEqual([['left']]);
    t.answer('cat');
    expect(calls).toEqual([['left'], ['right']]);
    t.answer('dog');
    expect(calls).toEqual([['left'], ['right'], ['left', 'right']]);
    t.answer('owl'); // the lesson is complete: there is no item, so nothing more is sent
    expect(calls).toHaveLength(3);
  });

  it('a mount with no setRequiredHands (the non-camera path) works as before', () => {
    const t = mount({ manifest: twoHanded() });
    t.answer('cat');
    expect(t.q('.bones-item-line').textContent).toContain('dog');
  });
});

// ---- first-run-fixes task 5.4: the panel follows the item ----
describe('first-run-fixes: the demonstration panel', () => {
  const twoItems = (second: Partial<Item>, over: Partial<LessonManifest> = {}): LessonManifest =>
    base({ items: [{ id: 'i0', label: 'cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } }, { id: 'i1', label: 'dog', pass: { consecutiveCorrect: 1 }, target: { expected: 'dog' }, ...second }], levels: [{ id: 'L', items: ['i0', 'i1'] }], ...over });
  const placeholder = (t: ReturnType<typeof mount>): HTMLElement => t.q<HTMLElement>('.bones-demo-placeholder');

  it('shows the placeholder for an item with no demonstration, and takes it away when the next item has one', () => {
    const t = mount({ manifest: twoItems({ demo: ['Say dog', 'Now say it again'] }) });
    expect(placeholder(t).hidden).toBe(false);
    expect(t.q<HTMLCanvasElement>('.bones-demo-canvas').hidden).toBe(true); // the empty skeleton canvas is not shown
    t.answer('cat');
    expect(placeholder(t).hidden).toBe(true);
    expect(t.q('.bones-demo-step').textContent).toBe('Step 1 of 2: Say dog');
    expect(t.q<HTMLElement>('.bones-demo-view').hidden).toBe(false);
  });

  it('names the ghost for the ghost skin, and uses the App wording when the manifest gives it', () => {
    const ghost = mount({ manifest: base({ coach: 'ghost' }) });
    expect(placeholder(ghost).textContent).toBe("The ghost hasn't learned this one yet - record it in Author Mode");
    const own = mount({ manifest: base({ noDemoText: "Bones hasn't learned this sign yet - record it in Author Mode" }) });
    expect(placeholder(own).textContent).toBe("Bones hasn't learned this sign yet - record it in Author Mode");
  });

  it('a hook that throws shows the placeholder and the lesson still works', () => {
    const t = mount({ manifest: base(), registration: { demonstrate: () => { throw new Error('boom'); } } as Partial<AppRegistration> });
    expect(placeholder(t).hidden).toBe(false);
    t.answer('cat');
    expect(t.calls).toEqual(['cat']);
  });

  it('a hook that gives steps shows them instead of the placeholder, with the controls counting steps', () => {
    const t = mount({ manifest: base(), registration: { demonstrate: () => [{ caption: 'First' }, { caption: 'Second' }] } as Partial<AppRegistration> });
    expect(placeholder(t).hidden).toBe(true);
    expect(t.q('.bones-demo-step').textContent).toBe('Step 1 of 2: First');
    expect(t.q('[aria-label="Demonstration controls"] [role="status"]').textContent).toContain('Step 1 of 2');
    const forward = [...t.container.querySelectorAll<HTMLButtonElement>('.bones-demo-controls button')].find((b) => b.textContent === 'Step forward') as HTMLButtonElement;
    forward.click();
    expect(t.q('.bones-demo-step').textContent).toBe('Step 2 of 2: Second');
  });
});

describe('first-run-fixes: the instruction bubble (P-F16)', () => {
  const withPrompt = (): LessonManifest => base({ items: [{ id: 'i0', label: 'cat', prompt: 'Say the word cat', pass: { consecutiveCorrect: 1 }, target: { expected: 'cat' } }, { id: 'i1', label: 'dog', prompt: 'Say the word dog', pass: { consecutiveCorrect: 1 }, target: { expected: 'dog' } }], levels: [{ id: 'L', items: ['i0', 'i1'] }] });
  const big = (t: ReturnType<typeof mount>): HTMLElement => t.q<HTMLElement>('.bones-demo-panel .bones-bubble--large');

  it('is a polite-off bubble with the coach head and the instruction, the same words as the bottom bubble and the transcript', () => {
    const t = mount({ manifest: withPrompt() });
    expect(big(t).hidden).toBe(false);
    expect(big(t).getAttribute('aria-live')).toBe('off');
    expect(big(t).querySelector('.bones-bubble-head svg')).not.toBeNull();
    expect(big(t).querySelector('.bones-bubble-text')?.textContent).toBe('Say the word cat');
    expect(t.q('.bones-bubble:not(.bones-bubble--large) .bones-bubble-text').textContent).toBe('Say the word cat');
    expect(t.q('.bones-transcript').textContent).toContain('Say the word cat');
  });

  it('follows the item', () => {
    const t = mount({ manifest: withPrompt() });
    t.answer('cat');
    expect(big(t).querySelector('.bones-bubble-text')?.textContent).toBe('Say the word dog');
  });

  it('uses the App\'s promptFor line first, then the generic line when the item has no wording', () => {
    const own = mount({ manifest: withPrompt(), registration: { promptFor: (i: Item) => `Please say ${i.label}` } as Partial<AppRegistration> });
    expect(big(own).querySelector('.bones-bubble-text')?.textContent).toBe('Please say cat');
    const generic = mount();
    expect(big(generic).querySelector('.bones-bubble-text')?.textContent).toBe('Bones: copy me, cat');
  });

  it('is larger than body text: its text uses the bubble size token, in the display font', () => {
    const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).trim() === '.bones-bubble--large .bones-bubble-text').map((m) => m[2]).join('');
    expect(rule).toMatch(/font-size:\s*var\(--bones-font-size-bubble\)/);
    expect(rule).toMatch(/font-family:\s*var\(--bones-font-display\)/);
  });

  it('shows nothing once the lesson is complete', () => {
    const t = mount({ manifest: withPrompt() });
    t.answer('cat');
    t.answer('dog');
    expect(big(t).hidden).toBe(true);
  });
});
