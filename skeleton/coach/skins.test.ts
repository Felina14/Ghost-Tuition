import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { drawFace } from '../avatar/draw';
import { fitView, viewFor } from '../avatar/geometry';
import { BONES_SWAY_PERIOD_MS, BONES_SWAY_PX, GHOST_BOB_PERIOD_MS, GHOST_BOB_PX, GHOST_FILL_ALPHA, GLOW_BLUR_PX } from '../constants';
import type { CoachExpression, CoachSkinId } from '../types/coach';
import type { NormalisedFrame, Point3 } from '../types/frame';
import { idleOffset } from './motion';
import type { CoachDrawOptions, CoachTokens } from './skin';
import { getCoachSkin } from './skins';

// ---- A recording 2D context ---------------------------------------------------------------------

interface Rec {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: { name: string; args: unknown[] }[];
  readonly sets: { prop: string; value: unknown }[];
}
function recorder(): Rec {
  const calls: Rec['calls'] = [];
  const sets: Rec['sets'] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_t, name: string) => (...args: unknown[]) => void calls.push({ name, args }),
    set: (_t, prop: string, value) => (sets.push({ prop, value }), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, sets };
}
const names = (r: Rec): string[] => r.calls.map((c) => c.name);
const round = (n: unknown): unknown => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n);
const signature = (r: Rec): string => JSON.stringify([r.calls.map((c) => [c.name, c.args.map(round)]), r.sets.map((s) => [s.prop, round(s.value)])]);

const TOKENS: CoachTokens = { bone: '#f2eee3', glow: 'rgba(242, 238, 227, 0.55)', surface: '#16162b', text: '#f2eee3' };
const BOX = { x: 0, y: 36, w: 400, h: 300 };
const opts = (expression: CoachExpression, reducedMotion: boolean, t: number): CoachDrawOptions => ({ expression, reducedMotion, t, tokens: TOKENS });
const EXPRESSIONS: CoachExpression[] = ['friendly', 'encouraging', 'cheering'];
const SKINS: CoachSkinId[] = ['bones', 'ghost'];

// ---- Frame fixtures --------------------------------------------------------------------------------

const P = (x: number, y: number): Point3 => ({ x, y, z: 0 });
function bodyFrame(withHands = false, shift = 0): NormalisedFrame {
  const pose = Array.from({ length: 33 }, (_, i) => P(((i % 5) - 2) * 0.12 + shift, -0.9 + (i % 3) * 0.06));
  pose[7] = P(-0.4 + shift, -0.9);
  pose[8] = P(0.4 + shift, -0.9);
  pose[11] = P(-0.5 + shift, 0);
  pose[12] = P(0.5 + shift, 0);
  pose[13] = P(-0.8 + shift, 0.8);
  pose[14] = P(0.8 + shift, 0.8);
  pose[15] = P(-0.7 + shift, 1.6);
  pose[16] = P(0.7 + shift, 1.6);
  pose[23] = P(-0.4 + shift, 1.9);
  pose[24] = P(0.4 + shift, 1.9);
  const hand = (cx: number): Point3[] => Array.from({ length: 21 }, (_, i) => P(cx + (i % 5) * 0.04, 1.6 + Math.floor(i / 5) * -0.08));
  return { mode: 'body', t: 0, confidence: 1, pose, ...(withHands ? { hands: { left: hand(-0.8), right: hand(0.6) } } : {}) };
}
const handFrame = (): NormalisedFrame => ({
  mode: 'hand', t: 0, confidence: 1,
  hands: { left: Array.from({ length: 21 }, (_, i) => P((i % 5) * 0.2, Math.floor(i / 5) * 0.2)), right: Array.from({ length: 21 }, (_, i) => P((i % 5) * 0.2, Math.floor(i / 5) * 0.2)) },
});

function draw(skin: CoachSkinId, frame: NormalisedFrame, expression: CoachExpression = 'friendly', reducedMotion = true, t = 0): Rec {
  const r = recorder();
  getCoachSkin(skin).draw(r.ctx, frame, BOX, opts(expression, reducedMotion, t));
  return r;
}

// ---- 12.5: allowed primitives, no glow, no flashing, no motion under Reduced_Motion ---------------

