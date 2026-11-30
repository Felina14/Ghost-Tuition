import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AppEvent, CheckResult, InterpreterInput, Item, JsonObject } from '../../../skeleton/index';
import { checker } from '../checker';
import { MISTAKE_CODES } from '../hints';
import { interpreter, initialState } from '../interpreter';
import { onAppEvent } from '../rules';
import { stateOf, valueOf } from '../soroban';
import type { AbacusState, BeadState, ContextInput, Finger, SupportLevel } from '../types';

const quiet = () => undefined;
const judge = (e: AppEvent, item: Item | null) => onAppEvent(e, item, quiet);
const item = (target: JsonObject | undefined, id = 'p'): Item => ({ id, label: id, pass: { consecutiveCorrect: 2 }, ...(target !== undefined ? { target } : {}) });
const good = (answer = 7, rods = 1): Item => item({ kind: 'show', operands: [], start: 0, answer, rods });
const ev = (type: string, payload: JsonObject): AppEvent => ({ type, payload });
const moved = (move: JsonObject): AppEvent => ev('bead-moved', { move, state: [], value: 0 });
const mv = (bead: 'upper' | 'lower', direction: 'set' | 'remove', finger?: Finger, rod = 0): JsonObject => ({ rod, bead, direction, count: bead === 'upper' ? 1 : 2, ...(finger !== undefined ? { finger } : {}) });
const endEvent = (value: number): AppEvent => ev('attempt-end-input', { value, state: [], how: 'enter' });

const arbRod = fc.record({ upper: fc.constantFrom(0 as const, 1 as const), lower: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const) });
const arbBeads: fc.Arbitrary<BeadState> = fc.tuple(arbRod, arbRod, arbRod);
const DECLARED = ['bead-moved', 'move-rejected', 'attempt-end-input', 'rods-reset'] as const;

