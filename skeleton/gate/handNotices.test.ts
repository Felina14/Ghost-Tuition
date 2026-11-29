import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HAND_NOTICE_MS } from '../constants';
import type { HandFlag, HandFlags, PartStatus, RequiredPartName } from '../types/frame';
import { handsTooClose, lostPartsText, lostRequiredParts, NO_OVERLAP, overlapNoticeStep, PART_WORDS, type OverlapNoticeState } from './handNotices';

// P24 (pure part, G7): the lost-part words and the overlap hint. Fixtures use no App.

const ALL: readonly RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (seen: readonly RequiredPartName[]): Record<RequiredPartName, PartStatus> =>
  Object.fromEntries(ALL.map((p) => [p, { detected: seen.includes(p), confidence: seen.includes(p) ? 0.9 : 0 }])) as Record<RequiredPartName, PartStatus>;
const subset = fc.subarray([...ALL]);

describe('lostRequiredParts and lostPartsText (Req 8.6, 9.3)', () => {
  it('lists exactly the required parts that were not detected, and never one that is not required', () => {
    fc.assert(
      fc.property(subset, subset, (required, seen) => {
        const lost = lostRequiredParts(required, parts(seen));
        expect(new Set(lost)).toEqual(new Set(required.filter((p) => !seen.includes(p))));
        for (const p of lost) expect(required).toContain(p);
        expect(new Set(lost).size).toBe(lost.length);
      }),
    );
  });

  it('says which hand was lost and what to do, in plain words', () => {
    expect(lostPartsText(['leftHand'])).toBe('I lost your left hand. Hold it up in front of the camera.');
    expect(lostPartsText(['rightHand'])).toBe('I lost your right hand. Hold it up in front of the camera.');
    expect(lostPartsText(['leftHand', 'rightHand'])).toBe('I lost your left hand and your right hand. Hold them up in front of the camera.');
    expect(lostPartsText(['head'])).toBe('I lost your head. Come back into view so I can see it.');
    expect(lostPartsText(['leftHand', 'head'])).toBe('I lost your left hand and your head. Come back into view so I can see them.');
    expect(lostPartsText([])).toBeNull();
  });

  it('names every lost part once, uses the learner\'s own sides, and blames no one', () => {
    fc.assert(
      fc.property(subset, (required) => {
        const lost = lostRequiredParts(required, parts([]));
        const text = lostPartsText(lost);
        if (lost.length === 0) {
          expect(text).toBeNull();
          return;
        }
        for (const p of lost) expect(text).toContain(PART_WORDS[p]);
        expect(text).not.toMatch(/\b(wrong|bad|fail|failed|can't|cannot|mistake)\b/i);
        expect(text?.startsWith('I lost your ')).toBe(true);
      }),
    );
  });
});

const FLAGS: readonly (HandFlags | undefined)[] = [undefined, { left: 'held' }, { right: 'held' }, { left: 'overlap' }, { right: 'overlap', left: 'held' }, { left: 'duplicate-label', right: 'duplicate-label' }];
const arbFlags = fc.constantFrom(...FLAGS);

describe('overlapNoticeStep (Req 9.3)', () => {
  it('is too close only for an overlap or a duplicate label, not for a hand held from an earlier frame', () => {
    expect(handsTooClose(undefined)).toBe(false);
    expect(handsTooClose({ left: 'held', right: 'held' })).toBe(false);
    expect(handsTooClose({ left: 'overlap' })).toBe(true);
    expect(handsTooClose({ right: 'duplicate-label' })).toBe(true);
  });

  it('speaks once when the hands have been too close for HAND_NOTICE_MS, and not before', () => {
    let s: OverlapNoticeState = NO_OVERLAP;
    const flags: HandFlags = { left: 'overlap' };
    const said: number[] = [];
    for (let t = 1000; t <= 1000 + 4 * HAND_NOTICE_MS; t += 50) {
      const out = overlapNoticeStep(s, flags, t);
      s = out.state;
      if (out.say) said.push(t);
    }
    expect(said).toEqual([1000 + HAND_NOTICE_MS]);
  });

  it('speaks again only after a clear frame and a new stretch', () => {
    let s: OverlapNoticeState = NO_OVERLAP;
    let count = 0;
    const step = (flags: HandFlags | undefined, t: number): void => {
      const out = overlapNoticeStep(s, flags, t);
      s = out.state;
      if (out.say) count += 1;
    };
    for (let t = 0; t <= 2 * HAND_NOTICE_MS; t += 100) step({ left: 'overlap' }, t);
    expect(count).toBe(1);
    step(undefined, 3000);
    for (let t = 3100; t <= 3100 + 2 * HAND_NOTICE_MS; t += 100) step({ right: 'duplicate-label' }, t);
    expect(count).toBe(2);
  });

  it('never speaks for a stretch shorter than HAND_NOTICE_MS, or for flags that are only held', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000 }), fc.integer({ min: 0, max: HAND_NOTICE_MS - 1 }), (t0, span) => {
        let s: OverlapNoticeState = NO_OVERLAP;
        expect(overlapNoticeStep(s, { left: 'overlap' }, t0).say).toBe(false);
        s = overlapNoticeStep(s, { left: 'overlap' }, t0).state;
        expect(overlapNoticeStep(s, { left: 'overlap' }, t0 + span).say).toBe(false);
        let h: OverlapNoticeState = NO_OVERLAP;
        for (let t = 0; t < 5 * HAND_NOTICE_MS; t += 100) {
          const out = overlapNoticeStep(h, { left: 'held' }, t);
          h = out.state;
          expect(out.say).toBe(false);
        }
      }),
    );
  });

  it('speaks at most once per unbroken stretch, whatever the flags and frame times (against a hand-written model)', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(arbFlags, fc.integer({ min: 1, max: 400 })), { maxLength: 80 }), (frames) => {
        let s: OverlapNoticeState = NO_OVERLAP;
        let t = 0;
        let modelSince: number | null = null;
        let modelSaid = false;
        for (const [flags, dt] of frames) {
          t += dt;
          const out = overlapNoticeStep(s, flags, t);
          s = out.state;
          let expected = false;
          const close = flags !== undefined && Object.values(flags).some((f: HandFlag | undefined) => f === 'overlap' || f === 'duplicate-label');
          if (!close) {
            modelSince = null;
            modelSaid = false;
          } else {
            modelSince = modelSince ?? t;
            if (!modelSaid && t - modelSince >= HAND_NOTICE_MS) {
              expected = true;
              modelSaid = true;
            }
          }
          expect(out.say).toBe(expected);
        }
      }),
    );
  });
});
