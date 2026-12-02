import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAUGHT_TITLE, HUD_FONT_PX, HUD_OUTLINE_PX, MADE_IT_TITLE, MAX_POPS, OUCH_TEXT, OVERLAY_ALPHA, POP_MS, POP_RISE_PX, PRE_RUN_HINT, PRE_RUN_TITLE, SPARK_COUNT, SPARK_MS } from '../draw/constants';
import { NO_EFFECT } from '../draw/effects';
import { countdownWord, heartStates, overlayLines, paintHud, paintOverlay } from '../draw/hud';
import { paintRun } from '../draw/render';
import type { OverlayPhase, RunAssets, RunView } from '../draw/render';
import { READY_S, START_LIVES } from '../game/constants';
import { newRun } from '../game/step';
import type { Row, RunState } from '../game/types';
import { addFx, fxAt, popText, pruneFx, spawnGrab, spawnHit } from '../play/pops';
import { bmp, recorder } from './recorder';
import type { Call } from './recorder';

const palette = { bg: '#0d0b1e', line: 'BONE', flash: 'FLASH', arrow: 'ARROW', edge: 'EDGE', shadow: 'SHADOW', groundFar: 'GF', groundNear: 'GN', roadFar: 'RF', roadNear: 'RN', danger: 'DANGER', hudOutline: 'OUTLINE', font: 'Display' };
const assets: RunAssets = { photo: bmp(800, 500), hero: bmp(100, 200), monster: bmp(150, 100), treasure: bmp(60, 60) };
const view = (over: Partial<RunView> = {}): RunView => ({ effect: NO_EFFECT, guide: 'none', visualLane: 0, timeS: 0, reducedMotion: false, phase: 'running', sparks: [], pops: [], hud: true, ...over });
const W = 1120;
const H = 700;
const state = (over: Partial<RunState> = {}): RunState => ({ ...newRun(1, 'L1'), elapsed: READY_S, ...over });

describe('pop texts and sparks (T19, T20, Req 7.1 to 7.3)', () => {
  it('T19: says +10, or +10 x<streak> from a streak of 3', () => {
    expect([1, 2, 3, 5].map(popText)).toEqual(['+10', '+10', '+10 x3', '+10 x5']);
  });

  it('T20: a grab makes SPARK_COUNT sparks and one pop; a hit makes one "Ouch!" pop and no sparks', () => {
    const grab = fxAt([spawnGrab(1, 1000, 0)], 1100, W, H, false);
    expect(grab.sparks).toHaveLength(SPARK_COUNT);
    expect(grab.pops).toHaveLength(1);
    expect(grab.pops[0]).toMatchObject({ text: '+10', kind: 'grab' });
    const hit = fxAt([spawnHit(1000, 1)], 1100, W, H, false);
    expect(hit.sparks).toHaveLength(0);
    expect(hit.pops).toEqual([expect.objectContaining({ text: OUCH_TEXT, kind: 'hit' })]);
  });

  it('T20: effects expire after their lifetime, and at most MAX_POPS are kept', () => {
    const e = [spawnGrab(1, 0, 0)];
    expect(fxAt(e, SPARK_MS, W, H, false).sparks).toHaveLength(0);
    expect(fxAt(e, POP_MS - 1, W, H, false).pops).toHaveLength(1);
    expect(fxAt(e, POP_MS, W, H, false).pops).toHaveLength(0);
    expect(pruneFx(e, POP_MS)).toHaveLength(0);
    let list: ReturnType<typeof addFx> = [];
    for (let i = 0; i < 10; i++) list = addFx(list, spawnGrab(i, i * 10, 0));
    expect(list).toHaveLength(MAX_POPS);
  });

  it('T20: pops rise and fade; the same inputs always give the same sparks (no random numbers), and nothing takes a game state', () => {
    const e = [spawnGrab(3, 0, -1)];
    const a = fxAt(e, 300, W, H, false);
    const b = fxAt(e, 600, W, H, false);
    expect(b.pops[0]?.y).toBeLessThan(a.pops[0]?.y as number);
    expect(b.pops[0]?.alpha).toBeLessThan(a.pops[0]?.alpha as number);
    expect(fxAt(e, 300, W, H, false)).toEqual(a);
    const code = readFileSync(join(process.cwd(), 'apps/run/play/pops.ts'), 'utf8');
    expect(code).not.toMatch(/Math\.random|RunState/);
  });

  it('T25: under reduced motion there are no sparks, and a pop keeps one place and only fades', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: POP_MS - 1 }), fc.integer({ min: 0, max: POP_MS - 1 }), (t1, t2) => {
        const e = [spawnGrab(4, 0, 1)];
        const a = fxAt(e, t1, W, H, true);
        const b = fxAt(e, t2, W, H, true);
        expect(a.sparks).toHaveLength(0);
        expect(a.pops[0]?.y).toBe(b.pops[0]?.y);
        expect(a.pops[0]?.x).toBe(b.pops[0]?.x);
        if (t1 < t2) expect(a.pops[0]?.alpha).toBeGreaterThan(b.pops[0]?.alpha as number);
      }),
    );
    expect(POP_RISE_PX).toBeGreaterThan(0);
  });
});