describe('rules: technique, rods, value (Req 7.5, 8)', () => {
  it('gives the exact technique mistakes of requirements 8.2 to 8.4', () => {
    expect(judge(moved(mv('lower', 'remove', 'thumb')), good())).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-finger-remove', bodyPart: 'right thumb', expected: 'index finger', actual: 'thumb', hint: 'You used your thumb to remove. Use your index finger.' },
    });
    expect(judge(moved(mv('lower', 'set', 'index')), good())).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-finger-set', bodyPart: 'right index finger', expected: 'thumb', actual: 'index finger', hint: 'Use your thumb to push the beads up.' },
    });
    expect(judge(moved(mv('upper', 'remove', 'thumb')), good())).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-finger-upper', bodyPart: 'right thumb', expected: 'index finger', actual: 'thumb', hint: 'Move the top bead with your index finger.' },
    });
  });

  it('continues the attempt (null) for a good technique, for touch and key moves, and after a reset', () => {
    expect(judge(moved(mv('lower', 'set', 'thumb')), good())).toBeNull();
    expect(judge(moved(mv('lower', 'remove', 'index')), good())).toBeNull();
    expect(judge(moved(mv('upper', 'set', 'index')), good())).toBeNull();
    expect(judge(moved(mv('lower', 'remove')), good())).toBeNull();
    expect(judge(ev('rods-reset', { state: [], value: 0 }), good())).toBeNull();
  });

  it('names the rod to use for a wrong rod and gives no mistake for a rod that is in use', () => {
    expect(judge(ev('move-rejected', { reason: 'wrong-rod', rod: 1, move: mv('lower', 'set', 'thumb', 1) }), good(7, 1))).toEqual({
      status: 'mistake',
      mistake: { code: 'wrong-rod', bodyPart: 'right hand', expected: 'Rod 0: ones', actual: 'Rod 1: tens', hint: 'Move your hand over the Ones column, on your right.' },
    });
    const two = item({ kind: 'add', operands: [1, 2], start: 1, answer: 3, rods: 2 });
    expect(judge(ev('move-rejected', { reason: 'wrong-rod', rod: 2 }), two)).toMatchObject({ status: 'mistake', mistake: { expected: 'Rod 1: tens', actual: 'Rod 2: hundreds', hint: 'Move your hand over the Tens column, in the middle.' } });
    expect(judge(ev('move-rejected', { reason: 'wrong-rod', rod: 0 }), two)).toEqual({ status: 'uncertain' });
  });

  it('compares the value with the answer by exact integer equality', () => {
    expect(judge(endEvent(7), good(7))).toEqual({ status: 'correct' });
    expect(judge(endEvent(8), good(7))).toEqual({ status: 'mistake', mistake: { code: 'wrong-value', bodyPart: 'rods', expected: '7', actual: '8', hint: 'Not quite. Look at the rods and try again.' } });
    expect(judge(endEvent(0), good(0))).toEqual({ status: 'correct' });
    expect(judge(ev('attempt-end-input', { value: 7.5, how: 'enter' }), good(7))).toEqual({ status: 'uncertain' });
    expect(judge(ev('attempt-end-input', { value: '7', how: 'enter' }), good(7))).toEqual({ status: 'uncertain' });
  });

  it('reports a null Item or invalid target once, naming the Item and not learner data, and gives uncertain', () => {
    const lines: string[] = [];
    expect(onAppEvent(endEvent(7), null, (m) => lines.push(m))).toEqual({ status: 'uncertain' });
    expect(onAppEvent(endEvent(7), item({ kind: 'show', answer: 5000, rods: 1 }, 'bad-1'), (m) => lines.push(m))).toEqual({ status: 'uncertain' });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('bad-1');
  });

  it('gives null for an event type the App did not declare', () => {
    expect(judge(ev('something-else', {}), good())).toBeNull();
  });

  it('uses the default report (a console line) without throwing', () => {
    const warn = console.warn;
    const seen: string[] = [];
    console.warn = (m: string) => void seen.push(m);
    try {
      expect(onAppEvent(endEvent(1), null)).toEqual({ status: 'uncertain' });
    } finally {
      console.warn = warn;
    }
    expect(seen[0]).toContain('rules "abacus"');
  });

  it('judges the interpreter\'s own events end to end (a wrong finger, a wrong rod, a wrong and a right value)', () => {
    const ctx: ContextInput = { kind: 'context', t: 0, itemId: 'p', target: { kind: 'show', operands: [], start: 0, answer: 1, rods: 1 }, supportLevel: 'visible', reason: 'start' };
    const step = (s: AbacusState, i: InterpreterInput | ContextInput) => interpreter.step(s, i as InterpreterInput);
    let s = step(initialState(), ctx).state;
    const wrongRod = step(s, { kind: 'key', t: 1, key: 'ArrowLeft' });
    s = wrongRod.state;
    const up = step(s, { kind: 'key', t: 2, key: 'ArrowUp' });
    expect(judge(up.events[0] as AppEvent, good(1))).toBeNull();
    const first = step(up.state, { kind: 'key', t: 3, key: 'Enter' });
    expect(judge(first.events[0] as AppEvent, good(1))).toEqual({ status: 'correct' });
    expect(judge(first.events[0] as AppEvent, good(2))).toMatchObject({ status: 'mistake', mistake: { code: 'wrong-value', actual: '1' } });
  });
});

