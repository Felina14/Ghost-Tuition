import { readFileSync, readdirSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../../../scripts/check-boundaries.mjs';
import type { AppEvent, InterpreterInput, JsonObject, Stroke } from '../../../skeleton/index';
import { BOARD_COUNTER_H as BEAD_H } from '../../../skeleton/index';
import { DIRECTION_MIN_TRAVEL } from '../constants';
import { EVENT_TYPES, initialState, interpreter } from '../interpreter';
import { beadAt, lowerBeadY, rodCenterX, upperBeadY } from '../layout';
import { stateOf, valueOf } from '../soroban';
import type { AbacusState, BeadState, ContextInput, Finger, RodIndex, SupportLevel } from '../types';

type Any = InterpreterInput | ContextInput;
/** Spacing of the inputs in time. Only the order matters here. */
const FRAME_MS = 50;
const step = (s: AbacusState, i: Any) => interpreter.step(s, i as InterpreterInput);

interface Out {
  readonly state: AbacusState;
  readonly events: AppEvent[];
}
function feed(s: AbacusState, inputs: readonly Any[]): Out {
  let state = s;
  const events: AppEvent[] = [];
  for (const i of inputs) {
    const r = step(state, i);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

const target = (o: Partial<{ kind: string; start: number; answer: number; rods: number; operands: number[] }> = {}): JsonObject => ({ kind: 'add', operands: [1, 2], start: 0, answer: 3, rods: 3, ...o });
const ctx = (o: Partial<ContextInput> & { t?: number } = {}): ContextInput => ({ kind: 'context', t: 0, itemId: 'x', target: target(), supportLevel: 'visible', reason: 'start', ...o });
const started = (o: Partial<ContextInput> = {}): AbacusState => step(initialState(), ctx(o)).state;
const withBeads = (n: number, rods: 1 | 2 | 3 = 3, support: SupportLevel = 'visible'): AbacusState => ({ ...started({ supportLevel: support, target: target({ rods }) }), beads: stateOf(n), start: stateOf(n) });
const strokeInput = (points: ReadonlyArray<readonly [number, number]>, source: Stroke['source'] = 'touch', t = 10): Any => ({ kind: 'stroke', t, stroke: { source, points: points.map(([x, y], k) => ({ x, y, t: k })) } });
const key = (k: string, t = 10): Any => ({ kind: 'key', t, key: k });
const types = (e: readonly AppEvent[]) => e.map((x) => x.type);

const inRange = (s: BeadState): boolean => s.every((r) => (r.upper === 0 || r.upper === 1) && Number.isInteger(r.lower) && r.lower >= 0 && r.lower <= 4);
const arbRod = fc.record({ upper: fc.constantFrom(0 as const, 1 as const), lower: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const) });
const arbBeads: fc.Arbitrary<BeadState> = fc.tuple(arbRod, arbRod, arbRod);
const arbRods = fc.constantFrom<1 | 2 | 3>(1, 2, 3);
const arbSupport = fc.constantFrom<SupportLevel>('visible', 'faded', 'outline', 'invisible');

describe('interpreter: contract', () => {
  it('declares the four event types without duplicates and starts clean', () => {
    expect(interpreter.eventTypes).toEqual(['bead-moved', 'move-rejected', 'attempt-end-input', 'rods-reset']);
    expect(new Set(EVENT_TYPES).size).toBe(4);
    const s = interpreter.initial();
    expect(valueOf(s.beads)).toBe(0);
    expect(interpreter.inProgress(s)).toBe(false);
    expect(interpreter.committed(s)).toMatchObject({ value: 0, board: { inUse: 1, selected: 0, highlight: null }, prompt: { text: '' } });
  });

  it('emits only declared types with plain JSON payloads', () => {
    const out = feed(started(), [key('ArrowUp'), key('b'), key('Enter'), strokeInput([[rodCenterX(0), lowerBeadY(1, false)]])]);
    for (const e of out.events) {
      expect(EVENT_TYPES).toContain(e.type as (typeof EVENT_TYPES)[number]);
      expect(JSON.parse(JSON.stringify(e))).toEqual(e);
    }
    expect(JSON.parse(JSON.stringify(interpreter.committed(out.state)))).toEqual(interpreter.committed(out.state));
  });



  it('ignores transcripts, unknown inputs and air-pen strokes', () => {
    const s = withBeads(7);
    const t: Any = { kind: 'transcript', t: 5, transcript: { text: 'seven', language: 'en-IN', source: 'typed', timestamp: 5 } };
    for (const i of [t, strokeInput([[0.5, 0.5]], 'air'), { kind: 'nope', t: 1 } as unknown as Any, key('x')]) {
      const r = step(s, i);
      expect(r.events).toEqual([]);
      expect(r.state).toBe(s);
    }
  });

  it('builds the ghost-number prompt and the board JSON from the context', () => {
    expect(interpreter.committed(started({ target: target({ kind: 'add', operands: [12, 13], start: 12, answer: 25, rods: 2 }) }))).toMatchObject({ value: 12, prompt: { text: '12 + 13' }, board: { inUse: 2 } });
    expect(interpreter.committed(started({ target: target({ kind: 'subtract', operands: [25, 7], start: 25, answer: 18, rods: 2 }) }))).toMatchObject({ prompt: { text: '25 - 7' } });
    expect(interpreter.committed(started({ target: target({ kind: 'show', operands: [], answer: 7, rods: 1 }) }))).toMatchObject({ prompt: { text: 'Show 7' } });
    const moved = feed(started(), [key('ArrowUp')]).state;
    expect(interpreter.committed(moved)).toMatchObject({ board: { highlight: 0 } });
  });
});


describe('A5: determinism (Req 4.4, 4.5, 20.6)', () => {
  const arbPoint = fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }));
  const arbOp = fc.oneof(
    fc.record({ op: fc.constant('stroke' as const), pts: fc.array(arbPoint, { minLength: 1, maxLength: 6 }), air: fc.boolean() }),
    fc.record({ op: fc.constant('key' as const), k: fc.constantFrom('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'b', 'B', 'Enter', 'Backspace', 'x') }),
    fc.record({ op: fc.constant('end' as const) }),
    fc.record({ op: fc.constant('transcript' as const), text: fc.string({ maxLength: 12 }) }),
    fc.record({ op: fc.constant('context' as const), reason: fc.constantFrom('start' as const, 'retry' as const, 'support' as const), start: fc.integer({ min: 0, max: 999 }), rods: arbRods, support: arbSupport }),
  );
  type Op = typeof arbOp extends fc.Arbitrary<infer T> ? T : never;

  function build(ops: readonly Op[]): Any[] {
    const out: Any[] = [];
    let t = 0;
    for (const o of ops) {
      switch (o.op) {
        case 'stroke':
          out.push(strokeInput(o.pts, o.air ? 'air' : 'touch', t));
          t += FRAME_MS;
          break;
        case 'key':
          out.push(key(o.k, t));
          t += FRAME_MS;
          break;
        case 'end':
          out.push({ kind: 'attempt-end', t });
          t += FRAME_MS;
          break;
        case 'transcript':
          out.push({ kind: 'transcript', t, transcript: { text: o.text, language: 'en-IN', source: 'typed', timestamp: t } });
          t += FRAME_MS;
          break;
        case 'context':
          out.push(ctx({ t, reason: o.reason, supportLevel: o.support, target: target({ start: o.start, answer: o.start, rods: o.rods }) }));
          t += FRAME_MS;
          break;
      }
    }
    return out;
  }

  it('gives identical events and committed values for the same inputs, also from a fresh instance', () => {
    fc.assert(
      fc.property(fc.array(arbOp, { minLength: 1, maxLength: 12 }), (ops) => {
        const inputs = build(ops);
        let a = initialState();
        let b = interpreter.initial();
        let c = interpreter.initial();
        for (const i of inputs) {
          const ra = step(a, i);
          const rb = step(b, i);
          expect(rb).toEqual(ra);
          expect(interpreter.committed(rb.state)).toEqual(interpreter.committed(ra.state));
          a = ra.state;
          b = rb.state;
        }
        for (const i of inputs) c = step(c, i).state;
        expect(c).toEqual(a);
        expect(JSON.parse(JSON.stringify(a))).toEqual(a);
        expect(inRange(a.beads)).toBe(true);
      }),
    );
  });

  it('judging modules read no clock, randomness or timer', () => {
    const files = ['soroban.ts', 'layout.ts', 'technique.ts', 'hints.ts', 'interpreter.ts', 'rules.ts', 'checker.ts', 'recap.ts', 'target.ts'];
    const present = new Set(readdirSync(new URL('..', import.meta.url)));
    const banned = /\b(?:Date|performance|setTimeout|setInterval|requestAnimationFrame|queueMicrotask|crypto)\b|Math\s*\.\s*random/;
    let scanned = 0;
    for (const f of files) {
      if (!present.has(f)) continue;
      scanned++;
      const code = stripComments(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
      expect(banned.test(code), f).toBe(false);
    }
    expect(scanned).toBeGreaterThanOrEqual(7);
  });
});

describe('A10: invisible mode ignores every input (Req 6.4, 13.5, 14.1, 20.11)', () => {
  it('leaves the state identical and emits nothing for strokes, keys and attempt ends', () => {
    const arbPoint = fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }));
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999 }),
        arbRods,
        fc.array(fc.array(arbPoint, { minLength: 1, maxLength: 5 }), { maxLength: 4 }),
        fc.array(fc.constantFrom('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'b', 'B', 'Enter', 'Backspace'), { maxLength: 8 }),
        (n, rods, strokes, keys) => {
          const s0 = withBeads(n, rods, 'invisible');
          const inputs: Any[] = [...strokes.map((p) => strokeInput(p)), ...keys.map((k) => key(k)), { kind: 'attempt-end', t: 9 }];
          let s = s0;
          for (const i of inputs) {
            const r = step(s, i);
            expect(r.events).toEqual([]);
            expect(r.state).toBe(s);
            s = r.state;
          }
          expect(s).toBe(s0);
        },
      ),
    );
  });

  it('works again after a support context leaves invisible', () => {
    const s = withBeads(0, 3, 'invisible');
    const back = step(s, ctx({ reason: 'support', supportLevel: 'visible' })).state;
    expect(feed(back, [key('ArrowUp')]).events.map((e) => e.type)).toEqual(['bead-moved']);
  });
});

