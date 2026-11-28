// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Item, ItemProgress, LessonManifest, LessonState } from '../types/lesson';
import { bonesSvg } from '../ui/characters/bones';
import { primaryButtons } from '../ui/components/button';
import { createRecapFlow } from './flow';
import { MADE_BY_AI, RECAP_HEADING, RECAP_HOME_LABEL, RECAP_WAITING, renderRecapPanel } from './panel';

// visual-design 5.6: the recap restyled as a celebration panel. Strings and flow are unchanged (panel.test.ts).

const progress = (o: Partial<ItemProgress> = {}): ItemProgress => ({ attempts: 0, mistakes: 0, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [], ...o });
const items: Item[] = ['cat', 'dog'].map((label, i) => ({ id: `i${i}`, label, pass: { consecutiveCorrect: 1 } }));
const manifest: LessonManifest = { id: 'm', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0', 'i1'] }] };
const lesson: LessonState = { items: { i0: progress({ attempts: 1, passed: true }), i1: progress({ attempts: 2, mistakes: 2 }) }, currentItem: null, supportLevel: 0, complete: true };

const made: { destroy(): void }[] = [];
afterEach(() => {
  while (made.length > 0) made.pop()!.destroy();
  document.body.innerHTML = '';
});

function setup(opts: { home?: () => void; creative?: boolean } = {}) {
  const relay = { send: () => true, onMessage: () => () => undefined };
  const flow = createRecapFlow({ manifest, appId: 'a', clock: { now: () => 0 }, relay, newId: () => 'r1', newSession: () => undefined, ...(opts.creative ? { generator: () => ({ plainText: 'Plain text', creativeStyle: 'rhyme' as const }) } : {}) });
  const root = document.createElement('div');
  document.body.append(root);
  const panel = renderRecapPanel(document, root, { flow, live: { announce: () => undefined }, reducedMotion: () => true, character: bonesSvg(document, { expression: 'cheering', size: 96, reducedMotion: true }), ...(opts.home ? { onHome: opts.home } : {}) });
  made.push(panel);
  flow.endSession(lesson);
  return { el: panel.element, flow };
}

describe('recap panel style', () => {
  it('is a panel with the cheering coach beside the heading and the plain recap text', () => {
    const { el } = setup();
    expect(el.classList.contains('bones-panel')).toBe(true);
    const art = el.querySelector('.bones-recap-art') as HTMLElement;
    expect(art.getAttribute('aria-hidden')).toBe('true');
    expect(art.querySelector('svg')?.getAttribute('data-expression')).toBe('cheering');
    expect(el.querySelector('h2')?.textContent).toBe(RECAP_HEADING);
    expect(el.querySelector('.bones-recap-text')?.textContent).toBe('Today you learned: cat. Keep practising: dog.');
  });

  it('the "Made by AI" badge and the waiting note keep their text and gain an icon', () => {
    const { el } = setup({ creative: true });
    const badge = el.querySelector('.bones-recap-badge') as HTMLElement;
    expect(badge.textContent).toBe(MADE_BY_AI);
    expect(badge.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const waiting = el.querySelector('.bones-recap-waiting') as HTMLElement;
    expect(waiting.textContent).toBe(RECAP_WAITING);
    expect(waiting.hidden).toBe(false);
    const icon = el.querySelector('.bones-recap-waiting-row .bones-recap-icon') as HTMLElement;
    expect(icon.querySelector('svg')).not.toBeNull();
    expect(icon.hidden).toBe(false);
  });

  it('with a home action, "Back to home" is the only primary and goes home', () => {
    const home = vi.fn();
    const { el } = setup({ home });
    expect(primaryButtons(el).map((b) => b.textContent)).toEqual([RECAP_HOME_LABEL]);
    primaryButtons(el)[0]?.click();
    expect(home).toHaveBeenCalledOnce();
    expect([...el.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Close', 'Practise again', RECAP_HOME_LABEL]);
  });

  it('without a home action, "Practise again" is the only primary', () => {
    const { el } = setup();
    expect(primaryButtons(el).map((b) => b.textContent)).toEqual(['Practise again']);
  });
});
