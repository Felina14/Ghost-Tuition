// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { accessibleName, tabbables } from '../../../tests/fixtures/accessibleName';
import { PAUSE_COPY, pausedOverlay, RESUME_WAITING_REASON } from './overlay';

// An open overlay listens on the document, so every overlay a test made is destroyed afterwards.
const made: { destroy(): void }[] = [];
afterEach(() => {
  while (made.length > 0) made.pop()!.destroy();
  document.body.innerHTML = '';
});

function setup(reduced = false) {
  const before = document.createElement('button');
  before.textContent = 'Pause';
  const after = document.createElement('button');
  after.textContent = 'Something else';
  document.body.append(before, after);
  const onResume = vi.fn();
  const o = pausedOverlay(document, { onResume, reducedMotion: () => reduced });
  made.push(o);
  document.body.append(o.element);
  return { o, before, after, onResume, card: o.element.querySelector('.bones-overlay-card') as HTMLElement };
}

/** What a browser does with Tab when nothing prevents it: the next or previous tab stop in the page. */
function pressTab(shift: boolean): void {
  const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(e);
  if (e.defaultPrevented) return;
  const stops = tabbables(document.body).filter((x) => !x.closest('[hidden]'));
  const i = stops.indexOf(document.activeElement as HTMLElement);
  const next = stops[(i + (shift ? -1 : 1) + stops.length) % stops.length];
  next?.focus();
}

describe('paused overlay', () => {
  it('is a modal dialog named by its title and described by its reason, over a backdrop', () => {
    const { o, card } = setup();
    o.open('manual');
    expect(o.element.hidden).toBe(false);
    expect(card.getAttribute('role')).toBe('dialog');
    expect(card.getAttribute('aria-modal')).toBe('true');
    expect(accessibleName(card)).toBe(PAUSE_COPY.manual.title);
    expect(document.getElementById(card.getAttribute('aria-describedby') as string)?.textContent).toBe(PAUSE_COPY.manual.reason);
    expect(o.element.classList.contains('bones-overlay')).toBe(true);
  });

  it('the title differs for a manual pause and for tracking loss', () => {
    expect(PAUSE_COPY.manual.title).toBe('Paused');
    expect(PAUSE_COPY.tracking.title).toBe("I can't see you");
    const { o, card } = setup();
    o.open('tracking');
    expect(card.querySelector('h2')?.textContent).toBe("I can't see you");
    o.open('manual');
    expect(card.querySelector('h2')?.textContent).toBe('Paused');
  });

  it('has the Ghost peeking in, decorative, and a still Ghost under Reduced_Motion', () => {
    const live = setup(false);
    live.o.open('manual');
    const ghost = live.card.querySelector('.bones-overlay-peek svg[data-character="ghost"]') as SVGElement;
    expect(live.card.querySelector('.bones-overlay-peek')?.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.getAttribute('class')).toContain('bones-bob');
    live.o.destroy();
    document.body.innerHTML = '';
    const still = setup(true);
    still.o.open('manual');
    const g = still.card.querySelector('svg[data-character="ghost"]') as SVGElement;
    expect([g, ...g.querySelectorAll('*')].some((e) => /bones-(bob|blink|wave)/.test(e.getAttribute('class') ?? ''))).toBe(false);
  });

  it('manual: focus moves to Resume; Esc and Resume call onResume; close returns focus to the opener', () => {
    const { o, before, onResume } = setup();
    before.focus();
    o.open('manual');
    expect(document.activeElement?.textContent).toBe('Resume');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onResume).toHaveBeenCalledTimes(1);
    (document.activeElement as HTMLButtonElement).click();
    expect(onResume).toHaveBeenCalledTimes(2);
    o.close();
    expect(o.element.hidden).toBe(true);
    expect(document.activeElement).toBe(before);
  });

  it('tracking loss: Esc does nothing, Resume is disabled with a reason, focus goes to the title', () => {
    const { o, card, onResume } = setup();
    o.open('tracking');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onResume).not.toHaveBeenCalled();
    const resume = card.querySelector('button') as HTMLButtonElement;
    expect(resume.disabled).toBe(true);
    expect(resume.textContent).toContain(RESUME_WAITING_REASON);
    expect(document.activeElement).toBe(card.querySelector('h2'));
  });

  it('P10: focus moves in, never leaves the card while open, and returns to the opener on close', () => {
    fc.assert(
      fc.property(fc.constantFrom('manual' as const, 'tracking' as const), fc.array(fc.boolean(), { minLength: 1, maxLength: 12 }), (cause, presses) => {
        while (made.length > 0) made.pop()!.destroy();
        document.body.innerHTML = '';
        const { o, before, card } = setup();
        before.focus();
        o.open(cause);
        expect(card.contains(document.activeElement)).toBe(true);
        for (const shift of presses) {
          pressTab(shift);
          expect(card.contains(document.activeElement)).toBe(true);
        }
        // Focus pushed outside by a script is brought back in.
        before.focus();
        expect(card.contains(document.activeElement)).toBe(true);
        o.close();
        expect(document.activeElement).toBe(before);
        o.destroy();
      }),
    );
  });

  it('after close, Tab and Esc are no longer handled by the overlay', () => {
    const { o, before, after, onResume } = setup();
    before.focus();
    o.open('manual');
    o.close();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onResume).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe('Pause');
    pressTab(false);
    expect(document.activeElement?.textContent).toBe(after.textContent);
  });

  it('the inline variant (styleguide) is a card with no dialog role, no backdrop hiding and no focus trap', () => {
    const o = pausedOverlay(document, { onResume: () => undefined, reducedMotion: () => true, inline: true });
    document.body.append(o.element);
    const card = o.element.querySelector('.bones-overlay-card') as HTMLElement;
    expect(o.element.hidden).toBe(false);
    expect(o.element.classList.contains('bones-overlay--inline')).toBe(true);
    expect(card.hasAttribute('role')).toBe(false);
    expect(card.hasAttribute('aria-modal')).toBe(false);
    const outside = document.createElement('button');
    outside.textContent = 'x';
    document.body.append(outside);
    outside.focus();
    expect(document.activeElement).toBe(outside);
  });

  it('never uses the danger colour or a body-part outline (it is not a mistake)', () => {
    const css = readFileSync(join(import.meta.dirname, '../components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /bones-overlay/.test(m[1] as string));
    expect(rules.length).toBeGreaterThan(3);
    for (const m of rules) expect(m[2], m[1]).not.toMatch(/--bones-danger|--bones-label-mistake/);
    const { o } = setup();
    o.open('tracking');
    expect(o.element.outerHTML).not.toMatch(/danger|mistake|outline/i);
    expect(css).toMatch(/\.bones-overlay\s*\{[^}]*background:\s*var\(--bones-overlay-dim\)/);
  });
});