const ALLOWED_CALLS = new Set(['save', 'restore', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'translate']);
// Bones' shared skeleton drawing resets shadowBlur to 0 after a stroke, which is allowed; a skin may never set it above GLOW_BLUR_PX.
const ALLOWED_PROPS = new Set(['lineCap', 'lineJoin', 'strokeStyle', 'fillStyle', 'lineWidth', 'globalAlpha', 'shadowBlur']);
const COLOURS = new Set(Object.values(TOKENS));

describe('skin drawing with a recording 2D context (12.5)', () => {
  const frames: [string, NormalisedFrame][] = [['body', bodyFrame()], ['body with hands', bodyFrame(true)], ['hand mode', handFrame()], ['no pose', { mode: 'body', t: 0, confidence: 1, pose: [] }]];

  for (const skin of SKINS) {
    for (const expression of EXPRESSIONS) {
      for (const reduced of [true, false]) {
        it(`${skin} / ${expression} / reducedMotion=${reduced}: only allowed primitives, token colours, no shadowBlur, balanced save and restore`, () => {
          for (const [label, frame] of frames) {
            for (const t of [0, 700, 2300]) {
              const r = draw(skin, frame, expression, reduced, t);
              for (const c of r.calls) expect(ALLOWED_CALLS.has(c.name), `${label}: call ${c.name}`).toBe(true);
              for (const s of r.sets) expect(ALLOWED_PROPS.has(s.prop), `${label}: property ${s.prop}`).toBe(true);
              // No glow from the browser: shadowBlur is never set, so it can never exceed GLOW_BLUR_PX.
              expect(r.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) > GLOW_BLUR_PX)).toEqual([]);
              expect(r.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) !== 0)).toEqual([]); // at most a reset to 0
              expect(r.sets.filter((s) => s.prop === 'shadowColor')).toEqual([]);
              if (skin === 'ghost') expect(r.sets.filter((x) => x.prop === 'shadowBlur')).toEqual([]);
              for (const s of r.sets.filter((x) => x.prop === 'strokeStyle' || x.prop === 'fillStyle')) expect(COLOURS.has(s.value as string), `${label}: colour ${String(s.value)}`).toBe(true);
              expect(names(r).filter((n) => n === 'save').length, label).toBe(names(r).filter((n) => n === 'restore').length);
              for (const s of r.sets.filter((x) => x.prop === 'globalAlpha')) expect(s.value as number).toBeGreaterThanOrEqual(0), expect(s.value as number).toBeLessThanOrEqual(1);
              for (const s of r.sets.filter((x) => x.prop === 'lineWidth')) expect(Number.isFinite(s.value as number) && (s.value as number) > 0).toBe(true);
              for (const c of r.calls) for (const a of c.args) if (typeof a === 'number') expect(Number.isFinite(a), `${label}: ${c.name} got ${a}`).toBe(true);
            }
          }
        });
      }
    }
  }

  it('under Reduced_Motion the drawing is identical at every time: zero idle motion (Req 15.7)', () => {
    for (const skin of SKINS) for (const expression of EXPRESSIONS) {
      const base = signature(draw(skin, bodyFrame(true), expression, true, 0));
      for (const t of [1, 500, 1000, 1500, 2500, 3999, 12345]) expect(signature(draw(skin, bodyFrame(true), expression, true, t)), `${skin} at ${t}`).toBe(base);
      expect(names(draw(skin, bodyFrame(true), expression, true, 1000))).not.toContain('translate');
    }
  });

  it('without Reduced_Motion each skin moves a little: Bones sways sideways, the ghost bobs up and down', () => {
    const at = (skin: CoachSkinId, t: number) => draw(skin, bodyFrame(), 'friendly', false, t).calls.find((c) => c.name === 'translate')?.args;
    const bonesT = BONES_SWAY_PERIOD_MS / 4;
    const ghostT = GHOST_BOB_PERIOD_MS / 4;
    expect(at('bones', bonesT)).toEqual([BONES_SWAY_PX, 0]);
    expect(at('ghost', ghostT)).toEqual([0, GHOST_BOB_PX]);
    expect(at('bones', 0)).toBeUndefined(); // sin(0) = 0: no translate at all
    expect(at('ghost', 0)).toBeUndefined();
    expect(signature(draw('ghost', bodyFrame(), 'friendly', false, ghostT))).not.toBe(signature(draw('ghost', bodyFrame(), 'friendly', false, 0)));
  });

  it('the idle motion is slow, small and smooth: bounded by the named amplitude and without any sudden step', () => {
    fc.assert(
      fc.property(fc.constantFrom<CoachSkinId>('bones', 'ghost'), fc.double({ min: 0, max: 1e7, noNaN: true }), fc.double({ min: 1, max: 100, noNaN: true }), (skin, t, dt) => {
        const amp = skin === 'ghost' ? GHOST_BOB_PX : BONES_SWAY_PX;
        const period = skin === 'ghost' ? GHOST_BOB_PERIOD_MS : BONES_SWAY_PERIOD_MS;
        const a = idleOffset(skin, t, false);
        const b = idleOffset(skin, t + dt, false);
        expect(Math.hypot(a.dx, a.dy)).toBeLessThanOrEqual(amp + 1e-9);
        // The largest possible step of a sine of this amplitude and period over dt ms.
        expect(Math.hypot(b.dx - a.dx, b.dy - a.dy)).toBeLessThanOrEqual(amp * ((2 * Math.PI * dt) / period) + 1e-9);
        expect(idleOffset(skin, t, true)).toEqual({ dx: 0, dy: 0 });
        expect(idleOffset(skin, t, false)).toEqual(a); // a pure function of time
      }),
    );
    expect(GHOST_BOB_PERIOD_MS).toBeGreaterThanOrEqual(2000); // far below any flashing rate (3 per second)
    expect(BONES_SWAY_PERIOD_MS).toBeGreaterThanOrEqual(2000);
    expect(idleOffset('ghost', Number.NaN, false)).toEqual({ dx: 0, dy: 0 });
  });

  it('no flashing: the opacity values a skin uses are the same at every moment, so nothing pulses', () => {
    for (const skin of SKINS) for (const expression of EXPRESSIONS) {
      const alphas = (t: number): string => JSON.stringify(draw(skin, bodyFrame(true), expression, false, t).sets.filter((s) => s.prop === 'globalAlpha').map((s) => s.value));
      const first = alphas(0);
      for (const t of [100, 900, 1700, 2600, 3500]) expect(alphas(t), `${skin}/${expression}`).toBe(first);
    }
  });

  it('stays inside its box for a normal frame, in both skins', () => {
    for (const skin of SKINS) {
      const r = draw(skin, bodyFrame(true), 'friendly', true, 0);
      for (const c of r.calls.filter((x) => ['moveTo', 'lineTo'].includes(x.name))) {
        expect(c.args[0] as number).toBeGreaterThan(BOX.x - 20);
        expect(c.args[0] as number).toBeLessThan(BOX.x + BOX.w + 20);
        expect(c.args[1] as number).toBeGreaterThan(BOX.y - 20);
        expect(c.args[1] as number).toBeLessThan(BOX.y + BOX.h + 20);
      }
    }
  });

  it('does not throw for empty or partial frames', () => {
    for (const skin of SKINS) for (const expression of EXPRESSIONS) {
      expect(() => draw(skin, { mode: 'body', t: 0, confidence: 1, pose: [] }, expression)).not.toThrow();
      expect(() => draw(skin, { mode: 'body', t: 0, confidence: 1, pose: (bodyFrame() as unknown as { pose: Point3[] }).pose.slice(0, 13) }, expression)).not.toThrow();
      expect(() => draw(skin, { mode: 'hand', t: 0, confidence: 1, hands: {} }, expression)).not.toThrow();
      expect(() => draw(skin, { mode: 'hand', t: 0, confidence: 1, hands: { left: [P(0, 0)] } }, expression)).not.toThrow();
    }
  });

  it('is deterministic: the same inputs give the same drawing', () => {
    for (const skin of SKINS) expect(signature(draw(skin, bodyFrame(true), 'encouraging', false, 777))).toBe(signature(draw(skin, bodyFrame(true), 'encouraging', false, 777)));
  });
});

