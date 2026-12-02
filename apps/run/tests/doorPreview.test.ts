// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import type { DoorPreviewHost } from '../../../skeleton/index';
import type { Lane } from '../game/types';
import { createRunPreview, laneX, moveLane, tapDelta } from '../doorPreview';
import { DIVIDER_ALPHA, SHADOW_ALPHA } from '../draw/constants';
import { RUN_TOKENS } from '../theme';

/** Independent reference: a plain clamp to the three lanes -1, 0, 1. */
const refClamp = (n: number): number => (n < -1 ? -1 : n > 1 ? 1 : n);

/** A frame scheduler the test steps by hand. */
function frames() {
  let pending: ((t: number) => void) | null = null;
  let id = 0;
  let requests = 0;
  return {
    raf: (cb: (t: number) => void): number => {
      pending = cb;
      requests += 1;
      return ++id;
    },
    caf: (): void => {
      pending = null;
    },
    run(t: number): void {
      const cb = pending;
      pending = null;
      cb?.(t);
    },
    pending: (): boolean => pending !== null,
    requests: (): number => requests,
  };
}
function make(motion = true) {
  const element = document.createElement('span');
  document.body.append(element);
  const host: DoorPreviewHost = { element, motionAllowed: () => motion };
  const f = frames();
  const preview = createRunPreview(host, { raf: f.raf, caf: f.caf });
  // jsdom has no layout: give the road a box of 150 by 150 at x 100.
  const svg = element.querySelector('svg') as SVGElement;
  svg.getBoundingClientRect = () => ({ left: 100, width: 150, top: 0, height: 150, right: 250, bottom: 150, x: 100, y: 0, toJSON: () => ({}) });
  return { host, preview, f, svg };
}
const key = (host: DoorPreviewHost, k: string): KeyboardEvent => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  host.element.dispatchEvent(e);
  return e;
};
const tap = (svg: Element, x: number): void => void svg.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x }));

type Input = { kind: 'left' } | { kind: 'right' } | { kind: 'tapLeft' } | { kind: 'tapRight' };
const inputArb: fc.Arbitrary<Input> = fc.constantFrom<Input>({ kind: 'left' }, { kind: 'right' }, { kind: 'tapLeft' }, { kind: 'tapRight' });

