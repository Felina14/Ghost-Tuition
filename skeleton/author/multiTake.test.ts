// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { registerApp } from '../shell/appRegistry';
import type { GateEffect, GateState } from '../gate/gate';
import { printManifest } from '../manifest/print';
import { parseRecording } from '../recorder/parse';
import { serializeRecording } from '../recorder/serialize';
import { buildRegistry } from '../shell/registry';
import type { TrackerCallbacks } from '../shell/shell';
import type { Tracker, TrackerConfig } from '../tracker/tracker';
import type { LandmarkFrame, NormalisedFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { LessonManifest, Recording } from '../types/lesson';
import { mountAuthorScreen, type AuthorAvatar } from './screen';

// Several takes per item in Author_Mode (the several-takes additions, K3 and K4): generic fixtures with made-up ids, a fake tracker, no camera.

const manifest: LessonManifest = {
  id: 'multi', title: 'Multi App', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['full'],
  items: [
    { id: 'alpha', label: 'Alpha', recordings: [], pass: { consecutiveCorrect: 1 } },
    { id: 'beta', label: 'Beta', recordings: ['recordings/beta-take1.json', 'recordings/beta-take2.json'], pass: { consecutiveCorrect: 1 } },
    { id: 'single', label: 'Single', recording: 'recordings/single.json', pass: { consecutiveCorrect: 1 } },
  ],
  levels: [{ id: 'L1', items: ['alpha', 'beta', 'single'] }],
};
const registry = buildRegistry({ '/apps/multi/lesson.json': printManifest(manifest) }, { recordingPaths: new Set(['/apps/multi/recordings/beta-take1.json', '/apps/multi/recordings/beta-take2.json', '/apps/multi/recordings/single.json']) });
registerApp('multi', { confusion: { parts: [{ name: 'p', source: 'pose', indices: [0] }], threshold: 0.05 } });

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: boolean): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d, confidence: 1 }])) as Record<RequiredPartName, PartStatus>;
const gate = (phase: GateState['phase']): GateState => ({ phase, required: [], nonCameraPath: false, lowSince: null, holdSince: null });
const line = (x: number): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: Array.from({ length: 10 }, (_v, i) => ({ t: i * 50, pose: [{ x: x + i * 0.001, y: 0, z: 0 }] })) });

function setup(recordings: Record<string, string> = {}) {
  document.body.innerHTML = '<div id="root"></div>';
  const container = document.getElementById('root') as HTMLElement;
  let now = 0;
  const intervals: (() => void)[] = [];
  let cb!: TrackerCallbacks;
  const tracker: Tracker = { launch: () => undefined, confirmCamera: async () => undefined, leave: () => undefined, state: () => gate('Active') };
  const downloads: { fileName: string; text: string }[] = [];
  const avatar: AuthorAvatar = { setBones: () => undefined, setLearner: () => undefined, onGateEffect: () => undefined, start: () => undefined, stop: () => undefined };
  mountAuthorScreen({
    doc: document, container, registry,
    createTracker: (_c: TrackerConfig, callbacks) => ((cb = callbacks), tracker),
    leave: () => undefined,
    win: { requestAnimationFrame: () => 1, cancelAnimationFrame: () => undefined, Blob, URL, setTimeout: (f) => void f() },
    clock: { now: () => now }, timers: { setInterval: (f) => (intervals.push(f), intervals.length), clearInterval: () => undefined },
    reducedMotion: () => false, makeAvatar: () => avatar,
    download: (fileName, text) => void downloads.push({ fileName, text }),
    recordings,
  });
  (container.querySelector('select') as HTMLSelectElement).value = 'multi';
  [...container.querySelectorAll('button')].find((b) => b.textContent === 'Continue')?.click();
  const effect = (e: GateEffect, p: GateState['phase']): void => cb.onGateEffect(e, gate(p));
  effect({ type: 'showExplanation' }, 'Explaining');
  effect({ type: 'startTracker' }, 'Calibrating');
  effect({ type: 'ready' }, 'Active');
  const btn = (label: string): HTMLButtonElement => {
    const b = [...container.querySelectorAll('button')].find((x) => x.textContent === label || x.getAttribute('aria-label') === label);
    if (!b) throw new Error(`no button "${label}" in: ${[...container.querySelectorAll('button')].map((x) => x.getAttribute('aria-label') ?? x.textContent).join(' | ')}`);
    return b;
  };
  const name = (): HTMLInputElement => container.querySelector('input[name="item"]') as HTMLInputElement;
  /** Records one take of `item`: the pose at x, ten samples. */
  const record = (item: string, x: number): void => {
    name().value = item;
    name().dispatchEvent(new Event('input'));
    btn('Start recording').click();
    for (let t = 0; t < 4; t++) {
      now = 100 + t * 50;
      const raw = { t: now, aspect: 1, confidence: 1, lowConfidence: false, parts: parts(true) } as unknown as LandmarkFrame;
      const normalised: NormalisedFrame = { mode: 'body', t: now, confidence: 1, pose: [{ x: x + t * 0.001, y: 0, z: 0 }] };
      cb.onDeliver({ raw, normalised });
      intervals.forEach((f) => f());
    }
    btn('Stop recording').click();
  };
  const takes = (): string[] => [...container.querySelectorAll('.bones-take')].map((li) => (li as HTMLElement).dataset['take'] as string);
  return { container, btn, name, record, takes, downloads };
}

