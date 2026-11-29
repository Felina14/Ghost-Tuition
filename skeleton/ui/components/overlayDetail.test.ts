// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { PAUSE_COPY, pausedOverlay, TRACKING_REASSURANCE } from './overlay';

// G7: the paused card names what the camera lost, calmly, and is never a mistake.

afterEach(() => void (document.body.innerHTML = ''));

function mount() {
  const overlay = pausedOverlay(document, { onResume: () => undefined, reducedMotion: () => true });
  document.body.append(overlay.element);
  const reason = (): string => overlay.element.querySelector('.bones-overlay-reason')?.textContent ?? '';
  return { overlay, reason };
}

describe('the paused card detail (Req 8.6, 9.3, 15.2)', () => {
  it('names what was lost before the calm line that nothing counts, while a tracking-loss pause is open', () => {
    const t = mount();
    t.overlay.open('tracking');
    expect(t.reason()).toBe(PAUSE_COPY.tracking.reason);
    t.overlay.setDetail('I lost your left hand. Hold it up in front of the camera.');
    expect(t.reason()).toBe(`I lost your left hand. Hold it up in front of the camera. ${TRACKING_REASSURANCE}`);
    t.overlay.setDetail('I lost your right hand. Hold it up in front of the camera.');
    expect(t.reason()).toContain('right hand');
    t.overlay.setDetail(null);
    expect(t.reason()).toBe(PAUSE_COPY.tracking.reason);
  });

  it('is used when the card opens after the detail was set, and is ignored for a manual pause', () => {
    const t = mount();
    t.overlay.setDetail('I lost your head. Come back into view so I can see it.');
    t.overlay.open('manual');
    expect(t.reason()).toBe(PAUSE_COPY.manual.reason);
    t.overlay.open('tracking');
    expect(t.reason()).toContain('I lost your head.');
    expect(t.overlay.cause()).toBe('tracking');
  });

  it('keeps the title, the focus and the Resume button as they were, and uses no danger colour or alert role', () => {
    const t = mount();
    t.overlay.open('tracking');
    const focused = document.activeElement;
    t.overlay.setDetail('I lost your left hand. Hold it up in front of the camera.');
    expect(document.activeElement).toBe(focused);
    expect(t.overlay.element.querySelector('.bones-overlay-title')?.textContent).toBe(PAUSE_COPY.tracking.title);
    expect(t.overlay.element.querySelector('[role="dialog"]')?.getAttribute('aria-describedby')).toBe(t.overlay.element.querySelector('.bones-overlay-reason')?.id);
    expect(t.overlay.element.innerHTML).not.toMatch(/danger|role="alert"/);
  });

  it('does nothing visible while the card is closed, and is the same detail after it reopens', () => {
    const t = mount();
    t.overlay.setDetail('I lost your left hand. Hold it up in front of the camera.');
    expect(t.overlay.element.hidden).toBe(true);
    t.overlay.open('tracking');
    t.overlay.close();
    t.overlay.setDetail(null);
    t.overlay.open('tracking');
    expect(t.reason()).toBe(PAUSE_COPY.tracking.reason);
  });
});