describe('heads-up display (T21, Req 7.4)', () => {
  it('draws one filled heart per life and an empty one per life lost, for 0 to 3 lives', () => {
    for (let lives = 0; lives <= START_LIVES; lives++) {
      expect(heartStates(lives).filter(Boolean)).toHaveLength(lives);
      const { surface, calls } = recorder();
      paintHud(surface, W, state({ lives }), palette);
      const fills = calls.filter((c) => c.name === 'fill' && c.fill === 'DANGER');
      const emptyOutlines = calls.filter((c) => c.name === 'stroke' && c.stroke === 'DANGER');
      expect(fills).toHaveLength(lives);
      expect(emptyOutlines).toHaveLength(START_LIVES - lives);
      // Every heart has a dark outline under it.
      expect(calls.filter((c) => c.name === 'stroke' && c.stroke === 'OUTLINE')).toHaveLength(START_LIVES);
    }
  });

  it('puts the score at the top right in the 26 px display font over a 6 px dark outline, with a thin speed bar under it', () => {
    const { surface, calls } = recorder();
    paintHud(surface, W, state({ score: 120, speed: 7 }), palette);
    const outline = calls.find((c) => c.name === 'strokeText') as Call;
    const text = calls.find((c) => c.name === 'fillText') as Call;
    expect(text.args[0]).toBe('Score: 120');
    expect(text.args[1]).toBeGreaterThan(W * 0.8);
    expect(outline.width).toBe(HUD_OUTLINE_PX);
    expect(outline.stroke).toBe('OUTLINE');
    expect(calls.indexOf(outline)).toBeLessThan(calls.indexOf(text));
    const bars = calls.filter((c) => c.name === 'fillRect');
    expect(bars).toHaveLength(2);
    expect(bars[1]?.args[2]).toBeCloseTo((bars[0]?.args[2] as number) * (7 / 14), 9);
    expect(bars[0]?.args[3]).toBeLessThanOrEqual(8);
  });

  it('uses the display font at 26 px for the score', () => {
    const fonts: string[] = [];
    const { surface } = recorder();
    const spy = new Proxy(surface, { set: (t, n: string, v) => (n === 'font' && fonts.push(v as string), ((t as unknown as Record<string, unknown>)[n] = v), true) });
    paintHud(spy, W, state(), palette);
    expect(fonts).toContain(`800 ${HUD_FONT_PX}px Display`);
  });

  it('is drawn above the shake: no translate is in force when the score is written', () => {
    const { surface, calls } = recorder();
    paintRun(surface, W, H, state(), assets, palette, view({ effect: { shakeX: 5, shakeY: 2, flash: 0.2 } }));
    const translate = calls.findIndex((c) => c.name === 'translate');
    const score = calls.findIndex((c) => c.name === 'fillText' && c.args[0] === 'Score: 0');
    const restoreAfterShake = calls.findIndex((c, i) => i > translate && c.name === 'restore' && calls.slice(translate, i).filter((x) => x.name === 'save').length === calls.slice(translate, i).filter((x) => x.name === 'restore').length);
    expect(score).toBeGreaterThan(restoreAfterShake);
  });
});

describe('the "Ready... Go" countdown on the road', () => {
  it('shows "Ready..." then "Go!" in the first READY_S seconds of a run, and nothing after', () => {
    expect(countdownWord(state({ elapsed: 0 }))).toBe('Ready...');
    expect(countdownWord(state({ elapsed: READY_S - 1.5 }))).toBe('Ready...');
    expect(countdownWord(state({ elapsed: READY_S - 0.5 }))).toBe('Go!');
    expect(countdownWord(state({ elapsed: READY_S }))).toBeNull();
    const { surface, calls } = recorder();
    paintOverlay(surface, W, H, state({ elapsed: 0.5 }), palette, 'running');
    expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual(['Ready...']);
    // No dim layer during the countdown: the road stays in full view.
    expect(calls.filter((c) => c.name === 'fillRect')).toHaveLength(0);
  });
});