describe('the Photo Run door preview (P20; Req 5.6)', () => {
  it('P20: over random keys and taps the lane equals the reference clamp, and always stays one of the three lanes', () => {
    fc.assert(
      fc.property(fc.array(inputArb, { maxLength: 40 }), (inputs) => {
        document.body.innerHTML = '';
        const { host, preview, svg } = make(false);
        let lane = 0;
        for (const i of inputs) {
          if (i.kind === 'left') key(host, 'ArrowLeft');
          else if (i.kind === 'right') key(host, 'ArrowRight');
          else if (i.kind === 'tapLeft') tap(svg, 120); // left half of 100..250
          else tap(svg, 230);
          lane = refClamp(lane + (i.kind === 'left' || i.kind === 'tapLeft' ? -1 : 1));
          expect(preview.lane()).toBe(lane);
        }
        preview.dispose();
      }),
    );
  });

  it('P20: moveLane is the clamp for any lane and any step, and tapDelta splits the box in two halves', () => {
    fc.assert(
      fc.property(fc.constantFrom<Lane>(-1, 0, 1), fc.integer({ min: -5, max: 5 }), (lane, delta) => {
        expect(moveLane(lane, delta)).toBe(refClamp(lane + Math.sign(delta)));
      }),
    );
    expect(tapDelta(100, 100, 150)).toBe(-1);
    expect(tapDelta(174, 100, 150)).toBe(-1);
    expect(tapDelta(175, 100, 150)).toBe(1);
    expect(tapDelta(250, 100, 150)).toBe(1);
    expect(tapDelta(120, 100, 0)).toBe(0);
    expect(tapDelta(NaN, 100, 150)).toBe(0);
  });

  it('the sticker moves to the chosen lane: left of the middle for lane -1, right for lane 1', () => {
    expect(laneX(-1)).toBeLessThan(laneX(0));
    expect(laneX(1)).toBeGreaterThan(laneX(0));
    expect(laneX(0)).toBe(75);
    const { host, preview, svg } = make(false);
    key(host, 'ArrowLeft');
    expect(preview.lane()).toBe(-1);
    expect(svg.querySelector('.bones-run-sticker')?.getAttribute('transform')).toContain(`translate(${laneX(-1).toFixed(2)}`);
    expect(svg.querySelector('.bones-run-sticker')?.getAttribute('data-lane')).toBe('-1');
  });

  it('P20: the loop runs only while the door is open: none before start, one frame request at a time while open, none after stop', () => {
    const { preview, f } = make(true);
    expect(f.requests()).toBe(0);
    expect(preview.looping()).toBe(false);
    preview.start();
    preview.start();
    expect(f.requests()).toBe(1);
    expect(preview.looping()).toBe(true);
    for (let t = 16; t <= 160; t += 16) {
      f.run(t);
      expect(f.pending()).toBe(true);
    }
    expect(f.requests()).toBe(1 + 10);
    preview.stop();
    expect(f.pending()).toBe(false);
    expect(preview.looping()).toBe(false);
    preview.start();
    expect(preview.looping()).toBe(true);
    preview.dispose();
    expect(f.pending()).toBe(false);
  });

  it('without motion the sticker is still: start schedules no frame, yet the keys still steer it', () => {
    const { host, preview, f } = make(false);
    preview.start();
    expect(f.requests()).toBe(0);
    key(host, 'ArrowRight');
    expect(preview.lane()).toBe(1);
  });

  it('keys it handles are kept from the page; other keys are left alone', () => {
    const { host } = make(false);
    expect(key(host, 'ArrowLeft').defaultPrevented).toBe(true);
    expect(key(host, 'ArrowUp').defaultPrevented).toBe(false);
    expect(key(host, 'Enter').defaultPrevented).toBe(false);
  });

  it('the sticker eases to its lane while running', () => {
    const { host, preview, f, svg } = make(true);
    preview.start();
    key(host, 'ArrowRight');
    const x = (): number => Number(/translate\(([-\d.]+)/.exec(svg.querySelector('.bones-run-sticker')?.getAttribute('transform') ?? '')?.[1]);
    const start = x();
    for (let t = 16; t <= 400; t += 16) f.run(t);
    expect(x()).toBeGreaterThan(start);
    expect(Math.abs(x() - laneX(1))).toBeLessThan(1);
    preview.dispose();
    vi.useRealTimers();
  });
});

describe("the Photo Run door preview looks like the game (Felina's browser review after task 4)", () => {
  it("has a filled road in the game's purple (far to near), amber edges, white lane dashes at the game's opacity, and a ground under the horizon", () => {
    const { svg } = make(false);
    const road = svg.querySelector('.bones-run-road') as SVGElement;
    expect(road.tagName.toLowerCase()).toBe('path');
    const gradId = /url\(#([^)]+)\)/.exec(road.getAttribute('fill') ?? '')?.[1] as string;
    const stops = [...svg.querySelectorAll(`#${gradId} stop`)].map((x) => x.getAttribute('style'));
    expect(stops).toEqual([`stop-color:${RUN_TOKENS['--run-road-far']}`, `stop-color:${RUN_TOKENS['--run-road-near']}`]);
    // The road is a filled shape, not three outlines: it has a fill and no stroke of its own.
    expect(road.getAttribute('stroke')).toBeNull();
    const edges = [...svg.querySelectorAll('.bones-run-edge')];
    expect(edges).toHaveLength(2);
    for (const e of edges) expect(e.getAttribute('style')).toContain('stroke:var(--bones-accent-warm)');
    const dashes = [...svg.querySelectorAll('.bones-run-dash')];
    expect(dashes.length).toBeGreaterThanOrEqual(18); // nine on each of the two dividers
    for (const d of dashes) {
      expect(d.getAttribute('style')).toContain('stroke:var(--bones-bone)');
      expect(d.getAttribute('style')).toContain(`stroke-opacity:${DIVIDER_ALPHA}`);
    }
    // The ground: a gradient from the game's far to near ground tokens.
    const groundId = /url\(#([^)]+)\)/.exec(svg.querySelector('rect')?.getAttribute('fill') ?? '')?.[1] as string;
    expect([...svg.querySelectorAll(`#${groundId} stop`)].map((x) => x.getAttribute('style'))).toEqual([`stop-color:${RUN_TOKENS['--run-ground-far']}`, `stop-color:${RUN_TOKENS['--run-ground-near']}`]);
  });

  it("puts a flat dark ground shadow at the sticker's feet, under it, at the game's opacity, following the lane", () => {
    const { host, preview, svg } = make(false);
    const shadow = svg.querySelector('.bones-run-shadow') as SVGElement;
    const sticker = svg.querySelector('.bones-run-sticker') as SVGElement;
    expect(shadow.getAttribute('style')).toContain(`fill:${RUN_TOKENS['--run-shadow']}`);
    expect(shadow.getAttribute('style')).toContain(`fill-opacity:${SHADOW_ALPHA}`);
    expect(Number(shadow.getAttribute('rx'))).toBeGreaterThan(Number(shadow.getAttribute('ry')) * 3); // flat, seen from a low angle
    const order = [...svg.children];
    expect(order.indexOf(shadow)).toBeLessThan(order.indexOf(sticker));
    expect(Number(shadow.getAttribute('cx'))).toBeCloseTo(laneX(0), 1);
    key(host, 'ArrowRight');
    expect(Number(shadow.getAttribute('cx'))).toBeCloseTo(laneX(1), 1);
    expect(preview.lane()).toBe(1);
  });

  it('the dashes run with the loop and stand still without it', () => {
    const { preview, f, svg } = make(true);
    const first = (): string => svg.querySelector('.bones-run-dash')?.getAttribute('y1') ?? '';
    const start = first();
    preview.start();
    for (let t = 16; t <= 480; t += 16) f.run(t);
    expect(first()).not.toBe(start);
    preview.stop();
    const stopped = first();
    for (let t = 500; t <= 700; t += 16) f.run(t);
    expect(first()).toBe(stopped);
  });
});
