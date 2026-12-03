// A fake 2D canvas context that records what is drawn, so board drawing is tested in Node with no browser (screens-look).
import type { Draw2D } from '../../apps/abacus/board/draw';

export interface FillRecord {
  /** The path points at the moment of `fill()`. */
  readonly points: readonly { x: number; y: number }[];
  /** The colour stops of the gradient used as fill style, or null when the fill style was plain text. */
  readonly stops: readonly string[] | null;
  readonly fillStyle: string;
  readonly shadowBlur: number;
  readonly shadowColor: string;
  readonly alpha: number;
}

export interface FakeCanvas {
  readonly ctx: Draw2D;
  readonly fills: FillRecord[];
  readonly texts: { text: string; fillStyle: string }[];
  readonly strokes: { strokeStyle: string; lineWidth: number; dash: number[] }[];
  readonly calls: string[];
  /** Every linear gradient made: its two end points and its colour stops. */
  readonly gradients: { x0: number; y0: number; x1: number; y1: number; stops: string[] }[];
  readonly maxBlur: () => number;
}

export function fakeCanvas(): FakeCanvas {
  const fills: FillRecord[] = [];
  const texts: { text: string; fillStyle: string }[] = [];
  const strokes: { strokeStyle: string; lineWidth: number; dash: number[] }[] = [];
  const calls: string[] = [];
  const gradients: { x0: number; y0: number; x1: number; y1: number; stops: string[] }[] = [];
  let path: { x: number; y: number }[] = [];
  let dash: number[] = [];
  let blurMax = 0;
  const stack: { alpha: number; blur: number }[] = [];
  const state = { fillStyle: '' as unknown, strokeStyle: '' as unknown, lineWidth: 1, shadowBlur: 0, shadowColor: '', globalAlpha: 1, font: '', textAlign: '', textBaseline: '' };
  const describe = (v: unknown): { name: string; stops: string[] | null } => (typeof v === 'string' ? { name: v, stops: null } : { name: 'gradient', stops: (v as { stops: string[] }).stops });
  const ctx: Draw2D = {
    get fillStyle() { return state.fillStyle; }, set fillStyle(v) { state.fillStyle = v; },
    get strokeStyle() { return state.strokeStyle; }, set strokeStyle(v) { state.strokeStyle = v; },
    get lineWidth() { return state.lineWidth; }, set lineWidth(v) { state.lineWidth = v; },
    get shadowBlur() { return state.shadowBlur; }, set shadowBlur(v) { state.shadowBlur = v; blurMax = Math.max(blurMax, v); },
    get shadowColor() { return state.shadowColor; }, set shadowColor(v) { state.shadowColor = v; },
    get globalAlpha() { return state.globalAlpha; }, set globalAlpha(v) { state.globalAlpha = v; },
    get font() { return state.font; }, set font(v) { state.font = v; },
    get textAlign() { return state.textAlign; }, set textAlign(v) { state.textAlign = v; },
    get textBaseline() { return state.textBaseline; }, set textBaseline(v) { state.textBaseline = v; },
    save: () => void stack.push({ alpha: state.globalAlpha, blur: state.shadowBlur }),
    restore: () => {
      const s = stack.pop();
      if (s) { state.globalAlpha = s.alpha; state.shadowBlur = s.blur; }
    },
    clearRect: () => void calls.push('clearRect'),
    beginPath: () => { path = []; },
    moveTo: (x, y) => void path.push({ x, y }),
    lineTo: (x, y) => void path.push({ x, y }),
    arcTo: (_a, _b, x, y) => void path.push({ x, y }),
    arc: (x, y) => void path.push({ x, y }),
    ellipse: (x, y) => void path.push({ x, y }),
    closePath: () => undefined,
    fill: () => {
      const d = describe(state.fillStyle);
      fills.push({ points: [...path], stops: d.stops, fillStyle: d.name, shadowBlur: state.shadowBlur, shadowColor: state.shadowColor, alpha: state.globalAlpha });
    },
    stroke: () => void strokes.push({ strokeStyle: String(state.strokeStyle), lineWidth: state.lineWidth, dash: [...dash] }),
    clip: () => undefined,
    fillRect: () => void calls.push('fillRect'),
    fillText: (text) => void texts.push({ text, fillStyle: String(state.fillStyle) }),
    setLineDash: (d) => { dash = d; },
    setTransform: () => void calls.push('setTransform'),
    createLinearGradient: (x0, y0, x1, y1) => {
      const g = { x0, y0, x1, y1, stops: [] as string[], addColorStop(_o: number, c: string) { g.stops.push(c); } };
      gradients.push(g);
      return g;
    },
  };
  return { ctx, fills, texts, strokes, calls, gradients, maxBlur: () => blurMax };
}
