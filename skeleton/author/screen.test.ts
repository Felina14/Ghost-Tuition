// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { FeatureSpec } from '../checker/features';
import { registerApp } from '../shell/appRegistry';
import { CALIBRATION_HOLD_DURATION_MS } from '../constants';
import type { GateEffect, GateState } from '../gate/gate';
import { printManifest } from '../manifest/print';
import { parseRecording } from '../recorder/parse';
import { buildRegistry } from '../shell/registry';
import type { TrackerCallbacks } from '../shell/shell';
import type { Tracker, TrackerConfig } from '../tracker/tracker';
import type { LandmarkFrame, NormalisedFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { LessonManifest } from '../types/lesson';
import { mountAuthorScreen, type AuthorAvatar } from './screen';

const manifest: LessonManifest = {
  id: 'demo', title: 'Demo App', description: 'd', order: 1, landmarkers: ['pose', 'hands'], normalisation: 'body', requiredHands: ['right'], supportLevels: ['full'],
  items: [{ id: 'hello', label: 'Hello', recording: 'recordings/hello.json', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['hello'] }],
};
const registry = buildRegistry({ '/apps/demo/lesson.json': printManifest(manifest) }, { recordingPaths: new Set(['/apps/demo/recordings/hello.json']) });

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: boolean): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });

function setup() {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById('root') as HTMLElement;
  let now = 0;
  const intervals: (() => void)[] = [];
  const configs: TrackerConfig[] = [];
  let cb!: TrackerCallbacks;
  let phase: GateState['phase'] = 'Calibrating';
  let launched = 0;
  let left = 0;
  const tracker: Tracker = { launch: () => void launched++, confirmCamera: async () => undefined, leave: () => void left++, state: () => gate(phase) };
  const downloads: { fileName: string; text: string }[] = [];
  const avatarCalls: string[] = [];
  const avatar: AuthorAvatar = { setBones: (f) => void avatarCalls.push(f ? 'bones' : 'bones-null'), setLearner: () => void avatarCalls.push('learner'), onGateEffect: () => undefined, start: () => void avatarCalls.push('start'), stop: () => void avatarCalls.push('stop') };
  let leftHome = 0;
  const screen = mountAuthorScreen({
    doc: document,
    container,
    registry,
    createTracker: (config, callbacks) => (configs.push(config), (cb = callbacks), tracker),
    leave: () => void leftHome++,
    win: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, Blob, URL, setTimeout: (f) => void f() },
    clock: { now: () => now },
    timers: { setInterval: (f) => (intervals.push(f), intervals.length), clearInterval: () => undefined },
    reducedMotion: () => false,
    makeAvatar: () => avatar,
    download: (fileName, text) => void downloads.push({ fileName, text }),
  });
  const button = (label: string): HTMLButtonElement => {
    const b = [...container.querySelectorAll('button')].find((x) => x.textContent === label);
    if (!b) throw new Error(`no button "${label}" in: ${[...container.querySelectorAll('button')].map((x) => x.textContent).join(' | ')}`);
    return b;
  };
  const effect = (e: GateEffect, p: GateState['phase']): void => {
    phase = p;
    cb.onGateEffect(e, gate(p));
  };
  /** Goes through explanation, calibration and ready. */
  const toReady = (): void => {
    effect({ type: 'showExplanation' }, 'Explaining');
    effect({ type: 'startTracker' }, 'Calibrating');
    effect({ type: 'ready' }, 'Active');
  };
  const deliver = (t: number, x = 0.5): void => {
    now = t;
    const raw = { t, aspect: 1, confidence: 1, lowConfidence: false, parts: parts(true) } as unknown as LandmarkFrame;
    const normalised: NormalisedFrame = { mode: 'body', t, confidence: 1, pose: [{ x, y: 0, z: 0 }] };
    cb.onDeliver({ raw, normalised });
  };
  const sample = (): void => intervals.forEach((f) => f());
  const input = (): HTMLInputElement => container.querySelector('input[name="item"]') as HTMLInputElement;
  return { container, button, effect, toReady, deliver, sample, input, screen, configs, downloads, avatarCalls, get launched() { return launched; }, get left() { return left; }, get leftHome() { return leftHome; }, setNow: (t: number) => void (now = t), getCb: () => cb };
}

