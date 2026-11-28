import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDiagnosticSink } from '../diagnostic';
import { registerApp, getAppRegistration } from '../shell/appRegistry';
import type { CheckResult, Checker, InputBySlot, InputSlot } from '../types/judging';
import type { NormalisedStrokes } from '../types/stroke';
import type { Transcript } from '../types/transcript';
import { createCheckerRegistry, getChecker } from './registry';
import { runChecker } from './run';

const frameChecker: Checker<null> = { check: () => ({ status: 'correct' }) };
const strokeChecker: Checker<null, 'stroke'> = { check: (s) => ({ status: s.strokes.length > 0 ? 'correct' : 'uncertain' }) };
const wordChecker: Checker<{ word: string }, 'transcript'> = { check: (t, target) => ({ status: t.text === target.word ? 'correct' : 'uncertain' }) };
const strokes: NormalisedStrokes = { strokes: [{ points: [{ x: 0, y: 0, t: 0 }, { x: 1, y: 1, t: 1 }] }] };
const heard: Transcript = { text: 'cat', language: 'en-IN', source: 'speech', timestamp: 5 };

let lines: string[] = [];
let restore: ReturnType<typeof setDiagnosticSink>;
beforeEach(() => {
  lines = [];
  restore = setDiagnosticSink((l) => void lines.push(l));
});
afterEach(() => void setDiagnosticSink(restore));

describe('checker registry keyed by (appId, slot)', () => {
  it('stores one Checker per slot under the same App id, and the slot defaults to frame', () => {
    const r = createCheckerRegistry();
    r.register('a', frameChecker as Checker<never, InputSlot>);
    r.register('a', strokeChecker as Checker<never, InputSlot>, 'stroke');
    r.register('a', wordChecker as unknown as Checker<never, InputSlot>, 'transcript');
    expect(r.get('a')).toBe(frameChecker);
    expect(r.get('a', 'frame')).toBe(frameChecker);
    expect(r.get('a', 'stroke')).toBe(strokeChecker);
    expect(r.has('a', 'transcript')).toBe(true);
    expect(r.has('b')).toBe(false);
    expect(r.has('b', 'stroke')).toBe(false);
  });

  it('rejects a duplicate (id, slot) with an error naming both, and allows the same id in another slot', () => {
    const r = createCheckerRegistry();
    r.register('a', frameChecker as Checker<never, InputSlot>);
    expect(() => r.register('a', frameChecker as Checker<never, InputSlot>)).toThrow(/"a".*"frame"/);
    r.register('a', strokeChecker as Checker<never, InputSlot>, 'stroke');
    expect(() => r.register('a', strokeChecker as Checker<never, InputSlot>, 'stroke')).toThrow(/"a".*"stroke"/);
  });

  it('keeps the existing message start for frame duplicates', () => {
    const r = createCheckerRegistry();
    r.register('a', frameChecker as Checker<never, InputSlot>);
    expect(() => r.register('a', frameChecker as Checker<never, InputSlot>)).toThrow('A checker is already registered for "a"');
  });

  it('registerApp stores the stroke and transcript Checkers in their slots and the recap generator on the registration', () => {
    const recap = () => ({ plainText: 'ok' });
    registerApp('slot-app', { checker: { checker: frameChecker, targetFor: () => null }, strokeChecker: { checker: strokeChecker, targetFor: () => null }, transcriptChecker: { checker: wordChecker as unknown as Checker<null, 'transcript'>, targetFor: () => null }, recap });
    expect(getChecker('slot-app')).toBe(frameChecker);
    expect(getChecker('slot-app', 'stroke')).toBe(strokeChecker);
    expect(getChecker('slot-app', 'transcript')).toBeDefined();
    expect(getAppRegistration('slot-app')?.recap).toBe(recap);
    expect(() => registerApp('slot-app', {})).toThrow('"slot-app"');
  });

  it('an App with only a transcript Checker registers no frame or stroke Checker', () => {
    registerApp('words-only', { transcriptChecker: { checker: wordChecker as unknown as Checker<null, 'transcript'>, targetFor: () => null } });
    expect(getChecker('words-only')).toBeUndefined();
    expect(getChecker('words-only', 'stroke')).toBeUndefined();
    expect(getChecker('words-only', 'transcript')).toBeDefined();
  });
});

describe('runChecker for every slot', () => {
  it('returns the Checker result for a valid answer', () => {
    expect(runChecker('s', strokeChecker, strokes, null)).toEqual({ status: 'correct' });
    expect(runChecker('t', wordChecker, heard, { word: 'cat' })).toEqual({ status: 'correct' });
    expect(runChecker('t', wordChecker, heard, { word: 'dog' })).toEqual({ status: 'uncertain' });
    expect(runChecker('f', frameChecker, [], null)).toEqual({ status: 'correct' });
  });

  it('turns a throw into uncertain and names the Checker in a diagnostic', () => {
    const boom: Checker<null, 'transcript'> = { check: () => { throw new Error('bad'); } };
    expect(runChecker('words', boom, heard, null)).toEqual({ status: 'uncertain' });
    expect(lines.join()).toContain('"words"');
    expect(lines.join()).toContain('bad');
  });

  it('turns an invalid result into uncertain and names the Checker', () => {
    const cases: unknown[] = [{ status: 'maybe' }, { status: 'mistake' }, { status: 'correct', mistake: {} }, null, 'correct'];
    for (const c of cases) {
      lines = [];
      const bad: Checker<null, 'stroke'> = { check: () => c as CheckResult };
      expect(runChecker('draw', bad, strokes, null)).toEqual({ status: 'uncertain' });
      expect(lines.join()).toContain('"draw"');
    }
  });

  it('type-checks the input per slot', () => {
    const input: InputBySlot['stroke'] = strokes;
    expect(runChecker('s', strokeChecker, input, null).status).toBe('correct');
  });
});
