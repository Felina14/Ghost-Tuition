// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LIVE_ANNOUNCE_MIN_MS, LIVE_MAX_JOINED } from '../draw/constants';
import { createHeader, headerText } from '../draw/header';
import { createAnnouncer, describeRow, messagesFor, nextRowOf } from '../draw/live';
import { newRun } from '../game/step';
import type { Cell, Row, RunState } from '../game/types';

const row = (id: number, z: number, cells: readonly [Cell, Cell, Cell]): Row => ({ id, z, cells });
const state = (over: Partial<RunState> = {}): RunState => ({ ...newRun(1, 'L1'), ...over });

describe('describeRow (Req 4.10)', () => {
  it('names what each lane holds, in words', () => {
    expect(describeRow(row(0, 5, ['monster', 'empty', 'treasure']))).toBe('Next row: monster on the left, treasure on the right.');
    expect(describeRow(row(0, 5, ['empty', 'monster', 'empty']))).toBe('Next row: monster in the middle.');
    expect(describeRow(row(0, 5, ['empty', 'empty', 'empty']))).toBe('Next row: clear.');
    expect(describeRow(row(0, 5, ['monster', 'treasure', 'monster']))).toBe('Next row: monster on the left, treasure in the middle, monster on the right.');
  });

  it('says something true about every one of the 27 rows (exhaustive)', () => {
    const cells: Cell[] = ['empty', 'monster', 'treasure'];
    for (const a of cells) for (const b of cells) for (const c of cells) {
      const text = describeRow(row(0, 1, [a, b, c]));
      expect(text.startsWith('Next row: ')).toBe(true);
      expect((text.match(/monster/g) ?? []).length).toBe([a, b, c].filter((x) => x === 'monster').length);
      expect((text.match(/treasure/g) ?? []).length).toBe([a, b, c].filter((x) => x === 'treasure').length);
    }
  });
});

describe('messagesFor', () => {
  const nextA = row(1, 9, ['monster', 'empty', 'empty']);
  it('announces a new next row once, and nothing while it stays the next row', () => {
    const before = state({ rows: [] });
    const after = state({ rows: [nextA] });
    expect(messagesFor(before, [], after)).toEqual(['Next row: monster on the left.']);
    expect(messagesFor(after, [], state({ rows: [{ ...nextA, z: 8 }] }))).toEqual([]);
  });

  it('announces a hit with the lives left, then the next row', () => {
    const before = state({ rows: [row(0, 0.6, ['empty', 'monster', 'empty']), nextA], lives: 3 });
    const after = state({ rows: [nextA], lives: 2 });
    expect(messagesFor(before, [{ kind: 'hit', rowId: 0 }], after)).toEqual(['Ouch! A monster got you. 2 of 3 lives left.', 'Next row: monster on the left.']);
  });

  it('announces a grabbed treasure', () => {
    expect(messagesFor(state(), [{ kind: 'grab', rowId: 0 }], state())).toEqual(['Treasure grabbed!']);
  });

  it('announces the end with the score, and no next row after it', () => {
    const after = state({ lives: 0, score: 42, status: 'ended', rows: [nextA] });
    expect(messagesFor(state(), [{ kind: 'hit', rowId: 0 }, { kind: 'ended' }], after)).toEqual(['Ouch! No lives left.', 'The run is over. Your score is 42.']);
  });

  it('picks the row closest to the player as the next row', () => {
    expect(nextRowOf(state({ rows: [row(1, 9, ['empty', 'empty', 'empty']), row(0, 4, ['empty', 'empty', 'empty'])] }))?.id).toBe(0);
    expect(nextRowOf(state())).toBeNull();
  });
});

describe('announcer (rate limit)', () => {
  it('is a visually hidden polite status region', () => {
    const a = createAnnouncer(document);
    expect(a.element.getAttribute('role')).toBe('status');
    expect(a.element.getAttribute('aria-live')).toBe('polite');
    expect(a.element.style.clip).toContain('rect');
  });

  it('speaks at once the first time, then holds messages until LIVE_ANNOUNCE_MIN_MS has passed, then joins them', () => {
    const a = createAnnouncer(document);
    a.offer(['one']);
    a.tick(0);
    expect(a.element.textContent).toBe('one');
    a.offer(['two']);
    a.tick(LIVE_ANNOUNCE_MIN_MS - 1);
    expect(a.element.textContent).toBe('one');
    a.offer(['three']);
    a.tick(LIVE_ANNOUNCE_MIN_MS);
    expect(a.element.textContent).toBe('two three');
  });

  it('flush sends what is queued straight away', () => {
    const a = createAnnouncer(document);
    a.offer(['a']);
    a.tick(0);
    a.offer(['The run is over.']);
    a.tick(10);
    expect(a.element.textContent).toBe('a');
    a.flush();
    expect(a.element.textContent).toBe('The run is over.');
  });

  it('never announces twice closer than the minimum, never joins more than LIVE_MAX_JOINED, and always keeps the newest message', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 400 }), fc.array(fc.stringMatching(/^[a-z]{1,6}$/), { maxLength: 4 })), { maxLength: 60 }), (events) => {
        const a = createAnnouncer(document);
        let now = 0;
        const spokeAt: number[] = [];
        let last = '';
        let newest = '';
        for (const [gap, msgs] of events) {
          now += gap;
          a.offer(msgs);
          if (msgs.length > 0) newest = msgs[msgs.length - 1] as string;
          a.tick(now);
          if (a.element.textContent !== last) {
            last = a.element.textContent ?? '';
            spokeAt.push(now);
            expect(last.split(' ').length).toBeLessThanOrEqual(LIVE_MAX_JOINED);
          }
        }
        for (let i = 1; i < spokeAt.length; i++) expect((spokeAt[i] as number) - (spokeAt[i - 1] as number)).toBeGreaterThanOrEqual(LIVE_ANNOUNCE_MIN_MS);
        a.flush();
        if (newest !== '') expect((a.element.textContent ?? '').endsWith(newest)).toBe(true);
      }),
    );
  });
});

describe('header (Req 4.6)', () => {
  it('shows lives, score and level as words, with hearts that differ by shape', () => {
    expect(headerText(state({ lives: 3, score: 0 }))).toEqual({ lives: 'Lives: 3 of 3', hearts: '♥♥♥', score: 'Score: 0', level: 'Level 1 of 4' });
    expect(headerText(state({ lives: 1, score: 120, level: 'L4' }))).toEqual({ lives: 'Lives: 1 of 3', hearts: '♥♡♡', score: 'Score: 120', level: 'Level 4 of 4' });
    expect(headerText(state({ lives: 0 })).hearts).toBe('♡♡♡');
  });

  it('writes the text into the page, hides the hearts from screen readers and is not itself a live region', () => {
    const h = createHeader(document);
    h.update(state({ lives: 2, score: 15, level: 'L2' }));
    expect(h.element.textContent).toContain('Lives: 2 of 3');
    expect(h.element.textContent).toContain('Score: 15');
    expect(h.element.textContent).toContain('Level 2 of 4');
    expect(h.element.querySelector('.hearts')?.getAttribute('aria-hidden')).toBe('true');
    expect(h.element.getAttribute('aria-live')).toBeNull();
    expect(h.element.getAttribute('aria-label')).toBe('Run status');
  });
});
