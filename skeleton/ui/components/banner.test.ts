// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { PAUSE_BANNER_MAX_HEIGHT_RATIO } from '../../constants';
import { lostPartsText } from '../../gate/handNotices';
import { PAUSE_BANNER_COPY, pauseBanner, TRACKING_REASSURANCE } from './banner';

// first-run-fixes task 4.5 and 4.6 (P-F11): the tracking-loss banner is a compact, non-modal status. These are also the tracking-cause tests that moved here
// from overlay.test.ts ("the title differs…", "tracking loss: Esc does nothing…", the danger check) and overlayDetail.test.ts (the detail words).

afterEach(() => void (document.body.innerHTML = ''));

function mount(reduced = true) {
  const host = document.createElement('div');
  const before = document.createElement('button');
  before.textContent = 'Pause';
  document.body.append(before, host);
  before.focus();
  const banner = pauseBanner(document, { reducedMotion: () => reduced });
  host.append(banner.element);
  const reason = (): string => banner.element.querySelector('.bones-pause-banner-reason')?.textContent ?? '';
  return { banner, before, reason };
}

describe('the pause banner', () => {
  it('is a polite status that is always in the page, empty and closed until shown, with the title "I can\'t see you"', () => {
    const t = mount();
    const e = t.banner.element;
    expect(e.getAttribute('role')).toBe('status');
    expect(e.getAttribute('aria-live')).toBe('polite');
    expect(e.getAttribute('aria-atomic')).toBe('true');
    expect(e.dataset['open']).toBe('false');
    expect(e.textContent).toBe('');
    t.banner.show(null);
    expect(e.dataset['open']).toBe('true');
    expect(e.querySelector('.bones-pause-banner-title')?.textContent).toBe("I can't see you");
    expect(t.reason()).toBe(PAUSE_BANNER_COPY.reason);
    t.banner.hide();
    expect(e.dataset['open']).toBe('false');
    expect(e.textContent).toBe('');
  });

  it('is not a dialog: no modal flag, no backdrop, no tab stop or control, and it never moves focus', () => {
    const t = mount();
    t.banner.show('I lost your right hand. Hold it up in front of the camera.');
    const e = t.banner.element;
    expect(document.activeElement).toBe(t.before);
    expect(e.hasAttribute('aria-modal')).toBe(false);
    expect(e.querySelector('[role="dialog"], [aria-modal], .bones-overlay')).toBeNull();
    expect(e.querySelector('button, a[href], input, select, textarea, [tabindex]')).toBeNull();
    expect(e.hasAttribute('tabindex')).toBe(false);
    t.banner.hide();
    expect(document.activeElement).toBe(t.before);
  });

  it('Esc and Tab are not handled by it (nothing to trap, nothing to dismiss)', () => {
    const t = mount();
    t.banner.show(null);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    document.dispatchEvent(esc);
    document.dispatchEvent(tab);
    expect(esc.defaultPrevented || tab.defaultPrevented).toBe(false);
    expect(t.banner.isShown()).toBe(true);
  });

  it('names what was lost before the calm line that nothing counts, follows the detail, and goes back to the standard reason for null', () => {
    const t = mount();
    t.banner.show('I lost your left hand. Hold it up in front of the camera.');
    expect(t.reason()).toBe(`I lost your left hand. Hold it up in front of the camera. ${TRACKING_REASSURANCE}`);
    t.banner.show('I lost your right hand. Hold it up in front of the camera.');
    expect(t.reason()).toContain('right hand');
    t.banner.show(null);
    expect(t.reason()).toBe(PAUSE_BANNER_COPY.reason);
  });

  it('does not set the same words again, so a screen reader does not repeat them', () => {
    const t = mount();
    t.banner.show('I lost your head. Come back into view so I can see it.');
    const node = t.banner.element.querySelector('.bones-pause-banner-reason')?.firstChild;
    t.banner.show('I lost your head. Come back into view so I can see it.');
    expect(t.banner.element.querySelector('.bones-pause-banner-reason')?.firstChild).toBe(node);
  });

  it('names only the parts it is given: for any lost parts the text lists exactly those', () => {
    const parts = ['leftHand', 'rightHand', 'head', 'leftShoulder', 'rightShoulder'] as const;
    fc.assert(
      fc.property(fc.subarray([...parts], { minLength: 1 }), (lost) => {
        const t = mount();
        t.banner.show(lostPartsText(lost));
        const words = { leftHand: 'left hand', rightHand: 'right hand', head: 'head', leftShoulder: 'left shoulder', rightShoulder: 'right shoulder' } as const;
        for (const p of parts) expect(t.reason().includes(`your ${words[p]}`), p).toBe(lost.includes(p));
        expect(t.reason().endsWith(TRACKING_REASSURANCE)).toBe(true);
        document.body.innerHTML = '';
      }),
    );
  });

  it('uses no danger colour, alert role or outline words, and a still Ghost under Reduced_Motion', () => {
    const t = mount(true);
    t.banner.show(null);
    expect(t.banner.element.outerHTML).not.toMatch(/danger|mistake|outline|role="alert"/i);
    expect(t.banner.element.querySelector('svg')).not.toBeNull();
    expect(t.banner.element.querySelector('svg')?.getAttribute('aria-hidden') ?? t.banner.element.querySelector('.bones-pause-banner-peek')?.getAttribute('aria-hidden')).toBe('true');
    expect(t.banner.element.querySelector('.bones-bob, .bones-blink, .bones-wave')).toBeNull();
    const live = mount(false);
    live.banner.show(null);
    expect(live.banner.element.querySelector('.bones-bob')).not.toBeNull(); // with motion allowed the Ghost bobs, so the test above is not vacuous
  });

  it('title and reason are calm text: the copy never says "mistake" or "wrong"', () => {
    expect(`${PAUSE_BANNER_COPY.title} ${PAUSE_BANNER_COPY.reason} ${TRACKING_REASSURANCE}`).not.toMatch(/mistake|wrong|error/i);
  });
});

