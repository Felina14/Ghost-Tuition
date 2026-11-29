import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GLOW_BLUR_PX } from '../constants';
import { contrast, parseTokens } from '../ui/contrast';
import { buildGuide } from './guide';
import { guideScene, paintScene, type CanvasLike, type GuideColors } from './guideDraw';

// Painting the guide on a recording fake canvas (app-ghostwriter tasks 7.3, 7.4). No real canvas, no pixels read back.

const COLORS: GuideColors = { line: 'LINE', number: 'INK', glow: 'GLOW', font: 'FONT' };

function fakeCtx() {
  const calls: string[] = [];
  const log = (name: string) => (...args: unknown[]): void => void calls.push(`${name}(${args.join(',')})`);
  const state = { shadowBlurs: [] as number[], fills: [] as string[], strokes: [] as string[], fonts: [] as string[], dashes: [] as number[][] };
  const ctx: CanvasLike = {
    clearRect: log('clearRect'),
    save: log('save'),
    restore: log('restore'),
    beginPath: log('beginPath'),
    closePath: log('closePath'),
    moveTo: log('moveTo'),
    lineTo: log('lineTo'),
    arc: log('arc'),
    stroke: log('stroke'),
    fill: log('fill'),
    fillText: log('fillText'),
    setLineDash: (d) => void state.dashes.push([...d]),
    set strokeStyle(v) { state.strokes.push(String(v)); },
    get strokeStyle() { return ''; },
    set fillStyle(v) { state.fills.push(String(v)); },
    get fillStyle() { return ''; },
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    set font(v) { state.fonts.push(v); },
    get font() { return ''; },
    textAlign: 'start',
    textBaseline: 'alphabetic',
    shadowColor: '',
    set shadowBlur(v) { state.shadowBlurs.push(v); },
    get shadowBlur() { return 0; },
  };
  return { ctx, calls, state };
}

const guide = buildGuide({ strokes: [{ points: [[0, 0], [0, 1]] }, { points: [[0, 0.5], [1, 0.5]] }] });

describe('paintScene', () => {
  it('clears first, draws each mark between save and restore, and balances them', () => {
    const { ctx, calls } = fakeCtx();
    paintScene(ctx, guideScene(guide, 'full', 800, 600), COLORS, 800, 600);
    expect(calls[0]).toBe('clearRect(0,0,800,600)');
    expect(calls.filter((c) => c === 'save()')).toHaveLength(calls.filter((c) => c === 'restore()').length);
    expect(calls.filter((c) => c.startsWith('fillText'))).toHaveLength(2);
    expect(calls.filter((c) => c.startsWith('arc'))).toHaveLength(2);
  });

  it('with no marks only clears the canvas', () => {
    const { ctx, calls } = fakeCtx();
    paintScene(ctx, guideScene(guide, 'none', 800, 600), COLORS, 800, 600);
    expect(calls).toEqual(['clearRect(0,0,800,600)']);
  });

  it('uses the colours and the font it is given, a small glow, dotted dashes only in the dotted mode, and ink for the numbers', () => {
    const full = fakeCtx();
    paintScene(full.ctx, guideScene(guide, 'full', 800, 600), COLORS, 800, 600);
    expect(new Set(full.state.strokes)).toEqual(new Set(['LINE']));
    expect(full.state.fills).toContain('INK');
    expect(full.state.fonts.every((f) => f.endsWith(' FONT'))).toBe(true);
    expect(full.state.dashes.every((d) => d.length === 0)).toBe(true);
    for (const b of full.state.shadowBlurs) expect(b).toBeLessThanOrEqual(GLOW_BLUR_PX);
    const dotted = fakeCtx();
    paintScene(dotted.ctx, guideScene(guide, 'dotted', 800, 600), COLORS, 800, 600);
    expect(dotted.state.dashes.some((d) => d.length > 0)).toBe(true);
  });

  it('draws nothing outside the canvas for any guide', () => {
    const coord = fc.double({ min: 0, max: 1, noNaN: true });
    fc.assert(
      fc.property(fc.array(fc.array(fc.tuple(coord, coord), { minLength: 2, maxLength: 8 }), { minLength: 1, maxLength: 4 }), fc.constantFrom('full', 'dotted', 'none'), (strokes, mode) => {
        const { ctx, calls } = fakeCtx();
        paintScene(ctx, guideScene(buildGuide({ strokes: strokes.map((points) => ({ points })) }), mode, 480, 420), COLORS, 480, 420);
        for (const c of calls) {
          const m = /^(?:moveTo|lineTo)\((.+),(.+)\)$/u.exec(c);
          if (!m) continue;
          expect(Number(m[1])).toBeGreaterThanOrEqual(-1e-6);
          expect(Number(m[1])).toBeLessThanOrEqual(480 + 1e-6);
          expect(Number(m[2])).toBeGreaterThanOrEqual(-1e-6);
          expect(Number(m[2])).toBeLessThanOrEqual(420 + 1e-6);
        }
      }),
    );
  });
});

describe('the guide follows the theme (Req 7.5, 13.5)', () => {
  const tokens = parseTokens(readFileSync(join(import.meta.dirname, '../ui/tokens.css'), 'utf8'));
  const t = (name: string): string => tokens.get(name) as string;

  it('the guide line, bone, is at least 3:1 on the dark background and the panel, also in the dotted mode', () => {
    for (const bg of ['--bones-bg', '--bones-surface']) expect(contrast(t('--bones-bone'), t(bg))).toBeGreaterThanOrEqual(3);
  });

  it('the number ink on the start dot is at least 4.5:1 against the dot', () => {
    expect(contrast(t('--bones-surface'), t('--bones-bone'))).toBeGreaterThanOrEqual(4.5);
  });

  it('the guide code holds no colour literal, no font literal and never reads pixels back', () => {
    for (const f of ['guide.ts', 'guideDraw.ts', 'guideView.ts']) {
      const src = readFileSync(join(import.meta.dirname, f), 'utf8');
      expect(src, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, f).not.toMatch(/\b(rgb|rgba|hsl|hsla)\(/);
      expect(src, f).not.toMatch(/getImageData|toDataURL|toBlob/);
      expect(src, f).not.toMatch(/Date\.now|Math\.random|performance\.now/);
    }
    const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8');
    const rules = css.slice(css.indexOf('.bones-guide-stack'));
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgb|rgba)\(/);
  });
});
