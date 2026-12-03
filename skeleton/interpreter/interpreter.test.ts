import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { chattyInterpreter, holdInterpreter, type HoldState } from '../../tests/fixtures/holdInterpreter';
import { setDiagnosticSink } from '../diagnostic';
import type { LandmarkFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { AppEvent, Interpreter, InterpreterInput } from '../types/judging';
import { createHost, hostStep, type HostInput, type InterpreterHost } from './host';
import { createInterpreterRegistry } from './registry';
import { validateAppEvent } from './validate';

const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
const parts = (d: boolean): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d, confidence: d ? 1 : 0 }])) as Record<RequiredPartName, PartStatus>;
const raw = (t: number, lowConfidence = false): LandmarkFrame => ({ t, aspect: 1, confidence: lowConfidence ? 0.1 : 1, lowConfidence, parts: parts(true) });
const frameIn = (t: number, x: number, lowConfidence = false): InterpreterInput => ({ kind: 'frame', t, normalised: { mode: 'body', t, confidence: 1, pose: [{ x, y: 0, z: 0 }] }, raw: raw(t, lowConfidence) });
const key = (t: number, k: string): InterpreterInput => ({ kind: 'key', t, key: k });

function capture<T>(fn: () => T): { value: T; lines: string[] } {
  const lines: string[] = [];
  const prev = setDiagnosticSink((l) => lines.push(l));
  try {
    return { value: fn(), lines };
  } finally {
    setDiagnosticSink(prev);
  }
}

function feed<S>(host: InterpreterHost<S>, inputs: readonly HostInput[]) {
  let h = host;
  const events: AppEvent[] = [];
  for (const i of inputs) {
    const r = hostStep(h, i);
    h = r.host;
    events.push(...r.events);
  }
  return { host: h, events };
}

describe('Interpreter registry', () => {
  const mk = (eventTypes: string[]): Interpreter<number> => ({ ...chattyInterpreter(), eventTypes });

  it('stores under the id and rejects a duplicate id naming it', () => {
    const r = createInterpreterRegistry();
    const i = mk(['a']);
    r.register('demo-app', i);
    expect(r.get('demo-app')).toBe(i);
    expect(() => r.register('demo-app', mk(['b']))).toThrow(/"demo-app"/);
  });
  it('rejects empty and duplicate event types naming the id and the type', () => {
    const r = createInterpreterRegistry();
    expect(() => r.register('x', mk([]))).toThrow(/"x".*no event types/);
    expect(() => r.register('y', mk(['a', 'b', 'a']))).toThrow(/"y".*"a"/);
    expect(r.has('x')).toBe(false);
    expect(r.has('y')).toBe(false);
  });
});

describe('validateAppEvent', () => {
  const types = ['done'];
  it('accepts a declared type with a plain payload and returns a detached copy', () => {
    const payload = { a: [1, { b: 'x' }], c: null };
    const r = validateAppEvent({ type: 'done', payload }, types);
    expect(r.ok && r.event).toEqual({ type: 'done', payload });
    expect(r.ok && r.event.payload).not.toBe(payload);
  });
  it('rejects undeclared types and bad payloads', () => {
    const cyc: Record<string, unknown> = {};
    cyc['self'] = cyc;
    class K {}
    for (const e of [
      null, 5, [], { type: 'other', payload: {} }, { type: 'done' }, { type: 'done', payload: [] }, { type: 'done', payload: null },
      { type: 'done', payload: { f: () => 1 } }, { type: 'done', payload: { u: undefined } }, { type: 'done', payload: { n: NaN } },
      { type: 'done', payload: { n: Infinity } }, { type: 'done', payload: cyc }, { type: 'done', payload: new K() },
      { type: 'done', payload: { d: new Date() } }, { type: 'done', payload: { m: new Map() } }, { type: 'done', payload: { b: 1n } },
    ]) {
      expect(validateAppEvent(e, types).ok).toBe(false);
    }
  });
  it('allows shared (non-cyclic) references', () => {
    const shared = { k: 1 };
    expect(validateAppEvent({ type: 'done', payload: { a: shared, b: shared } }, types).ok).toBe(true);
  });
});

