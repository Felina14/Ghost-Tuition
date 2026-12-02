import type { DrawSurface } from '../../../skeleton/index';

/** A gradient stub that keeps its colour stops. */
export interface FakeGradient {
  readonly kind: 'gradient';
  readonly args: readonly number[];
  readonly stops: [number, string][];
  addColorStop(at: number, color: string): void;
}

/** One recorded drawing call with the drawing state in force at that moment. */
export interface Call {
  readonly name: string;
  readonly args: unknown[];
  readonly alpha: number;
  readonly blur: number;
  readonly width: number;
  readonly fill: unknown;
  readonly stroke: unknown;
}

const TRACKED = ['globalAlpha', 'shadowBlur', 'lineWidth', 'fillStyle', 'strokeStyle'] as const;

/** A recording drawing surface: keeps every call, and honours save and restore for the tracked state, so assertions see what a real canvas would. */
export function recorder(): { surface: DrawSurface; calls: Call[] } {
  const calls: Call[] = [];
  let state: Record<string, unknown> = { globalAlpha: 1, shadowBlur: 0, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000' };
  const stack: Record<string, unknown>[] = [];
  const log = (name: string, args: unknown[]): void => {
    calls.push({ name, args, alpha: state['globalAlpha'] as number, blur: state['shadowBlur'] as number, width: state['lineWidth'] as number, fill: state['fillStyle'], stroke: state['strokeStyle'] });
  };
  const surface = new Proxy(
    {},
    {
      get: (_t, name: string) => {
        if ((TRACKED as readonly string[]).includes(name) || name in state) return state[name];
        if (name === 'save') return () => (log(name, []), void stack.push({ ...state }));
        if (name === 'restore') return () => (log(name, []), void (state = stack.pop() ?? state));
        if (name === 'createLinearGradient') {
          return (...args: number[]) => {
            log(name, args);
            const g: FakeGradient = { kind: 'gradient', args, stops: [], addColorStop: (at, color) => void g.stops.push([at, color]) };
            return g;
          };
        }
        return (...args: unknown[]) => void log(name, args);
      },
      set: (_t, name: string, v) => ((state[name] = v), true),
    },
  ) as unknown as DrawSurface;
  return { surface, calls };
}

export const bmp = (w: number, h: number): ImageBitmap => ({ width: w, height: h, close: () => undefined }) as unknown as ImageBitmap;
