// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cueCaption } from '../../../skeleton/index';
import { CAPTION_MS, FLASH_ALPHA, HIT_EFFECT_MS, SHAKE_PX } from '../draw/constants';
import { createCaption, cueFor, mainEvent } from '../draw/caption';
import { hitEffect, NO_EFFECT } from '../draw/effects';
import type { RunEvent } from '../game/types';

const time = fc.double({ min: -1000, max: 3000, noNaN: true });

describe('hit effect (Req 4.8)', () => {
  it('is always nothing under reduced motion or Motion off, whatever the time', () => {
    fc.assert(
      fc.property(fc.oneof(time, fc.constantFrom(NaN, Infinity, -Infinity)), (t) => {
        expect(hitEffect(t, true)).toEqual(NO_EFFECT);
        expect(hitEffect(t, true).flash).toBe(0);
        expect(hitEffect(t, true).shakeX).toBe(0);
      }),
    );
  });

  it('is one shake and one flash when motion is allowed: bounded, fading, and gone after HIT_EFFECT_MS', () => {
    fc.assert(
      fc.property(time, (t) => {
        const e = hitEffect(t, false);
        expect(e.flash).toBeGreaterThanOrEqual(0);
        expect(e.flash).toBeLessThanOrEqual(FLASH_ALPHA);
        expect(Math.abs(e.shakeX)).toBeLessThanOrEqual(SHAKE_PX);
        expect(Math.abs(e.shakeY)).toBeLessThanOrEqual(SHAKE_PX);
        if (t < 0 || t >= HIT_EFFECT_MS) expect(e).toEqual(NO_EFFECT);
      }),
    );
    expect(hitEffect(0, false).flash).toBe(FLASH_ALPHA);
    expect(hitEffect(0, false).shakeX).toBe(SHAKE_PX);
  });

  it('flashes once and only fades: the flash never rises during the effect, so it cannot flicker', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: HIT_EFFECT_MS, noNaN: true }), fc.double({ min: 0, max: HIT_EFFECT_MS, noNaN: true }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(hitEffect(hi, false).flash).toBeLessThanOrEqual(hitEffect(lo, false).flash + 1e-12);
      }),
    );
  });

  it('is deterministic', () => {
    fc.assert(fc.property(time, fc.boolean(), (t, r) => { expect(hitEffect(t, r)).toEqual(hitEffect(t, r)); }));
  });
});

describe('captions (Req 4.9)', () => {
  it('maps every game event kind to a cue with a caption', () => {
    const events: RunEvent[] = [{ kind: 'lane', lane: 1 }, { kind: 'grab', rowId: 0 }, { kind: 'hit', rowId: 0 }, { kind: 'ended' }];
    expect(events.map(cueFor)).toEqual(['lane', 'grab', 'hit', 'end']);
    for (const e of events) expect(cueCaption(cueFor(e)).length).toBeGreaterThan(0);
  });

  it('shows the end first, then a hit, then a treasure, then a lane move, when several happen in one step', () => {
    const lane: RunEvent = { kind: 'lane', lane: -1 };
    const grab: RunEvent = { kind: 'grab', rowId: 1 };
    const hit: RunEvent = { kind: 'hit', rowId: 2 };
    const end: RunEvent = { kind: 'ended' };
    expect(mainEvent([])).toBeNull();
    expect(mainEvent([lane, grab])).toBe(grab);
    expect(mainEvent([grab, hit, lane])).toBe(hit);
    expect(mainEvent([lane, end, hit])).toBe(end);
  });

  it('puts the words on the page, replaces them, and clears them after CAPTION_MS', () => {
    const c = createCaption(document);
    c.show('hit', 1000);
    expect(c.element.textContent).toContain('Ouch!');
    expect(c.element.querySelector('span')?.dataset['cue']).toBe('hit');
    c.tick(1000 + CAPTION_MS - 1);
    expect(c.element.textContent).toContain('Ouch!');
    c.show('grab', 1500);
    expect(c.element.querySelectorAll('span')).toHaveLength(1);
    expect(c.element.textContent).toContain('Treasure!');
    c.tick(1500 + CAPTION_MS);
    expect(c.element.querySelector('span')).toBeNull();
  });
});
