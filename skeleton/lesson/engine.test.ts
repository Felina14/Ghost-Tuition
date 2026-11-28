import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LOWER_SUPPORT_TRIGGER, LOSS_DEBOUNCE_WINDOW_MS, RAISE_SUPPORT_TRIGGER, UNDO_DEPTH, WEAK_ITEM_THRESHOLD } from '../constants';
import { collectorStep, IDLE_COLLECTOR } from '../checker/collector';
import { runChecker } from '../checker/run';
import { gateStep, initialGate, pauseStatus, type GateInput, type GateState } from '../gate/gate';
import type { NormalisedFrame, PartStatus, RequiredPartName } from '../types/frame';
import type { CheckResult, Checker } from '../types/judging';
import type { Action, Item, LessonManifest, LessonState, PassCriteria } from '../types/lesson';
import { createSession, initialLessonState, nextItem, reduceLesson, stepSession, type LessonSession } from './engine';

const ok: CheckResult = { status: 'correct' };
const unc: CheckResult = { status: 'uncertain' };
const bad = (code = 'c1'): CheckResult => ({ status: 'mistake', mistake: { code, bodyPart: 'hand', expected: 'chin', actual: 'cheek', hint: 'up' } });

function manifestOf(levels: readonly (readonly [string, PassCriteria][])[], support: string[] = ['full', 'slow', 'outline', 'none']): LessonManifest {
  const items: Item[] = [];
  const lv = levels.map((l, i) => ({
    id: `L${i + 1}`,
    items: l.map(([id, pass]) => {
      items.push({ id, label: id, recording: `r/${id}.json`, pass });
      return id;
    }),
  }));
  return { id: 'm', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: support, items, levels: lv };
}
const two = (n: number): PassCriteria => ({ consecutiveCorrect: n });

function run(m: LessonManifest, actions: readonly Action[], from?: LessonSession) {
  let s = from ?? createSession(m);
  const effects = [];
  for (const a of actions) {
    const o = stepSession(s, a, m);
    s = o.session;
    effects.push(...o.effects);
  }
  return { s, effects };
}
const res = (item: string, result: CheckResult): Action => ({ type: 'result', item, result });

describe('result reducer', () => {
  const m = manifestOf([[['a', two(2)], ['b', two(2)]]]);

  it('starts on the first item with the most supportive level', () => {
    const s = initialLessonState(m);
    expect(s).toMatchObject({ currentItem: 'a', supportLevel: 0, complete: false });
  });

  it('correct: attempts and streak rise; effects carry the streak', () => {
    const { s, effects } = run(m, [res('a', ok)]);
    expect(s.state.items['a']).toMatchObject({ attempts: 1, streak: 1, mistakes: 0, passed: false });
    expect(effects).toEqual([{ type: 'success', item: 'a', streak: 1 }]);
  });

  it('mistake: attempts and mistakes rise, streak resets, code recorded, mistake effect emitted', () => {
    const { s, effects } = run(m, [res('a', ok), res('a', bad('x1'))]);
    expect(s.state.items['a']).toMatchObject({ attempts: 2, mistakes: 1, streak: 0, mistakeCodes: ['x1'] });
    expect(effects[1]).toMatchObject({ type: 'mistake', item: 'a', mistake: { code: 'x1' } });
  });

  it('uncertain returns the same state reference and the same session', () => {
    const s0 = createSession(m);
    expect(reduceLesson(s0.state, res('a', unc), m).state).toBe(s0.state);
    expect(stepSession(s0, res('a', unc), m).session).toBe(s0);
  });

  it('consecutive-correct pass: passes at n in a row, a mistake breaks the run, then moves on', () => {
    const { s, effects } = run(m, [res('a', ok), res('a', bad()), res('a', ok), res('a', ok)]);
    expect(s.state.items['a']?.passed).toBe(true);
    expect(s.state.currentItem).toBe('b');
    expect(effects.some((e) => e.type === 'item-passed')).toBe(true);
  });

  it('N-of-M pass uses a sliding window of the last M attempts', () => {
    const mm = manifestOf([[['a', { correctOf: { correct: 2, attempts: 3 } }]]]);
    const miss = run(mm, [res('a', ok), res('a', bad()), res('a', bad()), res('a', bad())]).s;
    expect(miss.state.items['a']?.passed).toBe(false); // the single correct fell out of the window
    const hit = run(mm, [res('a', ok), res('a', bad()), res('a', ok)]).s;
    expect(hit.state.items['a']?.passed).toBe(true);
    expect(hit.state.complete).toBe(true);
    expect(hit.state.currentItem).toBeNull();
  });

  it('ignores results for a non-current, passed or unknown item', () => {
    const s0 = createSession(m);
    expect(reduceLesson(s0.state, res('b', ok), m).state).toBe(s0.state);
    expect(reduceLesson(s0.state, res('zzz', ok), m).state).toBe(s0.state);
  });

  it('snapshots are deeply frozen', () => {
    const { s } = run(m, [res('a', bad())]);
    expect(Object.isFrozen(s.state)).toBe(true);
    expect(Object.isFrozen(s.state.items)).toBe(true);
    expect(Object.isFrozen(s.state.items['a'])).toBe(true);
    expect(() => {
      (s.state.items['a'] as { attempts: number }).attempts = 9;
    }).toThrow();
  });
});