describe('Interpreter host table', () => {
  const hold = holdInterpreter(300);

  it('Fresh: starts from the Interpreter initial state with no gesture', () => {
    const h = createHost('hold', hold);
    expect(h.phase).toBe('Fresh');
    expect(hold.inProgress(h.state)).toBe(false);
  });

  it('Fresh/Idle -> InGesture on a frame that starts a gesture, then Idle after the event', () => {
    let r = hostStep(createHost('hold', hold), frameIn(0, 0.2));
    expect(r.host.phase).toBe('InGesture');
    expect(r.events).toEqual([]);
    r = hostStep(r.host, frameIn(299, 0.2));
    expect(r.events).toEqual([]);
    r = hostStep(r.host, frameIn(300, 0.2)); // exactly the hold: emits
    expect(r.events).toEqual([{ type: 'held', payload: { value: 2, t: 300 } }]);
    expect(r.host.phase).toBe('Idle');
  });

  it('time is read only from input.t: the same inputs always give the same events', () => {
    const inputs = [frameIn(10, 0.5), frameIn(200, 0.5), frameIn(310, 0.5), frameIn(320, 0.1)];
    expect(feed(createHost('h', hold), inputs).events).toEqual(feed(createHost('h', hold), inputs).events);
  });

  it('key-press attempt boundary: the key input is delivered with its timestamp', () => {
    const { events } = feed(createHost('hold', hold), [frameIn(0, 0.3), key(50, 'Enter')]);
    expect(events).toEqual([{ type: 'key-commit', payload: { value: 3, t: 50 } }]);
    expect(feed(createHost('hold', hold), [key(5, 'Enter')]).events).toEqual([]);
  });

  it('InGesture -> Suspended on pause: gesture reset, committed kept, no event', () => {
    const start = feed(createHost('hold', hold), [frameIn(0, 0.2), frameIn(300, 0.2), frameIn(400, 0.9)]);
    expect(start.events).toHaveLength(1);
    expect(start.host.phase).toBe('InGesture');
    const r = hostStep(start.host, { kind: 'suspend' });
    expect(r.host.phase).toBe('Suspended');
    expect(r.events).toEqual([]);
    expect(hold.inProgress(r.host.state)).toBe(false);
    expect(hold.committed(r.host.state)).toEqual([2]);
  });

  it('Suspended ignores frames and keys; resume goes to Idle and starts a fresh attempt', () => {
    let h = hostStep(createHost('hold', hold), { kind: 'suspend' }).host;
    const ignored = feed(h, [frameIn(0, 0.2), frameIn(1000, 0.2), key(1001, 'Enter')]);
    expect(ignored.events).toEqual([]);
    expect(ignored.host.state).toBe(h.state);
    h = hostStep(ignored.host, { kind: 'resume' }).host;
    expect(h.phase).toBe('Idle');
    // After resume the hold counts from the first frame after resume, not from before the pause.
    expect(feed(h, [frameIn(2000, 0.2), frameIn(2299, 0.2)]).events).toEqual([]);
    expect(feed(h, [frameIn(2000, 0.2), frameIn(2300, 0.2)]).events).toHaveLength(1);
  });

  it('a low-confidence raw frame is never given to the Interpreter', () => {
    const r = hostStep(createHost('chatty', chattyInterpreter()), frameIn(0, 0.2, true));
    expect(r.events).toEqual([]);
    expect(r.host.state).toBe(0);
  });

  // hand-overlap-tracking task 5.5: a frame with a held, overlapping or duplicate-label hand is ignored like a low-confidence one.
  it('a raw frame with a flagged hand is never given to the Interpreter and does not change the gesture', () => {
    const flagged = (t: number, flag: 'held' | 'overlap' | 'duplicate-label'): InterpreterInput => {
      const f = frameIn(t, 0.2);
      return f.kind === 'frame' ? { ...f, raw: { ...f.raw, handFlags: { right: flag } } } : f;
    };
    for (const flag of ['held', 'overlap', 'duplicate-label'] as const) {
      const r = hostStep(createHost('chatty', chattyInterpreter()), flagged(0, flag));
      expect(r.events).toEqual([]);
      expect(r.host.state).toBe(0);
      expect(r.host.phase).toBe('Fresh');
    }
    // A gesture in progress is neither advanced nor reset by a flagged frame; the next clear frame carries on.
    const start = hostStep(createHost('hold', hold), frameIn(0, 0.2));
    expect(start.host.phase).toBe('InGesture');
    const skipped = hostStep(start.host, flagged(150, 'overlap'));
    expect(skipped.host).toBe(start.host);
    expect(hostStep(skipped.host, frameIn(300, 0.2)).events).toHaveLength(1);
  });

  it('a throwing Interpreter: no event, gesture reset, diagnostic naming it, back to Idle', () => {
    const boom: Interpreter<number> = { ...chattyInterpreter(), step: () => { throw new Error('boom'); }, resetGesture: () => 0 };
    const { value, lines } = capture(() => hostStep({ ...createHost('demo-app', boom), state: 7 }, frameIn(0, 0)));
    expect(value.events).toEqual([]);
    expect(value.faulted).toBe(true);
    expect(value.host).toMatchObject({ phase: 'Idle', state: 0 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"demo-app"');
    // Later inputs are handled normally.
    expect(hostStep(createHost('demo-app', chattyInterpreter()), frameIn(0, 0)).events).toHaveLength(1);
  });

  it('an undeclared event type or bad payload is discarded with a diagnostic; valid events from the same step still emit', () => {
    const mixed: Interpreter<number> = {
      ...chattyInterpreter(),
      step: (n) => ({ state: n + 1, events: [{ type: 'tick', payload: { ok: 1 } }, { type: 'nope', payload: {} }, { type: 'tick', payload: { f: (() => 1) as never } }, { type: 'tick', payload: { ok: 2 } }] as unknown as AppEvent[] }),
    };
    const { value, lines } = capture(() => hostStep(createHost('mixed', mixed), frameIn(0, 0)));
    expect(value.events).toEqual([{ type: 'tick', payload: { ok: 1 } }, { type: 'tick', payload: { ok: 2 } }]);
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.includes('"mixed"'))).toBe(true);
  });

  it('a new host per session starts with no gesture even if the previous one had one', () => {
    const used = feed(createHost('hold', hold), [frameIn(0, 0.2)]).host;
    expect(hold.inProgress(used.state)).toBe(true);
    expect(hold.inProgress(createHost('hold', hold).state)).toBe(false);
  });
});