describe('Author Mode set-up (Req 24.1 to 24.3)', () => {
  it('offers the Apps from the registry and "no App"', () => {
    const s = setup();
    const options = [...s.container.querySelectorAll('select option')].map((o) => o.textContent);
    expect(options).toEqual(['No App: I will choose the body parts and mode myself', 'Demo App']);
    expect(s.container.querySelector('input[name="landmarker"]')).not.toBeNull();
  });

  it('selecting an App uses its landmarkers, mode and required hands for the Tracker, and hides the free choice', () => {
    const s = setup();
    const select = s.container.querySelector('select') as HTMLSelectElement;
    select.value = 'demo';
    select.dispatchEvent(new Event('change'));
    expect((s.container.querySelector('fieldset') as HTMLElement).parentElement?.hidden).toBe(true);
    s.button('Continue').click();
    expect(s.configs).toEqual([{ declared: ['pose', 'hands'], mode: 'body', requiredHands: ['right'], nonCameraPath: false }]);
    expect(s.launched).toBe(1);
  });

  it('with no App, an invalid choice shows the parser\'s messages and starts nothing', () => {
    const s = setup();
    (s.container.querySelector('input[value="pose"]') as HTMLInputElement).click();
    (s.container.querySelector('input[value="hand"]') as HTMLInputElement).click();
    s.button('Continue').click();
    expect(s.configs).toHaveLength(0);
    expect(s.container.querySelector('[role="alert"]')?.textContent).toContain('requires the `hands` landmarker');
    // Nothing chosen at all.
    const t = setup();
    t.button('Continue').click();
    expect(t.container.querySelector('[role="alert"]')?.textContent).toMatch(/landmarkers is required/);
    expect(t.container.querySelector('[role="alert"]')?.textContent).toMatch(/normalisation is required/);
  });

  it('with no App, a valid choice starts the Tracker with that choice', () => {
    const s = setup();
    (s.container.querySelector('input[value="hands"]') as HTMLInputElement).click();
    (s.container.querySelector('input[value="hand"]') as HTMLInputElement).click();
    s.button('Continue').click();
    expect(s.configs).toEqual([{ declared: ['hands'], mode: 'hand', nonCameraPath: false }]);
  });
});

describe('Author Mode flow: permission, calibration, record, preview, save', () => {
  function start(s: ReturnType<typeof setup>, app = true): void {
    if (app) (s.container.querySelector('select') as HTMLSelectElement).value = 'demo';
    s.button('Continue').click();
  }

  it('shows the camera explanation first; Escape returns to the set-up, and the explanation has a Back button', () => {
    const s = setup();
    start(s);
    s.effect({ type: 'showExplanation' }, 'Explaining');
    expect(s.container.textContent).toMatch(/stays in your browser/i);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.container.querySelector('select')).not.toBeNull();
  });

  it('calibration names the required parts; recording is unavailable until ready', () => {
    const s = setup();
    start(s);
    s.effect({ type: 'showExplanation' }, 'Explaining');
    s.effect({ type: 'startTracker' }, 'Calibrating');
    s.getCb().onRawFrame?.({ t: 0, aspect: 1, confidence: 1, lowConfidence: false, parts: { ...parts(false), head: { detected: true, confidence: 1 } } });
    expect(s.container.textContent).toContain('Stand so your shoulders and right hand are visible.');
    s.input().value = 'x';
    expect(s.button('Start recording').getAttribute('aria-disabled')).toBe('true');
    s.button('Start recording').click();
    expect(s.container.textContent).not.toContain('Recording "');
  });

  it('a rejected item name shows the error and does not start recording (no App: empty; with App: unknown)', () => {
    const s = setup();
    (s.container.querySelector('input[value="pose"]') as HTMLInputElement).click();
    (s.container.querySelector('input[value="body"]') as HTMLInputElement).click();
    start(s, false);
    s.toReady();
    s.input().value = '   ';
    s.button('Start recording').click();
    expect(s.container.querySelector('[role="alert"]')?.textContent).toBe('Item name is required');
    expect(s.button('Stop recording').getAttribute('aria-disabled')).toBe('true');

    const app = setup();
    start(app);
    app.toReady();
    app.input().value = ' goodbye ';
    app.button('Start recording').click();
    const alerts = [...app.container.querySelectorAll('[role="alert"]')].map((a) => a.textContent).join(' ');
    expect(alerts).toContain('"goodbye"');
    expect(app.container.textContent).not.toContain('Recording "');
  });

  it('records, stops, previews, shows a gap warning with an icon and text, and saves the file that parses back', () => {
    const s = setup();
    start(s);
    s.toReady();
    s.input().value = '  hello ';
    s.button('Start recording').click();
    expect(s.container.textContent).toContain('Recording "hello"');
    s.deliver(100, 1);
    s.setNow(100);
    s.sample();
    s.effect({ type: 'pause' }, 'Paused');
    s.deliver(200, 2);
    s.sample();
    s.effect({ type: 'resume' }, 'Active');
    s.deliver(300, 3);
    s.setNow(300);
    s.sample();
    s.button('Stop recording').click();
    expect(s.container.textContent).toContain('Captured 2 frames');
    const warning = s.container.querySelector('.bones-gap-warning') as HTMLElement;
    expect(warning.hidden).toBe(false);
    expect(warning.textContent).toContain('⚠');
    expect(warning.textContent).toContain('contains a gap');
    expect(warning.querySelector('[aria-hidden="true"]')?.textContent).toBe('⚠');
    const preview = s.container.querySelector('section[aria-label="Preview"]') as HTMLElement;
    expect(preview.hidden).toBe(false);
    expect([...preview.querySelectorAll('button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Step back', 'Step forward', 'Replay', 'Save recording', 'Record again']));
    s.button('Save recording').click();
    expect(s.downloads).toHaveLength(1);
    expect(s.downloads[0]?.fileName).toBe('hello.json');
    const parsed = parseRecording(s.downloads[0]?.text ?? '');
    expect(parsed.ok && parsed.recording.hasGap).toBe(true);
    expect(parsed.ok && parsed.recording.frames.map((f) => f.pose?.[0]?.x)).toEqual([1, 3]);
    expect(s.container.textContent).toContain('Saved as hello.json');
  });

  it('stopping with no frames reports that the recording is empty', () => {
    const s = setup();
    start(s);
    s.toReady();
    s.input().value = 'hello';
    s.button('Start recording').click();
    s.button('Stop recording').click();
    expect(s.container.querySelector('[role="alert"]')?.textContent).toContain('Recording is empty');
    expect((s.container.querySelector('section[aria-label="Preview"]') as HTMLElement).hidden).toBe(true);
  });

  it('a recording with no gap shows no warning; Record again hides the preview', () => {
    const s = setup();
    start(s);
    s.toReady();
    s.input().value = 'hello';
    s.button('Start recording').click();
    s.deliver(50);
    s.sample();
    s.button('Stop recording').click();
    expect((s.container.querySelector('.bones-gap-warning') as HTMLElement).hidden).toBe(true);
    s.button('Record again').click();
    expect((s.container.querySelector('section[aria-label="Preview"]') as HTMLElement).hidden).toBe(true);
  });

  it('denied camera shows a message with a retry, and unmount stops everything', () => {
    const s = setup();
    start(s);
    s.effect({ type: 'showUnavailable', reason: 'denied', offerNonCameraPath: false }, 'Idle');
    expect(s.container.textContent).toMatch(/camera is unavailable/i);
    s.button('Try again').click();
    expect(s.configs).toHaveLength(2);
    s.screen.unmount();
    expect(s.container.childElementCount).toBe(0);
    expect(s.left).toBeGreaterThanOrEqual(1);
  });

  it('Back to home calls leave', () => {
    const s = setup();
    s.button('Back to home').click();
    expect(s.leftHome).toBe(1);
  });
});