describe('next-item selection', () => {
  it('Weak_Items first, then manifest order; passed items never again', () => {
    const m = manifestOf([[['a', two(1)], ['b', two(5)], ['c', two(5)]]]);
    // b is current only after a passes; make c weak while it is not current by abandoning to rotate.
    let s = run(m, [res('a', ok)]).s; // a passed -> b
    expect(s.state.currentItem).toBe('b');
    s = run(m, [{ type: 'abandon', item: 'b' }], s).s; // b abandoned this round -> c
    expect(s.state.currentItem).toBe('c');
    const weakRun = Array.from({ length: WEAK_ITEM_THRESHOLD }, () => res('c', bad()));
    s = run(m, [...weakRun, { type: 'abandon', item: 'c' }], s).s; // all abandoned -> new round, c is weak -> c first
    expect(s.state.currentItem).toBe('c');
    expect(nextItem(s.state, m)).toBe('c');
  });

  it('never leaves the first unpassed level', () => {
    const m = manifestOf([[['a', two(1)]], [['b', two(1)]]]);
    let s = createSession(m);
    expect(s.state.currentItem).toBe('a');
    s = run(m, [{ type: 'abandon', item: 'a' }], s).s;
    expect(s.state.currentItem).toBe('a'); // only candidate: a new round, not level 2
    s = run(m, [res('a', ok)], s).s;
    expect(s.state.currentItem).toBe('b');
  });

  it('reports completion once, when all items in all levels are passed', () => {
    const m = manifestOf([[['a', two(1)]], [['b', two(1)]]]);
    const { s, effects } = run(m, [res('a', ok), res('b', ok)]);
    expect(s.state.complete).toBe(true);
    expect(effects.filter((e) => e.type === 'lesson-complete')).toHaveLength(1);
  });
});

