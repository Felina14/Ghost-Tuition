// @vitest-environment jsdom
// screens-look 6.3 (P23, Req 2.13, 2.14, 2.27): the demonstration plays on the same board with a bone hand and its words in the bubble, then the board is
// the learner's again and the bubble says "Your turn". It never reaches the Interpreter; Check waits for it; it stops on a key, a touch or the tray.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STEP_MS } from '../constants';
import { DEMO_CAPTIONS, mountLookScreen, type LookScreen } from '../../tests/fixtures/lookScreen';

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
  return s;
};
const hand = (t: LookScreen): string => t.q('.bones-hand-overlay')?.getAttribute('data-target') ?? '';
const learnerInputs = (t: LookScreen): string[] => t.inputs.filter((k) => k.startsWith('key') || k === 'stroke' || k === 'attempt-end');
const stepFrames = (t: LookScreen): void => t.frames(DEMO_STEP_MS / 50 + 1);

describe('the demonstration on the board (P23)', () => {
  it('visits each counter in order with the words in the bubble, then shows the learner\'s board and "Your turn"', () => {
    const t = open();
    // Step 1: the board shows one counter up, the hand is on it, and the value is what the board shows.
    expect(t.bubble()).toBe(DEMO_CAPTIONS[0]);
    expect(hand(t)).toBe('0:lower:1');
    expect(t.value()).toBe('1');
    expect(t.check().getAttribute('aria-disabled')).toBe('true');
    expect(t.check().title).toMatch(/Watch Bones first/);
    stepFrames(t);
    expect(t.bubble()).toBe(DEMO_CAPTIONS[1]);
    expect(hand(t)).toBe('0:lower:2');
    expect(t.value()).toBe('2');
    stepFrames(t);
    expect(t.bubble()).toBe(DEMO_CAPTIONS[2]);
    expect(hand(t)).toBe(''); // nothing moves in the last step
    stepFrames(t);
    // Over: the board is the learner's again (as it was), the hand has gone, the bubble says it is the learner's turn, and Check is ready.
    expect(t.bubble()).toBe('Your turn: Show 2');
    expect(t.boardName()).toContain('Shows 0.');
    expect(t.value()).toBe('0');
    expect(hand(t)).toBe('');
    expect(t.check().getAttribute('aria-disabled')).toBe('false');
    // It only drew: the Interpreter got no key, stroke or end of attempt.
    expect(learnerInputs(t)).toEqual([]);
  });

  it('has a small replay button on the bubble that plays it again from the start', () => {
    const t = open();
    t.key('Escape');
    expect(t.bubble()).toBe('Your turn: Show 2');
    const replay = t.q<HTMLButtonElement>('.bones-lean-bubble .bones-replay') as HTMLButtonElement;
    expect(replay.getAttribute('aria-label')).toBe('Replay the demonstration');
    replay.click();
    expect(t.bubble()).toBe(DEMO_CAPTIONS[0]);
    expect(hand(t)).toBe('0:lower:1');
    expect(t.check().getAttribute('aria-disabled')).toBe('true');
  });

  it('stops on a key, a touch on the board or the tray opening, and the board is the learner\'s again', () => {
    for (const stop of ['key', 'touch', 'tray'] as const) {
      const t = open();
      expect(t.bubble()).toBe(DEMO_CAPTIONS[0]);
      if (stop === 'key') t.key('Escape');
      if (stop === 'touch') t.q('.bones-board-stack')?.dispatchEvent(new Event('pointerdown'));
      if (stop === 'tray') (t.q('.bones-tray-toggle') as HTMLButtonElement).click();
      expect(t.bubble(), stop).toBe('Your turn: Show 2');
      expect(t.value(), stop).toBe('0');
      expect(hand(t), stop).toBe('');
      stepFrames(t);
      expect(t.bubble(), stop).toBe('Your turn: Show 2'); // it does not come back by itself
    }
  });

  it('under reduced motion does not play by itself: the bubble gives the instruction; replay shows the hand at once', () => {
    const t = open(true);
    expect(t.bubble()).toBe('Show 2');
    expect(hand(t)).toBe('');
    expect(t.check().getAttribute('aria-disabled')).toBe('false');
    (t.q<HTMLButtonElement>('.bones-replay') as HTMLButtonElement).click();
    expect(t.bubble()).toBe(DEMO_CAPTIONS[0]);
    expect(hand(t)).toBe('0:lower:1');
    expect(t.figure().dataset['moving']).toBeUndefined(); // no slide
  });
});
