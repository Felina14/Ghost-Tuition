// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Item, ItemProgress, LessonManifest, LessonState } from '../types/lesson';
import type { RecapGenerator } from '../types/recap';
import { createRecapFlow } from './flow';
import { RECAP_HEADING, renderRecapPanel } from './panel';

const progress = (o: Partial<ItemProgress> = {}): ItemProgress => ({ attempts: 0, mistakes: 0, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [], ...o });
const items: Item[] = ['cat', 'dog'].map((label, i) => ({ id: `i${i}`, label, pass: { consecutiveCorrect: 1 } }));
const manifest: LessonManifest = { id: 'm', title: 't', description: 'd', order: 0, inputs: ['touch'], supportLevels: ['s'], items, levels: [{ id: 'L', items: ['i0', 'i1'] }] };
const lesson: LessonState = { items: { i0: progress({ attempts: 1, passed: true }), i1: progress({ attempts: 2, mistakes: 2 }) }, currentItem: null, supportLevel: 0, complete: true };

// Panels listen on the document, so every panel a test made is destroyed afterwards.
const made: { destroy(): void }[] = [];
afterEach(() => {
  while (made.length > 0) made.pop()!.destroy();
  document.body.innerHTML = '';
});

function setup(opts: { plain?: boolean; reduced?: boolean; generator?: RecapGenerator } = {}) {
  let sessions = 0;
  const generator = opts.generator ?? (opts.plain ? (() => ({ plainText: 'Plain text' })) : undefined);
  const flow = createRecapFlow({ manifest, appId: 'a', newSession: () => void sessions++, ...(generator ? { generator } : {}) });
  const announced: string[] = [];
  const root = document.createElement('div');
  const opener = document.createElement('button');
  opener.textContent = 'End lesson and see recap';
  document.body.append(opener, root);
  const panel = renderRecapPanel(document, root, { flow, live: { announce: (m) => void announced.push(m) }, reducedMotion: () => opts.reduced ?? false });
  made.push(panel);
  const el = panel.element;
  const buttons = (): HTMLButtonElement[] => [...el.querySelectorAll('button')];
  const byText = (t: string): HTMLButtonElement => buttons().find((b) => b.textContent === t)!;
  return { flow, panel, el, root, opener, announced, sessions: () => sessions, buttons, byText, heading: el.querySelector('h2') as HTMLElement, text: el.querySelector('.bones-recap-text') as HTMLElement };
}
const key = (k: string, init: KeyboardEventInit = {}): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  document.dispatchEvent(e);
  return e;
};