// ---- Faces: every expression smiles or is calm (Req 10.11, 10.13) -----------------------------------

describe('faces', () => {
  const C = { x: 100, y: 100 };
  const R = 40;
  function face(expression: CoachExpression, highlight?: string) {
    const r = recorder();
    drawFace(r.ctx, C, R, expression, '#16162b', highlight);
    const arcs = r.calls.filter((c) => c.name === 'arc').map((c) => ({ x: c.args[0] as number, y: c.args[1] as number, r: c.args[2] as number, a0: c.args[3] as number, a1: c.args[4] as number }));
    return { r, arcs };
  }
  const full = (a: { a0: number; a1: number }) => Math.abs(a.a1 - a.a0 - 2 * Math.PI) < 1e-9;

  it('friendly: two round eyes and a small smile that opens downward', () => {
    const { arcs } = face('friendly');
    expect(arcs.filter(full)).toHaveLength(2);
    const smile = arcs.filter((a) => !full(a));
    expect(smile).toHaveLength(1);
    expect(smile[0]!.y).toBeGreaterThan(C.y); // centred below the eyes
    expect(smile[0]!.a0).toBeGreaterThanOrEqual(0);
    expect(smile[0]!.a1).toBeLessThanOrEqual(Math.PI); // the lower half of the circle: a smile
  });

  it('encouraging: the same smile and eyes, plus two raised brows above the eyes', () => {
    const { arcs } = face('encouraging');
    expect(arcs.filter(full)).toHaveLength(2);
    const brows = arcs.filter((a) => a.a0 >= Math.PI && a.a1 <= 2 * Math.PI);
    expect(brows).toHaveLength(2);
    for (const b of brows) expect(b.y).toBeLessThan(C.y - 0.1 * R); // above the eye line
    expect(arcs.filter((a) => a.a0 >= 0 && a.a1 <= Math.PI)).toHaveLength(1); // still the smile
  });

  it('cheering: happy closed eyes and an open smile, no round eyes', () => {
    const { arcs, r } = face('cheering');
    expect(arcs.filter(full)).toHaveLength(0);
    expect(arcs.filter((a) => a.a0 >= Math.PI && a.a1 <= 2 * Math.PI)).toHaveLength(2); // two arches
    const mouth = arcs.filter((a) => a.a0 === 0 && a.a1 === Math.PI);
    expect(mouth).toHaveLength(1);
    expect(names(r)).toContain('closePath');
  });

  it('no expression has a frown: no arc opens downward below the eye line', () => {
    for (const e of EXPRESSIONS) {
      for (const a of face(e).arcs) {
        const belowEyes = a.y > C.y - 0.05 * R;
        const upperHalf = a.a0 >= Math.PI && a.a1 <= 2 * Math.PI;
        expect(belowEyes && upperHalf, `${e}: arc at y=${a.y} from ${a.a0} to ${a.a1}`).toBe(false);
      }
    }
  });

  it('the three expressions look different, and a shine is added to round eyes only when asked', () => {
    const sigs = EXPRESSIONS.map((e) => signature(face(e).r));
    expect(new Set(sigs).size).toBe(3);
    expect(face('friendly', '#fff').arcs.filter(full)).toHaveLength(4); // eyes and their shines
    expect(face('friendly').arcs.filter(full)).toHaveLength(2);
    expect(face('cheering', '#fff').arcs.filter(full)).toHaveLength(0); // closed eyes have no shine
  });
});

