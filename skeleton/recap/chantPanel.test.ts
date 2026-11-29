// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { Clock } from '../clock';
import type { Item, ItemProgress, LessonManifest, LessonState } from '../types/lesson';
import type { ClientMessage, RelayMessage } from '../voice/events';
import { createChant } from './chant';
import { createBeatPlayer } from './beatPlayer';
import { createRecapFlow } from './flow';
import { renderRecapPanel } from './panel';

// The recap panel with the chant (app-ghostwriter tasks 8.4, 8.6): the controls come with the recap, the recap's own controls are unchanged,
// and closing the recap stops the chant. Reading aloud and the beat never change the Lesson_State.

const progress = (o: Partial<ItemProgress> = {}): ItemProgress => ({ attempts: 0, mistakes: 0, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [], ...o });
const items: Item[] = ['cat', 'dog'].map((label, i) => ({ id: `i${i}`, label, pass: { consecutiveCorrect: 1 } }));
const manifest: LessonManifest = { id: 'm', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0', 'i1'] }] };
const lesson: LessonState = { items: { i0: progress({ attempts: 1, passed: true }), i1: progress({ attempts: 2, mistakes: 2 }) }, currentItem: null, supportLevel: 0, complete: true };

const made: { destroy(): void }[] = [];
afterEach(() => {
  while (made.length > 0) made.pop()!.destroy();
  document.body.innerHTML = '';
});

function setup(opts: { beatBpm?: number | undefined; reduced?: boolean } = {}) {
  let clock = 0;
  let timer: (() => void) | null = null;
  const sent: ClientMessage[] = [];
  const listeners = new Set<(m: RelayMessage) => void>();
  const link = { send: (m: ClientMessage) => (sent.push(m), true), onMessage: (l: (m: RelayMessage) => void) => (listeners.add(l), () => void listeners.delete(l)) };
  const clockObj: Clock = { now: () => clock };
  const flow = createRecapFlow({
    manifest,
    appId: 'a',
    clock: clockObj,
    relay: link,
    newId: () => 'r1',
    newSession: () => undefined,
    generator: () => ({ plainText: 'A little chant', ...(opts.beatBpm === undefined ? {} : { beatBpm: opts.beatBpm }) }),
  });
  const player = createBeatPlayer({ audio: null, timers: { setInterval: (fn) => ((timer = fn), 1), clearInterval: () => void (timer = null) }, now: () => clock });
  let n = 0;
  const chant = createChant({ player, link, coach: 'ghost', text: () => flow.view().text, bpm: () => flow.view().beatBpm, canSpeak: () => true, newId: () => `c${++n}` });
  const root = document.createElement('div');
  document.body.append(root);
  const panel = renderRecapPanel(document, root, { flow, live: { announce: () => undefined }, reducedMotion: () => opts.reduced ?? false, chant: { controller: chant, label: 'Chant with the ghost', coachName: 'Ghost' } });
  made.push(panel, { destroy: () => chant.destroy() });
  const buttons = (): HTMLButtonElement[] => [...panel.element.querySelectorAll('button')];
  const byText = (t: string): HTMLButtonElement => buttons().find((b) => b.textContent?.trim() === t)!;
  return { flow, chant, panel, sent, byText, buttons, advance: (ms: number) => { clock += ms; timer?.(); } };
}

describe('the recap panel with the chant', () => {
  it('shows the chant controls only when the recap asked for a beat', () => {
    const none = setup();
    none.flow.endSession(lesson);
    expect((none.panel.element.querySelector('.bones-chant') as HTMLElement).hidden).toBe(true);
    const some = setup({ beatBpm: 90 });
    some.flow.endSession(lesson);
    expect((some.panel.element.querySelector('.bones-chant') as HTMLElement).hidden).toBe(false);
    expect(some.byText('Chant with the ghost')).toBeDefined();
  });

  it('an invalid tempo gives no chant controls and the plain recap as usual', () => {
    const s = setup({ beatBpm: 5000 });
    s.flow.endSession(lesson);
    expect((s.panel.element.querySelector('.bones-chant') as HTMLElement).hidden).toBe(true);
    expect(s.panel.element.querySelector('.bones-recap-text')?.textContent).toBe('A little chant');
  });

  it('keeps the recap\'s own controls: Close and Practise again are still there, unchanged, and the chant is inside the dialog before them', () => {
    const s = setup({ beatBpm: 90 });
    s.flow.endSession(lesson);
    const labels = s.buttons().map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Chant with the ghost', 'Mute the beat', 'Close', 'Practise again']);
  });

  it('sends nothing and plays nothing before the learner presses the chant button', () => {
    const s = setup({ beatBpm: 90 });
    s.flow.endSession(lesson);
    s.advance(5000);
    expect(s.sent.filter((m) => m.type === 'recap_speak')).toEqual([]);
    expect(s.chant.state().phase).toBe('idle');
  });

  it('pressing the chant button reads the text shown, and closing the recap stops the chant', () => {
    const s = setup({ beatBpm: 90 });
    s.flow.endSession(lesson);
    s.byText('Chant with the ghost').click();
    expect(s.sent).toEqual([{ v: 1, type: 'recap_speak', id: 'c1', coach: 'ghost', text: 'A little chant' }]);
    expect(s.chant.state().phase).toBe('playing');
    s.byText('Close').click();
    expect(s.chant.state().phase).toBe('ended');
  });

  it('Practise again also stops it', () => {
    const s = setup({ beatBpm: 90 });
    s.flow.endSession(lesson);
    s.byText('Chant with the ghost').click();
    s.byText('Practise again').click();
    expect(s.chant.state().phase).toBe('ended');
  });

  it('reading aloud and the beat change nothing in the Lesson_State', () => {
    const s = setup({ beatBpm: 90 });
    const before = structuredClone(lesson);
    Object.freeze(lesson);
    s.flow.endSession(lesson);
    s.byText('Chant with the ghost').click();
    s.advance(60_000);
    expect(lesson).toEqual(before);
    expect(s.flow.view().text).toBe('A little chant');
  });
});
