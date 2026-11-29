import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import type { GateState } from '../gate/gate';
import type { AppEvent, CheckResult, Interpreter, InterpreterInput } from '../types/judging';
import type { Item, LessonManifest, StepContext } from '../types/lesson';
import { bindInterpreter, createSessionController, type SessionController } from './controller';

// P24 (browser part, controller level): the App's own lines (promptFor, noticeFor) and indicators are output only. Fixtures use a made-up App, keys and events.

const ACTIVE: GateState = { phase: 'Active', required: [], nonCameraPath: true, lowSince: null, holdSince: null };

const item = (id: string, prompt?: string): Item => ({
  id,
  label: id,
  pass: { consecutiveCorrect: 1 },
  ...(prompt ? { prompt } : {}),
  steps: [
    { slot: 'event', label: 'Do', prompt: `Manifest step line for ${id}`, commit: true },
    { slot: 'transcript', label: 'Say', accepts: ['event'], prompt: 'Manifest say line' },
  ],
});
const manifest = (): LessonManifest => ({
  id: 'demo', title: 'Demo', description: 'd', order: 1, landmarkers: [], supportLevels: ['guided', 'unguided'],
  items: [item('i0', 'Manifest item line'), item('i1', 'Manifest item line 1')], levels: [{ id: 'L', items: ['i0', 'i1'] }],
});

type State = { readonly down: readonly string[] };
function fixtureInterpreter(options: { indicators?: 'ok' | 'throws' | 'none' } = {}): Interpreter<State> {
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
    ...(options.indicators === 'none' ? {} : options.indicators === 'throws' ? { indicators: () => { throw new Error('no indicators today'); } } : { indicators: (s: State) => ({ r1: s.down.includes('a') }) }),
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
  readonly promptFor?: (item: Item, ctx: StepContext) => string | null;
  readonly noticeFor?: (event: AppEvent, item: Item | null, ctx?: StepContext) => string | null;
}

function harness(lines: Lines = {}, interpreterOptions: Parameters<typeof fixtureInterpreter>[0] = {}) {
  const log: string[] = [];
  const shown: string[] = [];
  const ctxSeen: StepContext[] = [];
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
    interpreter: bindInterpreter('demo', fixtureInterpreter(interpreterOptions)),
    onAppEvent: rule,
    ...(lines.promptFor ? { promptFor: (i: Item, c: StepContext) => (ctxSeen.push(c), lines.promptFor!(i, c)) } : {}),
    ...(lines.noticeFor ? { noticeFor: lines.noticeFor } : {}),
  });
  controller.begin();
  return { controller, log, shown, ctxSeen };
}

let diagnostics: string[];
let previous: (line: string) => void;
beforeEach(() => {
  diagnostics = [];
  previous = setDiagnosticSink((l) => diagnostics.push(l));
});
afterEach(() => setDiagnosticSink(previous));

describe('promptFor at the start of a step and on a retry (Req 9.1, 11.2)', () => {
  it('says the App\'s line instead of the manifest\'s, once, with the item, the step and the support level, and not the Item line as well', () => {
    const t = harness({ promptFor: (i, c) => `Line for ${i.id}, step ${c.step}, ${c.support}` });
    expect(t.log.filter((l) => l.startsWith('say:'))).toEqual(['say:prompt:i0:Line for i0, step 0, guided']);
    expect(t.ctxSeen[0]).toEqual({ step: 0, steps: 2, slot: 'event', sessionMistakes: 0, support: 'guided' });
  });

  it('says it again on a retry, and says the manifest lines when the App has no promptFor', () => {
    const t = harness({ promptFor: () => 'Again please' });
    t.controller.retry();
    expect(t.log.filter((l) => l.startsWith('say:'))).toEqual(['say:prompt:i0:Again please', 'say:prompt:i0:Again please']);
    const plain = harness();
    expect(plain.log.filter((l) => l.startsWith('say:'))).toEqual(['say:prompt:i0:Manifest item line', 'say:prompt:i0:Manifest step line for i0']);
  });

  it('falls back to the manifest step line, with a diagnostic naming the App, when promptFor gives nothing usable or throws', () => {
    for (const promptFor of [() => null, () => '   ', () => { throw new Error('boom'); }, () => 'x'.repeat(5000)]) {
      diagnostics = [];
      const t = harness({ promptFor });
      expect(t.log.filter((l) => l.startsWith('say:'))).toEqual(['say:prompt:i0:Manifest step line for i0']);
      expect(diagnostics.length).toBeGreaterThan(0);
      expect(diagnostics.join('\n')).toContain('demo-app');
    }
  });
});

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
    const t = harness({ promptFor: () => 'The prompt', noticeFor: (e, i, c) => (e.type === 'repeat' && i && c ? `Again: ${i.id} step ${c.step}` : null) });
    const before = JSON.stringify(t.controller.view().lesson);
    t.controller.key('r');
    expect(t.log).toContain('say:notice:i0:Again: i0 step 0');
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

describe('indicators (Req 13.4, 15.2)', () => {
  it('gives what the Interpreter shows, and null when it has none', () => {
    const t = harness();
    expect(t.controller.indicators()).toEqual({ r1: false });
    t.controller.key('a');
    expect(t.controller.indicators()).toEqual({ r1: true });
    t.controller.keyUp('a');
    expect(t.controller.indicators()).toEqual({ r1: false });
    expect(harness({}, { indicators: 'none' }).controller.indicators()).toBeNull();
  });

  it('gives null, and reports the error once, when `indicators` throws', () => {
    const t = harness({}, { indicators: 'throws' });
    expect(t.controller.indicators()).toBeNull();
    expect(t.controller.indicators()).toBeNull();
    expect(diagnostics.filter((d) => d.includes('indicators'))).toHaveLength(1);
    expect(diagnostics.join('\n')).toContain('no indicators today');
  });
});

describe('P24: the lines never change what is judged (Req 3.10, 9.1, 9.4, 15.2)', () => {
  const variants: Record<string, Lines> = {
    none: {},
    good: { promptFor: (i) => `Prompt ${i.id}`, noticeFor: (e) => `Notice ${e.type}` },
    throwing: { promptFor: () => { throw new Error('p'); }, noticeFor: () => { throw new Error('n'); } },
    junk: { promptFor: () => null, noticeFor: () => 5 as unknown as string },
    chatty: { promptFor: () => 'x'.repeat(100), noticeFor: () => 'y'.repeat(100) },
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
          return { lesson: JSON.stringify(t.controller.view().lesson), shown: t.shown, effects: t.log.filter((l) => l.startsWith('effect:')), indicators: t.controller.indicators() };
        };
        const base = outcome(variants['none']!);
        for (const name of ['good', 'throwing', 'junk', 'chatty']) expect(outcome(variants[name]!), name).toEqual(base);
      }),
    );
  });
});