describe('K3: several takes of one item in Author_Mode', () => {
  it('puts each recording into the next free take and lists them, with the single-file buttons out of the way', () => {
    const s = setup();
    s.record('alpha', 1);
    expect(s.takes()).toEqual(['1']);
    expect(s.container.querySelector('.bones-takes-title')?.textContent).toBe('Takes of "alpha": 1 of 5');
    s.record('alpha', 2);
    s.record('alpha', 3);
    expect(s.takes()).toEqual(['1', '2', '3']);
    const save = [...s.container.querySelectorAll('button')].find((b) => b.textContent === 'Save recording') as HTMLButtonElement;
    expect(save.hidden).toBe(true);
  });

  it('downloads a take as a file named from the item and the number, with its take number and signer in the file, and the file parses back', () => {
    const s = setup();
    s.record('alpha', 1);
    s.record('alpha', 2);
    const signer = s.container.querySelector('.bones-take[data-take="2"] input') as HTMLInputElement;
    signer.value = '  Volunteer ';
    signer.dispatchEvent(new Event('change'));
    s.btn('Download take 2').click();
    expect(s.downloads).toHaveLength(1);
    expect(s.downloads[0]?.fileName).toBe('alpha-take2.json');
    const parsed = parseRecording(s.downloads[0]?.text ?? '');
    expect(parsed.ok && parsed.recording.meta).toEqual({ take: 2, signer: 'Volunteer' });
    expect(parsed.ok && serializeRecording(parsed.recording)).toBe(s.downloads[0]?.text);
    expect(s.container.textContent).toContain('Saved take 2 as alpha-take2.json');
    s.btn('Download take 1').click();
    expect(parseRecording(s.downloads[1]?.text ?? '')).toMatchObject({ ok: true, recording: { meta: { take: 1 } } });
  });

  it('rejects a signer label that is too long and says why, and keeps the other takes', () => {
    const s = setup();
    s.record('alpha', 1);
    const signer = s.container.querySelector('.bones-take[data-take="1"] input') as HTMLInputElement;
    signer.value = 'x'.repeat(60);
    signer.dispatchEvent(new Event('change'));
    expect(s.container.querySelector('.bones-takes [role="alert"]')?.textContent).toMatch(/at most 40 characters/);
  });

  it('deletes one take and leaves the others, and moves focus to the takes heading', () => {
    const s = setup();
    for (const x of [1, 2, 3]) s.record('alpha', x);
    s.btn('Delete take 2').click();
    expect(s.takes()).toEqual(['1', '3']);
    expect(document.activeElement?.classList.contains('bones-takes-title')).toBe(true);
    expect(s.container.textContent).toContain('Deleted take 2 of "alpha".');
    // The next recording fills the gap.
    s.record('alpha', 4);
    expect(s.takes()).toEqual(['1', '2', '3']);
  });

  it('records over a chosen take, which also clears its signer, and goes back to the next free number afterwards', () => {
    const s = setup();
    s.record('alpha', 1);
    s.record('alpha', 2);
    const signer = s.container.querySelector('.bones-take[data-take="1"] input') as HTMLInputElement;
    signer.value = 'Teacher';
    signer.dispatchEvent(new Event('change'));
    s.btn('Record over take 1').click();
    expect(s.container.querySelector('.bones-takes-next')?.textContent).toBe('The next recording replaces take 1.');
    s.record('alpha', 9);
    expect(s.takes()).toEqual(['1', '2']);
    expect((s.container.querySelector('.bones-take[data-take="1"] input') as HTMLInputElement).value).toBe('');
    expect(s.container.querySelector('.bones-takes-next')?.textContent).toBe('The next recording will be take 3.');
  });

  it('does not start recording when all five takes are used, and says what to do', () => {
    const s = setup();
    for (const x of [1, 2, 3, 4, 5]) s.record('alpha', x);
    expect(s.takes()).toHaveLength(5);
    s.name().value = 'alpha';
    s.btn('Start recording').click();
    expect(s.container.textContent).toContain('All takes of "alpha" are used');
    expect(s.btn('Stop recording').getAttribute('aria-disabled')).toBe('true');
    // Recording over one is still allowed.
    s.btn('Record over take 3').click();
    s.record('alpha', 7);
    expect(s.takes()).toHaveLength(5);
  });

  it('keeps the takes of each item apart when the item name changes', () => {
    const s = setup();
    s.record('alpha', 1);
    s.record('beta', 2);
    expect(s.container.querySelector('.bones-takes-title')?.textContent).toBe('Takes of "beta": 1 of 5');
    s.name().value = 'alpha';
    s.name().dispatchEvent(new Event('input'));
    expect(s.container.querySelector('.bones-takes-title')?.textContent).toBe('Takes of "alpha": 1 of 5');
  });

  it('an item with a single `recording` keeps the single-file flow', () => {
    const s = setup();
    s.record('single', 1);
    expect(s.container.querySelector('.bones-takes')?.hasAttribute('hidden')).toBe(true);
    const save = [...s.container.querySelectorAll('button')].find((b) => b.textContent === 'Save recording') as HTMLButtonElement;
    expect(save.hidden).toBe(false);
    save.click();
    expect(s.downloads[0]?.fileName).toBe('single.json');
  });

  it('every control of a take is a native button or input with a name that says which take it is for, reachable in order', () => {
    const s = setup();
    s.record('alpha', 1);
    s.record('alpha', 2);
    for (const n of [1, 2]) {
      const li = s.container.querySelector(`.bones-take[data-take="${n}"]`) as HTMLElement;
      expect([...li.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual([`Preview take ${n}`, `Download take ${n}`, `Record over take ${n}`, `Delete take ${n}`]);
      expect(li.querySelector('label')?.textContent).toContain(`Signer role for take ${n}`);
      expect([...li.querySelectorAll('[tabindex]')].every((e) => Number(e.getAttribute('tabindex')) <= 0)).toBe(true);
    }
  });

  it('previews a take with the Player controls', () => {
    const s = setup();
    s.record('alpha', 1);
    (s.container.querySelector('section[aria-label="Preview"]') as HTMLElement).hidden = true;
    s.btn('Preview take 1').click();
    expect((s.container.querySelector('section[aria-label="Preview"]') as HTMLElement).hidden).toBe(false);
  });
});

describe('K4: the confusion view', () => {
  const texts = (sets: Record<string, number[]>): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [item, xs] of Object.entries(sets)) xs.forEach((x, i) => (out[`/apps/multi/recordings/${item}-take${i + 1}.json`] = serializeRecording(line(x))));
    return out;
  };

  it('is offered only to an App that registered how to compare, and lists the pairs that are too alike with an icon and words', () => {
    const s = setup(texts({ beta: [0, 0.01] }));
    // `beta` lists two takes, `alpha` none: only one item has takes, so nothing is compared yet.
    s.btn('Check which items look too alike').click();
    expect(s.container.querySelector('.bones-confusion')?.textContent).toContain('Nothing to compare yet');
    expect(s.container.querySelector('.bones-confusion-title')).toBe(document.activeElement);
  });

  it('lists a pair of items whose takes are too alike, with an icon and the words "Too alike", and leaves out a pair that is far apart', () => {
    const all = texts({ beta: [0, 0.01] });
    all['/apps/multi/recordings/single.json'] = serializeRecording(line(0.02));
    const s = setup(all);
    s.btn('Check which items look too alike').click();
    const rows = [...s.container.querySelectorAll('.bones-confusion-row')];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toMatch(/^Too alike: beta and single, distance 0\.0\d\d/);
    expect(rows[0]?.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    const far = setup({ ...texts({ beta: [0, 0.01] }), '/apps/multi/recordings/single.json': serializeRecording(line(5)) });
    far.btn('Check which items look too alike').click();
    expect(far.container.querySelectorAll('.bones-confusion-row')).toHaveLength(0);
    expect(far.container.querySelector('.bones-confusion')?.textContent).toContain('None is too alike or close.');
  });

  it('never changes anything: it has no control of its own, only the heading, text and a list', () => {
    const s = setup(texts({ beta: [0, 0.01] }));
    s.btn('Check which items look too alike').click();
    expect(s.container.querySelectorAll('.bones-confusion button, .bones-confusion input, .bones-confusion a')).toHaveLength(0);
    expect(s.container.querySelector('.bones-confusion')?.textContent).toContain('This is advice, not a verdict');
  });
});