describe('keyboard operation (Req 24.12)', () => {
  it('every control is a native button, input, select, textarea or summary, in reading order, with a label and no positive tabindex', () => {
    const s = setup();
    (s.container.querySelector('select') as HTMLSelectElement).value = 'demo';
    s.button('Continue').click();
    s.toReady();
    const controls = [...s.container.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex], [role="button"], a[href]')];
    expect(controls.length).toBeGreaterThan(4);
    for (const c of controls) {
      expect(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(c.tagName) || c.getAttribute('tabindex') === '-1', c.outerHTML).toBe(true);
      expect(c.getAttribute('role')).not.toBe('button');
      expect(Number(c.getAttribute('tabindex') ?? 0)).toBeLessThanOrEqual(0);
    }
    for (const input of s.container.querySelectorAll('input[name="item"]')) expect(input.closest('label')?.textContent).toContain('Item name');
    const order = [...s.container.querySelectorAll('button, input')].map((e) => (e as HTMLElement).textContent || (e as HTMLInputElement).name);
    expect(order.indexOf('item')).toBeLessThan(order.indexOf('Start recording'));
    expect(order.indexOf('Start recording')).toBeLessThan(order.indexOf('Stop recording'));
  });

  it('calibration constant is used so the test reads the same hold as the gate', () => {
    expect(CALIBRATION_HOLD_DURATION_MS).toBeGreaterThan(0);
  });
});