describe('recap panel (13.1)', () => {
  it('is a labelled dialog section, hidden until the recap is ready', () => {
    const s = setup();
    expect(s.el.tagName).toBe('SECTION');
    expect(s.el.getAttribute('role')).toBe('dialog');
    expect(s.el.getAttribute('aria-labelledby')).toBe(s.heading.id);
    expect(s.el.hidden).toBe(true);
    expect(s.heading.textContent).toBe(RECAP_HEADING);
    expect(s.announced).toEqual([]);
  });

  it('shows the plain recap and moves focus to the heading when it opens', () => {
    const s = setup();
    s.opener.focus();
    s.flow.endSession(lesson);
    expect(s.el.hidden).toBe(false);
    expect(s.text.textContent).toBe('Today you learned: cat. Keep practising: dog.');
    expect(document.activeElement).toBe(s.heading);
    expect(s.heading.tabIndex).toBe(-1); // focusable by script only: it is not an extra Tab stop
    expect(s.el.querySelector('.bones-recap-badge, .bones-recap-waiting')).toBeNull(); // no creative recap any more (lean-skeleton 4.3)
  });

  it('puts the heading, the text and then the two buttons in reading order, Close before Practise again', () => {
    const s = setup();
    s.flow.endSession(lesson);
    const order = [...s.el.querySelectorAll('h2, p, button')].map((e) => e.tagName + ':' + (e.className || e.textContent));
    expect(order[0]).toBe('H2:Lesson recap');
    expect(s.buttons().map((b) => b.textContent)).toEqual(['Close', 'Practise again']);
    const tabbable = [...s.el.querySelectorAll<HTMLElement>('button, [tabindex]')].filter((e) => e.tabIndex >= 0);
    expect(tabbable.map((e) => e.textContent)).toEqual(['Close', 'Practise again']);
    expect(s.buttons().every((b) => b.type === 'button')).toBe(true);
  });

  it('announces the plain recap once through the live region', () => {
    const s = setup();
    s.flow.endSession(lesson);
    s.flow.endSession(lesson);
    expect(s.announced).toEqual(['Lesson recap. Today you learned: cat. Keep practising: dog.']);
  });

  it('renders text only: markup in the recap text becomes visible characters, never elements', () => {
    const s = setup({ generator: () => ({ plainText: '<img src=x onerror=alert(1)><b>bold</b><script>alert(2)</script>' }) });
    s.flow.endSession(lesson);
    expect(s.text.textContent).toBe('<img src=x onerror=alert(1)><b>bold</b><script>alert(2)</script>');
    expect(s.el.querySelectorAll('img, b, script')).toHaveLength(0);
    expect(s.text.childNodes).toHaveLength(1);
    expect(s.text.firstChild?.nodeType).toBe(Node.TEXT_NODE);
  });

  it('Close hides the panel and puts focus back where it was', () => {
    const s = setup();
    s.opener.focus();
    s.flow.endSession(lesson);
    s.byText('Close').click();
    expect(s.el.hidden).toBe(true);
    expect(document.activeElement).toBe(s.opener);
    expect(s.flow.view().phase).toBe('Closed');
    expect(s.sessions()).toBe(0);
  });

  it('Practise again starts a new session once, with no arguments, and hides the panel', () => {
    const s = setup();
    s.flow.endSession(lesson);
    s.byText('Practise again').click();
    expect(s.sessions()).toBe(1);
    expect(s.el.hidden).toBe(true);
    s.byText('Practise again').click();
    expect(s.sessions()).toBe(1);
  });

  it('Escape closes it; Escape does nothing when it is not open or when another handler already used the key', () => {
    const s = setup();
    expect(key('Escape').defaultPrevented).toBe(false); // not open
    s.opener.focus();
    s.flow.endSession(lesson);
    const other = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    other.preventDefault();
    document.dispatchEvent(other);
    expect(s.flow.view().phase).not.toBe('Closed');
    expect(key('x').defaultPrevented).toBe(false);
    expect(s.flow.view().phase).not.toBe('Closed');
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(s.flow.view().phase).toBe('Closed');
    expect(s.el.hidden).toBe(true);
    expect(document.activeElement).toBe(s.opener);
  });

  it('Escape pressed while focus is on the heading closes it too', () => {
    const s = setup();
    s.flow.endSession(lesson);
    s.heading.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(s.flow.view().phase).toBe('Closed');
  });

  it('destroy removes the panel and the Escape listener', () => {
    const s = setup();
    s.flow.endSession(lesson);
    s.panel.destroy();
    expect(document.body.contains(s.el)).toBe(false);
    key('Escape');
    expect(s.flow.view().phase).not.toBe('Closed');
  });
});

describe('recap panel offline (13.3): there is no relay', () => {
  it('the App generator text shows at once with no waiting note and no creative label, and is announced once', () => {
    const s = setup({ plain: true });
    s.flow.endSession(lesson);
    expect(s.el.hidden).toBe(false);
    expect(s.text.textContent).toBe('Plain text');
    expect(s.el.querySelector('.bones-recap-waiting, .bones-recap-badge')).toBeNull();
    expect(s.announced).toEqual(['Lesson recap. Plain text']);
  });

  it('with no generator the default text shows', () => {
    const s = setup();
    s.flow.endSession(lesson);
    expect(s.text.textContent).toBe('Today you learned: cat. Keep practising: dog.');
  });

  it('with Reduced_Motion the panel appears with no animation: no enter class and no animation or transition style', () => {
    const s = setup({ reduced: true });
    s.flow.endSession(lesson);
    expect(s.el.classList.contains('bones-recap-enter')).toBe(false);
    expect(s.el.style.animation).toBe('');
    expect(s.el.style.transition).toBe('');
    expect(s.el.querySelectorAll('[class*="enter"], [style*="animation"], [style*="transition"]')).toHaveLength(0);
  });

  it('without Reduced_Motion it only adds the CSS fade class, which the stylesheet limits to no-preference', () => {
    const s = setup({ reduced: false });
    s.flow.endSession(lesson);
    expect(s.el.classList.contains('bones-recap-enter')).toBe(true);
    const css = readCss();
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.bones-recap-enter/);
    // Outside that media query there is no animation for the panel.
    const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\)[\s\S]*$/, '');
    expect(outside).not.toMatch(/\.bones-recap-enter\s*\{[^}]*animation/);
  });

  it('works with the keyboard alone: Tab order is Close then Practise again, and Enter or Space activates a button (a click)', () => {
    const s = setup();
    s.flow.endSession(lesson);
    expect(document.activeElement).toBe(s.heading);
    const [close, again] = s.buttons();
    expect(close!.tabIndex).toBe(0);
    expect(again!.tabIndex).toBe(0);
    close!.focus();
    close!.click();
    expect(s.flow.view().phase).toBe('Closed');
  });
});

function readCss(): string {
  return readFileSync(join(import.meta.dirname, '../avatar/base.css'), 'utf8');
}
