// @vitest-environment jsdom
// screens-look 6.2 and 6.4 (P14, P15, P16; Req 2.10, 2.15, 2.16, 2.18, 2.28): Correct! with mint glow, sparks and a nod; a mistake shakes its column once
// with an outline and a label and Bones tilts his head; uncertain shows nothing as wrong; reduced motion changes states at once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOOK_BANNER_MS, LOOK_POSE_MS } from '../skeleton/constants';
import { LOOK_SPARK_COUNT } from '../apps/abacus/board/constants';
import { LABEL, mountLookScreen, type LookScreen } from './fixtures/lookScreen';

let screens: LookScreen[] = [];
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  screens.forEach((s) => s.mounted.unmount());
  screens = [];
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const open = (reduced = false): LookScreen => {
  const s = mountLookScreen({ reduced });
  screens.push(s);
  s.key('Escape');
  return s;
};
const banner = (t: LookScreen): HTMLElement => t.q('.bones-pop') as HTMLElement;

describe('a correct answer (P14)', () => {
  it('glows mint, pops "Correct!" with a check icon and a few sparks for 1.2 s, and Bones nods', () => {
    const t = open();
    t.key('ArrowUp');
    t.key('ArrowUp');
    t.key('Enter');
    expect(t.figure().dataset['celebrate']).toBe('true');
    expect(banner(t).hidden).toBe(false);
    expect(banner(t).getAttribute('role')).toBe('status');
    expect(banner(t).textContent).toBe('Correct!');
    expect(banner(t).querySelector('.bones-pop-card svg')).not.toBeNull();
    expect(banner(t).classList.contains('bones-pop--motion')).toBe(true);
    expect(banner(t).querySelectorAll('.bones-spark')).toHaveLength(LOOK_SPARK_COUNT);
    expect(t.teacher().classList.contains('bones-pose--nod')).toBe(true);
    vi.advanceTimersByTime(LOOK_POSE_MS);
    expect(t.teacher().classList.contains('bones-pose--nod')).toBe(false);
    vi.advanceTimersByTime(LOOK_BANNER_MS - LOOK_POSE_MS);
    expect(banner(t).hidden).toBe(true);
    expect(t.figure().dataset['celebrate']).toBeUndefined();
  });

  it('restarts instead of stacking when a second one comes', () => {
    const t = open();
    t.key('ArrowUp');
    t.key('ArrowUp');
    t.key('Enter');
    vi.advanceTimersByTime(LOOK_BANNER_MS / 2);
    t.key('Enter');
    expect(t.container.querySelectorAll('.bones-pop')).toHaveLength(1);
    vi.advanceTimersByTime(LOOK_BANNER_MS / 2 + 10);
    expect(banner(t).hidden).toBe(false); // the second one has its own full time
    vi.advanceTimersByTime(LOOK_BANNER_MS);
    expect(banner(t).hidden).toBe(true);
  });
});

describe('a mistake (P15)', () => {
  it('shakes exactly the column it names once, outlines it with "Check here", and Bones tilts his head', () => {
    const t = open();
    t.key('ArrowUp');
    t.key('Enter'); // 1, but the answer is 2
    expect(t.figure().dataset['shake']).toBe('0');
    expect(t.boardName()).toContain(`Check here: ${LABEL}.`);
    expect(t.teacher().classList.contains('bones-pose--tilt')).toBe(true);
    expect(banner(t).hidden).toBe(true);
    t.frames(20); // 1 s later the one shake is over; the outline and the label stay until the next result
    expect(t.figure().dataset['shake']).toBeUndefined();
    expect(t.boardName()).toContain('Check here');
  });

  it('an uncertain result marks nothing, shows no banner and no pose, and commits nothing', () => {
    const t = open();
    const before = t.boardName();
    t.key('u');
    expect(t.figure().dataset['shake']).toBeUndefined();
    expect(t.boardName()).toBe(before);
    expect(t.boardName()).not.toContain('Check here');
    expect(banner(t).hidden).toBe(true);
    expect(t.teacher().classList.contains('bones-pose--tilt')).toBe(false);
    expect(t.teacher().classList.contains('bones-pose--nod')).toBe(false);
    expect(t.value()).toBe('0');
  });
});

describe('reduced motion (P16, Req 2.18)', () => {
  it('a correct answer shows the banner at once, with no pop and no sparks, and the glow is steady', () => {
    const t = open(true);
    t.key('ArrowUp');
    t.key('ArrowUp');
    t.key('Enter');
    expect(banner(t).hidden).toBe(false);
    expect(banner(t).classList.contains('bones-pop--motion')).toBe(false);
    expect(banner(t).querySelectorAll('.bones-spark')).toHaveLength(0);
    expect(t.figure().dataset['celebrate']).toBe('true');
  });

  it('a mistake does not shake, but the outline, the label and the held pose still show', () => {
    const t = open(true);
    t.key('ArrowUp');
    t.key('Enter');
    expect(t.figure().dataset['shake']).toBeUndefined();
    expect(t.boardName()).toContain('Check here');
    expect(t.teacher().classList.contains('bones-pose--tilt')).toBe(true);
  });
});

describe('after "Correct!" the screen moves on by itself (Felina\'s review after task 7, point B3)', () => {
  it('keeps the right board under the banner, then starts the same item again from its start and says "Once more"', () => {
    const t = open();
    t.key('ArrowUp');
    t.key('ArrowUp');
    (t.q<HTMLButtonElement>('.bones-look-check') as HTMLButtonElement).click(); // 2 is right; the item needs three in a row
    expect(t.value()).toBe('2'); // the right board stays on show
    expect(t.bubble()).toBe('Correct! Nice work.');
    expect([...t.container.querySelectorAll('.bones-btn--primary')].filter((b) => b.closest('[hidden]') === null)).toHaveLength(1); // still one primary action: Check
    vi.advanceTimersByTime(LOOK_BANNER_MS);
    expect(t.value()).toBe('0'); // back to the item's start
    expect(t.bubble()).toBe('Once more: Show 2');
    expect(t.check().getAttribute('aria-disabled')).toBe('false');
  });
});
