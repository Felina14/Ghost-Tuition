import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS, RECAP_MAX_CODES_PER_ITEM } from '../constants';
import { diagnostic, setDiagnosticSink } from '../diagnostic';
import type { Item, ItemProgress, LessonManifest, LessonState } from '../types/lesson';
import type { RecapGenerator, SessionRecap } from '../types/recap';
import { buildRecap } from './build';
import { defaultPlainText, NO_LEARNED_LINE, resolveRequest } from './plain';

const progress = (o: Partial<ItemProgress> = {}): ItemProgress => ({ attempts: 0, mistakes: 0, streak: 0, runCorrect: 0, runMistake: 0, passed: false, mistakeCodes: [], abandoned: false, recent: [], ...o });

function manifestOf(labels: readonly string[], coach?: 'bones' | 'ghost'): LessonManifest {
  const items: Item[] = labels.map((label, i) => ({ id: `i${i}`, label, pass: { consecutiveCorrect: 1 } }));
  return { id: 'lesson-x', title: 't', description: 'd', order: 0, landmarkers: [], inputs: ['touch'], ...(coach ? { coach } : {}), supportLevels: ['s'], items, levels: [{ id: 'L1', items: items.map((i) => i.id) }] };
}
const stateOf = (m: LessonManifest, ps: readonly ItemProgress[]): LessonState => ({
  items: Object.fromEntries(m.items.map((it, i) => [it.id, ps[i] ?? progress()])),
  currentItem: null,
  supportLevel: 0,
  complete: false,
});
function deepFreeze<T>(o: T): T {
  if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

// Distinct labels made of letters and digits only, so the parser below can read the text back.
const labelsArb = fc.uniqueArray(fc.string({ unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789 '), minLength: 1, maxLength: 10 }).map((s) => `w${s.trim()}`), { maxLength: 12 });
const progressArb: fc.Arbitrary<ItemProgress> = fc
  .record({ attempts: fc.nat(8), extra: fc.nat(8), passed: fc.boolean(), abandoned: fc.boolean() })
  .map(({ attempts, extra, passed, abandoned }) => progress({ attempts, mistakes: Math.min(attempts, extra), passed: passed && attempts > 0, abandoned }));
const scenario = labelsArb.chain((labels) => fc.tuple(fc.constant(labels), fc.array(progressArb, { minLength: labels.length, maxLength: labels.length })));

/** Reads "Today you learned: a, b. Keep practising: c." back into lists. */
function parse(text: string): { learned: string[] | null; practise: string[] | null; nice: boolean } {
  const nice = text.startsWith(NO_LEARNED_LINE);
  const l = /^Today you learned: (.*?)\.(?: Keep practising: |$)/.exec(text);
  const p = /Keep practising: (.*)\.$/.exec(text);
  return { learned: l ? (l[1] as string).split(', ') : null, practise: p ? (p[1] as string).split(', ') : null, nice };
}

describe('P41 buildRecap and the default Plain_Recap', () => {
  it('lists learned and practise labels in manifest order, exactly once each, deterministically', () => {
    fc.assert(
      fc.property(scenario, ([labels, ps]) => {
        const m = manifestOf(labels);
        const state = deepFreeze(stateOf(m, ps));
        const recap = buildRecap(state, m);
        // Reference: a plain filter over the same data.
        const learned = labels.filter((_, i) => ps[i]!.passed);
        const practise = labels.filter((_, i) => !ps[i]!.passed && ps[i]!.attempts > 0);
        expect([...recap.learned]).toEqual(learned);
        expect([...recap.practise]).toEqual(practise);
        expect(recap.totals).toEqual({ attempts: ps.reduce((s, p) => s + p.attempts, 0), mistakes: ps.reduce((s, p) => s + p.mistakes, 0) });
        expect(recap.learned.filter((l) => recap.practise.includes(l))).toEqual([]);
        // Deterministic, and the same for a copy of the state.
        expect(buildRecap(JSON.parse(JSON.stringify(state)), m)).toEqual(recap);

        const text = defaultPlainText(recap);
        expect(defaultPlainText(recap)).toBe(text);
        const read = parse(text);
        expect(read.learned ?? []).toEqual(learned);
        expect(read.practise ?? []).toEqual(practise);
        expect(read.nice).toBe(learned.length === 0);
        // Every label is named exactly once.
        for (const label of [...learned, ...practise]) expect(text.split(label).length - 1, label).toBeGreaterThanOrEqual(1);
        expect([...(read.learned ?? []), ...(read.practise ?? [])].sort()).toEqual([...learned, ...practise].sort());
      }),
    );
  });

  it('carries the lesson id and the manifest coach (default bones), and nothing a learner said or drew', () => {
    const m = manifestOf(['a']);
    expect(buildRecap(stateOf(m, []), m)).toMatchObject({ lessonId: 'lesson-x', coach: 'bones' });
    expect(buildRecap(stateOf(manifestOf(['a'], 'ghost'), []), manifestOf(['a'], 'ghost')).coach).toBe('ghost');
    expect(Object.keys(buildRecap(stateOf(m, []), m)).sort()).toEqual(['coach', 'learned', 'lessonId', 'practise', 'totals']);
  });

  it('the result is frozen and a frozen input is never changed', () => {
    const m = manifestOf(['a', 'b']);
    const state = deepFreeze(stateOf(m, [progress({ attempts: 2, passed: true }), progress({ attempts: 1, mistakes: 1 })]));
    const recap = buildRecap(state, m);
    expect(Object.isFrozen(recap)).toBe(true);
    expect(Object.isFrozen(recap.learned)).toBe(true);
    expect(() => (recap.learned as string[]).push('x')).toThrow();
  });
});

describe('defaultPlainText (unit)', () => {
  const recap = (learned: string[], practise: string[]): SessionRecap => ({ lessonId: 'l', coach: 'bones', learned, practise, totals: { attempts: 0, mistakes: 0 } });
  it('uses the documented wording', () => {
    expect(defaultPlainText(recap(['cat', 'dog'], ['bird']))).toBe('Today you learned: cat, dog. Keep practising: bird.');
    expect(defaultPlainText(recap(['cat'], []))).toBe('Today you learned: cat.');
    expect(defaultPlainText(recap([], ['bird']))).toBe('Nice try today! Every try helps. Keep practising: bird.');
    expect(defaultPlainText(recap([], []))).toBe('Nice try today! Every try helps.');
  });
});

// P50
let lines: string[] = [];
let restore: ReturnType<typeof setDiagnosticSink>;
beforeEach(() => {
  lines = [];
  restore = setDiagnosticSink((l) => void lines.push(l));
});
afterEach(() => void setDiagnosticSink(restore));

const recapOf = (learned: string[], practise: string[]): SessionRecap => deepFreeze({ lessonId: 'l', coach: 'bones' as const, learned, practise, totals: { attempts: 3, mistakes: 1 } });
const diagFor = (appId: string) => (m: string) => void diagnostic('recap', appId, m);

describe('P50 recap generator faults fall back to the default text', () => {
  const r = recapOf(['cat'], ['dog']);
  const fallback = { plainText: defaultPlainText(r) };
  const bad: [string, RecapGenerator][] = [
    ['throws', () => { throw new Error('boom'); }],
    ['returns undefined', () => undefined as never],
    ['returns null', () => null as never],
    ['returns a string', () => 'hello' as never],
    ['returns an array', () => [] as never],
    ['returns a promise', () => Promise.resolve({ plainText: 'x' }) as never],
    ['has no plainText', () => ({}) as never],
    ['has an empty plainText', () => ({ plainText: '' })],
    ['has a blank plainText', () => ({ plainText: '   ' })],
    ['has a non-string plainText', () => ({ plainText: 5 }) as never],
    ['has a plainText over the limit', () => ({ plainText: 'x'.repeat(MAX_RECAP_CHARS + 1) })],
    ['has a bad style', () => ({ plainText: 'ok', creativeStyle: 'poem' }) as never],
    ['has an unknown field', () => ({ plainText: 'ok', extra: 1 }) as never],
    ['tries to change the frozen recap', (x) => { (x.learned as string[]).push('hack'); return { plainText: 'ok' }; }],
  ];

  it.each(bad)('generator %s: the default is used and the App is named in one diagnostic', (_name, generator) => {
    expect(resolveRequest(r, generator, diagFor('app-7'))).toEqual(fallback);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"app-7"');
    expect(r.learned).toEqual(['cat']); // untouched
  });

  it('accepts a valid request, with or without a style, and returns a clean copy', () => {
    expect(resolveRequest(r, () => ({ plainText: 'Well done!' }), diagFor('a'))).toEqual({ plainText: 'Well done!' });
    expect(resolveRequest(r, () => ({ plainText: 'Well done!', creativeStyle: 'rhyme' }), diagFor('a'))).toEqual({ plainText: 'Well done!', creativeStyle: 'rhyme' });
    expect(resolveRequest(r, () => ({ plainText: 'ok', creativeStyle: undefined }), diagFor('a'))).toEqual({ plainText: 'ok' });
    expect(resolveRequest(r, () => ({ plainText: 'x'.repeat(MAX_RECAP_CHARS) }), diagFor('a')).plainText.length).toBe(MAX_RECAP_CHARS);
    expect(resolveRequest(r, () => ({ plainText: '😀'.repeat(MAX_RECAP_CHARS) }), diagFor('a')).plainText).toBe('😀'.repeat(MAX_RECAP_CHARS)); // code points, not UTF-16 units
    expect(lines).toEqual([]);
  });

  it('uses the default without a diagnostic when there is no generator', () => {
    expect(resolveRequest(r, undefined, diagFor('a'))).toEqual(fallback);
    expect(lines).toEqual([]);
  });

  it('property: any fault gives exactly the default; any valid result is returned unchanged', () => {
    const style = fc.constantFrom<unknown>(undefined, 'rhyme', 'story');
    const junk = fc.oneof(fc.constant<unknown>(null), fc.constant<unknown>(undefined), fc.string(), fc.integer(), fc.array(fc.anything()), fc.dictionary(fc.string(), fc.anything()));
    fc.assert(
      fc.property(junk, scenario, (value, [labels, ps]) => {
        const m = manifestOf(labels);
        const rec = buildRecap(stateOf(m, ps), m);
        const out = resolveRequest(rec, () => value as never, () => undefined);
        const valid =
          typeof value === 'object' && value !== null && !Array.isArray(value) &&
          Object.keys(value).every((k) => k === 'plainText' || k === 'creativeStyle') &&
          typeof (value as { plainText?: unknown }).plainText === 'string' && (value as { plainText: string }).plainText.trim().length > 0 && Array.from((value as { plainText: string }).plainText).length <= MAX_RECAP_CHARS &&
          [undefined, 'rhyme', 'story'].includes((value as { creativeStyle?: unknown }).creativeStyle as never);
        if (!valid) expect(out).toEqual({ plainText: defaultPlainText(rec) });
        else expect(out.plainText).toBe((value as { plainText: string }).plainText);
      }),
    );
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0), style, (plainText, creativeStyle) => {
        const gen: RecapGenerator = () => ({ plainText, ...(creativeStyle !== undefined ? { creativeStyle: creativeStyle as 'rhyme' | 'story' } : {}) });
        expect(resolveRequest(r, gen, () => undefined)).toEqual({ plainText, ...(creativeStyle !== undefined ? { creativeStyle } : {}) });
      }),
    );
  });
});

describe('SessionRecap.practiseDetail (app-sign K9)', () => {
  it('lists the mistake codes of each item to practise, in manifest order, and leaves the other fields as before', () => {
    const m = manifestOf(['a', 'b', 'c', 'd']);
    const recap = buildRecap(
      stateOf(m, [
        progress({ attempts: 2, mistakes: 1, passed: true, mistakeCodes: ['x'] }),
        progress({ attempts: 3, mistakes: 2, mistakeCodes: ['p', 'q'] }),
        progress(),
        progress({ attempts: 1, abandoned: true }),
      ]),
      m,
    );
    expect(recap.learned).toEqual(['a']);
    expect(recap.practise).toEqual(['b', 'd']);
    expect(recap.practiseDetail).toEqual([{ label: 'b', codes: ['p', 'q'] }, { label: 'd', codes: [] }]);
    expect(Object.isFrozen(recap.practiseDetail)).toBe(true);
  });

  it('is absent when nothing is to be practised, and keeps at most RECAP_MAX_CODES_PER_ITEM codes per item', () => {
    const m = manifestOf(['a', 'b']);
    expect('practiseDetail' in buildRecap(stateOf(m, [progress({ attempts: 1, passed: true })]), m)).toBe(false);
    fc.assert(
      fc.property(fc.array(fc.constantFrom('c1', 'c2', 'c3'), { maxLength: 40 }), (codes) => {
        const r = buildRecap(stateOf(m, [progress({ attempts: codes.length + 1, mistakes: codes.length, mistakeCodes: codes })]), m);
        const kept = r.practiseDetail?.[0]?.codes ?? [];
        expect(kept).toEqual(codes.slice(0, RECAP_MAX_CODES_PER_ITEM));
        expect(kept.length).toBeLessThanOrEqual(RECAP_MAX_CODES_PER_ITEM);
      }),
    );
  });

  it('does not change the default Plain_Recap text', () => {
    const m = manifestOf(['a', 'b']);
    const withDetail = buildRecap(stateOf(m, [progress({ attempts: 1, passed: true }), progress({ attempts: 2, mistakes: 2, mistakeCodes: ['p'] })]), m);
    const { practiseDetail: _d, ...without } = withDetail;
    expect(defaultPlainText(withDetail)).toBe(defaultPlainText(without));
  });
});
