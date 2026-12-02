// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import type { DoorPreviewHost } from '../../../skeleton/index';
import { createAbacusPreview, stepRod, tapBead } from '../doorPreview';
import { stateOf, valueOf } from '../soroban';
import type { BeadState, RodIndex } from '../types';

type Tap = { rod: RodIndex; bead: 'upper' | 'lower'; index: number };
const tapArb: fc.Arbitrary<Tap> = fc.record({ rod: fc.constantFrom<RodIndex>(0, 1, 2), bead: fc.constantFrom<'upper' | 'lower'>('upper', 'lower'), index: fc.integer({ min: 1, max: 4 }) });

/** Independent reference: three digits, written here. Rod 0 is the ones digit, at the learner's right. */
function refTap(digits: [number, number, number], t: Tap): [number, number, number] {
  const d: [number, number, number] = [...digits];
  const v = d[t.rod] as number;
  const upper = v >= 5 ? 1 : 0;
  const lower = v % 5;
  if (t.bead === 'upper') d[t.rod] = (1 - upper) * 5 + lower;
  else d[t.rod] = upper * 5 + (t.index > lower ? t.index : t.index - 1);
  return d;
}
const refNumber = (d: [number, number, number]): number => d[2] * 100 + d[1] * 10 + d[0];

function make(): { host: DoorPreviewHost; preview: ReturnType<typeof createAbacusPreview> } {
  const element = document.createElement('span');
  document.body.append(element);
  const host: DoorPreviewHost = { element, motionAllowed: () => true };
  return { host, preview: createAbacusPreview(host) };
}
const zone = (host: DoorPreviewHost, rod: number, which: string): Element => host.element.querySelector(`[data-zone-rod="${rod}"][data-zone="${which}"]`) as Element;
const click = (e: Element): boolean => e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

describe('the abacus door preview (P19; Req 5.5)', () => {
  it('P19: over random flicks the number equals the sum of three digits worked out independently', () => {
    fc.assert(
      fc.property(fc.array(tapArb, { maxLength: 40 }), (taps) => {
        let state: BeadState = stateOf(0);
        let digits: [number, number, number] = [0, 0, 0];
        for (const t of taps) {
          state = tapBead(state, t.rod, t.bead, t.index);
          digits = refTap(digits, t);
          expect(valueOf(state)).toBe(refNumber(digits));
        }
      }),
    );
  });

  it('P19: the same flicks on the real preview, tapped on its rods, change the number it shows to the reference sum', () => {
    fc.assert(
      fc.property(fc.array(tapArb, { maxLength: 25 }), (taps) => {
        document.body.innerHTML = '';
        const { host, preview } = make();
        let digits: [number, number, number] = [0, 0, 0];
        for (const t of taps) {
          click(zone(host, t.rod, t.bead === 'upper' ? 'upper' : String(t.index)));
          digits = refTap(digits, t);
          expect(preview.shown()).toBe(String(refNumber(digits)));
          expect(valueOf(preview.state())).toBe(refNumber(digits));
        }
        preview.dispose();
      }),
    );
  });

  it("P19: rod 0 (ones) is the learner's right: the rods go hundreds, tens, ones from left to right, and a tap on the right rod adds ones", () => {
    const { host, preview } = make();
    const rods = [...host.element.querySelectorAll('[data-zone="upper"]')].map((z) => z.getAttribute('data-zone-rod'));
    expect(rods).toEqual(['2', '1', '0']);
    // Left to right by x position of the zones.
    const xs = [...host.element.querySelectorAll('[data-zone="upper"]')].map((z) => Number(z.getAttribute('x')));
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    click(zone(host, 0, '3'));
    expect(preview.shown()).toBe('3');
    click(zone(host, 2, 'upper'));
    expect(preview.shown()).toBe('503');
    // Tapping a bead that is already against the beam sends it, and the ones after it, back.
    click(zone(host, 0, '2'));
    expect(preview.shown()).toBe('501');
  });

  it('the beads move with the state: active beads sit at the beam and bright, resting ones at the far end and dimmer, never grey', () => {
    const { host } = make();
    const bead = (rod: number, which: string): Element => host.element.querySelector(`[data-rod="${rod}"][data-bead="${which}"]`) as Element;
    const before = bead(0, 'lower-1').getAttribute('transform');
    click(zone(host, 0, '1'));
    const after = bead(0, 'lower-1').getAttribute('transform');
    expect(after).not.toBe(before);
    expect(bead(0, 'lower-1').getAttribute('style')).toContain('opacity:1');
    expect(bead(0, 'lower-2').getAttribute('style')).toContain('opacity:0.55');
    expect(bead(0, 'lower-2').getAttribute('style')).toContain('var(--bones-accent-warm)');
  });

  it('the keys: Left and Right choose the rod, Up and Down add and take one at its place value; other keys are left alone', () => {
    const { host, preview } = make();
    const key = (k: string): KeyboardEvent => {
      const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
      host.element.dispatchEvent(e);
      return e;
    };
    expect(key('ArrowUp').defaultPrevented).toBe(true);
    expect(preview.shown()).toBe('1');
    key('ArrowLeft'); // tens
    key('ArrowUp');
    expect(preview.shown()).toBe('11');
    key('ArrowLeft'); // hundreds
    key('ArrowLeft'); // stays on the hundreds
    key('ArrowUp');
    expect(preview.shown()).toBe('111');
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowDown');
    expect(preview.shown()).toBe('110');
    expect(key('Enter').defaultPrevented).toBe(false);
    expect(key('a').defaultPrevented).toBe(false);
    expect(preview.shown()).toBe('110');
    // Past zero and past 999 nothing changes.
    expect(valueOf(stepRod(stateOf(0), 0, -1))).toBe(0);
    expect(valueOf(stepRod(stateOf(999), 2, 1))).toBe(999);
  });

  it('puts the beads back to zero after 10 s without a flick, only while the door is open, and holds no timer when stopped', () => {
    vi.useFakeTimers();
    const { host, preview } = make();
    preview.start();
    click(zone(host, 1, 'upper'));
    expect(preview.shown()).toBe('50');
    vi.advanceTimersByTime(9999);
    expect(preview.shown()).toBe('50');
    vi.advanceTimersByTime(1);
    expect(preview.shown()).toBe('0');
    click(zone(host, 1, 'upper'));
    preview.stop();
    expect(vi.getTimerCount()).toBe(0);
    preview.dispose();
    expect(host.element.children).toHaveLength(0);
    vi.useRealTimers();
  });

  it('uses no judging: tapBead never throws and ignores a bad bead number', () => {
    expect(valueOf(tapBead(stateOf(7), 0, 'lower', 9))).toBe(7);
    expect(valueOf(tapBead(stateOf(7), 0, 'lower', 0))).toBe(7);
  });
});