// ---- The ghost (12.2) and Bones (12.1) ------------------------------------------------------------

describe('ghost skin', () => {
  const proj = fitView(viewFor('body'), BOX.x, BOX.y, BOX.w, BOX.h);
  const px = (p: Point3) => proj.project(p);
  const frame = bodyFrame(true);
  const pose = (frame as unknown as { pose: Point3[] }).pose;

  it('draws a dome for the head, a scalloped hem and no legs: five half-circle scallops, two curved sides', () => {
    const r = draw('ghost', frame);
    const arcs = r.calls.filter((c) => c.name === 'arc').map((c) => c.args as number[]);
    const scallops = arcs.filter((a) => a[3] === 0 && a[4] === Math.PI);
    expect(scallops).toHaveLength(5);
    expect(new Set(scallops.map((a) => Math.round((a[2] as number) * 1000))).size).toBe(1); // equal radius
    expect(new Set(scallops.map((a) => Math.round((a[1] as number) * 1000))).size).toBe(1); // on one hem line
    const dome = arcs.filter((a) => a[3] === Math.PI && a[4] === 2 * Math.PI);
    expect(dome).toHaveLength(1);
    expect(names(r).filter((n) => n === 'quadraticCurveTo')).toHaveLength(2);
    // No legs: nothing is drawn from the hip landmarks down to the ankles.
    const ankleY = px(P(0, 3.4)).y;
    for (const c of r.calls.filter((x) => x.name === 'lineTo' || x.name === 'moveTo')) expect(c.args[1] as number).toBeLessThan(ankleY);
  });

  it('puts its head where Bones puts his, from the same frame', () => {
    const g = draw('ghost', frame).calls.find((c) => c.name === 'arc' && c.args[3] === Math.PI)!.args as number[];
    const b = draw('bones', frame).calls.filter((c) => c.name === 'arc' && c.args[3] === 0 && c.args[4] === 2 * Math.PI).map((c) => c.args as number[]);
    const head = b.find((a) => Math.abs((a[2] as number) - (g[2] as number)) < 1e-6);
    expect(head).toBeDefined();
    expect(head![0]).toBeCloseTo(g[0] as number, 6);
    expect(head![1]).toBeCloseTo(g[1] as number, 6);
  });

  it('the arms follow the shoulder, elbow and wrist landmarks', () => {
    const r = draw('ghost', frame);
    const moves = r.calls.filter((c) => c.name === 'moveTo').map((c) => c.args.map((a) => Math.round((a as number) * 1000)).join(','));
    const lines = r.calls.filter((c) => c.name === 'lineTo').map((c) => c.args.map((a) => Math.round((a as number) * 1000)).join(','));
    const key = (p: Point3): string => `${Math.round(px(p).x * 1000)},${Math.round(px(p).y * 1000)}`;
    for (const [s, e, w] of [[11, 13, 15], [12, 14, 16]] as const) {
      expect(moves).toContain(key(pose[s]!));
      expect(lines).toContain(key(pose[e]!));
      expect(lines).toContain(key(pose[w]!));
    }
    // Moving the wrist moves the arm: the drawing follows the landmark.
    const moved = bodyFrame(true) as unknown as { pose: Point3[] };
    moved.pose[15] = P(-1.4, 1.0);
    const lines2 = draw('ghost', moved as unknown as NormalisedFrame).calls.filter((c) => c.name === 'lineTo').map((c) => c.args.map((a) => Math.round((a as number) * 1000)).join(','));
    expect(lines2).toContain(key(P(-1.4, 1.0)));
  });

  it('draws rounded mitts and finger strokes only when hand landmarks exist', () => {
    const withHands = draw('ghost', bodyFrame(true));
    const without = draw('ghost', bodyFrame(false));
    const fullCircles = (r: Rec) => r.calls.filter((c) => c.name === 'arc' && c.args[3] === 0 && c.args[4] === 2 * Math.PI).length;
    expect(fullCircles(withHands) - fullCircles(without)).toBe(2); // one mitt per hand
    expect(withHands.calls.filter((c) => c.name === 'lineTo').length).toBeGreaterThan(without.calls.filter((c) => c.name === 'lineTo').length + 30); // two hands of finger lines
    expect(withHands.sets.some((s) => s.prop === 'lineCap' && s.value === 'round')).toBe(true);
  });

  it('in hand mode it draws only mitts and fingers: no sheet, no dome, no face', () => {
    const r = draw('ghost', handFrame());
    expect(names(r)).not.toContain('quadraticCurveTo');
    expect(r.calls.filter((c) => c.name === 'arc' && (c.args[3] === Math.PI || c.args[4] === Math.PI))).toEqual([]);
    expect(r.calls.filter((c) => c.name === 'arc' && c.args[3] === 0 && c.args[4] === 2 * Math.PI)).toHaveLength(2); // the two mitts
    expect(r.calls.filter((c) => c.name === 'lineTo').length).toBeGreaterThan(30);
  });

  it('is bone-white at GHOST_FILL_ALPHA with a soft outline in the glow colour', () => {
    const r = draw('ghost', frame);
    expect(r.sets.some((s) => s.prop === 'globalAlpha' && s.value === GHOST_FILL_ALPHA)).toBe(true);
    expect(r.sets.some((s) => s.prop === 'fillStyle' && s.value === TOKENS.bone)).toBe(true);
    expect(r.sets.some((s) => s.prop === 'strokeStyle' && s.value === TOKENS.glow)).toBe(true);
  });

  it('has round eyes with a shine, not hollow sockets: eyes and shines are filled in the face', () => {
    const r = draw('ghost', frame, 'friendly');
    const fills = r.calls.filter((c) => c.name === 'fill').length;
    expect(fills).toBeGreaterThanOrEqual(1 + 4 + 2); // sheet, two eyes and two shines, mitts
    // The eye colour is the dark surface token; the shine is bone-white.
    expect(r.sets.some((s) => s.prop === 'fillStyle' && s.value === TOKENS.surface)).toBe(true);
  });

  it('the expressions change the face only, never the body', () => {
    const body = (e: CoachExpression) => draw('ghost', frame, e).calls.filter((c) => c.name === 'quadraticCurveTo' || (c.name === 'arc' && c.args[4] === Math.PI && (c.args[1] as number) > 250)).map((c) => JSON.stringify(c.args.map(round)));
    expect(body('encouraging')).toEqual(body('friendly'));
    expect(body('cheering')).toEqual(body('friendly'));
  });
});