describe('A15: touch (Req 5.1 to 5.6)', () => {
  const arbPoint = fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }));

  it('keeps the state in range, attaches no finger and emits nothing for a stroke that hits no bead', () => {
    fc.assert(
      fc.property(arbBeads, arbRods, fc.array(fc.array(arbPoint, { minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 6 }), (beads, rods, strokes) => {
        let s: AbacusState = { ...withBeads(0, rods), beads, start: beads };
        for (const pts of strokes) {
          const before = s;
          const r = step(s, strokeInput(pts));
          for (const e of r.events) {
            expect(EVENT_TYPES).toContain(e.type as (typeof EVENT_TYPES)[number]);
            expect((e.payload['move'] as JsonObject | undefined)?.['finger']).toBeUndefined();
          }
          expect(inRange(r.state.beads)).toBe(true);
          const first = pts[0] as readonly [number, number];
          if (beadAt(before.beads, first[0], first[1]) === null) {
            expect(r.events).toEqual([]);
            expect(r.state).toBe(before);
          }
          s = r.state;
        }
      }),
    );
  });

  it('ignores air strokes and empty strokes', () => {
    const s = withBeads(3);
    expect(step(s, strokeInput([[rodCenterX(0), lowerBeadY(4, false)]], 'air')).state).toBe(s);
    expect(step(s, { kind: 'stroke', t: 1, stroke: { source: 'touch', points: [] } }).state).toBe(s);
  });

  it('a tap toggles the bead and every bead between it and the beam (independent reference)', () => {
    fc.assert(
      fc.property(arbBeads, fc.constantFrom<RodIndex>(0, 1, 2), fc.integer({ min: 0, max: 4 }), (beads, rod, which) => {
        const s: AbacusState = { ...withBeads(0, 3), beads, start: beads };
        const r0 = beads[rod];
        const y = which === 0 ? upperBeadY(r0.upper === 1) : lowerBeadY(which, which <= r0.lower);
        const out = step(s, strokeInput([[rodCenterX(rod), y]]));
        expect(types(out.events)).toEqual(['bead-moved']);
        const after = out.state.beads[rod];
        if (which === 0) expect(after).toEqual({ upper: r0.upper === 1 ? 0 : 1, lower: r0.lower });
        else expect(after).toEqual({ upper: r0.upper, lower: which <= r0.lower ? which - 1 : which });
        for (const o of [0, 1, 2] as const) if (o !== rod) expect(out.state.beads[o]).toEqual(beads[o]);
        const m = out.events[0]?.payload['move'] as JsonObject;
        if (which === 0) expect(m['count']).toBe(1);
        else expect(m['count']).toBe(which <= r0.lower ? r0.lower - which + 1 : which - r0.lower);
      }),
    );
  });

  it('a drag from a bead moves in the drag direction by round(travel / BEAD_H) beads, within what is available', () => {
    fc.assert(
      fc.property(arbBeads, fc.constantFrom<RodIndex>(0, 1, 2), fc.integer({ min: 1, max: 4 }), fc.double({ min: DIRECTION_MIN_TRAVEL + 0.001, max: 0.6, noNaN: true }), fc.boolean(), (beads, rod, k, travel, up) => {
        const s: AbacusState = { ...withBeads(0, 3), beads, start: beads };
        const r0 = beads[rod];
        const y0 = lowerBeadY(k, k <= r0.lower);
        const dy = up ? -travel : travel;
        const out = step(s, strokeInput([[rodCenterX(rod), y0], [rodCenterX(rod), y0 + dy]]));
        const want = Math.max(1, Math.round(travel / BEAD_H));
        const room = up ? 4 - r0.lower : r0.lower;
        const n = Math.min(want, room, 4);
        if (n < 1) {
          expect(out.state).toBe(s);
          expect(out.events.map((e) => e.payload)).toMatchObject([{ reason: 'out-of-range' }]);
        } else {
          expect(out.state.beads[rod].lower).toBe(up ? r0.lower + n : r0.lower - n);
          expect(types(out.events)).toEqual(['bead-moved']);
        }
      }),
    );
  });

  it('moves the upper bead by dragging it toward or away from the beam, and rejects touches on rods not in use', () => {
    const s = withBeads(0, 3);
    const down = step(s, strokeInput([[rodCenterX(1), upperBeadY(false)], [rodCenterX(1), upperBeadY(false) + 0.15]]));
    expect(valueOf(down.state.beads)).toBe(50);
    const upAgain = step(down.state, strokeInput([[rodCenterX(1), upperBeadY(true)], [rodCenterX(1), upperBeadY(true) - 0.15]]));
    expect(valueOf(upAgain.state.beads)).toBe(0);
    const one = withBeads(0, 1);
    const rejected = step(one, strokeInput([[rodCenterX(1), lowerBeadY(1, false)]]));
    expect(rejected.events.map((e) => e.payload)).toMatchObject([{ reason: 'wrong-rod', rod: 1 }]);
    expect(rejected.state).toBe(one);
  });
});

