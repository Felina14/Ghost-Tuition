import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrowFor } from '../draw/arrow';
import { ARROW_FAINT_ALPHA, ARROW_GLOW_BLUR, ARROW_HEIGHT_FRACTION, ARROW_LABEL, ARROW_Z } from '../draw/constants';
import { paintRun } from '../draw/render';
import type { RunAssets, RunView } from '../draw/render';
import { NO_EFFECT } from '../draw/effects';
import type { GuideKind } from '../game/levels';
import { bmp, recorder } from './recorder';
import type { Call } from './recorder';
import { messagesFor } from '../draw/live';
import { horizonY, laneX } from '../draw/road';
import { RUN_LEVELS, guideOf } from '../game/levels';
import { READY_S } from '../game/constants';
import { safeLane } from '../game/spawn';
import { newRun } from '../game/step';
import type { Cell, Row, RunLevel, RunState } from '../game/types';

const assets: RunAssets = { photo: null, hero: bmp(100, 200), monster: bmp(150, 100), treasure: bmp(60, 60) };
const palette = { bg: '#0d0b1e', line: 'LINE', flash: 'FLASH', arrow: 'ARROW', edge: 'EDGE', shadow: 'SHADOW', groundFar: 'GF', groundNear: 'GN', roadFar: 'RF', roadNear: 'RN', danger: 'DANGER', hudOutline: 'OUTLINE' };
const view = (guide: GuideKind): RunView => ({ effect: NO_EFFECT, guide, visualLane: 0, timeS: 0, reducedMotion: true, phase: 'running', sparks: [], pops: [], hud: false });
const W = 640;
const H = 400;
const stateWith = (rows: readonly Row[], level: RunLevel): RunState => ({ ...newRun(1, level), elapsed: READY_S, rows });
const cellArb = fc.constantFrom<Cell>('empty', 'monster', 'treasure');
const rowArb = fc.tuple(cellArb, cellArb, cellArb).filter(([a, b, c]) => !(a === 'monster' && b === 'monster' && c === 'monster')).map(([a, b, c]): Row => ({ id: 0, z: 6, cells: [a, b, c] }));

describe('the arrow cue (R16, T17, Req 5.3, 5.8, 6.6)', () => {
  it('T17: is larger than before (0.24 of the height), on the road, and sits under the monster size', () => {
    expect(ARROW_HEIGHT_FRACTION).toBeGreaterThan(0.16);
    expect(ARROW_HEIGHT_FRACTION).toBeLessThan(0.42);
    const r = recorder();
    paintRun(r.surface, W, H, stateWith([{ id: 0, z: 6, cells: ['monster', 'empty', 'empty'] }], 'L1'), assets, palette, view('glowing'));
    const text = r.calls.find((c) => c.name === 'fillText') as Call;
    const lines = r.calls.filter((c) => c.name === 'lineTo');
    expect(lines.length).toBeGreaterThan(7);
    expect(text.args[2] as number).toBeLessThan(H);
    expect(text.args[2] as number).toBeGreaterThan(horizonY(H));
  });

  it('is for the safe lane of the next row, glowing at L1 and faint at L2', () => {
    const row: Row = { id: 3, z: 5, cells: ['monster', 'treasure', 'empty'] };
    const near: Row = { id: 4, z: 9, cells: ['empty', 'empty', 'empty'] };
    expect(arrowFor('glowing', stateWith([near, row], 'L1'))).toEqual({ lane: safeLane(row), glow: true, alpha: 1, label: 'Safe lane' });
    expect(arrowFor('faint', stateWith([row], 'L2'))).toEqual({ lane: safeLane(row), glow: false, alpha: ARROW_FAINT_ALPHA, label: 'Safe lane' });
  });

  it('is nothing with the guide `none`, or when no row is coming', () => {
    expect(arrowFor('none', stateWith([{ id: 0, z: 5, cells: ['empty', 'empty', 'empty'] }], 'L3'))).toBeNull();
    expect(arrowFor('glowing', stateWith([], 'L1'))).toBeNull();
  });

  it('L1 and L2 draw an arrow on the safe lane with the words "Safe lane"; L3 and L4 draw none (property over rows)', () => {
    fc.assert(
      fc.property(rowArb, fc.constantFrom(...RUN_LEVELS), (row, level) => {
        const state = stateWith([row], level);
        const withGuide = recorder();
        paintRun(withGuide.surface, W, H, state, assets, palette, view(guideOf(level)));
        const without = recorder();
        paintRun(without.surface, W, H, state, assets, palette, view('none'));
        const words = withGuide.calls.filter((c) => c.name === 'fillText');
        if (level === 'L1' || level === 'L2') {
          expect(words).toHaveLength(1);
          expect(words[0]?.args[0]).toBe(ARROW_LABEL);
          expect(words[0]?.args[1]).toBeCloseTo(laneX(safeLane(row), ARROW_Z, W), 9);
          expect(messagesFor({ ...state, rows: [] }, [], state, true).join(' ')).toContain('Safe lane');
          expect(withGuide.calls.length).toBeGreaterThan(without.calls.length);
        } else {
          // Not dimmed, not hidden: nothing is drawn at all, so the calls are exactly those of a run with no guide.
          expect(words).toHaveLength(0);
          expect(JSON.stringify(withGuide.calls)).toBe(JSON.stringify(without.calls));
        }
      }),
    );
  });

  it('is glowing at L1 (a glow and a thick outline, full opacity) and faint at L2 (no glow, see-through)', () => {
    const state = stateWith([{ id: 0, z: 6, cells: ['monster', 'empty', 'empty'] }], 'L1');
    const l1 = recorder();
    paintRun(l1.surface, W, H, state, assets, palette, view('glowing'));
    const l2 = recorder();
    paintRun(l2.surface, W, H, { ...state, level: 'L2' }, assets, palette, view('faint'));
    const arrowFill = (r: ReturnType<typeof recorder>): Call => {
      const text = r.calls.findIndex((c) => c.name === 'fillText');
      return r.calls.slice(0, text).filter((c) => c.name === 'fill').at(-1) as Call;
    };
    expect(arrowFill(l1).blur).toBe(ARROW_GLOW_BLUR);
    expect(arrowFill(l1).alpha).toBe(1);
    expect(arrowFill(l2).blur).toBe(0);
    expect(arrowFill(l2).alpha).toBe(ARROW_FAINT_ALPHA);
    expect(arrowFill(l1).width).toBeGreaterThan(arrowFill(l2).width);
  });

  it('is a shape (a closed path) with words, so it never depends on colour alone', () => {
    const r = recorder();
    paintRun(r.surface, W, H, stateWith([{ id: 0, z: 6, cells: ['empty', 'monster', 'empty'] }], 'L1'), assets, palette, view('glowing'));
    const names = r.calls.map((c) => c.name);
    expect(names.lastIndexOf('closePath')).toBeGreaterThan(-1);
    expect(names).toContain('fillText');
  });

  it('keeps the draw state paired (save and restore) with the arrow on', () => {
    const r = recorder();
    paintRun(r.surface, W, H, stateWith([{ id: 0, z: 6, cells: ['empty', 'monster', 'empty'] }], 'L1'), assets, palette, view('glowing'));
    expect(r.calls.filter((c) => c.name === 'save')).toHaveLength(r.calls.filter((c) => c.name === 'restore').length);
  });
});