describe('support adaptation', () => {
  const m = manifestOf([[['a', two(99)]]]);
  const supportEffects = (effects: readonly { type: string }[]) => effects.filter((e) => e.type === 'support-change');

  it('lowers support after LOWER_SUPPORT_TRIGGER mistakes in a row, once, and emits from/to/reason', () => {
    let s = run(m, [res('a', ok), res('a', ok), res('a', ok)]).s; // raise to level 1
    expect(s.state.supportLevel).toBe(1);
    const out = run(m, Array.from({ length: LOWER_SUPPORT_TRIGGER }, () => res('a', bad())), s);
    expect(out.s.state.supportLevel).toBe(0);
    expect(supportEffects(out.effects)).toEqual([{ type: 'support-change', from: 'slow', to: 'full', reason: 'mistakes' }]);
    s = out.s;
    expect(s.state.items['a']).toMatchObject({ runMistake: 0, runCorrect: 0 });
  });

  it('no change when already most supportive; the trigger does not re-fire on later mistakes', () => {
    const out = run(m, Array.from({ length: LOWER_SUPPORT_TRIGGER + 3 }, () => res('a', bad())));
    expect(out.s.state.supportLevel).toBe(0);
    expect(supportEffects(out.effects)).toEqual([]);
  });

  it('raises support after RAISE_SUPPORT_TRIGGER correct in a row and stops at the least supportive level', () => {
    const out = run(m, Array.from({ length: RAISE_SUPPORT_TRIGGER }, () => res('a', ok)));
    expect(out.s.state.supportLevel).toBe(1);
    expect(supportEffects(out.effects)).toEqual([{ type: 'support-change', from: 'full', to: 'slow', reason: 'streak' }]);
    const many = run(m, Array.from({ length: RAISE_SUPPORT_TRIGGER * 6 }, () => res('a', ok)));
    expect(many.s.state.supportLevel).toBe(3);
  });

  it('a mistake before the trigger resets the correct run', () => {
    const s = run(m, [res('a', ok), res('a', ok), res('a', bad()), res('a', ok)]).s;
    expect(s.state.supportLevel).toBe(0);
  });
});

describe('undo and redo', () => {
  const m = manifestOf([[['a', two(2)]]]);

  it('empty history leaves the session unchanged and reports a notice', () => {
    const s0 = createSession(m);
    const u = stepSession(s0, { type: 'undo' }, m);
    expect(u.session).toBe(s0);
    expect(u.notice).toBe('Nothing to undo');
    const r = stepSession(s0, { type: 'redo' }, m);
    expect(r.session).toBe(s0);
    expect(r.notice).toBe('Nothing to redo');
  });

  it('undo restores the earlier state; redo restores the undone one; a new action clears redo', () => {
    const s1 = run(m, [res('a', ok)]).s;
    const s2 = run(m, [res('a', bad())], s1).s;
    const undone = run(m, [{ type: 'undo' }], s2).s;
    expect(undone.state).toBe(s1.state);
    expect(run(m, [{ type: 'redo' }], undone).s.state).toBe(s2.state);
    const branched = run(m, [res('a', ok)], undone).s;
    expect(branched.future).toHaveLength(0);
    expect(stepSession(branched, { type: 'redo' }, m).notice).toBe('Nothing to redo');
  });

  it('history is bounded by UNDO_DEPTH', () => {
    const big = manifestOf([[['a', two(999)]]]);
    const s = run(big, Array.from({ length: UNDO_DEPTH + 10 }, () => res('a', bad()))).s;
    expect(s.past).toHaveLength(UNDO_DEPTH);
  });

  it('undoing a pass makes the item presentable again', () => {
    const s = run(m, [res('a', ok), res('a', ok)]).s;
    expect(s.state.complete).toBe(true);
    const u = run(m, [{ type: 'undo' }], s).s;
    expect(u.state.currentItem).toBe('a');
    expect(u.state.items['a']?.passed).toBe(false);
  });
});

// ---- Property tests ---------------------------------------------------------------------------

const passArb: fc.Arbitrary<PassCriteria> = fc.oneof(
  fc.integer({ min: 1, max: 3 }).map((n) => ({ consecutiveCorrect: n })),
  fc.tuple(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 4 })).map(([a, b]) => ({ correctOf: { correct: Math.min(a, b), attempts: Math.max(a, b) } })),
);
const manifestArb: fc.Arbitrary<LessonManifest> = fc
  .tuple(fc.array(fc.array(passArb, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 3 }), fc.integer({ min: 1, max: 4 }))
  .map(([levels, nSupport]) => {
    let n = 0;
    return manifestOf(
      levels.map((l) => l.map((p) => [`i${n++}`, p] as const).map(([id, p]) => [id, p] as [string, PassCriteria])),
      ['s0', 's1', 's2', 's3'].slice(0, nSupport),
    );
  });