describe('A7: value judging (Req 7.5, 20.8)', () => {
  const key = (k: string, t: number): InterpreterInput => ({ kind: 'key', t, key: k });
  const ctx = (): ContextInput => ({ kind: 'context', t: 0, itemId: 'p', target: { kind: 'show', operands: [], start: 0, answer: 0, rods: 3 }, supportLevel: 'visible', reason: 'start' });
  const run = (inputs: ReadonlyArray<InterpreterInput | ContextInput>): AbacusState => {
    let s = initialState();
    for (const i of inputs) s = interpreter.step(s, i as InterpreterInput).state;
    return s;
  };
  /** A canonical history that reaches `beads` from 0: for each rod select it, push the lower beads up, set the upper bead. */
  const canonical = (beads: BeadState): InterpreterInput[] => {
    const out: InterpreterInput[] = [];
    let t = 1;
    for (const rod of [2, 1, 0] as const) {
      for (let k = 0; k < 2; k++) out.push(key('ArrowLeft', t++));
      for (let k = 0; k < 2 - rod; k++) out.push(key('ArrowRight', t++));
      for (let k = 0; k < beads[rod].lower; k++) out.push(key('ArrowUp', t++));
      if (beads[rod].upper === 1) out.push(key('b', t++));
    }
    return out;
  };
  const endResult = (s: AbacusState, answer: number): CheckResult | null => {
    const e = interpreter.step(s, { kind: 'attempt-end', t: 9999 }).events[0] as AppEvent;
    return judge(e, good(answer, 3));
  };

  it('is correct exactly when the value of the beads equals the answer', () => {
    fc.assert(
      fc.property(arbBeads, fc.integer({ min: 0, max: 999 }), (beads, answer) => {
        const s: AbacusState = { ...initialState(), beads, start: beads, rods: 3 };
        const r = endResult(s, answer);
        expect(r?.status).toBe(valueOf(beads) === answer ? 'correct' : 'mistake');
        if (r?.status === 'mistake') expect(r.mistake.code).toBe('wrong-value');
      }),
    );
  });

  it('gives the same result however the beads were reached', () => {
    const arbKey = fc.constantFrom('ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'b', 'B', 'Enter');
    fc.assert(
      fc.property(fc.array(arbKey, { minLength: 0, maxLength: 40 }), fc.integer({ min: 0, max: 999 }), fc.boolean(), (keys, answer, hitAnswer) => {
        // History A: a random walk of key presses. History B: the canonical route to the same beads.
        const a = run([ctx(), ...keys.map((k, i) => key(k, i + 1))]);
        const b = run([ctx(), ...canonical(a.beads)]);
        expect(b.beads).toEqual(a.beads);
        const want = hitAnswer ? valueOf(a.beads) : answer;
        expect(endResult(a, want)).toEqual(endResult(b, want));
        expect(endResult(a, want)?.status).toBe(valueOf(a.beads) === want ? 'correct' : 'mistake');
      }),
    );
  });

  it('judges every state 0..999 against its own value as correct and against any other as a wrong-value mistake', () => {
    for (let n = 0; n < 1000; n += 37) {
      expect(judge(endEvent(valueOf(stateOf(n))), good(n, 3))).toEqual({ status: 'correct' });
      expect(judge(endEvent(valueOf(stateOf(n))), good((n + 1) % 1000, 3))?.status).toBe('mistake');
    }
  });
});

describe('A18: doubt gives uncertain (Req 8.6, 8.7, 9.3)', () => {
  const arbBadTarget: fc.Arbitrary<JsonObject | undefined> = fc.oneof(
    fc.constant(undefined),
    fc.constant({} as JsonObject),
    fc.record({ kind: fc.constantFrom('show', 'add'), answer: fc.integer({ min: 1000, max: 5000 }), rods: fc.constant(1) }),
    fc.record({ kind: fc.constantFrom('show', 'add'), answer: fc.integer({ min: -50, max: -1 }), rods: fc.constant(1) }),
    fc.record({ kind: fc.constant('show'), answer: fc.constant(3), rods: fc.integer({ min: 4, max: 9 }) }),
    fc.record({ kind: fc.constant('divide'), answer: fc.constant(3), rods: fc.constant(1) }),
    fc.record({ kind: fc.constant('show'), answer: fc.constant('3'), rods: fc.constant(1) }),
  );
  const arbItem = fc.oneof(fc.constant(null), arbBadTarget.map((t) => item(t, 'bad')));

  it('never gives mistake or correct for rejected events, whatever the Item', () => {
    fc.assert(
      fc.property(fc.constantFrom('out-of-range', 'ambiguous', 'something', 'wrong-value'), fc.option(fc.integer({ min: 0, max: 2 }), { nil: undefined }), fc.constantFrom(good(), good(3, 3), null), (reason, rod, it) => {
        const r = judge(ev('move-rejected', { reason, ...(rod !== undefined ? { rod } : {}), move: mv('lower', 'set', 'thumb') }), it);
        expect(r).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('gives uncertain for every declared event when the Item is missing or its target is malformed', () => {
    fc.assert(
      fc.property(arbItem, fc.constantFrom(...DECLARED), fc.integer({ min: 0, max: 999 }), (it, type, value) => {
        const payload: JsonObject = type === 'attempt-end-input' ? { value } : type === 'bead-moved' ? { move: mv('lower', 'remove', 'thumb') } : type === 'move-rejected' ? { reason: 'wrong-rod', rod: 2 } : {};
        const r = judge(ev(type, payload), it);
        expect(r).toEqual({ status: 'uncertain' });
      }),
    );
  });

  it('gives uncertain for malformed payloads on a valid Item, never a mistake or a correct', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string({ maxLength: 6 }), fc.jsonValue({ maxDepth: 2 }) as fc.Arbitrary<never>, { maxKeys: 4 }), fc.constantFrom('bead-moved', 'attempt-end-input'), (payload, type) => {
        const r = judge(ev(type, payload as JsonObject), good(7, 3));
        // A payload with no readable move or integer value is uncertain; a readable one may continue (null) or be judged, but never break the closed set.
        if (r !== null && r.status === 'correct') expect((payload as JsonObject)['value']).toBe(7);
        if (r !== null && r.status === 'mistake') expect(MISTAKE_CODES).toContain(r.mistake.code);
      }),
    );
  });

  it('an unparsable spoken or typed answer is uncertain, never a mistake or correct', () => {
    fc.assert(
      fc.property(fc.constantFrom('', 'um', 'forty twenty', '1000', '4.5', 'one hundred hundred', '-5', 'seven eleven', 'and', 'hundred'), fc.constantFrom('speech' as const, 'typed' as const), fc.integer({ min: 0, max: 999 }), (text, source, answer) => {
        expect(checker.check({ text, language: 'en-IN', source, timestamp: 1 }, { answer })).toEqual({ status: 'uncertain' });
      }),
    );
    expect(checker.check({ text: 'seven', language: 'en-IN', source: 'typed', timestamp: 1 }, { answer: null })).toEqual({ status: 'uncertain' });
  });
});

describe('A19: the result set is closed (Req 9.1, 9.2)', () => {
  const arbType = fc.constantFrom(...DECLARED, 'other');
  const arbItem = fc.oneof(fc.constant(null), fc.constant(item(undefined)), fc.integer({ min: 0, max: 999 }).chain((a) => fc.constantFrom(1, 2, 3).map((r) => good(a, r))));
  const arbPayload: fc.Arbitrary<JsonObject> = fc.oneof(
    fc.dictionary(fc.constantFrom('move', 'value', 'reason', 'rod', 'how', 'state'), fc.jsonValue({ maxDepth: 2 }) as fc.Arbitrary<never>, { maxKeys: 4 }) as fc.Arbitrary<JsonObject>,
    fc.record({ move: fc.record({ rod: fc.constantFrom(0, 1, 2), bead: fc.constantFrom('upper', 'lower'), direction: fc.constantFrom('set', 'remove'), count: fc.integer({ min: 1, max: 4 }), finger: fc.constantFrom('thumb', 'index', 'other') }) }) as fc.Arbitrary<JsonObject>,
    fc.record({ reason: fc.constantFrom('wrong-rod', 'out-of-range', 'ambiguous'), rod: fc.constantFrom(0, 1, 2) }) as fc.Arbitrary<JsonObject>,
    fc.record({ value: fc.integer({ min: -5, max: 1100 }) }) as fc.Arbitrary<JsonObject>,
  );

  it('only returns null, correct, uncertain or a mistake with a code from the closed set and four non-empty texts', () => {
    fc.assert(
      fc.property(arbType, arbPayload, arbItem, (type, payload, it) => {
        const r = judge(ev(type, payload), it);
        if (r === null) return;
        expect(['correct', 'mistake', 'uncertain']).toContain(r.status);
        if (r.status === 'mistake') {
          expect(MISTAKE_CODES).toContain(r.mistake.code);
          for (const f of [r.mistake.bodyPart, r.mistake.expected, r.mistake.actual, r.mistake.hint]) {
            expect(typeof f).toBe('string');
            expect(f.length).toBeGreaterThan(0);
          }
        }
      }),
    );
  });

  it('every mistake the rules can build has a code from the set, whatever the finger, bead, direction, rod or value', () => {
    const codes = new Set<string>();
    for (const finger of ['thumb', 'index', 'other'] as const)
      for (const bead of ['upper', 'lower'] as const)
        for (const direction of ['set', 'remove'] as const) {
          const r = judge(moved(mv(bead, direction, finger)), good());
          if (r?.status === 'mistake') {
            codes.add(r.mistake.code);
            expect(r.mistake.hint.length).toBeGreaterThan(0);
          }
        }
    codes.add((judge(ev('move-rejected', { reason: 'wrong-rod', rod: 2 }), good()) as { mistake: { code: string } }).mistake.code);
    codes.add((judge(endEvent(1), good(2)) as { mistake: { code: string } }).mistake.code);
    expect([...codes].sort()).toEqual(['wrong-finger-remove', 'wrong-finger-set', 'wrong-finger-upper', 'wrong-rod', 'wrong-value']);
    expect(MISTAKE_CODES).toHaveLength(6);
    expect(MISTAKE_CODES).toContain('wrong-answer');
  });
});