// P30
describe('P30 registration rules and event validation', () => {
  const typeName = fc.string({ minLength: 1, maxLength: 3, unit: 'grapheme-ascii' }).filter((s) => s.trim().length > 0);
  const mk = (eventTypes: string[]): Interpreter<number> => ({ ...chattyInterpreter(), eventTypes });

  it('accepts exactly the non-empty duplicate-free type lists, and names id and type otherwise', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 5, unit: 'grapheme-ascii' }), fc.array(typeName, { maxLength: 6 }), (id, types) => {
        const r = createInterpreterRegistry();
        const firstDup = types.find((t, i) => types.indexOf(t) !== i);
        if (types.length > 0 && firstDup === undefined) {
          r.register(id, mk(types));
          expect(r.has(id)).toBe(true);
          expect(() => r.register(id, mk(types))).toThrow(`"${id}"`);
        } else {
          let message = '';
          try {
            r.register(id, mk(types));
          } catch (e) {
            message = (e as Error).message;
          }
          expect(message).toContain(`"${id}"`);
          if (firstDup !== undefined) expect(message).toContain(`"${firstDup}"`);
          expect(r.has(id)).toBe(false);
        }
      }),
    );
  });

  const json = fc.dictionary(fc.string({ maxLength: 4 }), fc.jsonValue({ maxDepth: 3 })).map((o) => JSON.parse(JSON.stringify(o)) as Record<string, unknown>);
  const poison = (): fc.Arbitrary<unknown> => {
    const cyc: Record<string, unknown> = {};
    cyc['c'] = cyc;
    class K { x = 1; }
    return fc.constantFrom<unknown>(() => 1, undefined, NaN, Infinity, -Infinity, new K(), new Date(0), new Map(), new Set(), 1n, Symbol('s'), cyc);
  };

  it('valid declared events pass unchanged; undeclared types and poisoned payloads are rejected', () => {
    fc.assert(
      fc.property(json, poison(), typeName, fc.boolean(), fc.nat(), (payload, bad, other, nested, depth) => {
        const types = ['alpha', 'beta'];
        const good = validateAppEvent({ type: 'alpha', payload }, types);
        expect(good.ok).toBe(true);
        if (good.ok) expect(good.event).toEqual({ type: 'alpha', payload });
        expect(validateAppEvent({ type: `x${other}`, payload }, types).ok).toBe(false);
        let poisoned: unknown = { ...payload, p: bad };
        for (let i = 0; nested && i < depth % 3; i++) poisoned = { w: [poisoned] };
        expect(validateAppEvent({ type: 'beta', payload: poisoned }, types).ok).toBe(false);
      }),
    );
  });
});