type Gen = { kind: 'ok' | 'bad' | 'unc' | 'abandon' | 'next' | 'undo' | 'redo'; other: boolean; pick: number };
const genArb: fc.Arbitrary<Gen[]> = fc.array(
  fc.record({ kind: fc.constantFrom('ok', 'ok', 'bad', 'bad', 'unc', 'abandon', 'next', 'undo', 'redo'), other: fc.boolean(), pick: fc.nat() }),
  { maxLength: 60 },
);

function toAction(g: Gen, s: LessonState, m: LessonManifest): Action {
  const ids = m.items.map((i) => i.id);
  const target = g.other || s.currentItem === null ? (ids[g.pick % ids.length] as string) : s.currentItem;
  switch (g.kind) {
    case 'ok': return res(target, ok);
    case 'bad': return res(target, bad(`c${g.pick % 3}`));
    case 'unc': return res(target, unc);
    case 'abandon': return { type: 'abandon', item: target };
    case 'next': return { type: 'select-next' };
    case 'undo': return { type: 'undo' };
    case 'redo': return { type: 'redo' };
  }
}

function levelIndexOf(m: LessonManifest, id: string): number {
  return m.levels.findIndex((l) => l.items.includes(id));
}

// P11 and P24
describe('P11 no-skip and P24 passed items are not presented again', () => {
  it('holds for random manifests and action sequences including undo and redo', () => {
    fc.assert(
      fc.property(manifestArb, genArb, (m, gens) => {
        let s = createSession(m);
        for (const g of gens) {
          const before = s;
          const a = toAction(g, s.state, m);
          s = stepSession(s, a, m).session;
          const cur = s.state.currentItem;
          if (cur !== null) {
            // P11: every item of every earlier level is passed.
            const li = levelIndexOf(m, cur);
            for (let k = 0; k < li; k++) for (const id of m.levels[k]!.items) if (s.state.items[id]?.passed !== true) return false;
            // P24: never present a passed item.
            if (s.state.items[cur]?.passed) return false;
          } else if (!s.state.complete) return false;
          if (s.state.complete !== (cur === null)) return false;
          // Passes are never lost except by undo.
          if (a.type !== 'undo') for (const [id, p] of Object.entries(before.state.items)) if (p.passed && !s.state.items[id]?.passed) return false;
        }
        return true;
      }),
    );
  });
});

// P12
describe('P12 undo restores the prior state', () => {
  it('apply any state-changing action, then undo: the state is equal to the original', () => {
    fc.assert(
      fc.property(manifestArb, genArb, fc.record({ kind: fc.constantFrom('ok', 'bad', 'abandon', 'next'), other: fc.boolean(), pick: fc.nat() }), (m, prefix, last) => {
        let s = createSession(m);
        for (const g of prefix) s = stepSession(s, toAction(g, s.state, m), m).session;
        const a = toAction(last as Gen, s.state, m);
        const applied = stepSession(s, a, m).session;
        fc.pre(applied.state !== s.state);
        const undone = stepSession(applied, { type: 'undo' }, m).session;
        expect(undone.state).toEqual(s.state);
        return true;
      }),
    );
  });
});