describe('A16: keys (Req 6.1, 6.2, 6.4)', () => {
  const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'b', 'B', 'Enter', 'Backspace', 'Tab', 'x', ' '];

  it('keeps the selection in the rods in use, moves only the selected rod, and ends or resets as the keys say', () => {
    fc.assert(
      fc.property(arbBeads, arbRods, fc.array(fc.constantFrom(...KEYS), { minLength: 1, maxLength: 30 }), (beads, rods, keys) => {
        let s: AbacusState = { ...withBeads(0, rods), beads, start: beads };
        for (const k of keys) {
          const before = s;
          const r = step(s, key(k));
          s = r.state;
          expect(s.selected).toBeGreaterThanOrEqual(0);
          expect(s.selected).toBeLessThanOrEqual(rods - 1);
          expect(inRange(s.beads)).toBe(true);
          const moves = ['ArrowUp', 'ArrowDown', 'b', 'B'].includes(k);
          if (moves) for (const o of [0, 1, 2] as const) if (o !== before.selected) expect(s.beads[o]).toEqual(before.beads[o]);
          if (moves) for (const e of r.events) expect((e.payload['move'] as JsonObject | undefined)?.['rod']).toBe(before.selected);
          if (k === 'Enter') {
            expect(types(r.events)).toEqual(['attempt-end-input']);
            expect(r.events[0]?.payload).toMatchObject({ how: 'enter', value: valueOf(before.beads) });
            expect(s.beads).toEqual(before.beads);
          } else if (k === 'Backspace') {
            expect(types(r.events)).toEqual(['rods-reset']);
            expect(s.beads).toEqual(before.start);
            expect(s.moves).toBe(0);
          } else if (!moves && !k.startsWith('Arrow')) {
            expect(r.events).toEqual([]);
            expect(s).toBe(before);
          } else if (k.startsWith('Arrow') && !moves) expect(r.events).toEqual([]);
        }
      }),
    );
  });

  it('goes left to a higher rod and right to a lower rod, and starts at rod 0', () => {
    const s = withBeads(0, 3);
    expect(s.selected).toBe(0);
    expect(feed(s, [key('ArrowLeft'), key('ArrowLeft'), key('ArrowLeft')]).state.selected).toBe(2);
    expect(feed(s, [key('ArrowLeft'), key('ArrowRight'), key('ArrowRight')]).state.selected).toBe(0);
    expect(feed(withBeads(0, 1), [key('ArrowLeft')]).state.selected).toBe(0);
  });

  it('sets, removes and toggles on the selected rod and says so when a bead cannot move', () => {
    let r = feed(withBeads(0, 3), [key('ArrowLeft'), key('ArrowUp'), key('ArrowUp'), key('b')]);
    expect(valueOf(r.state.beads)).toBe(70);
    r = feed(r.state, [key('b'), key('ArrowDown'), key('ArrowDown'), key('ArrowDown')]);
    expect(r.events.map((e) => e.payload)).toMatchObject([{ move: { bead: 'upper', direction: 'remove' } }, { move: { direction: 'remove' } }, { move: { direction: 'remove' } }, { reason: 'out-of-range' }]);
    expect(valueOf(r.state.beads)).toBe(0);
  });

  it('moves no bead and emits nothing in invisible mode', () => {
    fc.assert(
      fc.property(arbBeads, fc.array(fc.constantFrom(...KEYS), { maxLength: 20 }), (beads, keys) => {
        const s0: AbacusState = { ...withBeads(0, 3, 'invisible'), beads, start: beads };
        let s = s0;
        for (const k of keys) {
          const r = step(s, key(k));
          expect(r.events).toEqual([]);
          s = r.state;
        }
        expect(s).toBe(s0);
      }),
    );
  });
});