// P8
describe('fixture sanity', () => {
  it('HoldState type is exported for tests', () => {
    const s: HoldState = holdInterpreter(1).initial();
    expect(s.committed).toEqual([]);
  });
});

// Shared generators for P9 and P10: frames at a few distinct values, plus Enter and other keys.
type Step = { kind: 'frame'; dt: number; v: number } | { kind: 'key'; dt: number; k: string };
const stepArb: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ kind: fc.constant('frame' as const), dt: fc.integer({ min: 1, max: 200 }), v: fc.constantFrom(0.1, 0.1, 0.2, 0.3) }),
  fc.record({ kind: fc.constant('key' as const), dt: fc.integer({ min: 1, max: 200 }), k: fc.constantFrom('Enter', 'Enter', 'x') }),
);
function inputsOf(steps: readonly Step[], startT: number): InterpreterInput[] {
  let t = startT;
  return steps.map((s) => {
    t += s.dt;
    return s.kind === 'frame' ? frameIn(t, s.v) : key(t, s.k);
  });
}

// P9
describe('P9 Interpreter determinism', () => {
  it('the same sequence gives the same events twice, including on a newly created instance', () => {
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 80 }), (steps) => {
        const inputs = inputsOf(steps, 0);
        const a = feed(createHost('hold', holdInterpreter(300)), inputs);
        const b = feed(createHost('hold', holdInterpreter(300)), inputs);
        // The same host replayed from its initial state, after it was already used.
        const again = feed(createHost('hold', a.host.interpreter), inputs);
        return JSON.stringify(a.events) === JSON.stringify(b.events) && JSON.stringify(a.events) === JSON.stringify(again.events);
      }),
    );
  });
});

// P10
describe('P10 a Tracking_Loss interval resets the In_Progress_Gesture', () => {
  it('after loss the first events depend only on later inputs, and nothing is emitted during loss', () => {
    const hold = holdInterpreter(300);
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 40 }), fc.array(stepArb, { maxLength: 40 }), fc.array(stepArb, { maxLength: 40 }), fc.array(stepArb, { maxLength: 30 }), (p1, p2, loss, q) => {
        const a = feed(createHost('hold', hold), inputsOf(p1, 0));
        const b = feed(createHost('hold', hold), inputsOf(p2, 0));
        fc.pre(JSON.stringify(hold.committed(a.host.state)) === JSON.stringify(hold.committed(b.host.state)));

        const run = (prefix: typeof a) => {
          const suspended = hostStep(prefix.host, { kind: 'suspend' });
          expect(suspended.events).toEqual([]);
          expect(hold.inProgress(suspended.host.state)).toBe(false);
          // Inputs that arrive during the interval are not delivered by the gate; if any reach the host it ignores them.
          const during = feed(suspended.host, inputsOf(loss, 50_000));
          expect(during.events).toEqual([]);
          const resumed = hostStep(during.host, { kind: 'resume' });
          expect(hold.inProgress(resumed.host.state)).toBe(false);
          return feed(resumed.host, inputsOf(q, 100_000));
        };
        const afterA = run(a);
        const afterB = run(b);
        return JSON.stringify(afterA.events) === JSON.stringify(afterB.events);
      }),
    );
  });
});