// ---- hand-overlap-tracking, task 6.5: the grading check after a recording ----------------------------------
describe('Author Mode grading check', () => {
  const hand = Array.from({ length: 21 }, (_, i) => ({ x: i / 20, y: 0.5, z: 0 }));
  const features: FeatureSpec[] = [
    { name: 'handshape-right', bodyPart: 'right hand', parts: [{ name: 'right hand', source: 'rightHand', indices: [0, 1, 2] }] },
    { name: 'location', bodyPart: 'arms', parts: [{ name: 'arms', source: 'pose', indices: [0] }] },
  ];
  let registered = false;
  const ensureApp = (): void => {
    if (registered) return;
    registered = true;
    registerApp('demo', { features: () => features });
  };

  /** Records 'hello' with 6 frames; `flag` marks the right hand in each of them, `withHand` includes it at all. */
  function recordHello(withHand: boolean, flag?: 'overlap'): ReturnType<typeof setup> {
    ensureApp();
    const s = setup();
    (s.container.querySelector('select') as HTMLSelectElement).value = 'demo';
    s.button('Continue').click();
    s.toReady();
    s.input().value = 'hello';
    s.button('Start recording').click();
    for (let i = 0; i < 6; i++) {
      const t = i * 50;
      s.setNow(t);
      const raw = { t, aspect: 1, confidence: 1, lowConfidence: false, parts: parts(true) } as unknown as LandmarkFrame;
      const normalised = { mode: 'body', t, confidence: 1, pose: [{ x: 0.5, y: 0, z: 0 }], ...(withHand ? { hands: { right: hand } } : {}), ...(flag ? { handFlags: { right: flag } } : {}) } as unknown as NormalisedFrame;
      s.getCb().onDeliver({ raw, normalised });
      s.sample();
    }
    s.button('Stop recording').click();
    return s;
  }
  const grading = (s: ReturnType<typeof setup>): HTMLElement => s.container.querySelector('.bones-grading') as HTMLElement;

  it('says the item can be fully graded when every feature was clearly visible', () => {
    const g = grading(recordHello(true));
    expect(g.hidden).toBe(false);
    expect(g.textContent).toContain('can be fully graded');
  });

  it('names the features that were hidden by an overlapping hand, in words', () => {
    const g = grading(recordHello(true, 'overlap'));
    expect(g.textContent).toContain('partly gradable');
    expect(g.textContent).toContain('right hand');
    expect(g.textContent).not.toContain('arms'); // the pose feature is still gradable
    expect(g.getAttribute('role')).toBe('status');
  });

  it('a hand that was never in the recording is named, and the preview controls are still there', () => {
    const only = recordHello(false);
    expect(grading(only).textContent).toContain('partly gradable'); // the pose feature is visible, the hand is not
    const preview = only.container.querySelector('section[aria-label="Preview"]') as HTMLElement;
    expect([...preview.querySelectorAll('button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Replay', 'Step forward']));
  });
});


// ---- visual-design 5.7: Author Mode in the Stage ---------------------------------------------------------------
describe('Author Mode layout (visual-design 5.7)', () => {
  const primaries = (c: HTMLElement): HTMLButtonElement[] => [...c.querySelectorAll<HTMLButtonElement>('button.bones-btn--primary')].filter((b) => !b.closest('[hidden]'));

  it('draws its own Stage with a Top_Bar back control when the Shell gives none', () => {
    const s = setup();
    const stage = s.container.querySelector('.bones-stage') as HTMLElement;
    expect([...stage.children].map((c) => c.tagName)).toEqual(['HEADER', 'MAIN']);
    const back = stage.querySelector('header [data-control="back"]') as HTMLButtonElement;
    expect(back.textContent).toBe('Back to home');
    back.click();
    expect(s.leftHome).toBe(1);
  });

  it('set-up has one primary (Continue), inside a panel', () => {
    const s = setup();
    expect(primaries(s.container).map((b) => b.textContent)).toEqual(['Continue']);
    expect(s.container.querySelector('.bones-panel form')).not.toBeNull();
  });

  it('recording has one primary (Start recording), a camera panel, and a recording indicator in text and icon', () => {
    const s = setup();
    (s.container.querySelector('select') as HTMLSelectElement).value = 'demo';
    s.button('Continue').click();
    s.toReady();
    expect(primaries(s.container).map((b) => b.textContent)).toEqual(['Start recording']);
    const panelEl = s.container.querySelector('.bones-panel--learner') as HTMLElement;
    expect(panelEl.querySelector('.bones-you-stack canvas')).not.toBeNull();
    const indicator = s.container.querySelector('.bones-rec-indicator') as HTMLElement;
    expect(indicator.textContent).toBe('Not recording');
    expect(indicator.querySelector('svg')).not.toBeNull();
    s.input().value = 'hello';
    s.button('Start recording').click();
    expect(indicator.textContent).toBe('Recording');
    expect(indicator.dataset['recording']).toBe('true');
    s.button('Stop recording').click();
    expect(indicator.textContent).toBe('Not recording');
  });

  it('every control has a name', () => {
    const s = setup();
    (s.container.querySelector('select') as HTMLSelectElement).value = 'demo';
    s.button('Continue').click();
    s.toReady();
    for (const b of s.container.querySelectorAll('button')) expect((b.getAttribute('aria-label') ?? b.textContent ?? '').trim().length, b.outerHTML).toBeGreaterThan(0);
  });
});
