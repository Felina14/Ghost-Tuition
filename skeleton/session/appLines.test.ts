import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import type { GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest } from '../types/lesson';
import { bindInterpreter, createSessionController, type SessionController } from './controller';

// P24 (browser part, controller level): the App's own lines (noticeFor) are output only. Fixtures use a made-up App, keys and events.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };

const item = (id: string, prompt?: string): Item => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 1 },
  ...(prompt ? { prompt } : {}),
});
const manifest = (): LessonManifest => ({
  id: 'demo', title: 'Demo', description: 'd', order: 1, landmarkers: [], supportLevels: ['guided', 'unguided'],
  items: [item('i0', 'Manifest item line'), item('i1', 'Manifest item line 1')], levels: [{ id: 'L', items: ['i0', 'i1'] }],
});

type State = { readonly down: readonly string[] };
function fixtureInterpreter(): Interpreter<State> {
  const it: Interpreter<State> = {
    eventTypes: ['ev', 'repeat'],
    initial: () => ({ down: [] }),
    step: (s, i: InterpreterInput) => {
      if (i.kind === 'key-up') return { state: { down: s.down.filter((k) => k !== i.key) }, events: [] };
      if (i.kind !== 'key') return { state: s, events: [] };
      if (i.key === 'a') return { state: { down: [...s.down, 'a'] }, events: [{ type: 'ev', payload: { n: 1 } }] };
      if (i.key === 'b') return { state: s, events: [{ type: 'ev', payload: { n: 2 } }] };
      if (i.key === 'u') return { state: s, events: [{ type: 'ev', payload: { n: 3 } }] };
      if (i.key === 'r') return { state: s, events: [{ type: 'repeat', payload: {} }] };
      return { state: s, events: [] };
    },
    inProgress: () => false,
    resetGesture: (s) => s,
    committed: () => null,
  };
  return it;
}

/** n 1 is right, 2 is a mistake naming a part, 3 is unclear, and a repeat has no result. */
const rule = (event: AppEvent): CheckResult | null => {
  if (event.type !== 'ev') return null;
  const n = event.payload['n'];
  return n === 1 ? { status: 'correct' } : n === 2 ? { status: 'mistake', mistake: { code: 'c', bodyPart: 'part x', expected: 'e', actual: 'a', hint: 'h' } } : { status: 'uncertain' };
};

interface Lines {
  readonly noticeFor?: (event: AppEvent, item: Item | null) => string | null;
}

function harness(lines: Lines = {}) {
  const log: string[] = [];
  const shown: string[] = [];
  const m = manifest();
  const controller: SessionController = createSessionController({
    manifest: m,
    appId: 'demo-app',
    gateState: () => ACTIVE,
    now: () => 0,
    coach: {
      startLesson: () => void log.push('start'),
      handleEffect: (e) => void log.push(`effect:${e.type}`),
      ask: () => undefined,
      sayPrompt: (itemId, text, _paused, slot) => void log.push(`say:${slot ?? 'prompt'}:${itemId}:${text}`),
    },
    avatar: { showResult: (r) => void shown.push(r.status), clearResult: () => undefined, onGateEffect: () => undefined },
    interpreter: bindInterpreter('demo', fixtureInterpreter()),
    onAppEvent: rule,
    ...(lines.noticeFor ? { noticeFor: lines.noticeFor } : {}),
  });
  controller.begin();
  return { controller, log, shown };
}

let diagnostics: string[];
let previous: (line: string) => void;
beforeEach(() => {
  diagnostics = [];
  previous = setDiagnosticSink((l) => diagnostics.push(l));
});
afterEach(() => setDiagnosticSink(previous));

describe('noticeFor for an App_Event (Req 3.10, 9.4)', () => {
  it('says the line before the result of the event, in its own slot, and the result is unchanged', () => {
    const t = harness({ noticeFor: (e) => `I saw ${e.type} ${String(e.payload['n'])}` });
    t.controller.key('b');
    const after = t.log.slice(t.log.findIndex((l) => l.startsWith('say:notice')));
    expect(after[0]).toBe('say:notice:i0:I saw ev 2');
    expect(after[1]).toBe('effect:mistake');
    expect(t.shown).toEqual(['mistake']);
  });

  it('turns a repeat event into the prompt again, with no result and no change to the lesson', () => {
    const t = harness({ noticeFor: (e, i) => (e.type === 'repeat' && i ? `Again: ${i.id}` : null) });
    const before = JSON.stringify(t.controller.view().lesson);
    t.controller.key('r');
    expect(t.log).toContain('say:notice:i0:Again: i0');
    expect(t.shown).toEqual([]);
    expect(JSON.stringify(t.controller.view().lesson)).toBe(before);
  });

  it('says nothing for an event the App gives no line for, and reports a throw or junk once each without saying anything', () => {
    const quiet = harness({ noticeFor: () => null });
    quiet.controller.key('a');
    expect(quiet.log.filter((l) => l.startsWith('say:notice'))).toEqual([]);
    expect(diagnostics).toEqual([]);
    for (const noticeFor of [() => { throw new Error('bang'); }, () => '  ', () => 7 as unknown as string]) {
      diagnostics = [];
      const t = harness({ noticeFor });
      t.controller.key('u');
      expect(t.log.filter((l) => l.startsWith('say:notice'))).toEqual([]);
      expect(diagnostics).toHaveLength(1);
    }
  });
});

describe('P24: the lines never change what is judged (Req 3.10, 9.1, 9.4, 15.2)', () => {
  const variants: Record<string, Lines> = {
    none: {},
    good: { noticeFor: (e) => `Notice ${e.type}` },
    throwing: { noticeFor: () => { throw new Error('n'); } },
    junk: { noticeFor: () => 5 as unknown as string },
    chatty: { noticeFor: () => 'y'.repeat(100) },
  };
  const arbKeys = fc.array(fc.constantFrom('a', 'b', 'u', 'r', 'z', 'a', 'b'), { maxLength: 30 });

  it('gives the same lesson state, the same results shown and the same lesson effects with any hooks, working or not', () => {
    fc.assert(
      fc.property(arbKeys, (keys) => {
        const outcome = (lines: Lines) => {
          diagnostics = [];
          const t = harness(lines);
          for (const k of keys) {
            t.controller.key(k);
            if (k === 'a') t.controller.keyUp('a');
          }
          return { lesson: JSON.stringify(t.controller.view().lesson), shown: t.shown, effects: t.log.filter((l) => l.startsWith('effect:')) };
        };
        const base = outcome(variants['none']!);
        for (const name of ['good', 'throwing', 'junk', 'chatty']) expect(outcome(variants[name]!), name).toEqual(base);
      }),
    );
  });
});