describe('overlays (T23, Req 7.7, 7.9)', () => {
  it('before the run: a dim layer of alpha 0.62 with the title and the hint', () => {
    const { surface, calls } = recorder();
    paintOverlay(surface, W, H, state(), palette, 'before');
    const dim = calls.find((c) => c.name === 'fillRect') as Call;
    expect(dim.alpha).toBe(OVERLAY_ALPHA);
    expect(dim.args).toEqual([0, 0, W, H]);
    expect(calls.filter((c) => c.name === 'fillText').map((c) => c.args[0])).toEqual([PRE_RUN_TITLE, PRE_RUN_HINT]);
  });

  it('after the run: "Caught!" at no lives, "You made it!" otherwise, with the score', () => {
    expect(overlayLines('after', state({ lives: 0, score: 40 }))).toEqual([CAUGHT_TITLE, 'Score: 40']);
    expect(overlayLines('after', state({ lives: 2, score: 90 }))).toEqual([MADE_IT_TITLE, 'Score: 90']);
    expect(overlayLines('running', state())).toEqual([]);
    const { surface, calls } = recorder();
    paintOverlay(surface, W, H, state(), palette, 'running');
    expect(calls).toHaveLength(0);
  });

  it('keeps the words on the canvas at rest to 25 or fewer', () => {
    const words = (t: string): number => t.split(/\s+/).filter(Boolean).length;
    for (const phase of ['before', 'running', 'after'] as OverlayPhase[]) {
      for (const lives of [0, 3]) {
        const { surface, calls } = recorder();
        paintRun(surface, W, H, state({ lives, score: 9999 }), assets, palette, view({ phase, guide: 'glowing' }));
        const total = calls.filter((c) => c.name === 'fillText').reduce((n, c) => n + words(String(c.args[0])), 0);
        expect(total, phase).toBeLessThanOrEqual(25);
      }
    }
  });
});

describe('reduced motion in the painter (T24, Req 8.1, 8.3, 8.4)', () => {
  const rows: Row[] = [{ id: 1, z: 4, cells: ['monster', 'empty', 'treasure'] }];
  it('has no rotate, no sparks and no shake translate; frames at other times and distances draw the same calls', () => {
    const sparks = fxAt([spawnGrab(1, 0, 0)], 100, W, H, true).sparks;
    const a = recorder();
    paintRun(a.surface, W, H, state({ rows, distance: 3, lane: 1 }), assets, palette, view({ reducedMotion: true, timeS: 1.3, visualLane: 0.4, sparks }));
    expect(a.calls.some((c) => c.name === 'rotate')).toBe(false);
    expect(a.calls.some((c) => c.name === 'arc')).toBe(false);
    expect(a.calls.some((c) => c.name === 'translate')).toBe(false);
    const b = recorder();
    paintRun(b.surface, W, H, state({ rows, distance: 57.25, lane: 1 }), assets, palette, view({ reducedMotion: true, timeS: 9.9, visualLane: 0.4 }));
    expect(JSON.stringify(b.calls)).toBe(JSON.stringify(a.calls));
  });

  it('with motion allowed the monster sways (a rotate) and different times differ', () => {
    const a = recorder();
    paintRun(a.surface, W, H, state({ rows }), assets, palette, view({ timeS: 0.4 }));
    expect(a.calls.some((c) => c.name === 'rotate')).toBe(true);
    const b = recorder();
    paintRun(b.surface, W, H, state({ rows }), assets, palette, view({ timeS: 0.9 }));
    expect(JSON.stringify(b.calls)).not.toBe(JSON.stringify(a.calls));
  });

  it('shows the hero steadily dimmer, not blinking, while it cannot lose a life under reduced motion', () => {
    const alphaAt = (timeS: number, reducedMotion: boolean): number => {
      const { surface, calls } = recorder();
      paintRun(surface, W, H, state({ invulnerableFor: 0.4 }), assets, palette, view({ reducedMotion, timeS }));
      return (calls.find((c) => c.name === 'drawImage' && c.args[0] === assets.hero) as Call).alpha;
    };
    expect(alphaAt(0.1, true)).toBe(alphaAt(0.35, true));
    expect(alphaAt(0.1, true)).toBeLessThan(1);
    expect(alphaAt(0.1, false)).not.toBe(alphaAt(0.35, false));
  });
});
