import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { APP_TEXT_MAX_CHARS } from '../constants';
import { setDiagnosticSink } from '../diagnostic';
import type { AppEvent } from '../types/judging';
import type { Item, StepContext } from '../types/lesson';
import { noticeText, promptText, validLine } from './appText';

// P24 (pure part): the App's own lines never decide anything, and a hook that fails falls back. Fixtures use a made-up app id.

const item: Item = { id: 'i1', label: 'i1', pass: { consecutiveCorrect: 1 } };
const ctx: StepContext = { step: 0, steps: 2, slot: 'event', sessionMistakes: 0 };
const event: AppEvent = { type: 'thing-done', payload: { n: 1 } };

let lines: string[];
let previous: (line: string) => void;
beforeEach(() => {
  lines = [];
  previous = setDiagnosticSink((l) => lines.push(l));
});
afterEach(() => setDiagnosticSink(previous));

/** What a hook might return that is not a usable line. */
const junk = fc.oneof(fc.constant(null), fc.constant(undefined), fc.integer(), fc.boolean(), fc.constant({}), fc.constant([]), fc.constant(''), fc.constant('   \n'), fc.constant('x'.repeat(APP_TEXT_MAX_CHARS + 1)));

describe('validLine', () => {
  it('accepts text of 1 to APP_TEXT_MAX_CHARS characters and trims it, and refuses everything else', () => {
    expect(validLine('  Hello  ')).toEqual({ ok: true, text: 'Hello' });
    expect(validLine('x'.repeat(APP_TEXT_MAX_CHARS))).toEqual({ ok: true, text: 'x'.repeat(APP_TEXT_MAX_CHARS) });
    expect(validLine('🙂'.repeat(APP_TEXT_MAX_CHARS)).ok).toBe(true); // counted in characters, not code units
    fc.assert(
      fc.property(junk, (v) => {
        expect(validLine(v).ok).toBe(false);
      }),
    );
  });
});

describe('P24 (pure part): promptFor and noticeFor fall back and never change anything (Req 3.10, 9.1, 9.4, 15.2)', () => {
  it('gives the App\'s line when it is usable, with the hook called with the Item and the step', () => {
    const seen: unknown[] = [];
    const text = promptText((i, c) => (seen.push(i, c), '  Write it.  '), 'demo', item, ctx, 'Manifest line');
    expect(text).toBe('Write it.');
    expect(seen).toEqual([item, ctx]);
    expect(noticeText((e, i, c) => `${e.type} ${i?.id} ${c?.step}`, 'demo', event, item, ctx)).toBe('thing-done i1 0');
    expect(lines).toEqual([]);
  });

  it('falls back to the manifest line, with a diagnostic naming the App, for null, junk or a throw', () => {
    fc.assert(
      fc.property(junk, fc.option(fc.string({ minLength: 1 }), { nil: undefined }), (value, fallback) => {
        lines.length = 0;
        expect(promptText(() => value as string | null, 'demo', item, ctx, fallback)).toBe(fallback);
        expect(lines).toHaveLength(1);
        expect(lines[0]).toContain('"demo"');
      }),
    );
    lines.length = 0;
    expect(promptText(() => { throw new Error('boom'); }, 'demo', item, ctx, 'Manifest line')).toBe('Manifest line');
    expect(lines[0]).toContain('boom');
  });

  it('uses the manifest line when the App has no hook, with no diagnostic', () => {
    expect(promptText(undefined, 'demo', item, ctx, 'Manifest line')).toBe('Manifest line');
    expect(promptText(undefined, 'demo', item, ctx, undefined)).toBeUndefined();
    expect(noticeText(undefined, 'demo', event, item, ctx)).toBeNull();
    expect(lines).toEqual([]);
  });

  it('says nothing, and reports nothing, when noticeFor gives null; reports junk and a throw and says nothing', () => {
    expect(noticeText(() => null, 'demo', event, item, ctx)).toBeNull();
    expect(lines).toEqual([]);
    fc.assert(
      fc.property(junk.filter((v) => v !== null), (value) => {
        lines.length = 0;
        expect(noticeText(() => value as string, 'demo', event, item, ctx)).toBeNull();
        expect(lines).toHaveLength(1);
      }),
    );
    lines.length = 0;
    expect(noticeText(() => { throw new Error('bang'); }, 'demo', event, null)).toBeNull();
    expect(lines[0]).toContain('bang');
  });

  it('changes none of its inputs, and gives the same line for the same inputs', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0), fc.integer({ min: 0, max: 5 }), (line, mistakes) => {
        const frozenItem = Object.freeze({ ...item, pass: Object.freeze({ consecutiveCorrect: 1 }) });
        const c = Object.freeze({ ...ctx, sessionMistakes: mistakes });
        const e = Object.freeze({ type: 'thing-done', payload: Object.freeze({ n: mistakes }) }) as AppEvent;
        const hook = (): string => line;
        expect(promptText(hook, 'demo', frozenItem, c, undefined)).toBe(promptText(hook, 'demo', frozenItem, c, undefined));
        expect(noticeText(hook, 'demo', e, frozenItem, c)).toBe(line.trim());
        expect(c.sessionMistakes).toBe(mistakes);
      }),
    );
  });
});