describe('A20: the lesson context (Req 2.7, 7.6)', () => {
  const arbTarget = fc.record({ start: fc.integer({ min: 0, max: 999 }), rods: arbRods, answer: fc.integer({ min: 0, max: 999 }) });

  it('start and retry put the beads on the start value, clear the move count, and emit rods-reset', () => {
    fc.assert(
      fc.property(arbTarget, fc.constantFrom('start' as const, 'retry' as const), arbSupport, arbBeads, (t, reason, support, beads) => {
        // A messy state: other beads, a move made, a different selection.
        const mess = feed({ ...withBeads(0, 3), beads, start: beads, selected: 2 }, [key('ArrowUp')]).state;
        const r = step(mess, ctx({ reason, supportLevel: support, target: target({ start: t.start, answer: t.answer, rods: t.rods }) }));
        expect(r.state.beads).toEqual(stateOf(t.start));
        expect(r.state.start).toEqual(stateOf(t.start));
        expect(r.state.moves).toBe(0);
        expect(r.state.rods).toBe(t.rods);
        expect(r.state.support).toBe(support);
        expect(r.state.selected).toBe(0);
        expect(interpreter.inProgress(r.state)).toBe(false);
        expect(r.events.map((e) => e.type)).toEqual(['rods-reset']);
        expect(r.events[0]?.payload).toMatchObject({ value: t.start });
      }),
    );
  });

  it('a support context keeps the beads and the move count, changes the support and emits nothing', () => {
    fc.assert(
      fc.property(arbTarget, arbSupport, arbBeads, (t, support, beads) => {
        const s: AbacusState = { ...withBeads(0, 3), beads, start: beads, moves: 3, selected: 2 };
        const r = step(s, ctx({ reason: 'support', supportLevel: support, target: target({ start: t.start, answer: t.answer, rods: t.rods }) }));
        expect(r.events).toEqual([]);
        expect(r.state.beads).toEqual(beads);
        expect(r.state.moves).toBe(3);
        expect(r.state.support).toBe(support);
        expect(interpreter.inProgress(r.state)).toBe(false);
        expect(r.state.selected).toBeLessThanOrEqual(t.rods - 1);
      }),
    );
  });

  it('ignores a context with an invalid target, support level or reason', () => {
    const s = withBeads(12);
    const bad: ContextInput[] = [
      ctx({ target: { kind: 'add', answer: 1000, rods: 1 } }),
      ctx({ target: { kind: 'nope', answer: 1, rods: 1 } }),
      ctx({ target: {} }),
      ctx({ supportLevel: 'dark' as SupportLevel }),
      ctx({ reason: 'later' as ContextInput['reason'] }),
    ];
    for (const c of bad) {
      const r = step(s, c);
      expect(r.events).toEqual([]);
      expect(r.state).toBe(s);
    }
  });

  it('shows the start value before the learner moves anything', () => {
    const r = step(initialState(), ctx({ target: target({ kind: 'add', operands: [12, 13], start: 12, answer: 25, rods: 2 }) }));
    expect(valueOf(r.state.beads)).toBe(12);
    expect(r.events[0]?.payload).toMatchObject({ value: 12 });
  });
});