describe('the banner CSS', () => {
  const css = readFileSync(join(import.meta.dirname, '../components.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = (selector: string): string => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => (m[1] as string).split(',').some((x) => x.trim() === selector)).map((m) => m[2]).join('\n');

  // camera-mirror-fix 5.1: the banner moved from the bottom edge of the camera box into the status dock below it, so it is an ordinary block in the flow.
  it('sits in the flow of the dock (never positioned over anything), never takes the pointer, and is capped by the ratio', () => {
    const r = rule('.bones-pause-banner');
    expect(r).not.toMatch(/position:\s*(absolute|fixed)/);
    expect(r).not.toMatch(/\b(bottom|inset-inline|z-index):/);
    expect(r).toMatch(/pointer-events:\s*none/);
    expect(r).toMatch(/max-height:\s*calc\(var\(--bones-pause-banner-max-ratio/);
    expect(PAUSE_BANNER_MAX_HEIGHT_RATIO).toBeGreaterThan(0);
    expect(PAUSE_BANNER_MAX_HEIGHT_RATIO).toBeLessThanOrEqual(0.25);
  });

  it('uses tokens only, no danger colour, and animates only when motion is allowed', () => {
    const banner = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /bones-pause-banner/.test(m[1] as string));
    expect(banner.length).toBeGreaterThan(3);
    for (const m of banner) {
      expect(m[2], m[1]).not.toMatch(/--bones-danger|--bones-label-mistake|#[0-9a-fA-F]{3,8}\b|rgb\(/);
    }
    const outsideMotion = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}\n/g, '');
    expect(outsideMotion).not.toMatch(/bones-pause-banner[^{]*\{[^}]*animation/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*?bones-pause-banner[\s\S]*?animation/);
  });
});
