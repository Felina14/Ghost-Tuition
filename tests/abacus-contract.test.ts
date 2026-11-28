// The contract between Phantom Abacus and the Skeleton registries (app-abacus Req 1.7, 19.4). It lives in the host `tests/` folder,
// not in apps/abacus, because it must read the Skeleton's internal registries, which an App is not allowed to import.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import '../apps/abacus/index';
import { MISTAKE_CODES } from '../apps/abacus/hints';
import { EVENT_TYPES } from '../apps/abacus/interpreter';
import type { ContextInput } from '../apps/abacus/types';
import { getChecker } from '../skeleton/checker/registry';
import { setDiagnosticSink } from '../skeleton/diagnostic';
import { createHost, hostStep } from '../skeleton/interpreter/host';
import type { HostInput } from '../skeleton/interpreter/host';
import { getInterpreter } from '../skeleton/interpreter/registry';
import { validateAppEvent } from '../skeleton/interpreter/validate';
import { showsTypedAnswer, typedLanguage } from '../skeleton/strokes/typedAnswer';
import { getAppRegistration, hasNonCameraPath, registerApp } from '../skeleton/shell/appRegistry';
import type { Item } from '../skeleton/types/lesson';
import type { AppEvent, CheckResult, JsonObject } from '../skeleton/types/judging';

const reg = getAppRegistration('abacus');
const item = (answer = 7, rods = 3): Item => ({ id: 'p', label: 'p', pass: { consecutiveCorrect: 2 }, target: { kind: 'show', operands: [], start: 0, answer, rods } });
const ctx: ContextInput = { kind: 'context', t: 0, itemId: 'p', target: { kind: 'show', operands: [], start: 0, answer: 7, rods: 3 }, supportLevel: 'visible', reason: 'start' };

describe('Phantom Abacus registration (Req 1.7)', () => {
  it('registers the Interpreter, the rule, the transcript Checker, the recap and the non-camera path, and nothing else', () => {
    expect(reg).toBeDefined();
    expect(reg?.interpreter).toBeDefined();
    expect(typeof reg?.onAppEvent).toBe('function');
    expect(reg?.transcriptChecker?.checker).toBeDefined();
    expect(typeof reg?.transcriptChecker?.targetFor).toBe('function');
    expect(typeof reg?.recap).toBe('function');
    expect(reg?.nonCameraPath).toBe(true);
    expect(hasNonCameraPath('abacus')).toBe(true);
    // No frame Checker, no stroke Checker and no features: there is no recording to grade.
    expect(reg?.checker).toBeUndefined();
    expect(reg?.strokeChecker).toBeUndefined();
    expect(reg?.features).toBeUndefined();
  });

  it('stores the Interpreter and the transcript Checker in their registries under the App id only', () => {
    expect(getInterpreter('abacus')).toBeDefined();
    expect(getChecker('abacus', 'transcript')).toBeDefined();
    expect(getChecker('abacus', 'frame')).toBeUndefined();
    expect(getChecker('abacus', 'stroke')).toBeUndefined();
  });

  it('rejects a second registration under the same id, naming it', () => {
    expect(() => registerApp('abacus', { nonCameraPath: true })).toThrow(/abacus/);
  });

  it('declares the four event types, each once and non-empty', () => {
    const types = getInterpreter('abacus')?.eventTypes ?? [];
    expect([...types]).toEqual(['bead-moved', 'move-rejected', 'attempt-end-input', 'rods-reset']);
    expect(new Set(types).size).toBe(types.length);
    expect(types.every((t) => typeof t === 'string' && t.trim().length > 0)).toBe(true);
    expect([...types]).toEqual([...EVENT_TYPES]);
  });
});

