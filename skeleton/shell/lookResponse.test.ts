// @vitest-environment jsdom
// screens-look 6.1 (P13, Req 2.6, 2.25): a commit updates the board, the value and the click in one synchronous turn; with sound off only the visible part happens.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountLookScreen, type LookScreen } from '../../tests/fixtures/lookScreen';

let screens: LookScreen[] = [];
afterEach(() => {
  screens.forEach((s) => s.mounted.unmount());
  screens = [];
  document.body.replaceChildren();
  vi.restoreAllMocks();
});
const open = (reduced = false): LookScreen => {
  const s = mountLookScreen({ reduced });
  screens.push(s);
  s.key('Escape'); // the demonstration plays first; the learner skips it
  return s;
};

describe('a touch or key gets its response at once (P13)', () => {
  it('moves the counter, updates the value and plays the click in the same turn: 0 ms on the clock', () => {
    const t = open();
    expect(t.value()).toBe('0');
    t.sounds.length = 0;
    t.key('ArrowUp'); // nothing else runs between the key and the checks below: no frame, no timer
    expect(t.value()).toBe('1');
    expect(t.boardName()).toContain('Shows 1.');
    expect(t.figure().dataset['moving']).toBe('true'); // the slide has started
    expect(t.sounds).toEqual(['click']);
    t.frames(5); // 250 ms later the slide is over
    expect(t.figure().dataset['moving']).toBeUndefined();
  });

  it('with sound off shows the move just the same and plays nothing', () => {
    const t = open();
    (t.q<HTMLButtonElement>('[data-control="sound"]') as HTMLButtonElement).click();
    expect(t.q('[data-control="sound"]')?.getAttribute('aria-pressed')).toBe('false');
    t.sounds.length = 0;
    t.key('ArrowUp');
    expect(t.value()).toBe('1');
    expect(t.figure().dataset['moving']).toBe('true');
    expect(t.sounds).toEqual([]);
  });

  it('under reduced motion the counter is at its place at once: no slide', () => {
    const t = open(true);
    t.key('ArrowUp');
    expect(t.value()).toBe('1');
    expect(t.figure().dataset['moving']).toBeUndefined();
    expect(t.sounds).toEqual(['click']); // the sound is not motion
  });
});