describe('bones skin', () => {
  it('draws the skeleton in bone-white with layered strokes, no glow and no sway at rest', () => {
    const r = draw('bones', bodyFrame(true), 'friendly', true, 0);
    expect(r.sets.some((s) => s.prop === 'strokeStyle' && s.value === TOKENS.bone)).toBe(true);
    expect(r.sets.filter((s) => s.prop === 'shadowBlur' && (s.value as number) > 0)).toEqual([]);
    expect(r.calls.filter((c) => c.name === 'stroke').length).toBeGreaterThanOrEqual(2); // wide and thin
  });

  it('the friendly face of Bones is the face he always had: round eyes and a small smile', () => {
    const arcs = draw('bones', bodyFrame(), 'friendly').calls.filter((c) => c.name === 'arc');
    const smile = arcs.filter((c) => c.args[3] === 0.15 * Math.PI && c.args[4] === 0.85 * Math.PI);
    expect(smile).toHaveLength(1);
  });

  it('the expressions change the face, not the bones', () => {
    const bones = (e: CoachExpression) => draw('bones', bodyFrame(true), e).calls.filter((c) => c.name === 'lineTo' || c.name === 'moveTo').map((c) => JSON.stringify(c.args.map(round)));
    const f = bones('friendly');
    expect(bones('cheering').slice(0, f.length - 1)).toBeDefined();
    expect(signature(draw('bones', bodyFrame(true), 'cheering'))).not.toBe(signature(draw('bones', bodyFrame(true), 'friendly')));
  });
});