// P23
describe('P23 uncertain and Paused leave the lesson state unchanged', () => {
  it('uncertain results never change the session', () => {
    fc.assert(
      fc.property(manifestArb, genArb, (m, prefix) => {
        let s = createSession(m);
        for (const g of prefix) s = stepSession(s, toAction(g, s.state, m), m).session;
        for (const id of m.items.map((i) => i.id)) expect(stepSession(s, res(id, unc), m).session).toBe(s);
        return true;
      }),
    );
  });

  const ALL: RequiredPartName[] = ['leftShoulder', 'rightShoulder', 'head', 'leftHand', 'rightHand'];
  const parts = (d: boolean): Record<RequiredPartName, PartStatus> => Object.fromEntries(ALL.map((n) => [n, { detected: d, confidence: d ? 1 : 0 }])) as Record<RequiredPartName, PartStatus>;
  const f = (t: number): NormalisedFrame => ({ mode: 'body', t, confidence: 1, pose: [{ x: t, y: 0, z: 0 }] });

  it('no result action is dispatched while the gate is Paused, and the engine state is untouched across a pause', () => {
    const m = manifestOf([[['a', two(999)]]]);
    const checker: Checker<null> = { check: () => bad() }; // would record a mistake if it ever ran
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom('good', 'bad'), fc.integer({ min: 1, max: 150 })), { maxLength: 120 }), (stream) => {
        let g: GateState = initialGate();
        for (const i of [{ kind: 'launch', needsTracking: true, required: ALL, nonCameraPath: false }, { kind: 'cameraGranted' }, { kind: 'frame', t: 0, parts: parts(true), confidence: 1, normalisable: true }, { kind: 'frame', t: 1000, parts: parts(true), confidence: 1, normalisable: true }] as const) g = gateStep(g, i).state;
        let session = createSession(m);
        const cfg = { windowMs: 400 };
        let c = collectorStep(IDLE_COLLECTOR, { kind: 'start', t: 1000 }, cfg).state;
        let t = 1000;
        let sawPaused = false;
        let atPause: LessonSession | null = null;
        for (const [kind, dt] of stream) {
          t += dt;
          const input: GateInput = kind === 'good' ? { kind: 'frame', t, parts: parts(true), confidence: 1, normalisable: true } : { kind: 'frame', t, parts: parts(false), confidence: 0, normalisable: true };
          const r = gateStep(g, input);
          g = r.state;
          if (g.phase === 'Paused') {
            if (!sawPaused) atPause = session;
            sawPaused = true;
            expect(session).toBe(atPause); // untouched while paused
          } else sawPaused = false;
          for (const e of r.effects) {
            let o;
            if (e.type === 'deliver') o = collectorStep(c, { kind: 'frame', t: e.t, frame: f(e.t) }, cfg);
            else if (e.type === 'pause') o = collectorStep(c, { kind: 'pause' }, cfg);
            else if (e.type === 'resume') o = collectorStep(c, { kind: 'resume', t }, cfg);
            else continue;
            c = o.state;
            if (o.complete) {
              expect(pauseStatus(g)).toBe('Active'); // a result is only ever dispatched while Active
              const result = runChecker('x', checker, o.complete, null);
              session = stepSession(session, res('a', result), m).session;
              c = collectorStep(c, { kind: 'start', t }, cfg).state;
            }
          }
        }
        return LOSS_DEBOUNCE_WINDOW_MS > 0;
      }),
    );
  });
});

// P25
describe('P25 redo after undo restores the pre-undo state; a new action clears redo', () => {
  it('holds', () => {
    fc.assert(
      fc.property(manifestArb, genArb, (m, gens) => {
        let s = createSession(m);
        for (const g of gens) s = stepSession(s, toAction(g, s.state, m), m).session;
        fc.pre(s.past.length > 0);
        const undone = stepSession(s, { type: 'undo' }, m).session;
        expect(stepSession(undone, { type: 'redo' }, m).session.state).toBe(s.state);
        // A new state-changing action after undo clears redo.
        const cur = undone.state.currentItem;
        fc.pre(cur !== null);
        const next = stepSession(undone, res(cur as string, ok), m).session;
        fc.pre(next.state !== undone.state);
        expect(next.future).toHaveLength(0);
        expect(stepSession(next, { type: 'redo' }, m).notice).toBe('Nothing to redo');
        return true;
      }),
    );
  });
});
