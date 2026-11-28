import { describe, expect, it } from 'vitest';
import { createLiveRegion, type LiveRegionElement } from './liveRegion';
import { REDUCED_MOTION_QUERY, watchReducedMotion, type MediaQueryListLike } from './reducedMotion';

function fakeDoc() {
  const made: { attrs: Record<string, string>; el: LiveRegionElement }[] = [];
  return {
    made,
    createElement(tag: string): LiveRegionElement {
      expect(tag).toBe('div');
      const attrs: Record<string, string> = {};
      const el: LiveRegionElement = { setAttribute: (n, v) => void (attrs[n] = v), textContent: '', className: '' };
      made.push({ attrs, el });
      return el;
    },
  };
}

describe('live region', () => {
  it('is a polite status region, hidden visually', () => {
    const d = fakeDoc();
    const r = createLiveRegion(d);
    expect(d.made[0]?.attrs).toEqual({ role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    expect(r.element.className).toBe('bones-sr-only');
  });
  it('announces messages, and a repeated message still changes the text', () => {
    const r = createLiveRegion(fakeDoc());
    r.announce('Paused: come back into view');
    expect(r.element.textContent).toBe('Paused: come back into view');
    r.announce('Paused: come back into view');
    expect(r.element.textContent).not.toBe('Paused: come back into view');
    expect(r.element.textContent?.trim()).toBe('Paused: come back into view');
    r.announce('Resumed');
    expect(r.element.textContent).toBe('Resumed');
    r.clear();
    expect(r.element.textContent).toBe('');
  });
});

describe('reduced-motion hook', () => {
  function fakeQuery(initial: boolean) {
    const listeners = new Set<(e: { matches: boolean }) => void>();
    const q: MediaQueryListLike & { set(v: boolean): void; count(): number } = {
      matches: initial,
      addEventListener: (_t, l) => void listeners.add(l),
      removeEventListener: (_t, l) => void listeners.delete(l),
      set(v) { listeners.forEach((l) => l({ matches: v })); },
      count: () => listeners.size,
    };
    return q;
  }

  it('reads the query and reports the current value', () => {
    let asked = '';
    const q = fakeQuery(true);
    const w = watchReducedMotion({ matchMedia: (s) => ((asked = s), q) }, () => undefined);
    expect(asked).toBe(REDUCED_MOTION_QUERY);
    expect(w.current()).toBe(true);
  });
  it('notifies only on changes and stops listening', () => {
    const q = fakeQuery(false);
    const seen: boolean[] = [];
    const w = watchReducedMotion({ matchMedia: () => q }, (v) => seen.push(v));
    expect(seen).toEqual([]);
    q.set(false); // no change
    q.set(true);
    q.set(true);
    q.set(false);
    expect(seen).toEqual([true, false]);
    expect(w.current()).toBe(false);
    w.stop();
    expect(q.count()).toBe(0);
    q.set(true);
    expect(seen).toEqual([true, false]);
  });
  it('without matchMedia the setting is false and never changes', () => {
    const w = watchReducedMotion({}, () => { throw new Error('should not be called'); });
    expect(w.current()).toBe(false);
    expect(() => w.stop()).not.toThrow();
  });
});