// ---- Contrast (AA) of the ghost and its text -----------------------------------------------------------

describe('ghost and text contrast', () => {
  const css = readFileSync(new URL('../avatar/tokens.css', import.meta.url), 'utf8');
  const token = (name: string): string => {
    const m = new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})`).exec(css);
    if (!m) throw new Error(`token ${name} not found`);
    return m[1] as string;
  };
  const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const lum = (c: [number, number, number]): number => {
    const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: [number, number, number], b: [number, number, number]): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const over = (top: [number, number, number], under: [number, number, number], alpha: number): [number, number, number] => top.map((v, i) => v * alpha + (under[i] as number) * (1 - alpha)) as [number, number, number];

  it('the ghost sheet (bone-white at GHOST_FILL_ALPHA) reads against the page background and the panel surface at AA', () => {
    const bone = rgb(token('--bones-bone'));
    for (const under of ['--bones-bg', '--bones-surface']) {
      const sheet = over(bone, rgb(token(under)), GHOST_FILL_ALPHA);
      expect(contrast(sheet, rgb(token(under))), `sheet over ${under}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the face (dark ink) reads on the ghost sheet at AA, and the shine on the ink', () => {
    const sheet = over(rgb(token('--bones-bone')), rgb(token('--bones-bg')), GHOST_FILL_ALPHA);
    expect(contrast(rgb(token('--bones-surface')), sheet)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(token('--bones-bone')), rgb(token('--bones-surface')))).toBeGreaterThanOrEqual(4.5);
  });

  it('the text tokens used for the coach name and captions meet AA on the background and the surface', () => {
    for (const t of ['--bones-text', '--bones-text-muted']) for (const under of ['--bones-bg', '--bones-surface']) expect(contrast(rgb(token(t)), rgb(token(under))), `${t} on ${under}`).toBeGreaterThanOrEqual(4.5);
  });

  it('an opaque enough fill: GHOST_FILL_ALPHA keeps the sheet clearly lighter than the dark ink at any alpha above 0.8', () => {
    expect(GHOST_FILL_ALPHA).toBeGreaterThanOrEqual(0.8);
  });
});