describe('the Interpreter inside the Skeleton host (Req 1.7, 19.4)', () => {
  function drive(inputs: readonly (HostInput | ContextInput)[]): { events: AppEvent[]; lines: string[]; faulted: boolean } {
    const lines: string[] = [];
    const previous = setDiagnosticSink((l) => lines.push(l));
    try {
      let host = createHost('abacus', getInterpreter('abacus')!);
      const events: AppEvent[] = [];
      let faulted = false;
      for (const i of inputs) {
        const r = hostStep(host, i as HostInput);
        host = r.host;
        events.push(...r.events);
        faulted ||= r.faulted;
      }
      return { events, lines, faulted };
    } finally {
      setDiagnosticSink(previous);
    }
  }

  it('has every event it emits accepted by the Skeleton: declared type, plain JSON payload, no diagnostics, no fault', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'b', 'Enter', 'Backspace', 'x'), { maxLength: 30 }), fc.array(fc.tuple(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true })), { maxLength: 6 }), (keys, pts) => {
        const inputs: (HostInput | ContextInput)[] = [
          ctx,
          ...keys.map((key, i) => ({ kind: 'key' as const, t: i + 1, key })),
          ...pts.map(([x, y], i) => ({ kind: 'stroke' as const, t: 100 + i, stroke: { source: 'touch' as const, points: [{ x, y, t: 0 }] } })),
          { kind: 'attempt-end', t: 999 },
        ];
        const out = drive(inputs);
        expect(out.faulted).toBe(false);
        expect(out.lines).toEqual([]);
        for (const e of out.events) expect(validateAppEvent(e, [...EVENT_TYPES]).ok).toBe(true);
      }),
    );
  });

  it('suspends and resumes: a pause drops the partial gesture and emits nothing (Req 4.1, 4.2)', () => {
    const out = drive([ctx, { kind: 'suspend' }, { kind: 'key', t: 5, key: 'ArrowUp' }, { kind: 'resume' }, { kind: 'key', t: 6, key: 'ArrowUp' }]);
    expect(out.events.filter((e) => e.type === 'bead-moved')).toHaveLength(1);
    expect(out.faulted).toBe(false);
  });

  it.todo('the Skeleton delivers the lesson context input at the start of each attempt, on retry and on a support change (Skeleton addition S4)');
});

describe('onAppEvent through the registration (Req 19.4)', () => {
  const eventsFor: Record<string, JsonObject[]> = {
    'bead-moved': [{ move: { rod: 0, bead: 'lower', direction: 'remove', count: 1, finger: 'thumb' } }, { move: { rod: 0, bead: 'lower', direction: 'set', count: 1, finger: 'thumb' } }, { move: { rod: 0, bead: 'upper', direction: 'set', count: 1 } }, {}],
    'move-rejected': [{ reason: 'out-of-range' }, { reason: 'ambiguous' }, { reason: 'wrong-rod', rod: 2 }, {}],
    'attempt-end-input': [{ value: 7, how: 'enter' }, { value: 8, how: 'hold' }, { how: 'button' }],
    'rods-reset': [{ value: 0 }],
  };

  it('returns null or a valid Check_Result for every declared type, with a valid Item and with none', () => {
    const valid = (r: CheckResult | null): boolean => r === null || r.status === 'correct' || r.status === 'uncertain' || (r.status === 'mistake' && MISTAKE_CODES.includes(r.mistake.code as (typeof MISTAKE_CODES)[number]));
    const quiet = console.warn;
    console.warn = () => undefined;
    try {
      for (const type of getInterpreter('abacus')!.eventTypes) {
        for (const payload of eventsFor[type] ?? []) {
          for (const it of [item(), null, { ...item(), target: undefined } as Item]) {
            const r = reg!.onAppEvent!({ type, payload }, it);
            expect(valid(r), `${type} ${JSON.stringify(payload)}`).toBe(true);
          }
        }
      }
    } finally {
      console.warn = quiet;
    }
  });

  it('judges a typed answer through the registered transcript Checker and its targetFor', () => {
    const { checker, targetFor } = reg!.transcriptChecker!;
    const say = (text: string) => checker.check({ text, language: 'en-IN', source: 'typed', timestamp: 1 }, targetFor(item(42)) as never);
    expect(say('42')).toEqual({ status: 'correct' });
    expect(say('forty two')).toEqual({ status: 'correct' });
    expect(say('41')).toMatchObject({ status: 'mistake', mistake: { code: 'wrong-answer' } });
    expect(say('um')).toEqual({ status: 'uncertain' });
  });

  it('shapes a recap through the registered generator', () => {
    const r = reg!.recap!({ lessonId: 'abacus', coach: 'bones', learned: ['1 + 2'], practise: [], totals: { attempts: 2, mistakes: 0 } });
    expect(Object.keys(r)).toEqual(['plainText']);
    expect(r.plainText).toContain('1 + 2');
  });
});

describe('the typed path and the help control come from the Skeleton (Req 14.2, 14.8, 14.9, 18.3)', () => {
  it('shows the Skeleton\'s typed-answer control for the inputs this App declares, in English', () => {
    expect(showsTypedAnswer(['touch', 'air', 'voice'])).toBe(true);
    expect(typedLanguage(['en-US'])).toBe('en-US');
  });

  it.todo('offers a "Show me the abacus" control that raises the support level for one Item to outline and records it as helped (Skeleton gap S8, see apps/abacus/README.md)');
});
